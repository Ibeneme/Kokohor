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
          className="rounded-[18px] border-2 border-warning -mx-1.5 px-1.5 pt-1"
          style={{ backgroundColor: withAlpha(colors.warning, 0.12) }}
        >
          {el}
        </View>
      );
    }
    if (item._id !== highlightId) return el;
    return (
      <Animated.View
        className="rounded-[18px] -mx-1.5 px-1.5 pt-1"
        style={{ backgroundColor: highlightAnim.interpolate({
            inputRange: [0, 1],
            outputRange: ["rgba(0,0,0,0)", withAlpha(colors.primary, 0.22)],
          }) }}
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
      className="flex-1 bg-background"
      edges={["top"]}
    >
      {/* Header: family name full width, actions in their own row below */}
      <View className="px-2 pb-2.5 gap-2.5 border-b-divider" style={styles.header}>
        <View className="flex-row items-center gap-0.5">
          <TouchableOpacity
            onPress={() => router.back()}
            className="p-2"
          >
            <ChevronLeft size={24} color={colors.text} />
          </TouchableOpacity>

          <TouchableOpacity
            className="flex-1 min-w-0 flex-row items-center"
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
            <View className="flex-1 min-w-0">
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

        <View className="flex-row gap-2 px-2">
          <TouchableOpacity
            className="flex-1 min-w-0 h-9.5 rounded-[12px] flex-row items-center justify-center gap-1.5 px-1.5 bg-card"
            onPress={search.openSearch}
            activeOpacity={0.8}
            accessibilityLabel="Search in chat"
          >
            <Search size={17} color={colors.primary} />
            <AppText
              type="medium"
              className="text-[12.5px] text-text"
              numberOfLines={1}
            >
              Search
            </AppText>
          </TouchableOpacity>

          <TouchableOpacity
            className="flex-1 min-w-0 h-9.5 rounded-[12px] flex-row items-center justify-center gap-1.5 px-1.5 bg-card"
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
              className="text-[12.5px] text-text"
              numberOfLines={1}
            >
              Post
            </AppText>
          </TouchableOpacity>

          <TouchableOpacity
            className="flex-1 min-w-0 h-9.5 rounded-[12px] flex-row items-center justify-center gap-1.5 px-1.5 bg-card"
            onPress={() => setCallPickerVisible(true)}
            activeOpacity={0.8}
            accessibilityLabel="Call family"
          >
            <Phone size={17} color={colors.primary} />
            <AppText
              type="medium"
              className="text-[12.5px] text-text"
              numberOfLines={1}
            >
              Call
            </AppText>
          </TouchableOpacity>

          <TouchableOpacity
            className="flex-1 min-w-0 h-9.5 rounded-[12px] flex-row items-center justify-center gap-1.5 px-1.5 bg-card"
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
              className="text-[12.5px] text-text"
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
          className="flex-row items-center gap-2.5 px-3.5 py-2 bg-danger-soft"
        >
          <AppText className="text-danger text-[12.5px] flex-1">
            You blocked this family — you won't get its notifications or calls.
          </AppText>
          <TouchableOpacity onPress={() => setMuteSheetVisible(true)}>
            <AppText
              type="bold"
              className="text-danger text-[12.5px]"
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
          contentContainerClassName="px-2.5 pt-2.5 gap-1"
          className="grow-[0]"
          renderItem={({ item: m }) => {
            const tint =
              m.iconColor === "primary" ? colors.primary : m.iconColor;
            const badge = family ? m.badge(family) : 0;
            return (
              <TouchableOpacity
                className="w-16.5 items-center"
                activeOpacity={0.8}
                onPress={() =>
                  family &&
                  router.push(routeForModule(m.key, family, isOwner, userId))
                }
              >
                <View
                  className="w-11 h-11 rounded-[14px] items-center justify-center"
                  style={{ backgroundColor: withAlpha(tint, 0.14) }}
                >
                  <m.Icon size={18} color={tint} />
                  {badge > 0 && (
                    <View
                      className="absolute -top-1 -right-1 min-w-4 h-4 rounded-[8px] border-[1.5px] items-center justify-center px-0.5 bg-danger border-background"
                    >
                      <AppText className="text-on-color text-[9px]">
                        {badge > 9 ? "9+" : badge}
                      </AppText>
                    </View>
                  )}
                </View>
                <AppText
                  className="text-text-muted text-[10.5px] mt-1"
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
        contentContainerClassName="px-3 py-2 gap-2"
        className="grow-[0]"
        renderItem={({ item }) => {
          const active = filter === item.key;
          return (
            <TouchableOpacity
              className={`px-3 py-1.5 rounded-[16px] ${active ? "bg-primary" : "bg-card"}`}
              onPress={() => setFilter(item.key)}
              activeOpacity={0.8}
            >
              <AppText
                type="medium"
                className={`text-[12.5px] ${active ? "text-primary-text" : "text-text-muted"}`}
              >
                {item.label}
              </AppText>
            </TouchableOpacity>
          );
        }}
      />

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
      >
        <FlatList
          ref={listRef}
          data={chronological}
          keyExtractor={(item) => item._id}
          contentContainerClassName="p-3 pb-6"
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
              <View className="items-center my-2.5">
                <View
                  className="px-3 py-1 rounded-[999px] bg-card"
                >
                  <AppText
                    type="medium"
                    className="text-text-muted text-[11.5px]"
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
                  <View className="mb-2.5">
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
                    className="flex-row mb-2"
                    style={{
                        justifyContent: isPrivate
                          ? "center"
                          : isMine
                            ? "flex-end"
                            : "flex-start",
                      }}
                  >
                    <View
                      className={`max-w-[80%] rounded-[16px] px-3.5 py-2.5 border-border ${isPrivate ? "border-dashed border" : "border-solid border-0"}`}
                      style={{ backgroundColor: isPrivate
                            ? colors.card
                            : isMine
                              ? colors.chatBubbleMine
                              : colors.chatBubbleTheirs }}
                    >
                      {isPrivate && (
                        <View className="flex-row items-center mb-1">
                          <Lock size={10} color={colors.textMuted} />
                          <AppText
                            className="text-text-muted text-[10px]"
                          >
                            {" "}
                            Only you
                          </AppText>
                        </View>
                      )}
                      <AppText
                        className="text-[14.5px]"
                        style={{ color: isPrivate
                            ? colors.text
                            : isMine
                              ? colors.chatBubbleMineText
                              : colors.chatBubbleTheirsText }}
                      >
                        {item.body}
                      </AppText>
                      <AppText
                        className="text-[10px] opacity-70 mt-1 self-end"
                        style={{ color: isPrivate
                            ? colors.textMuted
                            : isMine
                              ? colors.chatBubbleMineText
                              : colors.chatBubbleTheirsText }}
                      >
                        {formatBubbleTime(item.createdAt)}
                      </AppText>
                    </View>
                  </View>
                );
              }

              return (
                <View className="mb-2.5">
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
          className="flex-row items-end px-2.5 py-2 gap-2 bg-surface border-t-divider"
          style={[styles.composerRow, { paddingBottom: androidKeyboard > 0 ? androidKeyboard + 8 : bottomInset }]}
        >
          <TouchableOpacity
            className={`w-9.5 h-9.5 rounded-[19px] items-center justify-center ${isPrivateDraft ? "bg-primary" : "bg-card"}`}
            onPress={() => setIsPrivateDraft((v) => !v)}
            activeOpacity={0.8}
          >
            <Lock
              size={16}
              color={isPrivateDraft ? colors.primaryText : colors.textMuted}
            />
          </TouchableOpacity>

          <TextInput
            className="flex-1 rounded-[18px] px-3.5 py-2.5 max-h-25 text-[14.5px] bg-input-background text-text"
            placeholder={
              isPrivateDraft ? "Note to yourself..." : "Message the family..."
            }
            placeholderTextColor={colors.placeholder}
            value={draft}
            onChangeText={setDraft}
            multiline
          />

          <TouchableOpacity
            className={`w-10 h-10 rounded-[20px] items-center justify-center bg-primary ${draft.trim() ? "opacity-100" : "opacity-50"}`}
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
          className="flex-1 justify-end bg-overlay"
          activeOpacity={1}
          onPress={() => setCallPickerVisible(false)}
        >
          <View
            className="rounded-tl-[24px] rounded-tr-[24px] p-5 pb-8 bg-modal-background"
          >
            <AppText
              type="bold"
              style={[typeStyle.h3, { color: colors.text, marginBottom: 12 }]}
            >
              Start a call
            </AppText>

            <TouchableOpacity
              className="flex-row items-center p-3.5 rounded-[14px] bg-card"
              onPress={startWholeFamilyCall}
              activeOpacity={0.8}
            >
              <Users size={18} color={colors.primary} />
              <AppText className="text-text ml-2.5">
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
              className="max-h-55"
              renderItem={({ item }) => {
                const picked = selectedCallMembers.has(item._id);
                return (
                  <TouchableOpacity
                    className="flex-row items-center py-2.5 border-border"
                    style={styles.memberRow}
                    onPress={() => toggleCallMember(item._id)}
                    activeOpacity={0.8}
                  >
                    <AppText className="text-text flex-1">
                      {[item.firstName, item.lastName]
                        .filter(Boolean)
                        .join(" ")}
                    </AppText>
                    <View
                      className={`w-5.5 h-5.5 rounded-[6px] border-[1.5px] items-center justify-center border-border ${picked ? "bg-primary" : "bg-transparent"}`}
                    >
                      {picked && <Check size={14} color={colors.primaryText} />}
                    </View>
                  </TouchableOpacity>
                );
              }}
            />

            <TouchableOpacity
              className={`flex-row items-center p-3.5 rounded-[14px] bg-primary mt-3 ${selectedCallMembers.size ? "opacity-100" : "opacity-50"}`}
              onPress={startSelectedMembersCall}
              disabled={selectedCallMembers.size === 0}
              activeOpacity={0.8}
            >
              <Phone size={18} color={colors.primaryText} />
              <AppText className="text-primary-text ml-2.5">
                Call {selectedCallMembers.size || ""} selected
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              className="mt-3.5 self-center"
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
  header: { borderBottomWidth: StyleSheet.hairlineWidth },
  composerRow: { borderTopWidth: StyleSheet.hairlineWidth },
  memberRow: { borderBottomWidth: StyleSheet.hairlineWidth },
});
