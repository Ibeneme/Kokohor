import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
} from "react";
import { useNetwork, useReconnectSync } from "@/src/contexts/NetworkProvider";
import { useOutbox } from "@/src/contexts/OutboxProvider";
import PendingMessageList from "@/src/components/chat/PendingMessageList";
import {
  View,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Animated,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useDispatch, useSelector } from "react-redux";
import {
  ChevronLeft,
  Phone,
  Send,
  Lock,
  Users,
  X,
  Check,
  Plus,
  MoreVertical,
  BellOff,
  Search,
} from "lucide-react-native";
import { SearchBar } from "@/src/components/SearchBar";
import { useChatSearch } from "@/src/hooks/useChatSearch";
import { feedContentSearchText } from "@/src/utils/searchText";
import { dayLabel, isSameDay } from "@/src/utils/timeFormat";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { useGroupCall } from "@/src/contexts/GroupCallProvider";
import { useFeedSocket } from "@/src/hooks/useFeedSocket";
import { FeedCard } from "@/src/components/feed/FeedCard";
import { ActivityCard } from "@/src/components/feed/ActivityCard";
import { GroupCallCard } from "@/src/components/feed/GroupCallCard";
import {
  isFamilyOwner,
  modulesForFamily,
  routeForActivity,
  routeForModule,
} from "@/src/utils/familyModules";
import { withAlpha } from "@/src/theme/themed";
import { FamilyAvatar } from "@/src/ui/FamilyAvatar";
import { RepostPicker } from "@/src/components/feed/RepostPicker";
import {
  isUserBlocked,
  isFamilyBlocked,
  activeSnooze,
} from "@/src/redux/slices/moderationSlice";
import { MuteBlockSheet } from "@/src/components/MuteBlockSheet";
import {
  fetchFamilyFeed,
  fetchContentById,
  setActiveChatFamily,
  markFamilyRead,
  addFeedComment,
  toggleFeedReaction,
  repostContent,
  votePoll,
  FeedContent,
  ContentType,
  ReactionType,
} from "@/src/redux/slices/feedSlice";
import { AppDispatch, RootState } from "@/src/redux/store";
import { useBottomInset, useAndroidKeyboardHeight } from "@/src/hooks/useBottomInset";

const EXCLUDED_TRAY_KEYS = new Set([
  "news",
  "polls",
  "suggestions",
  "tasks",
  "reports",
  "invite",
]);

const FILTERS: { key: ContentType | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "message", label: "Messages" },
  { key: "activity", label: "Activity" },
  { key: "group_call", label: "Calls" },
  { key: "feature", label: "Features" },
  { key: "note", label: "Notes" },
];

const EMPTY_IDS: string[] = [];

