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
      className="rounded-[12px]"
      style={[{ width: w, height, backgroundColor: tc.surfaceAlt, opacity }, style]}
    />
  );
};

const ShimmerLoader = () => (
  <View className="px-4 pt-3 gap-3.5">
    <ShimmerBlock width="100%" height={156} style={{ borderRadius: 20 }} />
    <ShimmerBlock width="100%" height={56} style={{ borderRadius: 16 }} />
    <View className="flex-row gap-2.5">
      <ShimmerBlock width="48%" height={78} style={{ borderRadius: 16 }} />
      <ShimmerBlock width="48%" height={78} style={{ borderRadius: 16 }} />
    </View>
    <View className="flex-row gap-2.5">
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
    <View className="flex-row items-center">
      {visible.map((m, i) => {
        const photo = getPhoto(m);
        return (
          <View
            key={m?._id || i}
            className={`w-5.5 h-5.5 rounded-[11px] border-[1.5px] border-card items-center justify-center overflow-hidden ${i === 0 ? "ml-0" : "-ml-2"}`}
            style={{ backgroundColor: AVATAR_COLORS[i % AVATAR_COLORS.length], zIndex: max - i }}
          >
            {photo ? (
              <Image source={{ uri: photo }} className="w-full h-full" />
            ) : (
              <AppText type="bold" className="text-[8.5px] text-[#1A1A1A]">
                {getInitials(m)}
              </AppText>
            )}
          </View>
        );
      })}
      {remaining > 0 && (
        <View
          className="w-5.5 h-5.5 rounded-[11px] border-[1.5px] border-card items-center justify-center overflow-hidden bg-primary -ml-2"
        >
          <AppText type="bold" className="text-[8.5px] text-primary-text">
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
        className="flex-row items-center py-[13px] px-3.5 gap-3 border-b-border"
        style={[styles.listRow, isLast && { borderBottomWidth: 0 }]}
        onPress={onPress}
        activeOpacity={0.72}
      >
        <View className="w-9.5 h-9.5 rounded-[11px] bg-background border border-border items-center justify-center">{icon}</View>
        <AppText type="bold" className="text-[14.5px] text-text flex-1" numberOfLines={1}>
          {label}
        </AppText>
        {badge > 0 && (
          <View className="bg-danger min-w-5 h-5 rounded-[10px] px-1.5 items-center justify-center">
            <AppText type="bold" className="text-white text-[10.5px]">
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
      className="bg-card rounded-[16px] p-3.5 mb-2.5 border border-border"
      style={styles.gridTile}
      onPress={onPress}
      activeOpacity={0.75}
    >
      <View className="flex-row justify-between items-start mb-3">
        <View className="w-9.5 h-9.5 rounded-[11px] bg-background border border-border items-center justify-center">{icon}</View>
        {badge > 0 && (
          <View className="bg-danger min-w-5 h-5 rounded-[10px] px-1.5 items-center justify-center">
            <AppText type="bold" className="text-white text-[10.5px]">
              {badge > 99 ? "99+" : badge}
            </AppText>
          </View>
        )}
      </View>
      <View className="flex-row items-center justify-between gap-1.5">
        <AppText type="bold" className="flex-1 text-[13.5px] text-text" numberOfLines={1}>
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
    <View className="absolute bottom-0 left-0 right-0 items-center pb-8 z-999" pointerEvents="none">
      <Animated.View
        className="flex-row items-center bg-[#18181B] py-[11px] px-4 rounded-[24px] gap-[9px] border border-[rgba(255,255,255,0.12)]"
        style={{ opacity, transform: [{ translateY }] }}
      >
        <CheckCircle2 size={18} color={tc.success} strokeWidth={2.4} />
        <AppText type="bold" className="text-[13.5px] text-white">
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
      <SafeAreaView className="flex-1 bg-background">
        <View className="flex-row items-center justify-between px-4 py-2.5">
          <TouchableOpacity
            onPress={() => router.back()}
            className="w-9 h-9 rounded-[12px] bg-card items-center justify-center border border-border"
          >
            <ChevronLeft size={20} color={COLORS.black} />
          </TouchableOpacity>
          <View className="w-9.5" />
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
    <SafeAreaView className="flex-1 bg-background">
      {/* COMPACT HEADER */}
      <View className="flex-row items-center justify-between px-4 py-2.5">
        <TouchableOpacity
          onPress={() => router.back()}
          className="w-9 h-9 rounded-[12px] bg-card items-center justify-center border border-border"
          activeOpacity={0.75}
        >
          <ChevronLeft size={20} color={COLORS.black} />
        </TouchableOpacity>

        <AppText type="bold" className="text-[17px] text-text" numberOfLines={1}>
          Circle
        </AppText>

        <View className="flex-row gap-2">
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
              className="w-9 h-9 rounded-[12px] bg-card items-center justify-center border border-border"
              activeOpacity={0.75}
              accessibilityLabel="Edit family"
            >
              <Pencil size={17} color={COLORS.black} />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={() => setIsGridView(!isGridView)}
            className="w-9 h-9 rounded-[12px] bg-card items-center justify-center border border-border"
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
        contentContainerClassName="px-4 pt-1 pb-15"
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
        <View className="bg-card rounded-[20px] p-4 border border-border mb-3.5">
          <View className="flex-row items-center gap-3.5">
            {family.familyPhoto ? (
              <FamilyAvatar
                name={family.familyName}
                photo={family.familyPhoto}
                seed={family._id}
                size={68}
              />
            ) : (
              <View className="w-17 h-17 rounded-[34px] bg-background items-center justify-center border border-border">
                <Users size={28} color={COLORS.primary} />
              </View>
            )}

            <View className="flex-1">
              <AppText type="bold" className="text-[20px] text-text tracking-[-0.3px]" numberOfLines={1}>
                {family.familyName}
              </AppText>
              <View className="flex-row items-center gap-2 mt-[5px]">
                <View className="bg-background border border-border px-2 py-0.5 rounded-[8px]">
                  <AppText type="bold" className="text-[11px] text-text capitalize">
                    {family.familyType}
                  </AppText>
                </View>
                <AppText className="text-[12.5px] text-text-muted">
                  {members.length} member{members.length === 1 ? "" : "s"}
                </AppText>
              </View>

              {members.length > 0 && (
                <View className="flex-row items-center mt-2 gap-2">
                  <AvatarStack members={members} max={4} />
                  <AppText className="flex-1 text-[12px] text-text-muted" numberOfLines={1}>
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
            <View className="flex-row gap-1.5 mt-4 pt-3.5 border-t-border" style={styles.heroActions}>
              <TouchableOpacity
                className="flex-1 flex-row items-center justify-center gap-1 h-10 px-1 rounded-[12px] bg-primary border border-primary"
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
                  className="text-[12px] text-primary-text"
                  numberOfLines={1}
                >
                  Chat
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                className="flex-1 flex-row items-center justify-center gap-1 h-10 px-1 rounded-[12px] bg-background border border-border"
                activeOpacity={0.78}
                onPress={() => router.push("/(routers)/family/notes")}
              >
                <StickyNote size={14} color={COLORS.black} />
                <AppText
                  type="bold"
                  className="text-[12px] text-text"
                  numberOfLines={1}
                >
                  Notes
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                className="flex-1 flex-row items-center justify-center gap-1 h-10 px-1 rounded-[12px] bg-background border border-border"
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
                  className="text-[12px] text-text"
                  numberOfLines={1}
                >
                  AI
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                className="flex-1 flex-row items-center justify-center gap-1 h-10 px-1 rounded-[12px] bg-background border border-border"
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
                  className="text-[12px] text-text"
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
          <View className="p-6 bg-card rounded-[20px] items-center gap-2.5 border border-border">
            {isInvited ? (
              <>
                <View className="w-14 h-14 rounded-[28px] bg-background border border-border items-center justify-center mb-1">
                  <Sparkles size={28} color={COLORS.primary} />
                </View>
                <AppText type="bold" className="text-[18px] text-text">
                  You're Invited
                </AppText>
                <AppText className="text-center text-text-muted text-[13.5px] leading-[19px] mb-1.5">
                  Accept the invite to join this family circle.
                </AppText>
                <TouchableOpacity
                  className={`bg-primary w-full h-12 rounded-[14px] items-center justify-center ${isHandlingInvite ? "opacity-60" : ""}`}
                  onPress={() => handleInviteResponse("accept")}
                  disabled={!!isHandlingInvite}
                >
                  {isHandlingInvite === "accept" ? (
                    <ActivityIndicator
                      size="small"
                      color={COLORS.primaryText}
                    />
                  ) : (
                    <AppText type="bold" className="text-primary-text text-[15px]">
                      Accept Invite
                    </AppText>
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  className={`w-full h-11.5 rounded-[14px] items-center justify-center border border-danger ${isHandlingInvite ? "opacity-60" : ""}`}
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
                <View className="w-14 h-14 rounded-[28px] bg-background border border-border items-center justify-center mb-1">
                  <Clock size={28} color={COLORS.muted} />
                </View>
                <AppText type="bold" className="text-[18px] text-text">
                  Awaiting Entry
                </AppText>
                <AppText className="text-center text-text-muted text-[13.5px] leading-[19px] mb-1.5">
                  Your request is pending approval from the family admin.
                </AppText>
              </>
            ) : (
              <>
                <View className="w-14 h-14 rounded-[28px] bg-background border border-border items-center justify-center mb-1">
                  <Users size={28} color={COLORS.black} />
                </View>
                <AppText type="bold" className="text-[18px] text-text">
                  Private Circle
                </AppText>
                <AppText className="text-center text-text-muted text-[13.5px] leading-[19px] mb-1.5">
                  Request access to join this family circle.
                </AppText>
                <TouchableOpacity
                  className={`bg-primary w-full h-12 rounded-[14px] items-center justify-center ${isRequestingJoin ? "opacity-60" : ""}`}
                  onPress={handleJoinRequest}
                  disabled={isRequestingJoin}
                >
                  {isRequestingJoin ? (
                    <ActivityIndicator
                      size="small"
                      color={COLORS.primaryText}
                    />
                  ) : (
                    <AppText type="bold" className="text-primary-text text-[15px]">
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
                className="flex-row items-center justify-between bg-primary-soft border border-primary rounded-[16px] p-3 mb-4.5"
                onPress={handleCopyCode}
                activeOpacity={0.78}
              >
                <View className="flex-row items-center gap-2.5">
                  <View className="w-8.5 h-8.5 rounded-[10px] bg-primary items-center justify-center">
                    <Hash size={16} color={COLORS.primaryText} />
                  </View>
                  <View>
                    <AppText className="text-[10px] text-text-muted tracking-[0.6px]">INVITE CODE</AppText>
                    <AppText type="bold" className="text-[16px] text-text tracking-[2px] mt-px">
                      {family.inviteCode}
                    </AppText>
                  </View>
                </View>
                <View className="flex-row items-center gap-[5px] bg-card border border-border px-[11px] py-[7px] rounded-[10px]">
                  <Copy size={14} color={COLORS.black} />
                  <AppText type="bold" className="text-[12px] text-text">
                    Copy
                  </AppText>
                </View>
              </TouchableOpacity>
            )}

            {/* Entry Requests */}
            {isOwner && joinRequests.length > 0 && (
              <View className="mb-5">
                <View className="flex-row justify-between items-center px-1 mb-2.5">
                  <AppText type="bold" className="text-[11.5px] text-placeholder tracking-[0.8px]">
                    ENTRY REQUESTS
                  </AppText>
                  <AppText className="text-[11.5px] text-placeholder">
                    {joinRequests.length}
                  </AppText>
                </View>

                <View className="bg-card rounded-[18px] border border-border overflow-hidden">
                  {joinRequests.map((req, idx) => {
                    const isActioning = actioningRequestId === req._id;
                    const isLast = idx === joinRequests.length - 1;
                    return (
                      <View
                        key={req._id}
                        className="flex-row items-center py-[13px] px-3.5 border-b-border"
                        style={[styles.reqRow, isLast && { borderBottomWidth: 0 }]}
                      >
                        <View className="flex-1 mr-2.5">
                          <AppText
                            type="bold"
                            className="text-[14.5px] text-text"
                            numberOfLines={1}
                          >
                            {req.firstName} {req.lastName}
                          </AppText>
                          <AppText
                            className="text-[12.5px] text-text-muted"
                            numberOfLines={1}
                          >
                            {req.email}
                          </AppText>
                        </View>
                        <View className="flex-row gap-2">
                          <TouchableOpacity
                            className={`w-8.5 h-8.5 rounded-[10px] bg-success items-center justify-center ${isActioning ? "opacity-60" : ""}`}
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
                            className={`w-8.5 h-8.5 rounded-[10px] bg-danger items-center justify-center ${isActioning ? "opacity-60" : ""}`}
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
            <View className="mb-5">
              <View className="flex-row justify-between items-center px-1 mb-2.5">
                <AppText type="bold" className="text-[11.5px] text-placeholder tracking-[0.8px]">
                  CIRCLE MODULES
                </AppText>
                <AppText className="text-[11.5px] text-placeholder">{features.length}</AppText>
              </View>

              {isGridView ? (
                <View className="flex-row flex-wrap justify-between">
                  {features.map(({ key, ...f }: any, i: number) => (
                    <FeatureItem key={key || i} {...f} isGrid />
                  ))}
                </View>
              ) : (
                <View className="bg-card rounded-[18px] border border-border overflow-hidden">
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

    heroActions: { borderTopWidth: StyleSheet.hairlineWidth },

    gridTile: { width: Platform.OS === "web" ? "49.3%" : (width - 32 - 10) / 2 },

    // List Mode
    listRow: { borderBottomWidth: StyleSheet.hairlineWidth },

    // Entry Requests
    reqRow: { borderBottomWidth: StyleSheet.hairlineWidth },

  };
});

export default FamilyDetailPage;
