import React, { useState, useCallback, useRef, useEffect } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  RefreshControl,
  Animated,
  Image,
  ActivityIndicator,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useDispatch, useSelector } from "react-redux";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  ChevronLeft,
  Users,
  Calendar,
  Copy,
  FileText,
  Sparkles,
  BarChart3,
  Heart,
  GitGraph,
  History,
  MapPin,
  BookOpen,
  MessageSquare,
  ShieldCheck,
  ClipboardList,
  Info,
  UserPlus,
  Clock,
  Check,
  X,
  LayoutGrid,
  List,
  Pencil,
  CheckCircle2,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import {
  getFamilyById,
  requestToJoin,
  getJoinRequests,
  acceptJoinRequest,
  declineJoinRequest,
  acceptInvite,
  declineInvite,
} from "@/src/redux/slices/familySlice";
import { AppDispatch, RootState } from "@/src/redux/store";

const { width } = Dimensions.get("window");

// ─── DESIGN SYSTEM (White Main BG with Warm Ivory/Sand Alternative) ────────
const COLORS = {
  background: "#FFFFFF",
  surfaceDark: "#FAF8F5",
  surfaceLight: "#FFFFFF",
  primary: "#EAB308",
  primaryDark: "#854D0E",
  black: "#1E1B18",
  textGrey: "#78716C",
  muted: "#A8A29E",
  unread: "#EF4444",
  border: "#EFECE6",
  borderDark: "#D6D1CB",
  white: "#FFFFFF",
};

const AVATAR_COLORS = [
  "#FACC15",
  "#A855F7",
  "#EC4899",
  "#3B82F6",
  "#10B981",
  "#F97316",
];

// ─── SHIMMER ─────────────────────────────────────────────────────────────
const ShimmerBlock = ({
  width: w,
  height,
  style,
}: {
  width: number | string;
  height: number;
  style?: any;
}) => {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, {
          toValue: 1,
          duration: 900,
          useNativeDriver: true,
        }),
        Animated.timing(anim, {
          toValue: 0,
          duration: 900,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [anim]);

  const opacity = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.3, 0.7],
  });

  return (
    <Animated.View
      style={[
        {
          width: w,
          height,
          backgroundColor: "#EFECE6",
          borderRadius: 12,
          opacity,
        },
        style,
      ]}
    />
  );
};

const ShimmerLoader = () => (
  <View style={{ paddingHorizontal: 24, paddingTop: 40, alignItems: "center" }}>
    <ShimmerBlock width={96} height={96} style={{ borderRadius: 48 }} />
    <ShimmerBlock width={160} height={24} style={{ marginTop: 20 }} />
    <ShimmerBlock
      width={110}
      height={20}
      style={{ marginTop: 12, borderRadius: 10 }}
    />
    <View style={{ flexDirection: "row", gap: 16, marginTop: 28 }}>
      <ShimmerBlock width={90} height={70} style={{ borderRadius: 18 }} />
      <ShimmerBlock width={90} height={70} style={{ borderRadius: 18 }} />
      <ShimmerBlock width={90} height={70} style={{ borderRadius: 18 }} />
    </View>
    <ShimmerBlock
      width="100%"
      height={80}
      style={{ marginTop: 28, borderRadius: 20 }}
    />
  </View>
);

// ─── AVATAR STACK ────────────────────────────────────────────────────────
const AvatarStack = ({
  members = [],
  max = 4,
}: {
  members: any[];
  max?: number;
}) => {
  const visible = members.slice(0, max);
  const remaining = members.length > max ? members.length - max : 0;

  const getInitials = (m: any) => {
    const f = m?.firstName || m?.user?.firstName || "";
    const l = m?.lastName || m?.user?.lastName || "";
    return `${f.charAt(0)}${l.charAt(0)}`.toUpperCase() || "?";
  };

  const getPhoto = (m: any) =>
    m?.profilePicture || m?.user?.profilePicture || null;

  return (
    <View style={styles.avatarStack}>
      {visible.map((m, i) => {
        const photo = getPhoto(m);
        return (
          <View
            key={m?._id || i}
            style={[
              styles.stackCircle,
              {
                backgroundColor: AVATAR_COLORS[i % AVATAR_COLORS.length],
                marginLeft: i === 0 ? 0 : -10,
                zIndex: max - i,
              },
            ]}
          >
            {photo ? (
              <Image source={{ uri: photo }} style={styles.stackImage} />
            ) : (
              <AppText type="bold" style={styles.stackInitials}>
                {getInitials(m)}
              </AppText>
            )}
          </View>
        );
      })}
      {remaining > 0 && (
        <View
          style={[styles.stackCircle, styles.stackMore, { marginLeft: -10 }]}
        >
          <AppText type="bold" style={styles.stackMoreText}>
            +{remaining > 9 ? "9" : remaining}
          </AppText>
        </View>
      )}
    </View>
  );
};

