import { Platform } from "react-native";
import * as FileSystemLegacy from "expo-file-system/legacy";
import { Directory, File as FsFile } from "expo-file-system";
import * as DocumentPicker from "expo-document-picker";
import axiosInstance from "@/src/redux/services/axiosInstance";

/**
 * Uploading files (photos, audio, video, documents, whole folders).
 *
 * Two paths:
 *
 *  1. DIRECT (default, any size). The server hands out a one-file upload
 *     slot (`POST /uploads/direct`) and the app streams the file from disk
 *     straight to storage with `createUploadTask`. Nothing is loaded into
 *     JS memory and nothing passes through our API server, so there is no
 *     size cap of ours and progress is reported byte by byte.
 *
 *  2. BASE64 FALLBACK (small files only). The original path: read the file
 *     as base64 and POST it as JSON to `/uploads`. Kept for when the direct
 *     slot can't be obtained (e.g. an older server). It holds the whole file
 *     in memory, which is why it is limited to small files.
 */
export interface LocalFile {
  uri: string;
  name?: string;
  type?: string;
  size?: number | null;
  base64?: string | null;
  /** Folder the file was picked from, when it came from a folder upload. */
  folder?: string;
}

export type UploadKind = "image" | "audio" | "video" | "document";
export type UploadScope = "feed" | "notes" | "safety-net" | "content";

export interface UploadedFile {
  url: string;
  name: string;
  mimeType: string;
  size: number;
  kind: UploadKind;
  folder: string;
}

export interface UploadOptions {
  scope?: UploadScope;
  /** 0..1 for this file. */
  onProgress?: (fraction: number) => void;
  /** Lets the caller cancel: `signal.cancel()` is set while uploading. */
  signal?: { cancelled?: boolean; cancel?: () => void };
}

/** A failed upload, with a message that is safe to show as-is. */
export class UploadError extends Error {
  code: "offline" | "too_large" | "unsupported" | "read" | "cancelled" | "storage" | "server";
  fileName: string;
  constructor(code: UploadError["code"], message: string, fileName = "") {
    super(message);
    this.name = "UploadError";
    this.code = code;
    this.fileName = fileName;
  }
}

const REQUEST_TIMEOUT_MS = 30_000;
/** Above this the base64 fallback is not attempted (it holds the file in memory). */
const FALLBACK_MAX_BYTES = 20 * 1024 * 1024;

const EXT_MIME: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  heic: "image/heic", heif: "image/heif", gif: "image/gif",
  m4a: "audio/mp4", aac: "audio/aac", mp3: "audio/mpeg", wav: "audio/wav",
  ogg: "audio/ogg", opus: "audio/ogg", amr: "audio/amr", flac: "audio/flac", caf: "audio/x-caf",
  mp4: "video/mp4", mov: "video/quicktime", m4v: "video/x-m4v", webm: "video/webm", "3gp": "video/3gpp",
  pdf: "application/pdf", txt: "text/plain", csv: "text/csv", rtf: "application/rtf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  zip: "application/zip", json: "application/json",
};

export const fileNameOf = (file: { uri: string; name?: string }) =>
  file.name || decodeURIComponent(file.uri.split("?")[0].split("/").pop() || "file");

const extOf = (name: string) => (name.includes(".") ? name.split(".").pop()!.toLowerCase() : "");

export function guessMime(file: LocalFile, kind?: UploadKind): string {
  if (file.type && file.type.includes("/") && file.type !== "application/octet-stream") return file.type;
  const fromExt = EXT_MIME[extOf(fileNameOf(file))];
  if (fromExt) return fromExt;
  if (kind === "image") return "image/jpeg";
  if (kind === "audio") return "audio/mp4";
  if (kind === "video") return "video/mp4";
  return "application/octet-stream";
}

/** Which bucket a file belongs in, from its type. */
export function kindOf(file: LocalFile): UploadKind {
  const mime = guessMime(file);
  if (mime.startsWith("image/") && !mime.includes("svg")) return "image";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("video/")) return "video";
  return "document";
}

/** Already-uploaded (http/https) URLs are passed through untouched. */
export const isRemoteUrl = (uri?: string) => !!uri && /^https?:\/\//i.test(uri);

