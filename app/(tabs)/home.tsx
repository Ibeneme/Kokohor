import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  RefreshControl,
  Animated,
  Alert,
  Dimensions,
  Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect} from "expo-router";
import { useDispatch, useSelector } from "react-redux";
import {
  Plus,
  Search,
  Users,
  ChevronRight,
  Bell,
  Sparkles,
  Hash,
  ArrowRight,
  Crown,
  ShieldCheck,
  Fingerprint,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import {
  getFamilies,
  getFamilyByInviteCode,
} from "@/src/redux/slices/familySlice";
import { fetchUserProfile } from "@/src/redux/slices/userSlice";
import { AppDispatch, RootState } from "@/src/redux/store";
import { fetchNotifications } from "@/src/redux/slices/notificationSlice";

const { width } = Dimensions.get("window");
const GRID_SPACING = 14;
const COLUMN_WIDTH = (width - 48 - GRID_SPACING) / 2;

const COLORS = {
  primary: "#FACC15",
  black: "#111827",
  background: "#F4F5F7",
  surface: "#FFFFFF",
  border: "#E5E7EB",
  textGrey: "#6B7280",
  unread: "#EF4444",
  muted: "#9CA3AF",
};

const FAMILY_COLORS = ["#A855F7", "#EC4899", "#F97316", "#3B82F6", "#10B981"];
const AVATAR_COLORS = [
  "#FACC15",
  "#A855F7",
  "#EC4899",
  "#3B82F6",
  "#10B981",
  "#F97316",
];

// ---------- Native Animated Shimmer Component ----------
const ShimmerPlaceholder = ({ style }: { style?: any }) => {
  const animatedValue = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const shimmerAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(animatedValue, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: true,
        }),
        Animated.timing(animatedValue, {
          toValue: 0,
          duration: 1000,
          useNativeDriver: true,
        }),
      ])
    );
    shimmerAnimation.start();
    return () => shimmerAnimation.stop();
  }, [animatedValue]);

  const opacity = animatedValue.interpolate({
    inputRange: [0, 1],
    outputRange: [0.35, 0.85],
  });

  return <Animated.View style={[styles.shimmerBase, style, { opacity }]} />;
};

// ---------- Full Home Screen Skeleton Loader ----------
const HomeSkeletonLoader = () => (
  <View style={styles.skeletonWrapper}>
    <View style={styles.skeletonHeader}>
      <View>
        <ShimmerPlaceholder
          style={{ width: 80, height: 14, borderRadius: 4, marginBottom: 8 }}
        />
        <ShimmerPlaceholder
          style={{ width: 140, height: 26, borderRadius: 6 }}
        />
      </View>
      <ShimmerPlaceholder style={{ width: 46, height: 46, borderRadius: 16 }} />
    </View>

    <ShimmerPlaceholder
      style={{
        width: 180,
        height: 28,
        borderRadius: 6,
        marginTop: 24,
        marginBottom: 18,
      }}
    />
    <ShimmerPlaceholder
      style={{ width: "100%", height: 52, borderRadius: 18, marginBottom: 20 }}
    />
    <ShimmerPlaceholder
      style={{ width: "100%", height: 68, borderRadius: 20, marginBottom: 20 }}
    />
    <ShimmerPlaceholder
      style={{ width: "100%", height: 120, borderRadius: 22, marginBottom: 16 }}
    />
    <ShimmerPlaceholder
      style={{ width: "100%", height: 78, borderRadius: 22, marginBottom: 28 }}
    />

    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        marginBottom: 14,
      }}
    >
      <ShimmerPlaceholder style={{ width: 100, height: 18, borderRadius: 4 }} />
      <ShimmerPlaceholder style={{ width: 50, height: 18, borderRadius: 4 }} />
    </View>

    <View style={{ gap: 12 }}>
      <ShimmerPlaceholder
        style={{ width: "100%", height: 80, borderRadius: 20 }}
      />
      <ShimmerPlaceholder
        style={{ width: "100%", height: 80, borderRadius: 20 }}
      />
      <ShimmerPlaceholder
        style={{ width: "100%", height: 80, borderRadius: 20 }}
      />
    </View>
  </View>
);

