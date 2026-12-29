import React, { useState, useCallback, useRef, useEffect } from "react";
import {
  Platform,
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
  ChevronRight,
  Users,
  Copy,
  Sparkles,
  Clock,
  Check,
  X,
  LayoutGrid,
  List,
  Pencil,
  CheckCircle2,
  MessageCircle,
  Hash,
  StickyNote,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { modulesForFamily, routeForModule } from "@/src/utils/familyModules";
import { FamilyAvatar } from "@/src/ui/FamilyAvatar";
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

import { makeThemedStyles, makeThemedPalette } from "@/src/theme/themed";
import { ThemeColors } from "@/src/theme/tokens";
import { useTheme } from "@/src/contexts/ThemeProvider";

const { width } = Dimensions.get("window");

const buildPalette = (c: ThemeColors) => ({
  COLORS: {
    background: c.background,
    surfaceAlt: c.surfaceAlt,
    surface: c.card,
    primary: c.primary,
    primaryText: c.primaryText,
    primarySoft: c.primarySoft,
    primaryDark: c.primaryDark,
    black: c.text,
    textGrey: c.textMuted,
    muted: c.placeholder,
    unread: c.danger,
    border: c.border,
    white: "#FFFFFF",
  },
});
const usePalette = makeThemedPalette(buildPalette);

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
  const tc = useTheme().colors;
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, {
          toValue: 1,
          duration: 850,
          useNativeDriver: true,
        }),
        Animated.timing(anim, {
          toValue: 0,
          duration: 850,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [anim]);

  const opacity = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.35, 0.75],
  });

  return (
    <Animated.View
      style={[
        {
          width: w,
          height,
          backgroundColor: tc.surfaceAlt,
          borderRadius: 12,
          opacity,
        },
        style,
      ]}
    />
  );
};

