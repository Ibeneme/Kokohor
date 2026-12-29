import React, { useMemo, useRef, useState } from "react";
import { View, TouchableOpacity, Image, Linking, ScrollView } from "react-native";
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
      className="flex-row items-center gap-2.5 border rounded-[10px] p-2.5 border-border bg-card"
      onPress={() => open(url)}
      activeOpacity={0.75}
    >
      <Icon size={18} color={color} />
      <View className="flex-1">
        <AppText numberOfLines={1} className="text-text text-[13px]">
          {name}
        </AppText>
        {!!meta && <AppText className="text-text-muted text-[11px]">{meta}</AppText>}
      </View>
      {!readOnly && onRemove && (
        <TouchableOpacity onPress={onRemove} hitSlop={10} disabled={busy}>
          <X size={16} color={colors.textMuted} />
        </TouchableOpacity>
      )}
    </TouchableOpacity>
  );

  return (
    <View className="gap-2.5 mt-4.5">
      <AppText type="bold" className="text-text-muted text-[12px] tracking-[0.6px]">
        {title.toUpperCase()}
        {total > 0 ? ` · ${total}` : ""}
      </AppText>

      {!readOnly && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 py-0.5">
          {actions.map(({ label, Icon, color, onPress }) => (
            <TouchableOpacity
              key={label}
              className={`flex-row items-center gap-1.5 px-3 py-[9px] rounded-[10px] border border-border bg-card ${busy ? "opacity-50" : "opacity-100"}`}
              onPress={onPress}
              disabled={busy}
            >
              <Icon size={16} color={color} />
              <AppText className="text-text text-[12px]">{label}</AppText>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {progress && (
        <View className="border rounded-[10px] p-2.5 gap-2 border-border bg-card">
          <View className="flex-row items-center gap-2.5">
            <AppText className="text-text text-[12px] flex-1" numberOfLines={1}>
              Uploading {Math.min(progress.done + 1, progress.total)} of {progress.total}
              {progress.currentName ? ` · ${progress.currentName}` : ""}
            </AppText>
            <AppText type="bold" className="text-text text-[12px]">
              {Math.round(progress.fraction * 100)}%
            </AppText>
            <TouchableOpacity
              hitSlop={10}
              onPress={() => {
                signal.current.cancelled = true;
                signal.current.cancel?.();
              }}
            >
              <AppText className="text-danger text-[12px]">Cancel</AppText>
            </TouchableOpacity>
          </View>
          <View className="h-[5px] rounded-[3px] overflow-hidden bg-border">
            <View
              className="h-[5px] rounded-[3px] bg-primary"
              style={{ width: `${Math.max(2, Math.round(progress.fraction * 100))}%` }}
            />
          </View>
        </View>
      )}

      {!!error && (
        <TouchableOpacity className="flex-row items-center gap-2 border rounded-[10px] p-2.5 border-danger" onPress={() => setError("")}>
          <AlertCircle size={16} color={colors.danger} />
          <AppText className="text-danger text-[12px] flex-1">{error}</AppText>
          <X size={14} color={colors.danger} />
        </TouchableOpacity>
      )}

      {value.imageUrls.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
          {value.imageUrls.map((url, i) => (
            <TouchableOpacity key={`${url}-${i}`} onPress={() => open(url)} activeOpacity={0.8}>
              <Image source={{ uri: url }} className="w-21 h-21 rounded-[10px] bg-border" />
              {!readOnly && (
                <TouchableOpacity className="absolute top-1 right-1 bg-[rgba(0,0,0,0.6)] rounded-[9px] p-[3px]" onPress={() => remove("imageUrls", i)} hitSlop={8} disabled={busy}>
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
        <View key={folder || "_files"} className="gap-1.5">
          {!!folder && (
            <View className="flex-row items-center gap-1.5 mt-1">
              <Folder size={14} color="#D97706" />
              <AppText type="bold" className="text-text text-[12px]" numberOfLines={1}>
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