// ---------- Avatar Stack Component ----------
const AvatarStack = ({
  members = [],
  maxVisible = 3,
}: {
  members: any[];
  maxVisible?: number;
}) => {
  const safeMembers = Array.isArray(members) ? members : [];
  const total = safeMembers.length;
  const visible = safeMembers.slice(0, maxVisible);
  const remaining = total > maxVisible ? total - maxVisible : 0;

  const getInitials = (member: any) => {
    const first =
      member?.firstName ||
      member?.user?.firstName ||
      member?.name?.split(" ")[0] ||
      "";
    const last =
      member?.lastName ||
      member?.user?.lastName ||
      member?.name?.split(" ")[1] ||
      "";
    return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase() || "?";
  };

  const getPhoto = (member: any) => {
    return (
      member?.profilePicture ||
      member?.user?.profilePicture ||
      member?.avatar ||
      null
    );
  };

  if (total === 0) {
    return (
      <View style={styles.avatarStack}>
        <View style={[styles.avatarCircle, { backgroundColor: "#E5E7EB" }]}>
          <Users size={14} color={COLORS.muted} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.avatarStack}>
      {visible.map((member, idx) => {
        const photo = getPhoto(member);
        const initials = getInitials(member);
        const bg = AVATAR_COLORS[idx % AVATAR_COLORS.length];
        return (
          <View
            key={member?._id || idx}
            style={[
              styles.avatarCircle,
              {
                backgroundColor: bg,
                marginLeft: idx === 0 ? 0 : -10,
                zIndex: maxVisible - idx,
              },
            ]}
          >
            {photo ? (
              <Image source={{ uri: photo }} style={styles.avatarImage} />
            ) : (
              <AppText type="bold" style={styles.avatarInitials}>
                {initials}
              </AppText>
            )}
          </View>
        );
      })}

      {remaining > 0 && (
        <View
          style={[
            styles.avatarCircle,
            styles.avatarMore,
            { marginLeft: -10, zIndex: 0 },
          ]}
        >
          <AppText type="bold" style={styles.avatarMoreText}>
            {total > 10 ? "10+" : `+${remaining}`}
          </AppText>
        </View>
      )}
    </View>
  );
};

