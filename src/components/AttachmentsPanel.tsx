import React, { useMemo, useRef, useState } from "react";
import { View, TouchableOpacity, Image, Linking, StyleSheet, ScrollView } from "react-native";
import * as ImagePicker from "expo-image-picker";
import {
  Image as ImageIcon,
  Mic,
  FileText,
  FolderOpen,
  Video,
  X,
  AlertCircle,
  PlayCircle,
  FileAudio,
  Folder,
} from "lucide-react-native";

import { AppText } from "@/src/ui/AppText";
import { appAlert } from "@/src/ui/Dialog";
import { useTheme } from "@/src/contexts/ThemeProvider";
import type { NoteDocument } from "@/src/redux/slices/notesSlice";
import {
  LocalFile,
  UploadScope,
  BatchProgress,
  formatBytes,
  pickDocuments,
  pickFolder,
  summarizeFailures,
  uploadMany,
} from "@/src/services/mediaUpload";

export interface Attachments {
  imageUrls: string[];
  audioUrls: string[];
  videoUrls: string[];
  documents: NoteDocument[];
}

export const EMPTY_ATTACHMENTS: Attachments = { imageUrls: [], audioUrls: [], videoUrls: [], documents: [] };

export const attachmentsOf = (src?: Partial<Attachments> | null): Attachments => ({
  imageUrls: [...(src?.imageUrls || [])],
  audioUrls: [...(src?.audioUrls || [])],
  videoUrls: [...(src?.videoUrls || [])],
  documents: [...(src?.documents || [])],
});

export const attachmentCount = (a?: Partial<Attachments> | null) =>
  (a?.imageUrls?.length || 0) + (a?.audioUrls?.length || 0) + (a?.videoUrls?.length || 0) + (a?.documents?.length || 0);

const nameFromUrl = (url: string) => {
  const raw = decodeURIComponent(url.split("?")[0].split("/").pop() || "file");
  // Stored names look like "<timestamp>_<id>_<original>": show the original.
  return raw.replace(/^\d{10,}_[0-9a-f]{6,}_/, "");
};

interface Props {
  value: Attachments;
  onChange?: (next: Attachments) => void;
  scope: UploadScope;
  readOnly?: boolean;
  /** True while files are uploading — the parent should hold off saving/closing. */
  onBusyChange?: (busy: boolean) => void;
  title?: string;
}

/**
 * Attach photos, videos, audio, documents or a whole folder to a note or a
 * Safety Net. There is no limit on how many files or how big they are;
 * uploads run in the background of the form with a progress bar, and any
 * file that fails is named along with the reason.
 */