export function formatBytes(bytes?: number | null): string {
  const n = Number(bytes) || 0;
  if (n <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

/**
 * `createUploadTask` needs a real file on disk. Files picked from a folder
 * on Android arrive as content:// URIs, so those are copied into the cache
 * first (the copy is removed after the upload).
 */
async function toFileUri(file: LocalFile): Promise<{ uri: string; temp: boolean }> {
  if (file.uri.startsWith("file://")) return { uri: file.uri, temp: false };
  const safe = fileNameOf(file).replace(/[^\w.\-]+/g, "_").slice(-80) || "file";
  const dest = `${FileSystemLegacy.cacheDirectory}upload_${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safe}`;
  try {
    await FileSystemLegacy.copyAsync({ from: file.uri, to: dest });
    return { uri: dest, temp: true };
  } catch {
    throw new UploadError("read", `Couldn't read "${fileNameOf(file)}". Please pick it again.`, fileNameOf(file));
  }
}

const isWeb = Platform.OS === "web";
const webBlob = async (uri: string) => (await fetch(uri)).blob();

/** A local file's contents as base64, on phones and in browsers. */
export async function readBase64(uri: string): Promise<string> {
  if (!isWeb) {
    return FileSystemLegacy.readAsStringAsync(uri, { encoding: FileSystemLegacy.EncodingType.Base64 });
  }
  const blob = await webBlob(uri);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Browser upload: same request as createUploadTask, sent from a Blob. */
function webUpload(
  target: { uploadUrl: string; method?: string; headers?: Record<string, string> },
  blob: Blob,
  onProgress: (sent: number, total: number) => void,
  signal?: UploadOptions["signal"]
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(target.method || "POST", target.uploadUrl);
    Object.entries(target.headers || {}).forEach(([k, v]) => xhr.setRequestHeader(k, v));
    xhr.upload.onprogress = (e) => onProgress(e.loaded, e.total);
    xhr.onload = () => resolve({ status: xhr.status, body: xhr.responseText });
    xhr.onerror = () => reject(new Error("Upload failed"));
    xhr.onabort = () => resolve({ status: 0, body: "" });
    if (signal) signal.cancel = () => { signal.cancelled = true; xhr.abort(); };
    xhr.send(blob);
  });
}

async function sizeOf(uri: string, hint?: number | null): Promise<number> {
  if (hint && hint > 0) return hint;
  if (isWeb) return webBlob(uri).then((b) => b.size, () => 0);
  try {
    const info: any = await FileSystemLegacy.getInfoAsync(uri);
    return info?.exists ? Number(info.size) || 0 : 0;
  } catch {
    return 0;
  }
}

function describe(err: any, name: string): UploadError {
  if (err instanceof UploadError) return err;
  if (err?.offline || err?.type === "NETWORK") {
    return new UploadError(
      "offline",
      err?.offline
        ? `You're offline — "${name}" will need to be uploaded again when you're back online.`
        : `The connection dropped while uploading "${name}". Please try again.`,
      name
    );
  }
  if (err?.status === 413) return new UploadError("too_large", err.message || `"${name}" is too large.`, name);
  if (err?.status === 400) return new UploadError("unsupported", err.message || `"${name}" can't be uploaded.`, name);
  return new UploadError("server", err?.message || `Couldn't upload "${name}". Please try again.`, name);
}

async function uploadDirect(
  file: LocalFile,
  kind: UploadKind,
  mimeType: string,
  size: number,
  opts: UploadOptions
): Promise<string> {
  const name = fileNameOf(file);
  const { data: target } = await axiosInstance.post(
    "/uploads/direct",
    { fileName: name, mimeType, kind, size, scope: opts.scope || "feed" },
    { timeout: REQUEST_TIMEOUT_MS }
  );
  if (!target?.uploadUrl || !isRemoteUrl(target.publicUrl)) {
    throw new UploadError("server", "The server didn't provide an upload slot.", name);
  }

  const onBytes = (sent: number, expected: number) => {
    const total = expected > 0 ? expected : size;
    if (total > 0) opts.onProgress?.(Math.min(0.99, sent / total));
  };
  const local = isWeb ? { uri: file.uri, temp: false } : await toFileUri(file);
  try {
    const task = isWeb ? null : FileSystemLegacy.createUploadTask(
      target.uploadUrl,
      local.uri,
      {
        httpMethod: (target.method || "POST") as any,
        uploadType: FileSystemLegacy.FileSystemUploadType.BINARY_CONTENT,
        headers: target.headers || {},
        // Keeps a long upload going if the app is briefly backgrounded (iOS).
        sessionType: FileSystemLegacy.FileSystemSessionType.BACKGROUND,
      },
      (p) => onBytes(p.totalBytesSent, p.totalBytesExpectedToSend)
    );
    if (task && opts.signal) opts.signal.cancel = () => { opts.signal!.cancelled = true; task.cancelAsync().catch(() => {}); };
    const res = task
      ? await task.uploadAsync()
      : await webUpload(target, await webBlob(file.uri), onBytes, opts.signal);
    if (opts.signal?.cancelled || !res) throw new UploadError("cancelled", "Upload cancelled.", name);
    if (res.status < 200 || res.status >= 300) {
      let detail = "";
      try { detail = JSON.parse(res.body || "{}")?.message || ""; } catch { /* not JSON */ }
      throw new UploadError(
        "storage",
        res.status === 413 || /too large|file size/i.test(detail)
          ? `"${name}" is larger than our storage accepts for a single file (5 GB).`
          : `Storage refused "${name}" (${res.status}${detail ? `: ${detail}` : ""}). Please try again.`,
        name
      );
    }
    opts.onProgress?.(1);
    return target.publicUrl as string;
  } finally {
    if (local.temp) FileSystemLegacy.deleteAsync(local.uri, { idempotent: true }).catch(() => {});
  }
}

async function uploadBase64(file: LocalFile, kind: UploadKind, mimeType: string): Promise<string> {
  const name = fileNameOf(file);
  let data: string = file.base64 ? String(file.base64) : "";
  if (!data) {
    try {
      data = await readBase64(file.uri);
    } catch {
      throw new UploadError("read", `Couldn't read "${name}". Please pick it again.`, name);
    }
  }
  if (!data) throw new UploadError("read", `"${name}" is empty.`, name);
  const res = await axiosInstance.post(
    "/uploads",
    { data, kind, mimeType, fileName: name },
    { timeout: 180_000 }
  );
  const url = res.data?.url;
  if (!isRemoteUrl(url)) throw new UploadError("server", "Upload didn't return a link.", name);
  return url;
}

/** Uploads one file and returns everything a note / vault / post stores about it. */
export async function uploadAttachment(file: LocalFile, opts: UploadOptions = {}): Promise<UploadedFile> {
  if (!file?.uri) throw new UploadError("read", "No file selected.");
  const name = fileNameOf(file);
  const kind = kindOf(file);
  const mimeType = guessMime(file, kind);
  const base = { name, mimeType, kind, folder: file.folder || "" };

  if (isRemoteUrl(file.uri)) return { ...base, url: file.uri, size: Number(file.size) || 0 };

  const size = await sizeOf(file.uri, file.size);
  try {
    const url = await uploadDirect(file, kind, mimeType, size, opts);
    return { ...base, url, size };
  } catch (err: any) {
    const directErr = describe(err, name);
    // Real failures (offline, refused type, cancelled, too large) are final.
    const retryable = directErr.code === "server" || directErr.code === "storage";
    if (!retryable || (size && size > FALLBACK_MAX_BYTES)) throw directErr;
    try {
      const url = await uploadBase64(file, kind, mimeType);
      opts.onProgress?.(1);
      return { ...base, url, size };
    } catch (fallbackErr: any) {
      throw describe(fallbackErr, name);
    }
  }
}

/** Back-compat: upload one file, return just its URL. */
export async function uploadFile(file: LocalFile, _kind: UploadKind = "image", opts: UploadOptions = {}): Promise<string> {
  return (await uploadAttachment(file, opts)).url;
}

export interface BatchProgress {
  /** Files finished (uploaded or failed). */
  done: number;
  total: number;
  /** 0..1 across the whole batch, weighted by file size. */
  fraction: number;
  currentName: string;
}

export interface BatchResult {
  uploaded: UploadedFile[];
  failed: { file: LocalFile; error: UploadError }[];
}

/**
 * Uploads many files (a multi-select or a whole folder), two at a time.
 * One file failing does not stop the rest: the caller gets both lists and
 * can say exactly which files didn't make it and why.
 */
export async function uploadMany(
  files: LocalFile[],
  opts: { scope?: UploadScope; onProgress?: (p: BatchProgress) => void; signal?: UploadOptions["signal"] } = {}
): Promise<BatchResult> {
  const sizes = await Promise.all(files.map((f) => (isRemoteUrl(f.uri) ? 0 : sizeOf(f.uri, f.size))));
  const weights = sizes.map((s) => s || 1);
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  const fractions = new Array(files.length).fill(0);
  const results: (UploadedFile | null)[] = new Array(files.length).fill(null);
  const failed: BatchResult["failed"] = [];
  let done = 0;
  let next = 0;
  let currentName = "";

  const report = () =>
    opts.onProgress?.({
      done,
      total: files.length,
      fraction: fractions.reduce((sum, f, i) => sum + f * weights[i], 0) / totalWeight,
      currentName,
    });

  const worker = async () => {
    while (next < files.length) {
      const i = next++;
      if (opts.signal?.cancelled) {
        failed.push({ file: files[i], error: new UploadError("cancelled", "Upload cancelled.", fileNameOf(files[i])) });
        continue;
      }
      currentName = fileNameOf(files[i]);
      report();
      try {
        results[i] = await uploadAttachment(
          { ...files[i], size: sizes[i] || files[i].size },
          { scope: opts.scope, signal: opts.signal, onProgress: (f) => { fractions[i] = f; report(); } }
        );
      } catch (e: any) {
        failed.push({ file: files[i], error: describe(e, fileNameOf(files[i])) });
      }
      fractions[i] = 1;
      done++;
      report();
    }
  };
  await Promise.all([worker(), worker()]);
  return { uploaded: results.filter(Boolean) as UploadedFile[], failed };
}

/** One line a screen can show after a batch with failures. */
export function summarizeFailures(failed: BatchResult["failed"]): string {
  if (!failed.length) return "";
  if (failed.length === 1) return failed[0].error.message;
  const names = failed.slice(0, 3).map((f) => `"${fileNameOf(f.file)}"`).join(", ");
  const more = failed.length > 3 ? ` and ${failed.length - 3} more` : "";
  return `${failed.length} files couldn't be uploaded (${names}${more}). ${failed[0].error.message}`;
}

/**
 * Uploads several photos and returns their URLs in the order they were
 * picked. Throws on the first failure (callers save a post only if every
 * photo made it).
 */
export async function uploadImages(files: LocalFile[]): Promise<string[]> {
  const { uploaded, failed } = await uploadMany(files);
  if (failed.length) throw failed[0].error;
  return uploaded.map((u) => u.url);
}

/* ───────────────────────────── picking ───────────────────────────── */

/** Any files, any type, as many as wanted. */
export async function pickDocuments(type: string | string[] = "*/*"): Promise<LocalFile[]> {
  const res = await DocumentPicker.getDocumentAsync({ type, multiple: true, copyToCacheDirectory: true });
  if (res.canceled) return [];
  return res.assets.map((a) => ({ uri: a.uri, name: a.name, type: a.mimeType || undefined, size: a.size ?? null }));
}

const MAX_FOLDER_DEPTH = 8;

function walk(dir: Directory, prefix: string, depth: number, out: LocalFile[]) {
  if (depth > MAX_FOLDER_DEPTH) return;
  let entries: (Directory | FsFile)[] = [];
  try {
    entries = dir.list();
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry instanceof Directory) {
      walk(entry, `${prefix}/${entry.name}`, depth + 1, out);
    } else {
      const f = entry as FsFile;
      if (!f.name || f.name.startsWith(".")) continue; // .DS_Store and friends
      out.push({ uri: f.uri, name: f.name, type: f.type || undefined, size: f.size ?? null, folder: prefix });
    }
  }
}

/**
 * Lets the user choose a folder and returns every file inside it
 * (sub-folders included), each tagged with the folder it came from.
 *
 * Returns `null` when this device can't hand over a folder — the caller
 * then offers multi-select instead (in the system picker, open the folder
 * and use "Select all").
 */
export async function pickFolder(): Promise<{ folderName: string; files: LocalFile[] } | null> {
  let dir: Directory;
  try {
    dir = (await Directory.pickDirectoryAsync()) as unknown as Directory;
  } catch (e: any) {
    // Cancelled pickers reject too; only "unsupported" should fall back.
    if (/cancel/i.test(String(e?.message || e))) return { folderName: "", files: [] };
    return null;
  }
  if (!dir) return { folderName: "", files: [] };
  const folderName = dir.name || "Folder";
  const files: LocalFile[] = [];
  walk(dir, folderName, 0, files);
  return { folderName, files };
}

export const folderPickingLikelySupported = Platform.OS === "android" || Platform.OS === "ios";