const HomePage = () => {
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();

  const familyState = useSelector((state: RootState) => state.family);
  const families = familyState?.families || [];

  const { user } = useSelector((state: RootState) => state.user);
  const { unreadCount: globalNotificationsCount } = useSelector(
    (state: RootState) => state.notifications
  );

  const [isSyncing, setIsSyncing] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [localSearch, setLocalSearch] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [isSearchingCode, setIsSearchingCode] = useState(false);
  const [currentQuote, setCurrentQuote] = useState(
    "Your heritage preservation starts here."
  );
  const [isGridView, setIsGridView] = useState(false);

  const fadeAnim = useRef(new Animated.Value(1)).current;

  const syncData = async (showShimmer = true) => {
    if (showShimmer) setIsSyncing(true);
    try {
      await Promise.all([
        dispatch(getFamilies()),
        dispatch(fetchUserProfile()),
        dispatch(fetchNotifications()),
      ]);
    } catch (error) {
      console.error("Failed to sync home data:", error);
    } finally {
      setIsSyncing(false);
      setIsRefreshing(false);
    }
  };

  // Silently update data every time the screen comes into focus
  useFocusEffect(
    useCallback(() => {
      // Only show full skeleton on first load when there is no data yet
      syncData(families.length === 0);
    }, [families.length])
  );

  const onRefresh = () => {
    setIsRefreshing(true);
    syncData(false);
  };

  const handleJoinByCode = async () => {
    const trimmedCode = inviteCode.trim();
    if (!trimmedCode) return;
    setIsSearchingCode(true);
    try {
      const result = await dispatch(
        getFamilyByInviteCode(trimmedCode)
      ).unwrap();
      router.push(`/(routers)/family/${result?.family._id}`);
      setInviteCode("");
    } catch (err: any) {
      Alert.alert("Invalid Entry", "The invite code provided is incorrect.");
    } finally {
      setIsSearchingCode(false);
    }
  };

  const filteredFamilies = families.filter((f) =>
    f?.familyName?.toLowerCase().includes(localSearch.toLowerCase())
  );

  if (isSyncing && families.length === 0) {
    return (
      <SafeAreaView style={styles.container}>
        <HomeSkeletonLoader />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <Animated.View style={{ opacity: fadeAnim, flex: 1 }}>
        {/* Header */}
        <View style={styles.header}>
          <View>
            <AppText style={styles.greeting} type="regular">
              Hi, welcome
            </AppText>
            <View style={styles.userGreet}>
              <AppText type="bold" style={styles.userName}>
                {user?.firstName || "Hello"}
              </AppText>
              <Crown size={18} color={COLORS.black} style={{ marginLeft: 6 }} />
            </View>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity
              style={[styles.headerBtn, styles.notifBtn]}
              onPress={() => router.push("/(tabs)/notifications")}
              activeOpacity={0.7}
            >
              <Bell size={20} color={COLORS.black} />
              {globalNotificationsCount > 0 && (
                <View style={styles.notifBadge} />
              )}
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={onRefresh}
              tintColor={COLORS.black}
            />
          }
        >
          <AppText type="bold" style={styles.pageTitle}>
            Your Family Circles
          </AppText>

          {/* Search */}
          <View style={styles.searchRow}>
            <View style={styles.searchBox}>
              <Search size={18} color={COLORS.muted} />
              <TextInput
                placeholder="Search families..."
                style={styles.searchInput}
                value={localSearch}
                onChangeText={setLocalSearch}
                placeholderTextColor={COLORS.muted}
              />
            </View>
          </View>

          {/* Quote */}
          <View style={styles.quoteBox}>
            <View style={styles.quoteIcon}>
              <Sparkles size={16} color={COLORS.black} />
            </View>
            <AppText style={styles.quoteText} type="medium">
              {currentQuote}
            </AppText>
          </View>

          {/* Join by Invite */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionLabelRow}>
              <ShieldCheck size={15} color={COLORS.black} />
              <AppText type="bold" style={styles.sectionLabel}>
                Join by Invite Code
              </AppText>
            </View>

            <View style={styles.inviteRow}>
              <View style={styles.inviteInputWrap}>
                <Hash size={18} color={COLORS.muted} />
                <TextInput
                  placeholder="Enter invite code"
                  style={styles.inviteInput}
                  value={inviteCode}
                  onChangeText={setInviteCode}
                  placeholderTextColor={COLORS.muted}
                  autoCapitalize="characters"
                />
              </View>

              <TouchableOpacity
                style={styles.inviteGoBtn}
                onPress={handleJoinByCode}
                activeOpacity={0.85}
              >
                {isSearchingCode ? (
                  <ShimmerPlaceholder
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: 10,
                      backgroundColor: COLORS.black,
                    }}
                  />
                ) : (
                  <ArrowRight size={20} color={COLORS.black} />
                )}
              </TouchableOpacity>
            </View>
          </View>

          {/* Create Family - reduced size */}
          <TouchableOpacity
            style={styles.createBtn}
            onPress={() => router.push("/(routers)/family/CreateFamily")}
            activeOpacity={0.85}
          >
            <View style={styles.createLeft}>
              <View style={styles.createIconBox}>
                <Plus size={16} color={COLORS.black} />
              </View>
              <View>
                <AppText type="bold" style={styles.createBtnText}>
                  Start a New Family Circle
                </AppText>
                <AppText style={styles.createSubText}>
                  Create your own sanctuary
                </AppText>
              </View>
            </View>

            <Fingerprint size={16} color={COLORS.primary} />
          </TouchableOpacity>

          {/* Section Header */}
          <View style={styles.listHeader}>
            <AppText type="bold" style={styles.listTitle}>
              Your Circles
            </AppText>
            <AppText style={styles.seeAll}>
              {filteredFamilies.length} total
            </AppText>
          </View>

          {/* Family Cards */}
          <View
            style={isGridView ? styles.gridContainer : styles.listContainer}
          >
            {filteredFamilies.map((item, index) => {
              const totalUnread = Object.values(
                item?.unreadSummary || {}
              ).reduce((a: number, b: any) => a + (Number(b) || 0), 0);

              const familyColor = FAMILY_COLORS[index % FAMILY_COLORS.length];
              const members = item?.members || [];
              const isLast = index === filteredFamilies.length - 1;

              return (
                <TouchableOpacity
                  key={item?._id || index}
                  style={[
                    isGridView ? styles.gridCard : styles.listCard,
                    isLast && { marginBottom: 120 }, // extra space so last item isn't hidden by tab bar
                  ]}
                  onPress={() => router.push(`/(routers)/family/${item._id}`)}
                  activeOpacity={0.8}
                >
                  <View style={styles.cardBody}>
                    <View style={styles.cardTop}>
                      <View
                        style={[
                          styles.colorDot,
                          { backgroundColor: familyColor },
                        ]}
                      />
                      <AppText
                        type="bold"
                        style={styles.cardName}
                        numberOfLines={1}
                      >
                        {item.familyName}
                      </AppText>

                      {totalUnread > 0 && (
                        <View style={styles.unreadBadge}>
                          <AppText type="bold" style={styles.unreadText}>
                            {totalUnread}
                          </AppText>
                        </View>
                      )}
                    </View>

                    {/* Avatar Stack */}
                    <View style={styles.cardBottom}>
                      <AvatarStack members={members} maxVisible={3} />

                      <View
                        style={[
                          styles.typeChip,
                          { backgroundColor: familyColor + "18" },
                        ]}
                      >
                        <AppText
                          style={[styles.typeText, { color: familyColor }]}
                          numberOfLines={1}
                        >
                          {item.familyType}
                        </AppText>
                      </View>
                    </View>
                  </View>

                  {!isGridView && (
                    <View style={styles.chevronBox}>
                      <ChevronRight size={18} color={COLORS.muted} />
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>

          {filteredFamilies.length === 0 && (
            <View style={[styles.emptyState, { marginBottom: 120 }]}>
              <View style={styles.emptyIcon}>
                <Users size={28} color={COLORS.muted} />
              </View>
              <AppText type="bold" style={styles.emptyTitle}>
                No family circles yet
              </AppText>
              <AppText style={styles.emptyText}>
                Create one or join with an invite code
              </AppText>
            </View>
          )}
        </ScrollView>
      </Animated.View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  shimmerBase: {
    backgroundColor: "#E2E8F0",
    overflow: "hidden",
  },
  skeletonWrapper: {
    flex: 1,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  skeletonHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  // Header
  header: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 4,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  greeting: {
    fontSize: 14,
    color: COLORS.textGrey,
    marginBottom: 2,
  },
  userGreet: {
    flexDirection: "row",
    alignItems: "center",
  },
  userName: {
    fontSize: 28,
    color: COLORS.black,
    letterSpacing: -0.6,
  },
  headerActions: {
    flexDirection: "row",
    gap: 10,
  },
  headerBtn: {
    width: 46,
    height: 46,
    borderRadius: 16,
    backgroundColor: COLORS.surface,
    justifyContent: "center",
    alignItems: "center",
  },
  notifBtn: {
    position: "relative",
  },
  notifBadge: {
    position: "absolute",
    top: 12,
    right: 12,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.unread,
  },

  scrollContent: {
    paddingHorizontal: 12,
    paddingBottom: 40, // base padding; last item gets extra 120
  },

  pageTitle: {
    fontSize: 26,
    color: COLORS.black,
    marginTop: 18,
    marginBottom: 18,
    letterSpacing: -0.5,
  },

  // Search
  searchRow: {
    marginBottom: 20,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    paddingHorizontal: 16,
    height: 52,
  },
  searchInput: {
    flex: 1,
    marginLeft: 12,
    fontSize: 15,
    color: COLORS.black,
  },

  // Quote
  quoteBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.primary,
    paddingVertical: 16,
    paddingHorizontal: 18,
    borderRadius: 20,
    marginBottom: 20,
    gap: 14,
  },
  quoteIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: "rgba(0,0,0,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  quoteText: {
    fontSize: 14,
    color: COLORS.black,
    flex: 1,
    lineHeight: 20,
  },

  // Section Card
  sectionCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 22,
    padding: 18,
    marginBottom: 16,
  },
  sectionLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 14,
  },
  sectionLabel: {
    fontSize: 14,
    color: COLORS.black,
  },

  // Invite
  inviteRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  inviteInputWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.background,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 50,
  },
  inviteInput: {
    flex: 1,
    marginLeft: 10,
    fontSize: 15,
    color: COLORS.black,
  },
  inviteGoBtn: {
    width: 50,
    height: 50,
    borderRadius: 14,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },

  // Create button - reduced
  createBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.black,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 18,
    marginBottom: 24,
  },
  createLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  createIconBox: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  createBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
  },
  createSubText: {
    color: "rgba(255,255,255,0.55)",
    fontSize: 11,
    marginTop: 1,
  },

  // List Header
  listHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  listTitle: {
    fontSize: 17,
    color: COLORS.black,
  },
  seeAll: {
    fontSize: 13,
    color: COLORS.textGrey,
  },

  // Cards
  listContainer: {
    gap: 12,
  },
  listCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.surface,
    paddingVertical: 18,
    paddingHorizontal: 18,
    borderRadius: 20,
  },
  gridContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: GRID_SPACING,
  },
  gridCard: {
    width: COLUMN_WIDTH,
    backgroundColor: COLORS.surface,
    padding: 18,
    borderRadius: 20,
    minHeight: 130,
  },
  cardBody: {
    flex: 1,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14,
  },
  colorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 10,
  },
  cardName: {
    fontSize: 16,
    color: COLORS.black,
    flex: 1,
  },
  unreadBadge: {
    backgroundColor: COLORS.black,
    paddingHorizontal: 8,
    height: 22,
    borderRadius: 10,
    justifyContent: "center",
    marginLeft: 8,
  },
  unreadText: {
    color: COLORS.primary,
    fontSize: 11,
  },
  cardBottom: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  typeChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
  },
  typeText: {
    fontSize: 12,
    fontWeight: "600",
  },
  chevronBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: COLORS.background,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 10,
  },

  // Avatar Stack
  avatarStack: {
    flexDirection: "row",
    alignItems: "center",
  },
  avatarCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarImage: {
    width: "100%",
    height: "100%",
  },
  avatarInitials: {
    fontSize: 11,
    color: COLORS.black,
  },
  avatarMore: {
    backgroundColor: COLORS.black,
  },
  avatarMoreText: {
    fontSize: 10,
    color: COLORS.primary,
  },

  // Empty
  emptyState: {
    alignItems: "center",
    paddingVertical: 56,
    gap: 8,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 22,
    backgroundColor: COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 16,
    color: COLORS.black,
  },
  emptyText: {
    color: COLORS.muted,
    fontSize: 14,
  },
});

export default HomePage;