// ─── FEATURE ITEM ────────────────────────────────────────────────────────
const FeatureItem = ({ icon, label, onPress, badge, isGrid }: any) => {
  if (!isGrid) {
    return (
      <TouchableOpacity
        style={styles.listItem}
        onPress={onPress}
        activeOpacity={0.7}
      >
        <View style={styles.iconWrapper}>
          <View style={styles.featureIconBox}>{icon}</View>
          {badge > 0 && (
            <View style={styles.badge}>
              <AppText style={styles.badgeText}>
                {badge > 99 ? "99+" : badge}
              </AppText>
            </View>
          )}
        </View>
        <AppText type="bold" style={styles.listLabel} numberOfLines={1}>
          {label}
        </AppText>
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      style={styles.gridItem}
      onPress={onPress}
      activeOpacity={0.75}
    >
      <View style={styles.iconWrapper}>
        <View style={styles.gridIconBox}>{icon}</View>
        {badge > 0 && (
          <View style={styles.badge}>
            <AppText style={styles.badgeText}>
              {badge > 99 ? "99+" : badge}
            </AppText>
          </View>
        )}
      </View>
      <AppText type="medium" style={styles.gridLabel} numberOfLines={1}>
        {label}
      </AppText>
    </TouchableOpacity>
  );
};

// ─── COPY TOAST (Bottom Modal) ───────────────────────────────────────────
const CopyToast = ({
  visible,
  onHide,
}: {
  visible: boolean;
  onHide: () => void;
}) => {
  const translateY = useRef(new Animated.Value(100)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: true,
          tension: 65,
          friction: 11,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 220,
          useNativeDriver: true,
        }),
      ]).start();

      const timer = setTimeout(() => {
        Animated.parallel([
          Animated.timing(translateY, {
            toValue: 100,
            duration: 280,
            useNativeDriver: true,
          }),
          Animated.timing(opacity, {
            toValue: 0,
            duration: 220,
            useNativeDriver: true,
          }),
        ]).start(() => onHide());
      }, 2200);

      return () => clearTimeout(timer);
    }
  }, [visible, translateY, opacity, onHide]);

  if (!visible) return null;

  return (
    <View style={styles.toastOverlay} pointerEvents="none">
      <Animated.View
        style={[
          styles.toastContainer,
          { opacity, transform: [{ translateY }] },
        ]}
      >
        <View style={styles.toastIconWrap}>
          <CheckCircle2 size={22} color="#059669" strokeWidth={2.5} />
        </View>
        <AppText type="bold" style={styles.toastText}>
          Invite code copied
        </AppText>
      </Animated.View>
    </View>
  );
};