export function AttachmentsPanel({ value, onChange, scope, readOnly, onBusyChange, title = "Attachments" }: Props) {
  const { colors } = useTheme();
  const [progress, setProgress] = useState<BatchProgress | null>(null);
  const [error, setError] = useState("");
  const signal = useRef<{ cancelled?: boolean; cancel?: () => void }>({});
  // The latest value, so a long upload doesn't overwrite files added meanwhile.
  const latest = useRef(value);
  latest.current = value;

  const busy = !!progress;
  const total = attachmentCount(value);

  const add = async (files: LocalFile[]) => {
    if (!files.length || !onChange) return;
    setError("");
    signal.current = {};
    setProgress({ done: 0, total: files.length, fraction: 0, currentName: "" });
    onBusyChange?.(true);
    try {
      const { uploaded, failed } = await uploadMany(files, {
        scope,
        signal: signal.current,
        onProgress: setProgress,
      });
      if (uploaded.length) {
        const next = attachmentsOf(latest.current);
        for (const f of uploaded) {
          // Files from a folder upload stay together under that folder.
          if (f.folder || f.kind === "document") {
            next.documents.push({ url: f.url, name: f.name, mimeType: f.mimeType, size: f.size, folder: f.folder });
          } else if (f.kind === "image") next.imageUrls.push(f.url);
          else if (f.kind === "audio") next.audioUrls.push(f.url);
          else next.videoUrls.push(f.url);
        }
        onChange(next);
      }
      const real = failed.filter((f) => f.error.code !== "cancelled");
      if (real.length) setError(summarizeFailures(real));
    } catch (e: any) {
      setError(e?.message || "Upload failed. Please try again.");
    } finally {
      setProgress(null);
      onBusyChange?.(false);
    }
  };

  const pickMedia = async (mediaTypes: ("images" | "videos")[]) => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes,
        allowsMultipleSelection: true,
        selectionLimit: 0, // no limit
        quality: 1,
      });
      if (res.canceled) return;
      await add(
        res.assets.map((a) => ({
          uri: a.uri,
          name: a.fileName || undefined,
          type: a.mimeType || (a.type === "video" ? "video/mp4" : undefined),
          size: a.fileSize ?? null,
        }))
      );
    } catch (e: any) {
      setError(e?.message || "Couldn't open your photo library.");
    }
  };

  const pickFiles = async (type: string) => {
    try {
      await add(await pickDocuments(type));
    } catch (e: any) {
      setError(e?.message || "Couldn't open the file picker.");
    }
  };

  const pickWholeFolder = async () => {
    try {
      const picked = await pickFolder();
      if (picked === null) {
        appAlert(
          "Choose the files in the folder",
          "This device can't hand over a whole folder at once. Open the folder in the next screen and select all the files you want — there's no limit.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Choose files", onPress: () => pickFiles("*/*") },
          ]
        );
        return;
      }
      if (!picked.files.length) {
        if (picked.folderName) setError(`"${picked.folderName}" has no files to upload.`);
        return;
      }
      await add(picked.files);
    } catch (e: any) {
      setError(e?.message || "Couldn't read that folder.");
    }
  };

  const remove = (kind: keyof Attachments, index: number) => {
    if (!onChange) return;
    const next = attachmentsOf(value);
    (next[kind] as any[]).splice(index, 1);
    onChange(next);
  };

  const open = (url: string) =>
    Linking.openURL(url).catch(() => appAlert("Couldn't open file", "No app on this device can open this file."));

  const folders = useMemo(() => {
    const groups = new Map<string, { doc: NoteDocument; index: number }[]>();
    value.documents.forEach((doc, index) => {
      const key = doc.folder || "";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push({ doc, index });
    });
    return Array.from(groups.entries());
  }, [value.documents]);

  if (readOnly && total === 0) return null;

  const actions: { label: string; Icon: any; color: string; onPress: () => void }[] = [
    { label: "Photos", Icon: ImageIcon, color: colors.success, onPress: () => pickMedia(["images"]) },
    { label: "Videos", Icon: Video, color: colors.danger, onPress: () => pickMedia(["videos"]) },
    { label: "Audio", Icon: Mic, color: "#8B5CF6", onPress: () => pickFiles("audio/*") },
    { label: "Documents", Icon: FileText, color: colors.primary, onPress: () => pickFiles("*/*") },
    { label: "Folder", Icon: FolderOpen, color: "#D97706", onPress: pickWholeFolder },
  ];

  const row = (key: string, Icon: any, color: string, name: string, meta: string, url: string, onRemove?: () => void) => (
    <TouchableOpacity
      key={key}
      style={[s.fileRow, { borderColor: colors.border, backgroundColor: colors.card }]}
      onPress={() => open(url)}
      activeOpacity={0.75}
    >
      <Icon size={18} color={color} />
      <View style={{ flex: 1 }}>
        <AppText numberOfLines={1} style={{ color: colors.text, fontSize: 13 }}>
          {name}
        </AppText>
        {!!meta && <AppText style={{ color: colors.textMuted, fontSize: 11 }}>{meta}</AppText>}
      </View>
      {!readOnly && onRemove && (
        <TouchableOpacity onPress={onRemove} hitSlop={10} disabled={busy}>
          <X size={16} color={colors.textMuted} />
        </TouchableOpacity>
      )}
    </TouchableOpacity>
  );

  return (
    <View style={s.wrap}>
      <AppText type="bold" style={{ color: colors.textMuted, fontSize: 12, letterSpacing: 0.6 }}>
        {title.toUpperCase()}
        {total > 0 ? ` · ${total}` : ""}
      </AppText>

      {!readOnly && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.actions}>
          {actions.map(({ label, Icon, color, onPress }) => (
            <TouchableOpacity
              key={label}
              style={[s.actionBtn, { borderColor: colors.border, backgroundColor: colors.card, opacity: busy ? 0.5 : 1 }]}
              onPress={onPress}
              disabled={busy}
            >
              <Icon size={16} color={color} />
              <AppText style={{ color: colors.text, fontSize: 12 }}>{label}</AppText>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {progress && (
        <View style={[s.progressBox, { borderColor: colors.border, backgroundColor: colors.card }]}>
          <View style={s.progressTop}>
            <AppText style={{ color: colors.text, fontSize: 12, flex: 1 }} numberOfLines={1}>
              Uploading {Math.min(progress.done + 1, progress.total)} of {progress.total}
              {progress.currentName ? ` · ${progress.currentName}` : ""}
            </AppText>
            <AppText type="bold" style={{ color: colors.text, fontSize: 12 }}>
              {Math.round(progress.fraction * 100)}%
            </AppText>
            <TouchableOpacity
              hitSlop={10}
              onPress={() => {
                signal.current.cancelled = true;
                signal.current.cancel?.();
              }}
            >
              <AppText style={{ color: colors.danger, fontSize: 12 }}>Cancel</AppText>
            </TouchableOpacity>
          </View>
          <View style={[s.track, { backgroundColor: colors.border }]}>
            <View
              style={[s.fill, { backgroundColor: colors.primary, width: `${Math.max(2, Math.round(progress.fraction * 100))}%` }]}
            />
          </View>
        </View>
      )}

      {!!error && (
        <TouchableOpacity style={[s.errorBox, { borderColor: colors.danger }]} onPress={() => setError("")}>
          <AlertCircle size={16} color={colors.danger} />
          <AppText style={{ color: colors.danger, fontSize: 12, flex: 1 }}>{error}</AppText>
          <X size={14} color={colors.danger} />
        </TouchableOpacity>
      )}

      {value.imageUrls.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {value.imageUrls.map((url, i) => (
            <TouchableOpacity key={`${url}-${i}`} onPress={() => open(url)} activeOpacity={0.8}>
              <Image source={{ uri: url }} style={[s.thumb, { backgroundColor: colors.border }]} />
              {!readOnly && (
                <TouchableOpacity style={s.thumbRemove} onPress={() => remove("imageUrls", i)} hitSlop={8} disabled={busy}>
                  <X size={12} color="#FFF" />
                </TouchableOpacity>
              )}
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {value.videoUrls.map((url, i) =>
        row(`v-${i}`, PlayCircle, colors.danger, nameFromUrl(url), "Video", url, () => remove("videoUrls", i))
      )}
      {value.audioUrls.map((url, i) =>
        row(`a-${i}`, FileAudio, "#8B5CF6", nameFromUrl(url), "Audio", url, () => remove("audioUrls", i))
      )}
      {folders.map(([folder, items]) => (
        <View key={folder || "_files"} style={{ gap: 6 }}>
          {!!folder && (
            <View style={s.folderHead}>
              <Folder size={14} color="#D97706" />
              <AppText type="bold" style={{ color: colors.text, fontSize: 12 }} numberOfLines={1}>
                {folder} · {items.length}
              </AppText>
            </View>
          )}
          {items.map(({ doc, index }) =>
            row(`d-${index}`, FileText, colors.primary, doc.name || nameFromUrl(doc.url), formatBytes(doc.size), doc.url, () =>
              remove("documents", index)
            )
          )}
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 10, marginTop: 18 },
  actions: { gap: 8, paddingVertical: 2 },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  progressBox: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 8 },
  progressTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  track: { height: 5, borderRadius: 3, overflow: "hidden" },
  fill: { height: 5, borderRadius: 3 },
  errorBox: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 10, padding: 10 },
  thumb: { width: 84, height: 84, borderRadius: 10 },
  thumbRemove: {
    position: "absolute",
    top: 4,
    right: 4,
    backgroundColor: "rgba(0,0,0,0.6)",
    borderRadius: 9,
    padding: 3,
  },
  fileRow: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 10, padding: 10 },
  folderHead: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
});
