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
const AVATAR_SIZE = 58;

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
        style={[styles.tile, { backgroundColor: last?.backgroundColor || colors.textSecondary }]}
        onPress={() => setViewerGroup(g)}
        accessibilityLabel={`${label}, story`}
      >
        {last?.mediaType === "image" && !!last.mediaUrl && (
          <Image source={{ uri: last.mediaUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        )}
        {last?.mediaType === "text" && (
          <AppText numberOfLines={4} style={[styles.tileCaption, { color: last.textColor || "#0F0F0F" }]}>
            {last.caption}
          </AppText>
        )}
        <LinearGradient colors={["transparent", "rgba(0,0,0,0.65)"]} style={styles.tileShade} />
        <View style={[styles.tileAvatar, { borderColor: hasUnseen(g) ? colors.primary : "#FFF" }]}>
          <Avatar profilePicture={authorPhoto(g.author)} size={30} />
        </View>
        <AppText type="bold" numberOfLines={1} style={styles.tileName}>
          {label}
        </AppText>
      </TouchableOpacity>
    );
  };

  const list = tiles ? (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
      <TouchableOpacity
        style={[styles.tile, { backgroundColor: colors.primarySoft }]}
        onPress={() => setComposerVisible(true)}
        accessibilityLabel="Add story"
      >
        {!!me?.profilePicture && (
          <Image source={{ uri: me.profilePicture }} style={[StyleSheet.absoluteFill, { opacity: 0.35 }]} resizeMode="cover" />
        )}
        <View style={[styles.tilePlus, { backgroundColor: colors.primary, borderColor: colors.surface }]}>
          <Plus size={18} color={colors.primaryText} />
        </View>
        <AppText type="bold" style={[styles.tileName, { color: colors.text }]}>
          Add Story
        </AppText>
      </TouchableOpacity>
      {myGroup && tile(myGroup, "Your story")}
      {otherGroups.map((g) => tile(g, authorName(g.author)))}
    </ScrollView>
  ) : null;

  return (
    <View style={tiles ? undefined : [styles.wrap, { borderBottomColor: colors.border }]}>
      {list ?? (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {/* My Status */}
        <TouchableOpacity
          style={styles.item}
          onPress={() => (myGroup ? setViewerGroup(myGroup) : setComposerVisible(true))}
          onLongPress={() => setComposerVisible(true)}
        >
          <View
            style={[
              styles.ring,
              {
                borderColor: myGroup && hasUnseen(myGroup) ? colors.primary : colors.border,
              },
            ]}
          >
            <Image
              source={
                authorPhoto(myGroup?.author || "") ? { uri: authorPhoto(myGroup?.author || "") } : undefined
              }
              style={[styles.avatar, { backgroundColor: colors.surfaceAlt }]}
            />
            <TouchableOpacity
              style={[styles.addBadge, { backgroundColor: colors.primary, borderColor: colors.background }]}
              onPress={() => setComposerVisible(true)}
            >
              <Plus size={12} color={colors.primaryText} />
            </TouchableOpacity>
          </View>
          <AppText numberOfLines={1} style={[styles.label, { color: colors.text }]}>
            My Status
          </AppText>
        </TouchableOpacity>

        {otherGroups.map((g) => {
          const unseen = hasUnseen(g);
          return (
            <TouchableOpacity key={authorId(g.author)} style={styles.item} onPress={() => setViewerGroup(g)}>
              <View style={[styles.ring, { borderColor: unseen ? colors.primary : colors.border }]}>
                <Image
                  source={authorPhoto(g.author) ? { uri: authorPhoto(g.author) } : undefined}
                  style={[styles.avatar, { backgroundColor: colors.surfaceAlt }]}
                />
                {unseen && (
                  <View style={[styles.newBadge, { backgroundColor: colors.danger, borderColor: colors.background }]}>
                    <AppText style={styles.newBadgeText}>New</AppText>
                  </View>
                )}
              </View>
              <AppText numberOfLines={1} style={[styles.label, { color: colors.text }]}>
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
  const { colors } = useTheme();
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
      <View style={styles.viewerRoot}>
        <View style={styles.progressRow}>
          {group.statuses.map((s, i) => (
            <View key={s._id} style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: i < index ? "100%" : i === index ? "100%" : "0%" },
                ]}
              />
            </View>
          ))}
        </View>

        <View style={styles.viewerHeader}>
          <TouchableOpacity
            style={{ flexDirection: "row", alignItems: "center", flex: 1 }}
            onPress={isMine ? undefined : openMessage}
            disabled={isMine}
            activeOpacity={0.7}
          >
            <Image
              source={authorPhoto(group.author) ? { uri: authorPhoto(group.author) } : undefined}
              style={[styles.viewerAvatar, { backgroundColor: colors.surfaceAlt }]}
            />
            <AppText type="bold" style={styles.viewerName}>
              {authorName(group.author)}
            </AppText>
            <VerifiedBadge user={typeof group.author === "string" ? null : (group.author as any)} size={14} color="#1D9BF0" />
          </TouchableOpacity>
          {!isMine && (
            <TouchableOpacity onPress={openMessage} hitSlop={10} style={{ marginRight: 16 }}>
              <MessageCircle size={20} color="#FFF" />
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={() => setForwardVisible(true)} hitSlop={10} style={{ marginRight: 16 }}>
            <Forward size={20} color="#FFF" />
          </TouchableOpacity>
          {!isMine && (
            <TouchableOpacity onPress={toggleHideMyView} hitSlop={10} style={{ marginRight: 16 }}>
              {hideMyView ? <EyeOff size={20} color="#FFF" /> : <Eye size={20} color="#FFF" />}
            </TouchableOpacity>
          )}
          {isMine && (
            <TouchableOpacity onPress={handleDelete} hitSlop={10} style={{ marginRight: 16 }}>
              <Trash2 size={20} color="#FFF" />
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={onClose} hitSlop={10}>
            <X size={24} color="#FFF" />
          </TouchableOpacity>
        </View>

        {isMine && (
          <TouchableOpacity style={styles.viewedByRow} onPress={() => setViewersVisible(true)}>
            <Eye size={14} color="#FFF" />
            <AppText style={styles.viewedByText}>
              Viewed by {current.viewers?.length || 0}
            </AppText>
          </TouchableOpacity>
        )}

        <View style={styles.viewerBody}>
          {current.mediaType === "text" ? (
            <View style={[styles.textStatus, { backgroundColor: current.backgroundColor || "#FFC107" }]}>
              <AppText style={[styles.textStatusBody, { color: current.textColor || "#0F0F0F" }]}>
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
            <Image source={{ uri: current.mediaUrl }} style={styles.media} resizeMode="contain" />
          )}
        </View>

        {!!current.caption && current.mediaType !== "text" && (
          <AppText style={styles.caption}>{current.caption}</AppText>
        )}

        <View style={styles.tapZones}>
          <Pressable style={{ flex: 1 }} onPress={() => advance(-1)} />
          <Pressable style={{ flex: 1 }} onPress={() => advance(1)} />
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
      <View style={styles.composerBackdrop}>
        <View style={[styles.composerSheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.composerHeaderRow}>
            <AppText type="bold" style={{ fontSize: 17, color: colors.text }}>
              Viewed by {entry?.totalViews ?? entry?.viewers.length ?? 0}
            </AppText>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <X size={20} color={colors.text} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ paddingBottom: 20 }}>
            {(entry?.viewers || []).length === 0 ? (
              <AppText style={{ color: colors.textMuted, paddingVertical: 20, textAlign: "center" }}>
                No views yet.
              </AppText>
            ) : (
              (entry?.viewers || []).map((v: StatusViewerEntry, i: number) => {
                const user = typeof v.userId === "string" ? null : v.userId;
                return (
                  <View key={i} style={styles.viewerRow}>
                    <Image
                      source={user?.profilePicture ? { uri: user.profilePicture } : undefined}
                      style={[styles.viewerRowAvatar, { backgroundColor: colors.surfaceAlt }]}
                    />
                    <AppText style={{ color: colors.text, flex: 1 }}>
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
      <View style={styles.composerBackdrop}>
        <View style={[styles.composerSheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.composerHeaderRow}>
            <AppText type="bold" style={{ fontSize: 17, color: colors.text }}>
              Forward to...
            </AppText>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <X size={20} color={colors.text} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ paddingBottom: 20 }}>
            {allMembers.map((m) => {
              const active = picked.includes(m._id);
              return (
                <TouchableOpacity key={m._id} style={styles.viewerRow} onPress={() => toggle(m._id)}>
                  <Image
                    source={m.profilePicture ? { uri: m.profilePicture } : undefined}
                    style={[styles.viewerRowAvatar, { backgroundColor: colors.surfaceAlt }]}
                  />
                  <AppText style={{ color: colors.text, flex: 1 }}>{m.name}</AppText>
                  <View
                    style={[
                      styles.checkDot,
                      { borderColor: colors.border, backgroundColor: active ? colors.primary : "transparent" },
                    ]}
                  />
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <TouchableOpacity
            style={[
              styles.postBtn,
              { backgroundColor: colors.primary, opacity: sending || !picked.length ? 0.6 : 1 },
            ]}
            onPress={send}
            disabled={sending || !picked.length}
          >
            {sending ? (
              <ActivityIndicator color={colors.primaryText} />
            ) : (
              <AppText type="bold" style={{ color: colors.primaryText }}>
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
      style={[
        styles.chip,
        {
          backgroundColor: active ? colors.primary : colors.inputBackground,
          borderColor: active ? colors.primary : colors.border,
        },
      ]}
    >
      <AppText style={{ color: active ? colors.primaryText : colors.text, fontSize: 13 }}>{label}</AppText>
    </TouchableOpacity>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 0}
      >
      <View style={[styles.composerBackdrop]}>
        <View style={[styles.composerSheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.composerHeaderRow}>
            <AppText type="bold" style={{ fontSize: 17, color: colors.text }}>
              New Status
            </AppText>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <X size={20} color={colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={{ paddingBottom: 20 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive">
            <View style={styles.rowWrap}>
              <Chip active={mediaType === "text"} label="Text" onPress={() => { setMediaType("text"); setMedia(null); }} />
              <Chip active={mediaType === "image"} label="Photo" onPress={() => pickMedia("image")} />
              <Chip active={mediaType === "video"} label="Video" onPress={() => pickMedia("video")} />
            </View>

            {mediaType === "text" ? (
              <View style={[styles.textPreview, { backgroundColor: bgColor }]}>
                <RNTextInput
                  value={caption}
                  onChangeText={setCaption}
                  placeholder="What's on your mind?"
                  placeholderTextColor="rgba(15,15,15,0.5)"
                  multiline
                  style={styles.textPreviewInput}
                  maxLength={500}
                />
              </View>
            ) : (
              <>
                {media && (
                  <Image
                    source={{ uri: media.uri }}
                    style={{ width: "100%", height: 180, borderRadius: 12, marginTop: 12 }}
                    resizeMode="cover"
                  />
                )}
                <RNTextInput
                  value={caption}
                  onChangeText={setCaption}
                  placeholder="Add a caption (optional)"
                  placeholderTextColor={colors.placeholder}
                  style={[styles.captionInput, { color: colors.text, borderColor: colors.border }]}
                  maxLength={500}
                />
              </>
            )}

            <AppText style={[styles.sectionLabel, { color: colors.textMuted }]}>WHO CAN SEE THIS</AppText>
            <View style={styles.rowWrap}>
              <Chip active={mode === "everyone"} label="Everyone" onPress={() => setMode("everyone")} />
              <Chip active={mode === "families"} label="Families" onPress={() => setMode("families")} />
              <Chip active={mode === "people"} label="Only specific people" onPress={() => setMode("people")} />
              <Chip active={mode === "exclude"} label="Everyone except..." onPress={() => setMode("exclude")} />
            </View>

            {mode === "families" && (
              <>
                <View style={[styles.rowWrap, { marginTop: 10 }]}>
                  <Chip active={allFamilies} label="All my families" onPress={() => setAllFamilies(true)} />
                  <Chip active={!allFamilies} label="Selected families" onPress={() => setAllFamilies(false)} />
                </View>
                {!allFamilies && (
                  <View style={[styles.rowWrap, { marginTop: 8 }]}>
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
              <View style={[styles.rowWrap, { marginTop: 10 }]}>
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
                <AppText style={{ color: colors.textMuted, fontSize: 12, marginTop: 10 }}>
                  Exclude families:
                </AppText>
                <View style={[styles.rowWrap, { marginTop: 6 }]}>
                  {families.map((f) => (
                    <Chip
                      key={f._id}
                      active={excludeFamilyIds.includes(f._id)}
                      label={f.familyName}
                      onPress={() => toggleIn(excludeFamilyIds, setExcludeFamilyIds, f._id)}
                    />
                  ))}
                </View>
                <AppText style={{ color: colors.textMuted, fontSize: 12, marginTop: 10 }}>
                  Exclude people:
                </AppText>
                <View style={[styles.rowWrap, { marginTop: 6 }]}>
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
            style={[styles.postBtn, { backgroundColor: colors.primary, opacity: posting ? 0.6 : 1 }]}
            onPress={submit}
            disabled={posting}
          >
            {posting ? (
              <ActivityIndicator color={colors.primaryText} />
            ) : (
              <>
                <Send size={16} color={colors.primaryText} />
                <AppText type="bold" style={{ color: colors.primaryText, marginLeft: 8 }}>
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
  wrap: { paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  row: { paddingHorizontal: 12, gap: 14 },
  tile: { width: 148, height: 196, borderRadius: 14, overflow: "hidden" },
  tileCaption: { fontSize: 14, textAlign: "center", paddingHorizontal: 10, paddingTop: 62 },
  tileShade: { position: "absolute", left: 0, right: 0, bottom: 0, height: 80 },
  tileAvatar: { position: "absolute", top: 12, left: 12, borderWidth: 2, borderRadius: 11, backgroundColor: "#FFF" },
  tilePlus: {
    position: "absolute",
    bottom: 46,
    alignSelf: "center",
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 3,
    alignItems: "center",
    justifyContent: "center",
  },
  tileName: { position: "absolute", left: 10, right: 10, bottom: 14, fontSize: 13, textAlign: "center", color: "#FFF" },
  item: { alignItems: "center", width: 68 },
  ring: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
    borderWidth: 2.5,
    alignItems: "center",
    justifyContent: "center",
  },
  avatar: { width: AVATAR_SIZE - 6, height: AVATAR_SIZE - 6, borderRadius: (AVATAR_SIZE - 6) / 2 },
  addBadge: {
    position: "absolute",
    bottom: -2,
    right: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
  },
  newBadge: {
    position: "absolute",
    bottom: -4,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 8,
    borderWidth: 1.5,
  },
  newBadgeText: { color: "#FFF", fontSize: 9, fontWeight: "700" },
  label: { fontSize: 11, marginTop: 4, textAlign: "center" },

  viewerRoot: { flex: 1, backgroundColor: "#000" },
  progressRow: { flexDirection: "row", gap: 4, paddingHorizontal: 10, paddingTop: 50 },
  progressTrack: { flex: 1, height: 2.5, backgroundColor: "rgba(255,255,255,0.3)", borderRadius: 2, overflow: "hidden" },
  progressFill: { height: "100%", backgroundColor: "#FFF" },
  viewerHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingTop: 10 },
  viewerAvatar: { width: 32, height: 32, borderRadius: 16, marginRight: 8 },
  viewerName: { color: "#FFF", fontSize: 14 },
  viewerBody: { flex: 1, alignItems: "center", justifyContent: "center" },
  media: { width: "100%", height: "100%" },
  textStatus: { width: "92%", minHeight: 260, borderRadius: 16, alignItems: "center", justifyContent: "center", padding: 24 },
  textStatusBody: { fontSize: 22, textAlign: "center", fontWeight: "600" },
  caption: { color: "#FFF", textAlign: "center", paddingHorizontal: 20, paddingBottom: 30 },
  tapZones: { ...StyleSheet.absoluteFillObject, flexDirection: "row", top: 100 },
  viewedByRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingTop: 10 },
  viewedByText: { color: "#FFF", fontSize: 12 },
  viewerRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, gap: 10 },
  viewerRowAvatar: { width: 38, height: 38, borderRadius: 19 },
  checkDot: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5 },

  composerBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  composerSheet: { maxHeight: "88%", borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, padding: 18 },
  composerHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 14 },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, borderWidth: 1 },
  textPreview: { minHeight: 180, borderRadius: 14, marginTop: 12, padding: 16, justifyContent: "center" },
  textPreviewInput: { fontSize: 20, fontWeight: "600", color: "#0F0F0F", textAlign: "center" },
  captionInput: { borderWidth: 1, borderRadius: 10, padding: 10, marginTop: 10, fontSize: 14 },
  sectionLabel: { fontSize: 12, marginTop: 18, marginBottom: 8, letterSpacing: 0.5 },
  postBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    paddingVertical: 14,
    marginTop: 10,
  },
});