// ─── MAIN ────────────────────────────────────────────────────────────────
const FamilyDetailPage = () => {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { user } = useSelector((state: RootState) => state.user);

  const [familyData, setFamilyData] = useState<any>(null);
  const [joinRequests, setJoinRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isGridView, setIsGridView] = useState(true);
  const [showCopyToast, setShowCopyToast] = useState(false);

  // Action-specific loading states
  const [isRequestingJoin, setIsRequestingJoin] = useState(false);
  const [isHandlingInvite, setIsHandlingInvite] = useState<
    "accept" | "decline" | null
  >(null);
  const [actioningRequestId, setActioningRequestId] = useState<string | null>(
    null
  );

  const cacheKey = `family_${id}`;

  const saveToCache = async (data: any) => {
    try {
      await AsyncStorage.setItem(cacheKey, JSON.stringify(data));
    } catch {}
  };

  const loadFromCache = async () => {
    try {
      const cached = await AsyncStorage.getItem(cacheKey);
      if (cached) {
        setFamilyData(JSON.parse(cached));
        setLoading(false);
        return true;
      }
    } catch {}
    return false;
  };

  const fetchInitialData = async (isSilent = false) => {
    if (!id) return;
    try {
      if (!isSilent) setLoading(true);
      const response: any = await dispatch(
        getFamilyById(id as string)
      ).unwrap();
      setFamilyData(response);
      await saveToCache(response);

      if (response.isOwner) {
        const requests = await dispatch(getJoinRequests(id as string)).unwrap();
        setJoinRequests(requests || []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      const init = async () => {
        const hasCache = await loadFromCache();
        fetchInitialData(hasCache);
      };
      init();
    }, [id])
  );

  const handleCopyCode = async () => {
    if (!familyData?.family?.inviteCode) return;
    await Clipboard.setStringAsync(familyData.family.inviteCode);
    setShowCopyToast(true);
  };

  const handleJoinRequest = async () => {
    if (isRequestingJoin) return;
    try {
      setIsRequestingJoin(true);
      await dispatch(requestToJoin(id as string)).unwrap();
      await fetchInitialData(true);
    } catch (e) {
      console.error(e);
    } finally {
      setIsRequestingJoin(false);
    }
  };

  const handleInviteResponse = async (action: "accept" | "decline") => {
    if (isHandlingInvite) return;
    try {
      setIsHandlingInvite(action);
      if (action === "accept") {
        await dispatch(acceptInvite(id as string)).unwrap();
      } else {
        await dispatch(declineInvite(id as string)).unwrap();
      }
      await fetchInitialData(true);
    } catch (e) {
      console.error(e);
    } finally {
      setIsHandlingInvite(null);
    }
  };

  const handleOwnerAction = async (
    userId: string,
    action: "accept" | "decline"
  ) => {
    if (actioningRequestId) return;
    try {
      setActioningRequestId(userId);
      if (action === "accept") {
        await dispatch(
          acceptJoinRequest({ familyId: id as string, userId })
        ).unwrap();
      } else {
        await dispatch(
          declineJoinRequest({ familyId: id as string, userId })
        ).unwrap();
      }
      await fetchInitialData(true);
    } catch (e) {
      console.error(e);
    } finally {
      setActioningRequestId(null);
    }
  };

  const getFeatures = (family: any, isOwner: boolean) => {
    const fId = family._id;
    const type = family.familyType;
    const params = {
      familyId: fId,
      familyName: family.familyName,
      familyCode: family.inviteCode,
      isOwner: String(isOwner),
      currentMembers: JSON.stringify(family.members || []),
    };

    const summary = family.unreadSummary || {};
    const contentStatus = family.contentStatus || [];
    const getBadge = (t: string) =>
      contentStatus.find((c: any) => c.type === t)?.unreadCount || 0;

    const navigateToContent = (contentType: string) => {
      router.push({
        pathname: "/family/contents/content-management",
        params: { ...params, contentType },
      });
    };

    const modules: any = {
      invite: {
        label: "Invite",
        icon: <UserPlus size={26} color={COLORS.primary} />,
        badge: 0,
        onPress: () => router.push({ pathname: "/family/invite", params }),
      },
      news: {
        label: "News",
        icon: <FileText size={26} color={COLORS.primary} />,
        badge: summary.news || 0,
        onPress: () => router.push({ pathname: "/family/news/news", params }),
      },
      tasks: {
        label: "Tasks",
        icon: <ClipboardList size={26} color="#10B981" />,
        badge: summary.tasks || getBadge("Task") || 0,
        onPress: () => router.push({ pathname: "/family/tasks/tasks", params }),
      },
      keydates: {
        label: "Key Dates",
        icon: <Calendar size={26} color="#F59E0B" />,
        badge: getBadge("Key Date") || 0,
        onPress: () =>
          router.push({
            pathname: "/family/keydates",
            params: {
              familyId: fId,
              contentType: "Key Date",
              isOwner: String(isOwner),
            },
          }),
      },
      reports: {
        label: "Reports",
        icon: <BarChart3 size={26} color="#6366F1" />,
        badge: summary.reports || 0,
        onPress: () =>
          router.push({
            pathname: "/family/reports",
            params: { ...params, userId: user?._id || user?.id },
          }),
      },
      suggestions: {
        label: "Resolutions",
        icon: <MessageSquare size={26} color="#F59E0B" />,
        badge: getBadge("Resolution"),
        onPress: () => navigateToContent("Resolution"),
      },
      polls: {
        label: "Polls",
        icon: <BarChart3 size={26} color="#8B5CF6" />,
        badge: summary.polls || 0,
        onPress: () => router.push({ pathname: "/family/polls/polls", params }),
      },
      tree: {
        label: "Tree",
        icon: <GitGraph size={26} color="#059669" />,
        badge: getBadge("Family Tree"),
        onPress: () => navigateToContent("Family Tree"),
      },
      history: {
        label: "History",
        icon: <History size={26} color="#7C3AED" />,
        badge: getBadge("History"),
        onPress: () => navigateToContent("History"),
      },
      village: {
        label: "Village",
        icon: <MapPin size={26} color="#D97706" />,
        badge: getBadge("My Village"),
        onPress: () => navigateToContent("My Village"),
      },
      traditions: {
        label: "Traditions",
        icon: <ShieldCheck size={26} color="#DC2626" />,
        badge: getBadge("Village Tradition"),
        onPress: () => navigateToContent("Village Tradition"),
      },
      safety: {
        label: "Safety Net",
        icon: <ShieldCheck size={26} color="#F43F5E" />,
        badge: getBadge("Safety Net"),
        onPress: () =>
          router.push({ pathname: "/(routers)/family/SafetyNetPage", params }),
      },
      language: {
        label: "Language",
        icon: <BookOpen size={26} color="#2563EB" />,
        badge: getBadge("Language Lesson"),
        onPress: () => navigateToContent("Language Lesson"),
      },
      donations: {
        label: "Donations",
        icon: <Heart size={26} color="#EF4444" />,
        badge: summary.donations || 0,
        onPress: () => router.push({ pathname: "/family/donations", params }),
      },
    };

    const mapping: any = {
      "Nuclear Family": [
        modules.news,
        modules.suggestions,
        modules.tasks,
        modules.keydates,
        modules.tree,
        modules.history,
        modules.village,
        modules.traditions,
        modules.language,
        modules.polls,
        modules.donations,
        modules.safety,
        modules.invite,
      ],
      "Extended Family": [
        modules.news,
        modules.suggestions,
        modules.history,
        modules.village,
        modules.traditions,
        modules.language,
        modules.polls,
        modules.donations,
        modules.tasks,
        modules.keydates,
        modules.safety,
        modules.invite,
      ],
      "Workplace Team": [
        modules.news,
        modules.suggestions,
        modules.tasks,
        modules.reports,
        modules.polls,
        modules.donations,
        modules.invite,
      ],
      "Religious Group": [
        modules.news,
        modules.suggestions,
        modules.keydates,
        modules.polls,
        modules.donations,
        modules.invite,
      ],
      Community: [
        modules.news,
        modules.suggestions,
        modules.history,
        modules.village,
        modules.traditions,
        modules.language,
        modules.polls,
        modules.donations,
        modules.invite,
      ],
      Others: [
        modules.news,
        modules.suggestions,
        modules.tasks,
        modules.reports,
        modules.polls,
        modules.donations,
        modules.keydates,
        modules.safety,
        modules.invite,
      ],
    };

    return (
      mapping[type] || [
        modules.news,
        modules.suggestions,
        modules.tasks,
        modules.polls,
        modules.invite,
      ]
    );
  };

  if (loading && !familyData) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.headerBtn}
          >
            <ChevronLeft size={24} color={COLORS.black} />
          </TouchableOpacity>
          <View style={{ width: 42 }} />
        </View>
        <ShimmerLoader />
      </SafeAreaView>
    );
  }

  if (!familyData || !user) return null;

  const { family, isOwner } = familyData;
  const isMember = family.isMember || isOwner;
  const hasRequested = family.isJoinRequestSent;
  const isInvited = family.isInviteSent;
  const features = getFeatures(family, isOwner);
  const members = family.members || [];

  return (
    <SafeAreaView style={styles.container}>
      {/* HEADER */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.headerBtn}
        >
          <ChevronLeft size={24} color={COLORS.black} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setIsGridView(!isGridView)}
          style={styles.headerBtn}
        >
          {isGridView ? (
            <List size={22} color={COLORS.black} />
          ) : (
            <LayoutGrid size={22} color={COLORS.black} />
          )}
        </TouchableOpacity>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 48 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              fetchInitialData(true);
            }}
            tintColor={COLORS.primary}
          />
        }
      >
        {/* ── PROFILE HERO ── */}
        <View style={styles.hero}>
          <View style={styles.avatarWrap}>
            <View style={styles.avatar}>
              <Users size={38} color={COLORS.primary} />
            </View>
          </View>
          <AppText type="bold" style={styles.familyName}>
            {family.familyName}
          </AppText>
          <AppText style={styles.familyMeta}>
            {family.familyType} · {members.length} members
          </AppText>

          {members.length > 0 && (
            <View style={styles.mutualsRow}>
              <AvatarStack members={members} max={4} />
              <AppText style={styles.mutualsText} numberOfLines={1}>
                {members
                  .slice(0, 3)
                  .map((m: any) => m.firstName || m.user?.firstName || "Member")
                  .join(", ")}
                {members.length > 3 ? ` & ${members.length - 3} more` : ""}
              </AppText>
            </View>
          )}

          {isMember && (
            <View style={styles.actionRow}>
              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() =>
                  router.push({
                    pathname: "/family/members",
                    params: {
                      members: JSON.stringify(members),
                      familyId: family._id,
                    },
                  })
                }
              >
                <Users size={24} color={COLORS.primary} />
                <AppText type="medium" style={styles.actionLabel}>
                  Members
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() =>
                  router.push({
                    pathname: "/(routers)/family/SanctuaryAI",
                    params: {
                      familyId: family._id,
                      familyData: JSON.stringify(familyData),
                    },
                  })
                }
              >
                <Sparkles size={24} color={COLORS.primary} />
                <AppText type="medium" style={styles.actionLabel}>
                  AI
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() =>
                  router.push({
                    pathname: "/(routers)/family/EditFamily",
                    params: {
                      familyId: family._id,
                      family: familyData,
                    },
                  })
                }
              >
                <Pencil size={24} color={COLORS.primary} />
                <AppText type="medium" style={styles.actionLabel}>
                  Edit
                </AppText>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* ── CONTENT SHEET CONTAINER ── */}
        <View style={styles.contentSheet}>
          {!isMember && (
            <View style={styles.statusCard}>
              {isInvited ? (
                <>
                  <Sparkles size={40} color={COLORS.primary} />
                  <AppText type="bold" style={styles.statusTitle}>
                    You're Invited!
                  </AppText>
                  <AppText style={styles.statusSub}>
                    Accept the invite to join this circle.
                  </AppText>
                  <TouchableOpacity
                    style={[
                      styles.primaryBtn,
                      isHandlingInvite && styles.btnDisabled,
                    ]}
                    onPress={() => handleInviteResponse("accept")}
                    disabled={!!isHandlingInvite}
                  >
                    {isHandlingInvite === "accept" ? (
                      <ActivityIndicator
                        size="small"
                        color={COLORS.primaryDark}
                      />
                    ) : (
                      <AppText type="bold" style={styles.primaryBtnText}>
                        Accept Invite
                      </AppText>
                    )}
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.outlineBtn,
                      isHandlingInvite && styles.btnDisabled,
                    ]}
                    onPress={() => handleInviteResponse("decline")}
                    disabled={!!isHandlingInvite}
                  >
                    {isHandlingInvite === "decline" ? (
                      <ActivityIndicator size="small" color="#EF4444" />
                    ) : (
                      <AppText type="bold" style={{ color: "#EF4444" }}>
                        Decline
                      </AppText>
                    )}
                  </TouchableOpacity>
                </>
              ) : hasRequested ? (
                <>
                  <Clock size={40} color={COLORS.muted} />
                  <AppText type="bold" style={styles.statusTitle}>
                    Awaiting Entry
                  </AppText>
                  <AppText style={styles.statusSub}>
                    Your request is pending approval.
                  </AppText>
                </>
              ) : (
                <>
                  <Users size={40} color={COLORS.black} />
                  <AppText type="bold" style={styles.statusTitle}>
                    Private Circle
                  </AppText>
                  <AppText style={styles.statusSub}>
                    Request access to join this family circle.
                  </AppText>
                  <TouchableOpacity
                    style={[
                      styles.primaryBtn,
                      isRequestingJoin && styles.btnDisabled,
                    ]}
                    onPress={handleJoinRequest}
                    disabled={isRequestingJoin}
                  >
                    {isRequestingJoin ? (
                      <ActivityIndicator
                        size="small"
                        color={COLORS.primaryDark}
                      />
                    ) : (
                      <AppText type="bold" style={styles.primaryBtnText}>
                        Request Access
                      </AppText>
                    )}
                  </TouchableOpacity>
                </>
              )}
            </View>
          )}

          {isMember && (
            <>
              {/* Invite Code (Owner) */}
              {isOwner && (
                <View style={styles.inviteCard}>
                  <View style={styles.inviteHeader}>
                    <AppText
                      type="bold"
                      style={{ color: "#854D0E", fontSize: 13 }}
                    >
                      Invite Code
                    </AppText>
                    <Info size={14} color="#854D0E" />
                  </View>
                  <TouchableOpacity
                    style={styles.codeRow}
                    onPress={handleCopyCode}
                    activeOpacity={0.8}
                  >
                    <AppText type="bold" style={styles.codeText}>
                      {family.inviteCode}
                    </AppText>
                    <View style={styles.copyBtn}>
                      <Copy size={16} color={COLORS.white} />
                    </View>
                  </TouchableOpacity>
                </View>
              )}

              {/* Join Requests */}
              {isOwner && joinRequests.length > 0 && (
                <View style={{ marginTop: 8 }}>
                  <AppText
                    type="bold"
                    style={[styles.sectionTitle, { paddingHorizontal: 16 }]}
                  >
                    Entry Requests
                  </AppText>
                  {joinRequests.map((req) => {
                    const isActioning = actioningRequestId === req._id;
                    return (
                      <View key={req._id} style={styles.reqCard}>
                        <View style={{ flex: 1 }}>
                          <AppText type="bold">
                            {req.firstName} {req.lastName}
                          </AppText>
                          <AppText
                            style={{ fontSize: 13, color: COLORS.textGrey }}
                          >
                            {req.email}
                          </AppText>
                        </View>
                        <View style={{ flexDirection: "row", gap: 8 }}>
                          <TouchableOpacity
                            style={[
                              styles.acceptIcon,
                              isActioning && styles.btnDisabled,
                            ]}
                            onPress={() => handleOwnerAction(req._id, "accept")}
                            disabled={!!actioningRequestId}
                          >
                            {isActioning ? (
                              <ActivityIndicator size="small" color="#FFF" />
                            ) : (
                              <Check size={18} color="#FFF" />
                            )}
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[
                              styles.declineIcon,
                              isActioning && styles.btnDisabled,
                            ]}
                            onPress={() =>
                              handleOwnerAction(req._id, "decline")
                            }
                            disabled={!!actioningRequestId}
                          >
                            {isActioning ? (
                              <ActivityIndicator size="small" color="#FFF" />
                            ) : (
                              <X size={18} color="#FFF" />
                            )}
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}

              {/* Modules Header */}
              <View style={styles.sectionHeader}>
                <AppText type="bold" style={styles.sectionTitle}>
                  Circle Modules
                </AppText>
                <AppText style={{ color: COLORS.textGrey, fontSize: 13 }}>
                  {features.length}
                </AppText>
              </View>

              {/* Modules Grid / List */}
              <View
                style={isGridView ? styles.featureGrid : styles.featureList}
              >
                {features.map((f: any, i: number) => (
                  <FeatureItem key={i} {...f} isGrid={isGridView} />
                ))}
              </View>
            </>
          )}
        </View>
      </ScrollView>

      {/* Bottom Copy Toast */}
      <CopyToast
        visible={showCopyToast}
        onHide={() => setShowCopyToast(false)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: COLORS.background,
  },
  headerBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: COLORS.surfaceDark,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  hero: {
    alignItems: "center",
    paddingTop: 8,
    paddingBottom: 24,
    backgroundColor: COLORS.background,
    paddingHorizontal: 16,
  },
  avatarWrap: {
    marginBottom: 16,
  },
  avatar: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: COLORS.surfaceDark,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  familyName: {
    fontSize: 26,
    color: COLORS.black,
    letterSpacing: -0.5,
  },
  familyMeta: {
    fontSize: 14,
    color: COLORS.textGrey,
    marginTop: 6,
  },
  mutualsRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 16,
    paddingHorizontal: 12,
    gap: 10,
  },
  mutualsText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textGrey,
  },
  avatarStack: {
    flexDirection: "row",
    alignItems: "center",
  },
  stackCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: COLORS.background,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  stackImage: {
    width: "100%",
    height: "100%",
  },
  stackInitials: {
    fontSize: 10,
    color: COLORS.black,
  },
  stackMore: {
    backgroundColor: COLORS.primary,
  },
  stackMoreText: {
    fontSize: 10,
    color: COLORS.primaryDark,
  },
  actionRow: {
    flexDirection: "row",
    marginTop: 24,
    gap: 12,
    width: "100%",
  },
  actionBtn: {
    flex: 1,
    backgroundColor: COLORS.surfaceDark,
    borderRadius: 18,
    paddingVertical: 14,
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  actionLabel: {
    fontSize: 13,
    color: COLORS.black,
  },
  contentSheet: {
    backgroundColor: COLORS.surfaceLight,
    paddingTop: 8,
    minHeight: 600,
    paddingBottom: 40,
  },
  statusCard: {
    margin: 20,
    padding: 28,
    backgroundColor: COLORS.surfaceDark,
    borderRadius: 24,
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  statusTitle: {
    fontSize: 20,
    color: COLORS.black,
  },
  statusSub: {
    textAlign: "center",
    color: COLORS.textGrey,
    lineHeight: 20,
    marginBottom: 8,
  },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    width: "100%",
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: "center",
    marginTop: 8,
    minHeight: 52,
    justifyContent: "center",
  },
  primaryBtnText: {
    color: COLORS.primaryDark,
    fontSize: 16,
  },
  outlineBtn: {
    width: "100%",
    paddingVertical: 14,
    borderRadius: 16,
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: "#EF4444",
    marginTop: 8,
    minHeight: 50,
    justifyContent: "center",
  },
  btnDisabled: {
    opacity: 0.6,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    marginTop: 12,
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 17,
    color: COLORS.black,
    letterSpacing: -0.2,
  },
  featureGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: 16,
    justifyContent: "space-between",
  },
  featureList: {
    paddingHorizontal: 16,
    gap: 10,
  },
  gridItem: {
    width: (width - 32 - 16) / 3,
    backgroundColor: COLORS.surfaceDark,
    borderRadius: 20,
    paddingVertical: 18,
    paddingHorizontal: 6,
    alignItems: "center",
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.02,
    shadowRadius: 4,
    elevation: 1,
  },
  gridIconBox: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: COLORS.surfaceLight,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  gridLabel: {
    fontSize: 12,
    color: COLORS.black,
    marginTop: 10,
    textAlign: "center",
  },
  listItem: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.surfaceDark,
    borderRadius: 18,
    padding: 14,
    gap: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  featureIconBox: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: COLORS.surfaceLight,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  listLabel: {
    fontSize: 15,
    color: COLORS.black,
    flex: 1,
  },
  iconWrapper: {
    position: "relative",
  },
  badge: {
    position: "absolute",
    top: -5,
    right: -5,
    backgroundColor: COLORS.unread,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
    borderWidth: 2,
    borderColor: COLORS.surfaceLight,
  },
  badgeText: {
    color: "#FFF",
    fontSize: 10,
    fontWeight: "700",
  },
  inviteCard: {
    marginHorizontal: 16,
    marginBottom: 16,
    padding: 16,
    backgroundColor: "#FEFCE8",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#FEF08A",
  },
  inviteHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  codeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.surfaceLight,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#FEF08A",
  },
  codeText: {
    fontSize: 20,
    color: "#854D0E",
    letterSpacing: 3,
  },
  copyBtn: {
    backgroundColor: COLORS.primary,
    padding: 10,
    borderRadius: 10,
  },
  reqCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.surfaceDark,
    marginHorizontal: 16,
    marginBottom: 10,
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  acceptIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#10B981",
    alignItems: "center",
    justifyContent: "center",
  },
  declineIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#EF4444",
    alignItems: "center",
    justifyContent: "center",
  },
  toastOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: "center",
    paddingBottom: 36,
    zIndex: 999,
  },
  toastContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1E1B18",
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 100,
    gap: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 10,
    borderWidth: 1,
    borderColor: "#292524",
  },
  toastIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#065F46",
    alignItems: "center",
    justifyContent: "center",
  },
  toastText: {
    fontSize: 15,
    color: "#FFFFFF",
    letterSpacing: -0.2,
  },
});

export default FamilyDetailPage;