const ShimmerLoader = () => (
  <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 14 }}>
    <ShimmerBlock width="100%" height={156} style={{ borderRadius: 20 }} />
    <ShimmerBlock width="100%" height={56} style={{ borderRadius: 16 }} />
    <View style={{ flexDirection: "row", gap: 10 }}>
      <ShimmerBlock width="48%" height={78} style={{ borderRadius: 16 }} />
      <ShimmerBlock width="48%" height={78} style={{ borderRadius: 16 }} />
    </View>
    <View style={{ flexDirection: "row", gap: 10 }}>
      <ShimmerBlock width="48%" height={78} style={{ borderRadius: 16 }} />
      <ShimmerBlock width="48%" height={78} style={{ borderRadius: 16 }} />
    </View>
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
  const styles = useStyles();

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
                marginLeft: i === 0 ? 0 : -8,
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
          style={[styles.stackCircle, styles.stackMore, { marginLeft: -8 }]}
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
const FeatureItem = ({ icon, label, onPress, badge, isGrid, isLast }: any) => {
  const { COLORS } = usePalette();
  const styles = useStyles();

  if (!isGrid) {
    return (
      <TouchableOpacity
        style={[styles.listRow, isLast && { borderBottomWidth: 0 }]}
        onPress={onPress}
        activeOpacity={0.72}
      >
        <View style={styles.listIconBox}>{icon}</View>
        <AppText type="bold" style={styles.listLabel} numberOfLines={1}>
          {label}
        </AppText>
        {badge > 0 && (
          <View style={styles.inlineBadge}>
            <AppText type="bold" style={styles.badgeText}>
              {badge > 99 ? "99+" : badge}
            </AppText>
          </View>
        )}
        <ChevronRight size={17} color={COLORS.muted} />
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      style={styles.gridTile}
      onPress={onPress}
      activeOpacity={0.75}
    >
      <View style={styles.gridTileTop}>
        <View style={styles.gridIconBox}>{icon}</View>
        {badge > 0 && (
          <View style={styles.inlineBadge}>
            <AppText type="bold" style={styles.badgeText}>
              {badge > 99 ? "99+" : badge}
            </AppText>
          </View>
        )}
      </View>
      <View style={styles.gridTileBottom}>
        <AppText type="bold" style={styles.gridLabel} numberOfLines={1}>
          {label}
        </AppText>
        <ChevronRight size={15} color={COLORS.muted} />
      </View>
    </TouchableOpacity>
  );
};

// ─── COPY TOAST ──────────────────────────────────────────────────────────
const CopyToast = ({
  visible,
  onHide,
}: {
  visible: boolean;
  onHide: () => void;
}) => {
  const styles = useStyles();
  const tc = useTheme().colors;

  const translateY = useRef(new Animated.Value(80)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: true,
          tension: 70,
          friction: 11,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();

      const timer = setTimeout(() => {
        Animated.parallel([
          Animated.timing(translateY, {
            toValue: 80,
            duration: 240,
            useNativeDriver: true,
          }),
          Animated.timing(opacity, {
            toValue: 0,
            duration: 200,
            useNativeDriver: true,
          }),
        ]).start(() => onHide());
      }, 2100);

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
        <CheckCircle2 size={18} color={tc.success} strokeWidth={2.4} />
        <AppText type="bold" style={styles.toastText}>
          Invite code copied
        </AppText>
      </Animated.View>
    </View>
  );
};

// ─── MAIN ────────────────────────────────────────────────────────────────
const FamilyDetailPage = () => {
  const { COLORS } = usePalette();
  const styles = useStyles();
  const tc = useTheme().colors;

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

  const [isRequestingJoin, setIsRequestingJoin] = useState(false);
  const [isHandlingInvite, setIsHandlingInvite] = useState<
    "accept" | "decline" | null
  >(null);
  const [actioningRequestId, setActioningRequestId] = useState<string | null>(
    null,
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
        getFamilyById(id as string),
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
    }, [id]),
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
    action: "accept" | "decline",
  ) => {
    if (actioningRequestId) return;
    try {
      setActioningRequestId(userId);
      if (action === "accept") {
        await dispatch(
          acceptJoinRequest({ familyId: id as string, userId }),
        ).unwrap();
      } else {
        await dispatch(
          declineJoinRequest({ familyId: id as string, userId }),
        ).unwrap();
      }
      await fetchInitialData(true);
    } catch (e) {
      console.error(e);
    } finally {
      setActioningRequestId(null);
    }
  };

  const getFeatures = (family: any, isOwner: boolean) =>
    modulesForFamily(family.familyType).map((m) => ({
      key: m.key,
      label: m.label,
      icon: (
        <m.Icon
          size={20}
          color={m.iconColor === "primary" ? COLORS.primary : m.iconColor}
        />
      ),
      badge: m.badge(family),
      onPress: () =>
        router.push(
          routeForModule(
            m.key,
            family,
            isOwner,
            user?._id || (user as any)?.id,
          ),
        ),
    }));

  if (loading && !familyData) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.headerBtn}
          >
            <ChevronLeft size={20} color={COLORS.black} />
          </TouchableOpacity>
          <View style={{ width: 38 }} />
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
      {/* COMPACT HEADER */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.headerBtn}
          activeOpacity={0.75}
        >
          <ChevronLeft size={20} color={COLORS.black} />
        </TouchableOpacity>

        <AppText type="bold" style={styles.headerTitle} numberOfLines={1}>
          Circle
        </AppText>

        <View style={styles.headerRight}>
          {isMember && (
            <TouchableOpacity
              onPress={() =>
                router.push({
                  pathname: "/(routers)/family/EditFamily",
                  params: {
                    familyId: family._id,
                    family: familyData,
                  },
                })
              }
              style={styles.headerBtn}
              activeOpacity={0.75}
              accessibilityLabel="Edit family"
            >
              <Pencil size={17} color={COLORS.black} />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={() => setIsGridView(!isGridView)}
            style={styles.headerBtn}
            activeOpacity={0.75}
            accessibilityLabel="Toggle view"
          >
            {isGridView ? (
              <List size={18} color={COLORS.black} />
            ) : (
              <LayoutGrid size={18} color={COLORS.black} />
            )}
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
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
        {/* ── HORIZONTAL HERO CARD ── */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            {family.familyPhoto ? (
              <FamilyAvatar
                name={family.familyName}
                photo={family.familyPhoto}
                seed={family._id}
                size={68}
              />
            ) : (
              <View style={styles.avatarFallback}>
                <Users size={28} color={COLORS.primary} />
              </View>
            )}

            <View style={styles.heroInfo}>
              <AppText type="bold" style={styles.familyName} numberOfLines={1}>
                {family.familyName}
              </AppText>
              <View style={styles.metaPillRow}>
                <View style={styles.metaPill}>
                  <AppText type="bold" style={styles.metaPillText}>
                    {family.familyType}
                  </AppText>
                </View>
                <AppText style={styles.memberCountText}>
                  {members.length} member{members.length === 1 ? "" : "s"}
                </AppText>
              </View>

              {members.length > 0 && (
                <View style={styles.mutualsRow}>
                  <AvatarStack members={members} max={4} />
                  <AppText style={styles.mutualsText} numberOfLines={1}>
                    {members
                      .slice(0, 2)
                      .map(
                        (m: any) =>
                          m.firstName || m.user?.firstName || "Member",
                      )
                      .join(", ")}
                    {members.length > 2 ? ` +${members.length - 2}` : ""}
                  </AppText>
                </View>
              )}
            </View>
          </View>

          {isMember && (
            <View style={styles.heroActions}>
              <TouchableOpacity
                style={[styles.heroActionBtn, styles.heroActionPrimary]}
                activeOpacity={0.82}
                onPress={() =>
                  router.push({
                    pathname: "/family/chat",
                    params: {
                      familyId: family._id,
                      familyName: family.familyName,
                    },
                  })
                }
              >
                <MessageCircle size={14} color={COLORS.primaryText} />
                <AppText
                  type="bold"
                  style={styles.heroActionTextPrimary}
                  numberOfLines={1}
                >
                  Chat
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.heroActionBtn}
                activeOpacity={0.78}
                onPress={() => router.push("/(routers)/family/notes")}
              >
                <StickyNote size={14} color={COLORS.black} />
                <AppText
                  type="bold"
                  style={styles.heroActionText}
                  numberOfLines={1}
                >
                  Notes
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.heroActionBtn}
                activeOpacity={0.78}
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
                <Sparkles size={14} color={COLORS.black} />
                <AppText
                  type="bold"
                  style={styles.heroActionText}
                  numberOfLines={1}
                >
                  AI
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.heroActionBtn}
                activeOpacity={0.78}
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
                <Users size={14} color={COLORS.black} />
                <AppText
                  type="bold"
                  style={styles.heroActionText}
                  numberOfLines={1}
                >
                  Members
                </AppText>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* ── NON-MEMBER STATUS CARD ── */}
        {!isMember && (
          <View style={styles.statusCard}>
            {isInvited ? (
              <>
                <View style={styles.statusIconWrap}>
                  <Sparkles size={28} color={COLORS.primary} />
                </View>
                <AppText type="bold" style={styles.statusTitle}>
                  You're Invited
                </AppText>
                <AppText style={styles.statusSub}>
                  Accept the invite to join this family circle.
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
                      color={COLORS.primaryText}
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
                    <ActivityIndicator size="small" color={tc.danger} />
                  ) : (
                    <AppText type="bold" style={{ color: tc.danger }}>
                      Decline
                    </AppText>
                  )}
                </TouchableOpacity>
              </>
            ) : hasRequested ? (
              <>
                <View style={styles.statusIconWrap}>
                  <Clock size={28} color={COLORS.muted} />
                </View>
                <AppText type="bold" style={styles.statusTitle}>
                  Awaiting Entry
                </AppText>
                <AppText style={styles.statusSub}>
                  Your request is pending approval from the family admin.
                </AppText>
              </>
            ) : (
              <>
                <View style={styles.statusIconWrap}>
                  <Users size={28} color={COLORS.black} />
                </View>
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
                      color={COLORS.primaryText}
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

        {/* ── MEMBER CONTENT ── */}
        {isMember && (
          <>
            {/* Compact Owner Invite Strip */}
            {isOwner && (
              <TouchableOpacity
                style={styles.inviteStrip}
                onPress={handleCopyCode}
                activeOpacity={0.78}
              >
                <View style={styles.inviteLeft}>
                  <View style={styles.inviteIconBox}>
                    <Hash size={16} color={COLORS.primaryText} />
                  </View>
                  <View>
                    <AppText style={styles.inviteLabel}>INVITE CODE</AppText>
                    <AppText type="bold" style={styles.codeText}>
                      {family.inviteCode}
                    </AppText>
                  </View>
                </View>
                <View style={styles.copyChip}>
                  <Copy size={14} color={COLORS.black} />
                  <AppText type="bold" style={styles.copyChipText}>
                    Copy
                  </AppText>
                </View>
              </TouchableOpacity>
            )}

            {/* Entry Requests */}
            {isOwner && joinRequests.length > 0 && (
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <AppText type="bold" style={styles.sectionTitle}>
                    ENTRY REQUESTS
                  </AppText>
                  <AppText style={styles.sectionCount}>
                    {joinRequests.length}
                  </AppText>
                </View>

                <View style={styles.groupCard}>
                  {joinRequests.map((req, idx) => {
                    const isActioning = actioningRequestId === req._id;
                    const isLast = idx === joinRequests.length - 1;
                    return (
                      <View
                        key={req._id}
                        style={[
                          styles.reqRow,
                          isLast && { borderBottomWidth: 0 },
                        ]}
                      >
                        <View style={{ flex: 1, marginRight: 10 }}>
                          <AppText
                            type="bold"
                            style={{ fontSize: 14.5, color: COLORS.black }}
                            numberOfLines={1}
                          >
                            {req.firstName} {req.lastName}
                          </AppText>
                          <AppText
                            style={{ fontSize: 12.5, color: COLORS.textGrey }}
                            numberOfLines={1}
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
                              <Check size={16} color="#FFF" />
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
                              <X size={16} color="#FFF" />
                            )}
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>
            )}

            {/* Modules */}
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <AppText type="bold" style={styles.sectionTitle}>
                  CIRCLE MODULES
                </AppText>
                <AppText style={styles.sectionCount}>{features.length}</AppText>
              </View>

              {isGridView ? (
                <View style={styles.featureGrid}>
                  {features.map(({ key, ...f }: any, i: number) => (
                    <FeatureItem key={key || i} {...f} isGrid />
                  ))}
                </View>
              ) : (
                <View style={styles.groupCard}>
                  {features.map(({ key, ...f }: any, i: number) => (
                    <FeatureItem
                      key={key || i}
                      {...f}
                      isGrid={false}
                      isLast={i === features.length - 1}
                    />
                  ))}
                </View>
              )}
            </View>
          </>
        )}
      </ScrollView>

      <CopyToast
        visible={showCopyToast}
        onHide={() => setShowCopyToast(false)}
      />
    </SafeAreaView>
  );
};

const useStyles = makeThemedStyles((c) => {
  const { COLORS } = buildPalette(c);
  return {
    container: {
      flex: 1,
      backgroundColor: COLORS.background,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    headerTitle: {
      fontSize: 17,
      color: COLORS.black,
    },
    headerRight: {
      flexDirection: "row",
      gap: 8,
    },
    headerBtn: {
      width: 36,
      height: 36,
      borderRadius: 12,
      backgroundColor: COLORS.surface,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    scrollContent: {
      paddingHorizontal: 16,
      paddingTop: 4,
      paddingBottom: 60,
    },

    // Hero Card
    heroCard: {
      backgroundColor: COLORS.surface,
      borderRadius: 20,
      padding: 16,
      borderWidth: 1,
      borderColor: COLORS.border,
      marginBottom: 14,
    },
    heroTopRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
    },
    avatarFallback: {
      width: 68,
      height: 68,
      borderRadius: 34,
      backgroundColor: COLORS.background,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    heroInfo: {
      flex: 1,
    },
    familyName: {
      fontSize: 20,
      color: COLORS.black,
      letterSpacing: -0.3,
    },
    metaPillRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginTop: 5,
    },
    metaPill: {
      backgroundColor: COLORS.background,
      borderWidth: 1,
      borderColor: COLORS.border,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 8,
    },
    metaPillText: {
      fontSize: 11,
      color: COLORS.black,
      textTransform: "capitalize",
    },
    memberCountText: {
      fontSize: 12.5,
      color: COLORS.textGrey,
    },
    mutualsRow: {
      flexDirection: "row",
      alignItems: "center",
      marginTop: 8,
      gap: 8,
    },
    mutualsText: {
      flex: 1,
      fontSize: 12,
      color: COLORS.textGrey,
    },
    avatarStack: {
      flexDirection: "row",
      alignItems: "center",
    },
    stackCircle: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 1.5,
      borderColor: COLORS.surface,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    },
    stackImage: {
      width: "100%",
      height: "100%",
    },
    stackInitials: {
      fontSize: 8.5,
      color: "#1A1A1A",
    },
    stackMore: {
      backgroundColor: COLORS.primary,
    },
    stackMoreText: {
      fontSize: 8.5,
      color: COLORS.primaryText,
    },
    heroActions: {
      flexDirection: "row",
      gap: 6,
      marginTop: 16,
      paddingTop: 14,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: COLORS.border,
    },
    heroActionBtn: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
      height: 40,
      paddingHorizontal: 4,
      borderRadius: 12,
      backgroundColor: COLORS.background,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    heroActionPrimary: {
      backgroundColor: COLORS.primary,
      borderColor: COLORS.primary,
    },
    heroActionText: {
      fontSize: 12,
      color: COLORS.black,
    },
    heroActionTextPrimary: {
      fontSize: 12,
      color: COLORS.primaryText,
    },

    // Slim Invite Strip
    inviteStrip: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: COLORS.primarySoft,
      borderWidth: 1,
      borderColor: COLORS.primary,
      borderRadius: 16,
      padding: 12,
      marginBottom: 18,
    },
    inviteLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    inviteIconBox: {
      width: 34,
      height: 34,
      borderRadius: 10,
      backgroundColor: COLORS.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    inviteLabel: {
      fontSize: 10,
      color: COLORS.textGrey,
      letterSpacing: 0.6,
    },
    codeText: {
      fontSize: 16,
      color: COLORS.black,
      letterSpacing: 2,
      marginTop: 1,
    },
    copyChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      paddingHorizontal: 11,
      paddingVertical: 7,
      borderRadius: 10,
    },
    copyChipText: {
      fontSize: 12,
      color: COLORS.black,
    },

    // Status Card
    statusCard: {
      padding: 24,
      backgroundColor: COLORS.surface,
      borderRadius: 20,
      alignItems: "center",
      gap: 10,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    statusIconWrap: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: COLORS.background,
      borderWidth: 1,
      borderColor: COLORS.border,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 4,
    },
    statusTitle: {
      fontSize: 18,
      color: COLORS.black,
    },
    statusSub: {
      textAlign: "center",
      color: COLORS.textGrey,
      fontSize: 13.5,
      lineHeight: 19,
      marginBottom: 6,
    },
    primaryBtn: {
      backgroundColor: COLORS.primary,
      width: "100%",
      height: 48,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
    },
    primaryBtnText: {
      color: COLORS.primaryText,
      fontSize: 15,
    },
    outlineBtn: {
      width: "100%",
      height: 46,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: c.danger,
    },
    btnDisabled: {
      opacity: 0.6,
    },

    // Sections
    section: {
      marginBottom: 20,
    },
    sectionHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingHorizontal: 4,
      marginBottom: 10,
    },
    sectionTitle: {
      fontSize: 11.5,
      color: COLORS.muted,
      letterSpacing: 0.8,
    },
    sectionCount: {
      fontSize: 11.5,
      color: COLORS.muted,
    },
    groupCard: {
      backgroundColor: COLORS.surface,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: COLORS.border,
      overflow: "hidden",
    },

    // 2-Column Module Grid
    featureGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
    },
    gridTile: {
      // Browser windows change size, so tiles follow them there.
      width: Platform.OS === "web" ? "49.3%" : (width - 32 - 10) / 2,
      backgroundColor: COLORS.surface,
      borderRadius: 16,
      padding: 14,
      marginBottom: 10,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    gridTileTop: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
      marginBottom: 12,
    },
    gridIconBox: {
      width: 38,
      height: 38,
      borderRadius: 11,
      backgroundColor: COLORS.background,
      borderWidth: 1,
      borderColor: COLORS.border,
      alignItems: "center",
      justifyContent: "center",
    },
    gridTileBottom: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 6,
    },
    gridLabel: {
      flex: 1,
      fontSize: 13.5,
      color: COLORS.black,
    },

    // List Mode
    listRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 13,
      paddingHorizontal: 14,
      gap: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: COLORS.border,
    },
    listIconBox: {
      width: 38,
      height: 38,
      borderRadius: 11,
      backgroundColor: COLORS.background,
      borderWidth: 1,
      borderColor: COLORS.border,
      alignItems: "center",
      justifyContent: "center",
    },
    listLabel: {
      fontSize: 14.5,
      color: COLORS.black,
      flex: 1,
    },
    inlineBadge: {
      backgroundColor: COLORS.unread,
      minWidth: 20,
      height: 20,
      borderRadius: 10,
      paddingHorizontal: 6,
      alignItems: "center",
      justifyContent: "center",
    },
    badgeText: {
      color: "#FFF",
      fontSize: 10.5,
    },

    // Entry Requests
    reqRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 13,
      paddingHorizontal: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: COLORS.border,
    },
    acceptIcon: {
      width: 34,
      height: 34,
      borderRadius: 10,
      backgroundColor: c.success,
      alignItems: "center",
      justifyContent: "center",
    },
    declineIcon: {
      width: 34,
      height: 34,
      borderRadius: 10,
      backgroundColor: c.danger,
      alignItems: "center",
      justifyContent: "center",
    },

    // Flat Toast
    toastOverlay: {
      position: "absolute",
      bottom: 0,
      left: 0,
      right: 0,
      alignItems: "center",
      paddingBottom: 32,
      zIndex: 999,
    },
    toastContainer: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: "#18181B",
      paddingVertical: 11,
      paddingHorizontal: 16,
      borderRadius: 24,
      gap: 9,
      borderWidth: 1,
      borderColor: "rgba(255,255,255,0.12)",
    },
    toastText: {
      fontSize: 13.5,
      color: "#FFFFFF",
    },
  };
});

export default FamilyDetailPage;
