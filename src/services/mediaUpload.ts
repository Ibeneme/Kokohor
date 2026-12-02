import * as FileSystemLegacy from "expo-file-system/legacy";
import axiosInstance from "@/src/redux/services/axiosInstance";

/**
 * Uploads one local file (photo / voice note) to the server, which stores it
 * in Backblaze and returns its public URL.
 *
 * Why not send the files inside the post request (multipart)? From the app
 * that request often arrived without its files, so posts were saved with no
 * images. Reading the file as base64 and sending JSON is the same path the
 * 1-1 chat already uses successfully for photos.
 */
export interface LocalFile {
  uri: string;
  name?: string;
  type?: string;
}

export type UploadKind = "image" | "audio" | "video";

const UPLOAD_TIMEOUT_MS = 120_000;

const EXT_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  gif: "image/gif",
  m4a: "audio/mp4",
  aac: "audio/aac",
  mp3: "audio/mpeg",
  mp4: "video/mp4",
};

function guessMime(file: LocalFile, kind: UploadKind): string {
  if (file.type && file.type.includes("/")) return file.type;
  const name = (file.name || file.uri.split("?")[0].split("/").pop() || "").toLowerCase();
  const ext = name.includes(".") ? name.split(".").pop()! : "";
  return EXT_MIME[ext] || (kind === "image" ? "image/jpeg" : kind === "audio" ? "audio/mp4" : "video/mp4");
}

/** Already-uploaded (http/https) URLs are passed through untouched. */
export const isRemoteUrl = (uri?: string) => !!uri && /^https?:\/\//i.test(uri);

export async function uploadFile(file: LocalFile, kind: UploadKind = "image"): Promise<string> {
  if (!file?.uri) throw new Error("No file selected.");
  if (isRemoteUrl(file.uri)) return file.uri;

  let data: string;
  try {
    data = await FileSystemLegacy.readAsStringAsync(file.uri, {
      encoding: FileSystemLegacy.EncodingType.Base64,
    });
  } catch (e: any) {
    throw new Error("Couldn't read the selected file. Please pick it again.");
  }
  if (!data) throw new Error("The selected file is empty.");

  try {
    const res = await axiosInstance.post(
      "/uploads",
      {
        data,
        kind,
        mimeType: guessMime(file, kind),
        fileName: file.name || undefined,
      },
      { timeout: UPLOAD_TIMEOUT_MS }
    );
    const url = res.data?.url;
    if (!isRemoteUrl(url)) throw new Error("Upload didn't return a link.");
    return url;
  } catch (e: any) {
    throw new Error(e?.message || e?.data?.message || "Upload failed. Please try again.");
  }
}

/**
 * Uploads several photos, two at a time (keeps memory low on older phones),
 * and returns their URLs in the order they were picked.
 */
export async function uploadImages(files: LocalFile[]): Promise<string[]> {
  const urls: string[] = new Array(files.length);
  let next = 0;
  const worker = async () => {
    while (next < files.length) {
      const i = next++;
      urls[i] = await uploadFile(files[i], "image");
    }
  };
  await Promise.all([worker(), worker()]);
  return urls;
}