function formatBubbleTime(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function FamilyChatScreen() {
  const router = useRouter();
  const { familyId, familyName, focusId } = useLocalSearchParams<{
    familyId: string;
    familyName?: string;
    /** Feed item id, or the legacy source id an activity card points at. */
    focusId?: string;
  }>();
  const dispatch = useDispatch<AppDispatch>();
  const { colors, typeStyle } = useTheme();
  const { startGroupCall } = useGroupCall();

  const userId = useSelector((state: RootState) => state.user.user?._id);
  const families = useSelector((state: RootState) => state.family.families);
  const family = useMemo(
    () => families.find((f) => f._id === familyId),
    [families, familyId],
  );

  const ids = useSelector(
    (state: RootState) => state.feed.familyIds[familyId] || EMPTY_IDS,
  );
  const moderation = useSelector((state: RootState) => state.moderation);
  const familyBlocked = isFamilyBlocked(moderation, familyId);
  const familySnoozed = !!activeSnooze(moderation, "family", familyId);
  const byId = useSelector((state: RootState) => state.feed.byId);

  const [filter, setFilter] = useState<ContentType | "all">("all");
  const [draft, setDraft] = useState("");
  const [isPrivateDraft, setIsPrivateDraft] = useState(false);
  const [repostTarget, setRepostTarget] = useState<FeedContent | null>(null);
  const [callPickerVisible, setCallPickerVisible] = useState(false);
  const [selectedCallMembers, setSelectedCallMembers] = useState<Set<string>>(
    new Set(),
  );
  const [muteSheetVisible, setMuteSheetVisible] = useState(false);

  const listRef = useRef<FlatList>(null);
  const bottomInset = useBottomInset(8);
  // Android: lift the composer by the keyboard's height (see the hook).
  const androidKeyboard = useAndroidKeyboardHeight();
  useEffect(() => {
    if (androidKeyboard > 0) {
      requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
    }
  }, [androidKeyboard]);

  const isOwner = useMemo(
    () => isFamilyOwner(family, userId),
    [family, userId],
  );
  // Module tray: excludes news, polls, suggestions, tasks, reports, and invite.
  const trayModules = useMemo(
    () =>
      family
        ? modulesForFamily(family.familyType).filter(
            (m) => !EXCLUDED_TRAY_KEYS.has(m.key),
          )
        : [],
    [family],
  );

  const openActivity = useCallback(
    (content: FeedContent) => {
      if (!family) return;
      const href = routeForActivity(content.meta, family, isOwner, userId);
      if (href) router.push(href);
    },
    [family, isOwner, userId, router],
  );

  const callBack = useCallback(
    (content: FeedContent) => {
      const fIds: string[] = content.meta?.familyIds?.length
        ? content.meta.familyIds.map(String)
        : familyId
          ? [familyId]
          : [];
      if (fIds.length) startGroupCall({ familyIds: fIds });
    },
    [familyId, startGroupCall],
  );

  useFeedSocket({ familyIds: familyId ? [familyId] : [] });

  useEffect(() => {
    if (familyId) dispatch(fetchFamilyFeed({ familyId, page: 1, limit: 50 }));
  }, [dispatch, familyId]);

  // Messages sent while this device was offline arrive on reconnect.
  useReconnectSync(`chat:${familyId || "none"}`, () => {
    if (familyId) dispatch(fetchFamilyFeed({ familyId, page: 1, limit: 50 }));
  });

  const { online } = useNetwork();
  const { forChat, queueFamilyMessage, retry, discard } = useOutbox();
  // Queued sends for THIS family only, oldest first.
  const pending = useMemo(
    () => (familyId ? forChat(familyId) : []),
    [familyId, forChat],
  );

  // Oldest-at-top / newest-at-bottom; hides posts by people I've blocked.
  const chronological = useMemo(() => {
    const items = (
      ids.map((id) => byId[id]).filter(Boolean) as FeedContent[]
    ).filter((i) => {
      const authorId = typeof i.author === "object" ? i.author?._id : i.author;
      return !isUserBlocked(moderation, authorId);
    });
    const filtered =
      filter === "all" ? items : items.filter((i) => i.type === filter);
    return [...filtered].sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );
  }, [ids, byId, filter, moderation]);

  // ---- Unread: this chat is "active" while on screen ----
  useFocusEffect(
    useCallback(() => {
      if (!familyId) return;
      dispatch(setActiveChatFamily(familyId));
      dispatch(markFamilyRead(familyId));
      return () => {
        dispatch(setActiveChatFamily(null));
        dispatch(markFamilyRead(familyId));
      };
    }, [dispatch, familyId]),
  );

  // ---- Notification focus: scroll to + highlight the item ----
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const focusPendingRef = useRef<string | null>(
    focusId ? String(focusId) : null,
  );
  const fetchedFocusRef = useRef(false);
  const highlightAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    focusPendingRef.current = focusId ? String(focusId) : null;
    fetchedFocusRef.current = false;
    if (focusId) setFilter("all");
  }, [focusId]);

  useEffect(() => {
    const target = focusPendingRef.current;
    if (!target) return;
    const index = chronological.findIndex(
      (i) =>
        i._id === target ||
        String(i.meta?.sourceId || "") === target ||
        String(i.meta?.campaignId || "") === target,
    );
    if (index === -1) {
      // Not in the loaded page — try fetching it directly once (feed ids only).
      if (
        !fetchedFocusRef.current &&
        chronological.length > 0 &&
        /^[a-f0-9]{24}$/i.test(target)
      ) {
        fetchedFocusRef.current = true;
        dispatch(fetchContentById(target));
      }
      return;
    }
    focusPendingRef.current = null;
    const id = chronological[index]._id;
    setHighlightId(id);
    requestAnimationFrame(() =>
      listRef.current?.scrollToIndex({
        index,
        animated: true,
        viewPosition: 0.4,
      }),
    );
    highlightAnim.setValue(1);
    Animated.sequence([
      Animated.delay(1600),
      Animated.timing(highlightAnim, {
        toValue: 0,
        duration: 900,
        useNativeDriver: false,
      }),
    ]).start(() => setHighlightId(null));
  }, [chronological, dispatch, highlightAnim]);

  useEffect(() => {
    if (
      chronological.length > 0 &&
      !focusPendingRef.current &&
      !highlightId &&
      !searchOpenRef.current
    ) {
      requestAnimationFrame(() =>
        listRef.current?.scrollToEnd({ animated: true }),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chronological.length]);

  // ---- Find in chat: messages, posts, polls, donations, comments, ... ----
  const search = useChatSearch<FeedContent>(
    chronological,
    (item) => feedContentSearchText(item),
    (item) => item._id,
  );
  const searchOpenRef = useRef(false);
  searchOpenRef.current = search.open;

  useEffect(() => {
    if (search.activeRowIndex === null) return;
    const index = search.activeRowIndex;
    requestAnimationFrame(() =>
      listRef.current?.scrollToIndex({
        index,
        animated: true,
        viewPosition: 0.4,
      }),
    );
  }, [search.activeRowIndex, search.activeId]);

  const renderWithFocus = (
    item: FeedContent,
    render: () => React.ReactElement | null,
  ) => {
    const el = render();
    if (search.open && search.activeId === item._id) {
      return (
        <View
          style={{
            borderRadius: 18,
            borderWidth: 2,
            borderColor: colors.warning,
            backgroundColor: withAlpha(colors.warning, 0.12),
            marginHorizontal: -6,
            paddingHorizontal: 6,
            paddingTop: 4,
          }}
        >
          {el}
        </View>
      );
    }
    if (item._id !== highlightId) return el;
    return (
      <Animated.View
        style={{
          borderRadius: 18,
          backgroundColor: highlightAnim.interpolate({
            inputRange: [0, 1],
            outputRange: ["rgba(0,0,0,0)", withAlpha(colors.primary, 0.22)],
          }),
          marginHorizontal: -6,
          paddingHorizontal: 6,
          paddingTop: 4,
        }}
      >
        {el}
      </Animated.View>
    );
  };

  const handleSend = useCallback(() => {
    const text = draft.trim();
    if (!text || !familyId) return;
    // Every send goes through the outbox, not straight to the API.
    //
    // The outbox attempts delivery immediately when there is a network, so
    // the online path is unchanged in practice — but the message is
    // durably recorded first, which means a send that fails (or an app
    // killed mid-request) still reaches the recipient later instead of
    // vanishing with the input box being cleared.
    void queueFamilyMessage({
      familyId,
      body: text,
      meta: isPrivateDraft ? { toSelf: true } : null,
    });
    setDraft("");
    setIsPrivateDraft(false);
  }, [draft, familyId, isPrivateDraft, queueFamilyMessage]);

  const handleReact = useCallback(
    (contentId: string, type: ReactionType) => {
      if (!userId) return;
      dispatch(toggleFeedReaction({ contentId, type, userId }));
    },
    [dispatch, userId],
  );

  const handleAddComment = useCallback(
    (contentId: string, text: string, opts?: { parent?: string | null; mentions?: string[] }) =>
      dispatch(addFeedComment({ contentId, text, parent: opts?.parent, mentions: opts?.mentions })),
    [dispatch],
  );

  const handleVotePoll = useCallback(
    (contentId: string, optionIndex: number) => {
      dispatch(votePoll({ id: contentId, optionIndex }));
    },
    [dispatch],
  );

  const handleRepostPick = useCallback(
    (targetFamilyId: string) => {
      if (repostTarget) {
        dispatch(
          repostContent({
            id: repostTarget._id,
            family: targetFamilyId,
            visibility: "family",
          }),
        );
      }
      setRepostTarget(null);
    },
    [dispatch, repostTarget],
  );

  const toggleCallMember = (id: string) => {
    setSelectedCallMembers((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const startWholeFamilyCall = () => {
    setCallPickerVisible(false);
    if (familyId) startGroupCall({ familyIds: [familyId] });
  };

  const startSelectedMembersCall = () => {
    setCallPickerVisible(false);
    if (familyId) {
      startGroupCall({
        familyIds: [familyId],
        targetUserIds: [...selectedCallMembers],
      });
    }
    setSelectedCallMembers(new Set());
  };

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["top"]}
    >
      {/* Header: family name full width, actions in their own row below */}
      <View style={[styles.header, { borderBottomColor: colors.divider }]}>
        <View style={styles.headerTop}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.backBtn}
          >
            <ChevronLeft size={24} color={colors.text} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.headerTitleWrap}
            onPress={() =>
              familyId && router.push(`/(routers)/family/${familyId}`)
            }
            activeOpacity={0.7}
          >
            <FamilyAvatar
              name={familyName || family?.familyName || "Family"}
              photo={(family as any)?.familyPhoto}
              seed={familyId}
              size={40}
              style={{ marginRight: 10 }}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText
                type="bold"
                style={[typeStyle.h3, { color: colors.text }]}
                numberOfLines={1}
              >
                {familyName || family?.familyName || "Family"}
              </AppText>
              <AppText
                style={[typeStyle.caption, { color: colors.textMuted }]}
                numberOfLines={1}
              >
                {(family?.members?.length || 0) + 1} members · tap for family
                info
              </AppText>
            </View>
          </TouchableOpacity>
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: colors.card }]}
            onPress={search.openSearch}
            activeOpacity={0.8}
            accessibilityLabel="Search in chat"
          >
            <Search size={17} color={colors.primary} />
            <AppText
              type="medium"
              style={[styles.actionLabel, { color: colors.text }]}
              numberOfLines={1}
            >
              Search
            </AppText>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: colors.card }]}
            onPress={() =>
              familyId &&
              router.push({
                pathname: "/family/create-post",
                params: { familyId },
              })
            }
            activeOpacity={0.8}
            accessibilityLabel="New post"
          >
            <Plus size={17} color={colors.primary} />
            <AppText
              type="medium"
              style={[styles.actionLabel, { color: colors.text }]}
              numberOfLines={1}
            >
              Post
            </AppText>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: colors.card }]}
            onPress={() => setCallPickerVisible(true)}
            activeOpacity={0.8}
            accessibilityLabel="Call family"
          >
            <Phone size={17} color={colors.primary} />
            <AppText
              type="medium"
              style={[styles.actionLabel, { color: colors.text }]}
              numberOfLines={1}
            >
              Call
            </AppText>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: colors.card }]}
            onPress={() => setMuteSheetVisible(true)}
            activeOpacity={0.8}
            accessibilityLabel="More options"
          >
            {familySnoozed || familyBlocked ? (
              <BellOff
                size={17}
                color={familyBlocked ? colors.danger : colors.textMuted}
              />
            ) : (
              <MoreVertical size={17} color={colors.textMuted} />
            )}
            <AppText
              type="medium"
              style={[styles.actionLabel, { color: colors.text }]}
              numberOfLines={1}
            >
              More
            </AppText>
          </TouchableOpacity>
        </View>
      </View>

      {search.open && (
        <SearchBar
          value={search.query}
          onChangeText={search.setQuery}
          onClose={search.close}
          placeholder="Search this family's chat"
          matchCount={search.matches.length}
          activeIndex={search.activeIndex}
          onPrev={search.prev}
          onNext={search.next}
        />
      )}

      <MuteBlockSheet
        visible={muteSheetVisible}
        onClose={() => setMuteSheetVisible(false)}
        targetType="family"
        targetId={familyId}
        targetName={familyName || family?.familyName}
      />

      {familyBlocked && (
        <View
          style={[styles.blockedBar, { backgroundColor: colors.dangerSoft }]}
        >
          <AppText style={{ color: colors.danger, fontSize: 12.5, flex: 1 }}>
            You blocked this family — you won't get its notifications or calls.
          </AppText>
          <TouchableOpacity onPress={() => setMuteSheetVisible(true)}>
            <AppText
              type="bold"
              style={{ color: colors.danger, fontSize: 12.5 }}
            >
              Manage
            </AppText>
          </TouchableOpacity>
        </View>
      )}

      {/* Module tray — jump straight to Safety Net, Donations, Resolutions, ... */}
      {trayModules.length > 0 && (
        <FlatList
          horizontal
          data={trayModules}
          keyExtractor={(m) => m.key}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.trayRow}
          style={{ flexGrow: 0 }}
          renderItem={({ item: m }) => {
            const tint =
              m.iconColor === "primary" ? colors.primary : m.iconColor;
            const badge = family ? m.badge(family) : 0;
            return (
              <TouchableOpacity
                style={styles.trayItem}
                activeOpacity={0.8}
                onPress={() =>
                  family &&
                  router.push(routeForModule(m.key, family, isOwner, userId))
                }
              >
                <View
                  style={[
                    styles.trayIcon,
                    { backgroundColor: withAlpha(tint, 0.14) },
                  ]}
                >
                  <m.Icon size={18} color={tint} />
                  {badge > 0 && (
                    <View
                      style={[
                        styles.trayBadge,
                        {
                          backgroundColor: colors.danger,
                          borderColor: colors.background,
                        },
                      ]}
                    >
                      <AppText style={{ color: colors.onColor, fontSize: 9 }}>
                        {badge > 9 ? "9+" : badge}
                      </AppText>
                    </View>
                  )}
                </View>
                <AppText
                  style={{
                    color: colors.textMuted,
                    fontSize: 10.5,
                    marginTop: 4,
                  }}
                  numberOfLines={1}
                >
                  {m.label}
                </AppText>
              </TouchableOpacity>
            );
          }}
        />
      )}

      {/* Type filter chips */}
      <FlatList
        horizontal
        data={FILTERS}
        keyExtractor={(f) => f.key}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
        style={{ flexGrow: 0 }}
        renderItem={({ item }) => {
          const active = filter === item.key;
          return (
            <TouchableOpacity
              style={[
                styles.filterChip,
                { backgroundColor: active ? colors.primary : colors.card },
              ]}
              onPress={() => setFilter(item.key)}
              activeOpacity={0.8}
            >
              <AppText
                type="medium"
                style={{
                  color: active ? colors.primaryText : colors.textMuted,
                  fontSize: 12.5,
                }}
              >
                {item.label}
              </AppText>
            </TouchableOpacity>
          );
        }}
      />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
      >
        <FlatList
          ref={listRef}
          data={chronological}
          keyExtractor={(item) => item._id}
          contentContainerStyle={{ padding: 12, paddingBottom: 24 }}
          onContentSizeChange={() => {
            if (
              !focusPendingRef.current &&
              !highlightId &&
              !searchOpenRef.current
            )
              listRef.current?.scrollToEnd({ animated: false });
          }}
          ListEmptyComponent={
            <AppText
              style={[
                typeStyle.body,
                { color: colors.textMuted, textAlign: "center", marginTop: 40 },
              ]}
            >
              Nothing here yet — post something or say hello.
            </AppText>
          }
          /* Queued sends sit at the bottom, after everything delivered.
             Inside the list's own contentContainerStyle, so the thread's
             padding and insets are untouched. */
          ListFooterComponent={
            <PendingMessageList
              items={pending}
              offline={!online}
              onRetry={retry}
              onDiscard={discard}
            />
          }
          onScrollToIndexFailed={(info) => {
            listRef.current?.scrollToOffset({
              offset: info.averageItemLength * info.index,
              animated: false,
            });
            setTimeout(
              () =>
                listRef.current?.scrollToIndex({
                  index: info.index,
                  animated: true,
                  viewPosition: 0.4,
                }),
              250,
            );
          }}
          renderItem={({ item, index }) => (
            <>
            {/* Date divider before the first item of each day */}
            {(index === 0 ||
              !isSameDay(chronological[index - 1]?.createdAt, item.createdAt)) && (
              <View style={styles.dayDividerRow}>
                <View
                  style={[styles.dayDivider, { backgroundColor: colors.card }]}
                >
                  <AppText
                    type="medium"
                    style={{ color: colors.textMuted, fontSize: 11.5 }}
                  >
                    {dayLabel(item.createdAt)}
                  </AppText>
                </View>
              </View>
            )}
            {renderWithFocus(item, () => {
              if (item.type === "group_call") {
                return (
                  <GroupCallCard
                    content={item}
                    currentUserId={userId}
                    onCallBack={callBack}
                  />
                );
              }

              if (item.type === "activity") {
                return (
                  <View style={{ marginBottom: 10 }}>
                    <ActivityCard
                      content={item}
                      currentUserId={userId}
                      onOpen={openActivity}
                    />
                  </View>
                );
              }

              if (item.type === "message") {
                const isMine =
                  item.author === userId ||
                  (typeof item.author === "object" &&
                    item.author?._id === userId);
                const isPrivate = item.meta?.toSelf === true;
                return (
                  <View
                    style={[
                      styles.bubbleRow,
                      {
                        justifyContent: isPrivate
                          ? "center"
                          : isMine
                            ? "flex-end"
                            : "flex-start",
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.bubble,
                        {
                          backgroundColor: isPrivate
                            ? colors.card
                            : isMine
                              ? colors.chatBubbleMine
                              : colors.chatBubbleTheirs,
                          borderStyle: isPrivate ? "dashed" : "solid",
                          borderWidth: isPrivate ? 1 : 0,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      {isPrivate && (
                        <View style={styles.privateTag}>
                          <Lock size={10} color={colors.textMuted} />
                          <AppText
                            style={{ color: colors.textMuted, fontSize: 10 }}
                          >
                            {" "}
                            Only you
                          </AppText>
                        </View>
                      )}
                      <AppText
                        style={{
                          color: isPrivate
                            ? colors.text
                            : isMine
                              ? colors.chatBubbleMineText
                              : colors.chatBubbleTheirsText,
                          fontSize: 14.5,
                        }}
                      >
                        {item.body}
                      </AppText>
                      <AppText
                        style={{
                          color: isPrivate
                            ? colors.textMuted
                            : isMine
                              ? colors.chatBubbleMineText
                              : colors.chatBubbleTheirsText,
                          fontSize: 10,
                          opacity: 0.7,
                          marginTop: 4,
                          alignSelf: "flex-end",
                        }}
                      >
                        {formatBubbleTime(item.createdAt)}
                      </AppText>
                    </View>
                  </View>
                );
              }

              return (
                <View style={{ marginBottom: 10 }}>
                  <FeedCard
                    content={item}
                    currentUserId={userId}
                    onReact={handleReact}
                    onAddComment={handleAddComment}
                    onRepost={setRepostTarget}
                    onVotePoll={handleVotePoll}
                  />
                </View>
              );
            })}
            </>
          )}
        />

        {/* Composer */}
        <View
          style={[
            styles.composerRow,
            {
              backgroundColor: colors.surface,
              borderTopColor: colors.divider,
              // Above the Android navigation bar, or above the keyboard.
              paddingBottom: androidKeyboard > 0 ? androidKeyboard + 8 : bottomInset,
            },
          ]}
        >
          <TouchableOpacity
            style={[
              styles.privateToggle,
              {
                backgroundColor: isPrivateDraft ? colors.primary : colors.card,
              },
            ]}
            onPress={() => setIsPrivateDraft((v) => !v)}
            activeOpacity={0.8}
          >
            <Lock
              size={16}
              color={isPrivateDraft ? colors.primaryText : colors.textMuted}
            />
          </TouchableOpacity>

          <TextInput
            style={[
              styles.composerInput,
              { backgroundColor: colors.inputBackground, color: colors.text },
            ]}
            placeholder={
              isPrivateDraft ? "Note to yourself..." : "Message the family..."
            }
            placeholderTextColor={colors.placeholder}
            value={draft}
            onChangeText={setDraft}
            multiline
          />

          <TouchableOpacity
            style={[
              styles.sendBtn,
              {
                backgroundColor: colors.primary,
                opacity: draft.trim() ? 1 : 0.5,
              },
            ]}
            onPress={handleSend}
            disabled={!draft.trim()}
            activeOpacity={0.8}
          >
            <Send size={18} color={colors.primaryText} />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <RepostPicker
        visible={!!repostTarget}
        families={families}
        onSelect={handleRepostPick}
        onClose={() => setRepostTarget(null)}
      />

      {/* Start-a-call picker */}
      <Modal
        visible={callPickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setCallPickerVisible(false)}
      >
        <TouchableOpacity
          style={[styles.overlay, { backgroundColor: colors.overlay }]}
          activeOpacity={1}
          onPress={() => setCallPickerVisible(false)}
        >
          <View
            style={[
              styles.callSheet,
              { backgroundColor: colors.modalBackground },
            ]}
          >
            <AppText
              type="bold"
              style={[typeStyle.h3, { color: colors.text, marginBottom: 12 }]}
            >
              Start a call
            </AppText>

            <TouchableOpacity
              style={[styles.callOption, { backgroundColor: colors.card }]}
              onPress={startWholeFamilyCall}
              activeOpacity={0.8}
            >
              <Users size={18} color={colors.primary} />
              <AppText style={{ color: colors.text, marginLeft: 10 }}>
                Call everyone in {family?.familyName || "this family"}
              </AppText>
            </TouchableOpacity>

            <AppText
              style={[
                typeStyle.caption,
                { color: colors.textMuted, marginTop: 16, marginBottom: 8 },
              ]}
            >
              Or call just a few people:
            </AppText>

            <FlatList
              data={family?.members || []}
              keyExtractor={(m) => m._id}
              style={{ maxHeight: 220 }}
              renderItem={({ item }) => {
                const picked = selectedCallMembers.has(item._id);
                return (
                  <TouchableOpacity
                    style={[styles.memberRow, { borderColor: colors.border }]}
                    onPress={() => toggleCallMember(item._id)}
                    activeOpacity={0.8}
                  >
                    <AppText style={{ color: colors.text, flex: 1 }}>
                      {[item.firstName, item.lastName]
                        .filter(Boolean)
                        .join(" ")}
                    </AppText>
                    <View
                      style={[
                        styles.checkbox,
                        {
                          borderColor: colors.border,
                          backgroundColor: picked
                            ? colors.primary
                            : "transparent",
                        },
                      ]}
                    >
                      {picked && <Check size={14} color={colors.primaryText} />}
                    </View>
                  </TouchableOpacity>
                );
              }}
            />

            <TouchableOpacity
              style={[
                styles.callOption,
                {
                  backgroundColor: colors.primary,
                  marginTop: 12,
                  opacity: selectedCallMembers.size ? 1 : 0.5,
                },
              ]}
              onPress={startSelectedMembersCall}
              disabled={selectedCallMembers.size === 0}
              activeOpacity={0.8}
            >
              <Phone size={18} color={colors.primaryText} />
              <AppText style={{ color: colors.primaryText, marginLeft: 10 }}>
                Call {selectedCallMembers.size || ""} selected
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              style={{ marginTop: 14, alignSelf: "center" }}
              onPress={() => setCallPickerVisible(false)}
            >
              <X size={20} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingHorizontal: 8,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  headerTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  backBtn: { padding: 8 },
  headerTitleWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
  },
  headerActions: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 8,
  },
  actionBtn: {
    flex: 1,
    minWidth: 0,
    height: 38,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 6,
  },
  actionLabel: { fontSize: 12.5 },
  callBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  blockedBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  trayRow: {
    paddingHorizontal: 10,
    paddingTop: 10,
    gap: 4,
  },
  trayItem: {
    width: 66,
    alignItems: "center",
  },
  trayIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  trayBadge: {
    position: "absolute",
    top: -4,
    right: -4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 2,
  },
  filterRow: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  dayDividerRow: {
    alignItems: "center",
    marginVertical: 10,
  },
  dayDivider: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
  },
  bubbleRow: {
    flexDirection: "row",
    marginBottom: 8,
  },
  bubble: {
    maxWidth: "80%",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  privateTag: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 4,
  },
  composerRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  privateToggle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  composerInput: {
    flex: 1,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxHeight: 100,
    fontSize: 14.5,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  callSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 32,
  },
  callOption: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: 14,
  },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
});
