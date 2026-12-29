import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  Image,
  StyleSheet,
  Modal,
  Pressable,
  ActivityIndicator,
  TextInput as RNTextInput,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Video, ResizeMode, AVPlaybackStatus } from "expo-av";
import { useRouter } from "expo-router";
import { Plus, X, Send, Trash2, Eye, EyeOff, Forward, MessageCircle } from "lucide-react-native";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { appAlert, appConfirm } from "@/src/ui/Dialog";
import { LinearGradient } from "expo-linear-gradient";
import { Avatar } from "@/src/components/Avatar";
import { VerifiedBadge } from "@/src/components/VerifiedBadge";
import {
  fetchStatuses,
  createStatus,
  markStatusViewed,
  setMyViewHidden,
  fetchStatusViewers,
  forwardStatus,
  deleteStatus,
  StatusGroup,
  StatusItem,
  StatusAudience,
  StatusAudienceMode,
  StatusViewer as StatusViewerEntry,
} from "@/src/redux/slices/statusSlice";

const STORY_MS = 5000; // auto-advance per status (images/text)

function authorId(a: StatusItem["author"]): string {
  return typeof a === "string" ? a : a._id;
}
function authorName(a: StatusItem["author"]): string {
  if (typeof a === "string") return "Someone";
  return [a.firstName, a.lastName].filter(Boolean).join(" ") || "Someone";
}
function authorPhoto(a: StatusItem["author"]): string | undefined {
  return typeof a === "string" ? undefined : a.profilePicture;
}

/** The Inbox status bar: "My Status" + everyone else's active stories. `tiles` draws tall cards (desktop Home). */
export function StoryStatusBar({ currentUserId, tiles }: { currentUserId?: string; tiles?: boolean }) {
  const dispatch = useDispatch<AppDispatch>();
  const { colors } = useTheme();
  const { groups } = useSelector((s: RootState) => s.status);
  const me = useSelector((s: RootState) => s.user.user) as any;
  const [viewedIds, setViewedIds] = useState<Set<string>>(new Set());
  const [composerVisible, setComposerVisible] = useState(false);
  const [viewerGroup, setViewerGroup] = useState<StatusGroup | null>(null);

  useEffect(() => {
    dispatch(fetchStatuses());
  }, [dispatch]);

  const myGroup = groups.find((g) => authorId(g.author) === currentUserId);
  const otherGroups = groups.filter((g) => authorId(g.author) !== currentUserId);

  const hasUnseen = (g: StatusGroup) => g.statuses.some((s) => !viewedIds.has(s._id));

  const tile = (g: StatusGroup, label: string) => {
    const last = g.statuses[g.statuses.length - 1];
    return (
      <TouchableOpacity
        key={authorId(g.author)}
        className="w-37 h-49 rounded-[14px] overflow-hidden"
        style={{ backgroundColor: last?.backgroundColor || colors.textSecondary }}
        onPress={() => setViewerGroup(g)}
        accessibilityLabel={`${label}, story`}
      >
        {last?.mediaType === "image" && !!last.mediaUrl && (
          <Image source={{ uri: last.mediaUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        )}
        {last?.mediaType === "text" && (
          <AppText numberOfLines={4} className="text-[14px] text-center px-2.5 pt-15.5" style={{ color: last.textColor || "#0F0F0F" }}>
            {last.caption}
          </AppText>
        )}
        <LinearGradient colors={["transparent", "rgba(0,0,0,0.65)"]} style={styles.tileShade} />
        <View className={`absolute top-3 left-3 border-2 rounded-[11px] bg-white ${hasUnseen(g) ? "border-primary" : "border-white"}`}>
          <Avatar profilePicture={authorPhoto(g.author)} size={30} />
        </View>
        <AppText type="bold" numberOfLines={1} className="absolute left-2.5 right-2.5 bottom-3.5 text-[13px] text-center text-white">
          {label}
        </AppText>
      </TouchableOpacity>
    );
  };

  const list = tiles ? (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-3">
      <TouchableOpacity
        className="w-37 h-49 rounded-[14px] overflow-hidden bg-primary-soft"
        onPress={() => setComposerVisible(true)}
        accessibilityLabel="Add story"
      >
        {!!me?.profilePicture && (
          <Image source={{ uri: me.profilePicture }} style={[StyleSheet.absoluteFill, { opacity: 0.35 }]} resizeMode="cover" />
        )}
        <View className="absolute bottom-11.5 self-center w-9.5 h-9.5 rounded-[12px] border-3 items-center justify-center bg-primary border-surface">
          <Plus size={18} color={colors.primaryText} />
        </View>
        <AppText type="bold" className="absolute left-2.5 right-2.5 bottom-3.5 text-[13px] text-center text-text">
          Add Story
        </AppText>
      </TouchableOpacity>
      {myGroup && tile(myGroup, "Your story")}
      {otherGroups.map((g) => tile(g, authorName(g.author)))}
    </ScrollView>
  ) : null;

  return (
    <View className={`${tiles ? "" : "py-2.5 border-b-border"}`} style={[!(tiles) && styles.wrap]}>
      {list ?? (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="px-3 gap-3.5">
        {/* My Status */}
        <TouchableOpacity
          className="items-center w-17"
          onPress={() => (myGroup ? setViewerGroup(myGroup) : setComposerVisible(true))}
          onLongPress={() => setComposerVisible(true)}
        >
          <View
            className={`w-14.5 h-14.5 rounded-[29px] border-[2.5px] items-center justify-center ${(myGroup && hasUnseen(myGroup)) ? "border-primary" : "border-border"}`}
          >
            <Image
              source={
                authorPhoto(myGroup?.author || "") ? { uri: authorPhoto(myGroup?.author || "") } : undefined
              }
              className="w-13 h-13 rounded-[26px] bg-surface-alt"
            />
            <TouchableOpacity
              className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-[10px] items-center justify-center border-2 bg-primary border-background"
              onPress={() => setComposerVisible(true)}
            >
              <Plus size={12} color={colors.primaryText} />
            </TouchableOpacity>
          </View>
          <AppText numberOfLines={1} className="text-[11px] mt-1 text-center text-text">
            My Status
          </AppText>
        </TouchableOpacity>

        {otherGroups.map((g) => {
          const unseen = hasUnseen(g);
          return (
            <TouchableOpacity key={authorId(g.author)} className="items-center w-17" onPress={() => setViewerGroup(g)}>
              <View className={`w-14.5 h-14.5 rounded-[29px] border-[2.5px] items-center justify-center ${unseen ? "border-primary" : "border-border"}`}>
                <Image
                  source={authorPhoto(g.author) ? { uri: authorPhoto(g.author) } : undefined}
                  className="w-13 h-13 rounded-[26px] bg-surface-alt"
                />
                {unseen && (
                  <View className="absolute -bottom-1 px-1.5 py-px rounded-[8px] border-[1.5px] bg-danger border-background">
                    <AppText className="text-white text-[9px] font-bold">New</AppText>
                  </View>
                )}
              </View>
              <AppText numberOfLines={1} className="text-[11px] mt-1 text-center text-text">
                {authorName(g.author).split(" ")[0]}
              </AppText>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      )}

      <StatusComposer visible={composerVisible} onClose={() => setComposerVisible(false)} />
      {viewerGroup && (
        <StatusViewer
          group={viewerGroup}
          currentUserId={currentUserId}
          onViewed={(id) => setViewedIds((prev) => new Set(prev).add(id))}
          onClose={() => setViewerGroup(null)}
        />
      )}
    </View>
  );
}

/** Full-screen story viewer: tap right/left to advance/rewind, auto-advances. */
function StatusViewer({
  group,
  currentUserId,
  onViewed,
  onClose,
}: {
  group: StatusGroup;
  currentUserId?: string;
  onViewed: (id: string) => void;
  onClose: () => void;
}) {
  const dispatch = useDispatch<AppDispatch>();
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [hideMyView, setHideMyView] = useState(false);
  const [viewersVisible, setViewersVisible] = useState(false);
  const [forwardVisible, setForwardVisible] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const current = group.statuses[index];
  const isMine = authorId(group.author) === currentUserId;

  const advance = useCallback(
    (dir: 1 | -1) => {
      setIndex((i) => {
        const next = i + dir;
        if (next < 0) return 0;
        if (next >= group.statuses.length) {
          onClose();
          return i;
        }
        return next;
      });
    },
    [group.statuses.length, onClose]
  );

  useEffect(() => {
    if (!current) return;
    if (!isMine) dispatch(markStatusViewed({ id: current._id, hidden: hideMyView }));
    onViewed(current._id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?._id]);

  useEffect(() => {
    if (!current) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    if (current.mediaType !== "video" && !viewersVisible && !forwardVisible) {
      timerRef.current = setTimeout(() => advance(1), STORY_MS);
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?._id, viewersVisible, forwardVisible]);

  const openMessage = () => {
    const other = typeof group.author === "string" ? null : group.author;
    if (!other?._id || !currentUserId) return;
    onClose();
    router.push({
      pathname: "/(routers)/messages/chat",
      params: {
        uuid: [String(currentUserId), String(other._id)].sort().join("_"),
        senderId: currentUserId,
        receiverId: other._id,
        receiverName: authorName(group.author),
        receiverProfilePicture: other.profilePicture || "",
      },
    });
  };

  const toggleHideMyView = async () => {
    const next = !hideMyView;
    setHideMyView(next);
    await dispatch(setMyViewHidden({ id: current._id, hidden: next }));
    appAlert(
      next ? "Your view is hidden" : "Your view is visible",
      next
        ? "You won't appear in the viewer list for this status."
        : "You'll appear in the viewer list for this status again."
    );
  };

  const handleDelete = async () => {
    const ok = await appConfirm("Delete this status?", "This can't be undone.", {
      confirmText: "Delete",
      destructive: true,
    });
    if (!ok) return;
    await dispatch(deleteStatus(current._id));
    if (group.statuses.length <= 1) onClose();
    else advance(1);
  };

  if (!current) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 bg-black">
        <View className="flex-row gap-1 px-2.5 pt-12.5">
          {group.statuses.map((s, i) => (
            <View key={s._id} className="flex-1 h-[2.5px] bg-[rgba(255,255,255,0.3)] rounded-[2px] overflow-hidden">
              <View
                className="h-full bg-white"
                style={{ width: i < index ? "100%" : i === index ? "100%" : "0%" }}
              />
            </View>
          ))}
        </View>

        <View className="flex-row items-center px-3.5 pt-2.5">
          <TouchableOpacity
            className="flex-row items-center flex-1"
            onPress={isMine ? undefined : openMessage}
            disabled={isMine}
            activeOpacity={0.7}
          >
            <Image
              source={authorPhoto(group.author) ? { uri: authorPhoto(group.author) } : undefined}
              className="w-8 h-8 rounded-[16px] mr-2 bg-surface-alt"
            />
            <AppText type="bold" className="text-white text-[14px]">
              {authorName(group.author)}
            </AppText>
            <VerifiedBadge user={typeof group.author === "string" ? null : (group.author as any)} size={14} color="#1D9BF0" />
          </TouchableOpacity>
          {!isMine && (
            <TouchableOpacity onPress={openMessage} hitSlop={10} className="mr-4">
              <MessageCircle size={20} color="#FFF" />
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={() => setForwardVisible(true)} hitSlop={10} className="mr-4">
            <Forward size={20} color="#FFF" />
          </TouchableOpacity>
          {!isMine && (
            <TouchableOpacity onPress={toggleHideMyView} hitSlop={10} className="mr-4">
              {hideMyView ? <EyeOff size={20} color="#FFF" /> : <Eye size={20} color="#FFF" />}
            </TouchableOpacity>
          )}
          {isMine && (
            <TouchableOpacity onPress={handleDelete} hitSlop={10} className="mr-4">
              <Trash2 size={20} color="#FFF" />
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={onClose} hitSlop={10}>
            <X size={24} color="#FFF" />
          </TouchableOpacity>
        </View>

        {isMine && (
          <TouchableOpacity className="flex-row items-center gap-1.5 px-3.5 pt-2.5" onPress={() => setViewersVisible(true)}>
            <Eye size={14} color="#FFF" />
            <AppText className="text-white text-[12px]">
              Viewed by {current.viewers?.length || 0}
            </AppText>
          </TouchableOpacity>
        )}

        <View className="flex-1 items-center justify-center">
          {current.mediaType === "text" ? (
            <View className="w-[92%] min-h-65 rounded-[16px] items-center justify-center p-6" style={{ backgroundColor: current.backgroundColor || "#FFC107" }}>
              <AppText className="text-[22px] text-center font-semibold" style={{ color: current.textColor || "#0F0F0F" }}>
                {current.caption}
              </AppText>
            </View>
          ) : current.mediaType === "video" ? (
            <Video
              source={{ uri: current.mediaUrl || "" }}
              style={styles.media}
              resizeMode={ResizeMode.CONTAIN}
              shouldPlay
              isLooping={false}
              onPlaybackStatusUpdate={(status: AVPlaybackStatus) => {
                if (status.isLoaded && status.didJustFinish) advance(1);
              }}
            />
          ) : (
            <Image source={{ uri: current.mediaUrl }} className="w-full h-full" resizeMode="contain" />
          )}
        </View>

        {!!current.caption && current.mediaType !== "text" && (
          <AppText className="text-white text-center px-5 pb-7.5">{current.caption}</AppText>
        )}

        <View style={styles.tapZones}>
          <Pressable className="flex-1" onPress={() => advance(-1)} />
          <Pressable className="flex-1" onPress={() => advance(1)} />
        </View>
      </View>

      {viewersVisible && (
        <StatusViewersList statusId={current._id} onClose={() => setViewersVisible(false)} />
      )}
      {forwardVisible && (
        <StatusForwardSheet statusId={current._id} onClose={() => setForwardVisible(false)} />
      )}
    </Modal>
  );
}

/** Author-only "Viewed by" list — hidden viewers are excluded server-side. */
function StatusViewersList({ statusId, onClose }: { statusId: string; onClose: () => void }) {
  const dispatch = useDispatch<AppDispatch>();
  const { colors } = useTheme();
  const entry = useSelector((s: RootState) => s.status.viewersByStatusId[statusId]);

  useEffect(() => {
    dispatch(fetchStatusViewers(statusId));
  }, [dispatch, statusId]);

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 bg-[rgba(0,0,0,0.5)] justify-end">
        <View className="max-h-[88%] rounded-tl-[24px] rounded-tr-[24px] border p-4.5 bg-surface border-border">
          <View className="flex-row justify-between items-center mb-3.5">
            <AppText type="bold" className="text-[17px] text-text">
              Viewed by {entry?.totalViews ?? entry?.viewers.length ?? 0}
            </AppText>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <X size={20} color={colors.text} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerClassName="pb-5">
            {(entry?.viewers || []).length === 0 ? (
              <AppText className="text-text-muted py-5 text-center">
                No views yet.
              </AppText>
            ) : (
              (entry?.viewers || []).map((v: StatusViewerEntry, i: number) => {
                const user = typeof v.userId === "string" ? null : v.userId;
                return (
                  <View key={i} className="flex-row items-center py-2.5 gap-2.5">
                    <Image
                      source={user?.profilePicture ? { uri: user.profilePicture } : undefined}
                      className="w-9.5 h-9.5 rounded-[19px] bg-surface-alt"
                    />
                    <AppText className="text-text flex-1">
                      {user ? `${user.firstName || ""} ${user.lastName || ""}`.trim() : "Someone"}
                    </AppText>
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** Pick contacts to forward this status to, WhatsApp-style. */
function StatusForwardSheet({ statusId, onClose }: { statusId: string; onClose: () => void }) {
  const dispatch = useDispatch<AppDispatch>();
  const { colors } = useTheme();
  const families = useSelector((s: RootState) => s.family.families);
  const [picked, setPicked] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  const allMembers = useMemo(() => {
    const seen = new Map<string, { _id: string; name: string; profilePicture?: string }>();
    families.forEach((f) =>
      (f.members || []).forEach((m: any) => {
        if (!seen.has(m._id)) {
          seen.set(m._id, { _id: m._id, name: `${m.firstName} ${m.lastName}`, profilePicture: m.profilePicture });
        }
      })
    );
    return Array.from(seen.values());
  }, [families]);

  const toggle = (id: string) => {
    setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const send = async () => {
    if (!picked.length) return;
    setSending(true);
    try {
      const result = await dispatch(forwardStatus({ id: statusId, toUserIds: picked }));
      if (forwardStatus.rejected.match(result)) {
        appAlert("Couldn't forward", (result.payload as string) || "Please try again.");
        return;
      }
      onClose();
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 bg-[rgba(0,0,0,0.5)] justify-end">
        <View className="max-h-[88%] rounded-tl-[24px] rounded-tr-[24px] border p-4.5 bg-surface border-border">
          <View className="flex-row justify-between items-center mb-3.5">
            <AppText type="bold" className="text-[17px] text-text">
              Forward to...
            </AppText>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <X size={20} color={colors.text} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerClassName="pb-5">
            {allMembers.map((m) => {
              const active = picked.includes(m._id);
              return (
                <TouchableOpacity key={m._id} className="flex-row items-center py-2.5 gap-2.5" onPress={() => toggle(m._id)}>
                  <Image
                    source={m.profilePicture ? { uri: m.profilePicture } : undefined}
                    className="w-9.5 h-9.5 rounded-[19px] bg-surface-alt"
                  />
                  <AppText className="text-text flex-1">{m.name}</AppText>
                  <View
                    className={`w-5 h-5 rounded-[10px] border-[1.5px] border-border ${active ? "bg-primary" : "bg-transparent"}`}
                  />
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <TouchableOpacity
            className={`flex-row items-center justify-center rounded-[14px] py-3.5 mt-2.5 bg-primary ${(sending || !picked.length) ? "opacity-60" : "opacity-100"}`}
            onPress={send}
            disabled={sending || !picked.length}
          >
            {sending ? (
              <ActivityIndicator color={colors.primaryText} />
            ) : (
              <AppText type="bold" className="text-primary-text">
                Send{picked.length ? ` (${picked.length})` : ""}
              </AppText>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

/** Create a status: photo, video, or text, with audience controls. */
function StatusComposer({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const dispatch = useDispatch<AppDispatch>();
  const { colors } = useTheme();
  const families = useSelector((s: RootState) => s.family.families);
  const { posting } = useSelector((s: RootState) => s.status);

  const [mediaType, setMediaType] = useState<"image" | "video" | "text">("text");
  const [media, setMedia] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [caption, setCaption] = useState("");
  const [bgColor, setBgColor] = useState("#FFC107");
  const [mode, setMode] = useState<StatusAudienceMode>("everyone");
  const [allFamilies, setAllFamilies] = useState(true);
  const [familyIds, setFamilyIds] = useState<string[]>([]);
  const [userIds, setUserIds] = useState<string[]>([]);
  const [excludeFamilyIds, setExcludeFamilyIds] = useState<string[]>([]);
  const [excludeUserIds, setExcludeUserIds] = useState<string[]>([]);

  const allMembers = useMemo(() => {
    const seen = new Map<string, { _id: string; name: string }>();
    families.forEach((f) =>
      (f.members || []).forEach((m) => {
        if (!seen.has(m._id)) seen.set(m._id, { _id: m._id, name: `${m.firstName} ${m.lastName}` });
      })
    );
    return Array.from(seen.values());
  }, [families]);

  const reset = () => {
    setMediaType("text");
    setMedia(null);
    setCaption("");
    setBgColor("#FFC107");
    setMode("everyone");
    setAllFamilies(true);
    setFamilyIds([]);
    setUserIds([]);
    setExcludeFamilyIds([]);
    setExcludeUserIds([]);
  };

  const pickMedia = async (type: "image" | "video") => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: type === "image" ? ["images"] : ["videos"],
      quality: 0.7,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const a = result.assets[0];
    const mime = a.mimeType || (type === "image" ? "image/jpeg" : "video/mp4");
    setMedia({ uri: a.uri, name: a.fileName || `status.${type === "image" ? "jpg" : "mp4"}`, type: mime });
    setMediaType(type);
  };

  const toggleIn = (list: string[], setList: (v: string[]) => void, id: string) => {
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const submit = async () => {
    if (mediaType === "text" && !caption.trim()) {
      return appAlert("Required", "Write something for your status.");
    }
    if (mediaType !== "text" && !media) {
      return appAlert("Required", "Pick a photo or video.");
    }
    if (mode === "people" && userIds.length === 0) {
      return appAlert("Required", "Pick at least one person.");
    }

    const audience: StatusAudience = {
      mode,
      allFamilies: mode === "families" ? allFamilies : true,
      familyIds: mode === "families" && !allFamilies ? familyIds : [],
      userIds: mode === "people" ? userIds : [],
      excludeFamilyIds: mode === "exclude" ? excludeFamilyIds : [],
      excludeUserIds: mode === "exclude" ? excludeUserIds : [],
    };

    const result = await dispatch(
      createStatus({
        mediaType,
        media: media || undefined,
        caption: caption.trim(),
        backgroundColor: bgColor,
        audience,
      })
    );
    if (createStatus.rejected.match(result)) {
      appAlert("Couldn't post status", (result.payload as string) || "Please try again.");
      return;
    }
    reset();
    onClose();
  };

  const Chip = ({
    active,
    label,
    onPress,
  }: {
    active: boolean;
    label: string;
    onPress: () => void;
  }) => (
    <TouchableOpacity
      onPress={onPress}
      className={`px-3 py-2 rounded-[18px] border ${active ? "bg-primary border-primary" : "bg-input-background border-border"}`}
    >
      <AppText className={`text-[13px] ${active ? "text-primary-text" : "text-text"}`}>{label}</AppText>
    </TouchableOpacity>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 0}
      >
      <View className="flex-1 bg-[rgba(0,0,0,0.5)] justify-end">
        <View className="max-h-[88%] rounded-tl-[24px] rounded-tr-[24px] border p-4.5 bg-surface border-border">
          <View className="flex-row justify-between items-center mb-3.5">
            <AppText type="bold" className="text-[17px] text-text">
              New Status
            </AppText>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <X size={20} color={colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerClassName="pb-5"
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive">
            <View className="flex-row flex-wrap gap-2">
              <Chip active={mediaType === "text"} label="Text" onPress={() => { setMediaType("text"); setMedia(null); }} />
              <Chip active={mediaType === "image"} label="Photo" onPress={() => pickMedia("image")} />
              <Chip active={mediaType === "video"} label="Video" onPress={() => pickMedia("video")} />
            </View>

            {mediaType === "text" ? (
              <View className="min-h-45 rounded-[14px] mt-3 p-4 justify-center" style={{ backgroundColor: bgColor }}>
                <RNTextInput
                  value={caption}
                  onChangeText={setCaption}
                  placeholder="What's on your mind?"
                  placeholderTextColor="rgba(15,15,15,0.5)"
                  multiline
                  className="text-[20px] font-semibold text-[#0F0F0F] text-center"
                  maxLength={500}
                />
              </View>
            ) : (
              <>
                {media && (
                  <Image
                    source={{ uri: media.uri }}
                    className="w-full h-45 rounded-[12px] mt-3"
                    resizeMode="cover"
                  />
                )}
                <RNTextInput
                  value={caption}
                  onChangeText={setCaption}
                  placeholder="Add a caption (optional)"
                  placeholderTextColor={colors.placeholder}
                  className="border rounded-[10px] p-2.5 mt-2.5 text-[14px] text-text border-border"
                  maxLength={500}
                />
              </>
            )}

            <AppText className="text-[12px] mt-4.5 mb-2 tracking-[0.5px] text-text-muted">WHO CAN SEE THIS</AppText>
            <View className="flex-row flex-wrap gap-2">
              <Chip active={mode === "everyone"} label="Everyone" onPress={() => setMode("everyone")} />
              <Chip active={mode === "families"} label="Families" onPress={() => setMode("families")} />
              <Chip active={mode === "people"} label="Only specific people" onPress={() => setMode("people")} />
              <Chip active={mode === "exclude"} label="Everyone except..." onPress={() => setMode("exclude")} />
            </View>

            {mode === "families" && (
              <>
                <View className="flex-row flex-wrap gap-2 mt-2.5">
                  <Chip active={allFamilies} label="All my families" onPress={() => setAllFamilies(true)} />
                  <Chip active={!allFamilies} label="Selected families" onPress={() => setAllFamilies(false)} />
                </View>
                {!allFamilies && (
                  <View className="flex-row flex-wrap gap-2 mt-2">
                    {families.map((f) => (
                      <Chip
                        key={f._id}
                        active={familyIds.includes(f._id)}
                        label={f.familyName}
                        onPress={() => toggleIn(familyIds, setFamilyIds, f._id)}
                      />
                    ))}
                  </View>
                )}
              </>
            )}

            {mode === "people" && (
              <View className="flex-row flex-wrap gap-2 mt-2.5">
                {allMembers.map((m) => (
                  <Chip
                    key={m._id}
                    active={userIds.includes(m._id)}
                    label={m.name}
                    onPress={() => toggleIn(userIds, setUserIds, m._id)}
                  />
                ))}
              </View>
            )}

            {mode === "exclude" && (
              <>
                <AppText className="text-text-muted text-[12px] mt-2.5">
                  Exclude families:
                </AppText>
                <View className="flex-row flex-wrap gap-2 mt-1.5">
                  {families.map((f) => (
                    <Chip
                      key={f._id}
                      active={excludeFamilyIds.includes(f._id)}
                      label={f.familyName}
                      onPress={() => toggleIn(excludeFamilyIds, setExcludeFamilyIds, f._id)}
                    />
                  ))}
                </View>
                <AppText className="text-text-muted text-[12px] mt-2.5">
                  Exclude people:
                </AppText>
                <View className="flex-row flex-wrap gap-2 mt-1.5">
                  {allMembers.map((m) => (
                    <Chip
                      key={m._id}
                      active={excludeUserIds.includes(m._id)}
                      label={m.name}
                      onPress={() => toggleIn(excludeUserIds, setExcludeUserIds, m._id)}
                    />
                  ))}
                </View>
              </>
            )}
          </ScrollView>

          <TouchableOpacity
            className={`flex-row items-center justify-center rounded-[14px] py-3.5 mt-2.5 bg-primary ${posting ? "opacity-60" : "opacity-100"}`}
            onPress={submit}
            disabled={posting}
          >
            {posting ? (
              <ActivityIndicator color={colors.primaryText} />
            ) : (
              <>
                <Send size={16} color={colors.primaryText} />
                <AppText type="bold" className="text-primary-text ml-2">
                  Post Status
                </AppText>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { borderBottomWidth: StyleSheet.hairlineWidth },
  tileShade: { position: "absolute", left: 0, right: 0, bottom: 0, height: 80 },

  media: { width: "100%", height: "100%" },
  tapZones: { ...StyleSheet.absoluteFillObject, flexDirection: "row", top: 100 },

});
