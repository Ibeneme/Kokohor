import React, { useState, useEffect, useRef } from "react";
import { useReconnectSync } from "@/src/contexts/NetworkProvider";
import {
  View,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Switch,
  ActivityIndicator,
  Animated,
  Image,
  Pressable,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { appAlert } from "@/src/ui/Dialog";
import { TextInput } from "@/src/ui/TextInput";
import { CharacterAvatar } from "@/src/components/Avatar";
import { SafeAreaView } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ThemedDateTimePicker } from "@/src/ui/ThemedDateTimePicker";
import * as ImagePicker from "expo-image-picker";
import {
  User as UserIcon,
  Calendar,
  Bell,
  Smartphone,
  LogOut,
  CheckCircle2,
  Edit3,
  Eye,
  X,
  ShieldCheck,
  Wallet,
  LifeBuoy,
  ArrowRight,
  Camera,
  Database,
  Trash2,
  CheckSquare,
  Square,
  AlertTriangle,
  Moon,
  Sun,
  BellOff,
  Megaphone,
  Bot,
  Flag,
  Play,
  ListFilter,
  Users,
  Sparkles,
  Gift,
} from "lucide-react-native";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { ThemeColors } from "@/src/theme/tokens";
import { ModerationManagerModal } from "@/src/components/ModerationManagerModal";
import { VerifiedBadge } from "@/src/components/VerifiedBadge";
import {
  updateUserProfile,
  updateNotificationSettings,
  fetchUserProfile,
  updateProfilePicture,
  setUser,
} from "@/src/redux/slices/userSlice";
import axiosInstance from "@/src/redux/services/axiosInstance";
import { isAnnouncementSender } from "@/src/utils/announcementSenders";
import { removeAccount } from "@/src/services/accountStore";
import { ParentalControlsComingSoon } from "@/src/components/ComingSoonSheet";
import { useTapGuard } from "@/src/utils/useSingleFlight";
import { removeAuthToken } from "@/src/redux/services/secureStore";
import {
  disableWebPush,
  enableWebPush,
  getWebPushState,
  WebPushState,
} from "@/src/services/webPush";
import { canOfferInstall, InstallGuide } from "@/src/components/InstallGuide";
import { router } from "expo-router";

import { makeThemedStyles, makeThemedPalette } from "@/src/theme/themed";
import { KeyboardAvoider } from "@/src/ui/KeyboardAvoider";
import {
  useModalBottomInset,
  sheetBottomPadding,
} from "@/src/hooks/useBottomInset";

type UserCategory = "privacySettings" | "notificationPreferences";

interface CacheItem {
  key: string;
  size: number;
  label: string;
}

interface ConfirmState {
  visible: boolean;
  title: string;
  message: string;
  confirmText?: string;
  isDestructive?: boolean;
  onConfirm: () => void | Promise<void>;
}

const buildPalette = (c: ThemeColors) => ({
  COLORS: {
    primary: c.primary,
    primaryMuted: c.primarySoft,
    black: c.text,
    background: c.background,
    surface: c.card,
    surfaceAlt: c.surfaceAlt,
    border: c.border,
    textGrey: c.textMuted,
    muted: c.placeholder,
    danger: c.danger,
    dangerBg: c.dangerSoft,
    success: c.success,
    successBg: c.successSoft,
    overlay: "rgba(0,0,0,0.5)",
    blueBg: c.accentSoft,
    blueIcon: c.accent,
    orangeBg: c.warningSoft,
    orangeIcon: c.warning,
    purpleBg: "#F5F3FF",
    purpleIcon: "#8B5CF6",
    greenBg: c.successSoft,
    greenIcon: c.success,
    yellowBg: c.primarySoft,
    yellowIcon: c.primary,
  },
});
const usePalette = makeThemedPalette(buildPalette);

const ProfilePage = () => {
  const { COLORS } = usePalette();
  const styles = useStyles();

  const dispatch = useDispatch<AppDispatch>();
  const { user, loading } = useSelector((state: RootState) => state.user);

  // Supports dark/light toggle directly from top-right icon
  const themeCtx = useTheme() as any;
  const isDark =
    themeCtx?.mode === "dark" ||
    themeCtx?.resolvedMode === "dark" ||
    themeCtx?.isDark === true;

  const handleQuickThemeToggle = () => {
    const nextMode = isDark ? "light" : "dark";
    if (typeof themeCtx?.setMode === "function") {
      themeCtx.setMode(nextMode);
    } else if (typeof themeCtx?.toggleTheme === "function") {
      themeCtx.toggleTheme();
    }
  };

  const [moderationVisible, setModerationVisible] = useState(false);
  const [isEditModalVisible, setIsEditModalVisible] = useState(false);
  const [isStorageModalVisible, setIsStorageModalVisible] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const fadeAnim = useRef(new Animated.Value(0)).current;

  const [cacheItems, setCacheItems] = useState<CacheItem[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [isDeleting, setIsDeleting] = useState(false);

  const [parentalSoonVisible, setParentalSoonVisible] = useState(false);
  const [confirmModal, setConfirmModal] = useState<ConfirmState>({
    visible: false,
    title: "",
    message: "",
    onConfirm: () => {},
  });

  useReconnectSync("profile", () => {
    dispatch(fetchUserProfile());
  });

  useEffect(() => {
    dispatch(fetchUserProfile());
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 450,
      useNativeDriver: true,
    }).start();
    calculateStorage();
  }, [dispatch]);

  const calculateStorage = async () => {
    try {
      const keys = await AsyncStorage.getAllKeys();
      const items = await AsyncStorage.multiGet(keys);
      const processed = items.map(([key, value]) => ({
        key,
        size: value ? new Blob([value]).size : 0,
        label: key.startsWith("messages_")
          ? `Chat: ${key.replace("messages_", "")}`
          : key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, " "),
      }));
      setCacheItems(processed);
    } catch (e) {
      console.error(e);
    }
  };

  const handlePickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      setConfirmModal({
        visible: true,
        title: "Permission Denied",
        message: "Gallery access is required to update your profile photo.",
        confirmText: "Okay",
        onConfirm: () =>
          setConfirmModal((prev) => ({ ...prev, visible: false })),
      });
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });

    if (!result.canceled) {
      setUploadingPhoto(true);
      try {
        await dispatch(
          updateProfilePicture({
            uri: result.assets[0].uri,
            name: result.assets[0].fileName || "profile.jpg",
            type: result.assets[0].mimeType || "image/jpeg",
          }),
        ).unwrap();
      } finally {
        setUploadingPhoto(false);
      }
    }
  };

  const toggleUseAvatar = () => {
    if (!user) return;

    if (!user.profilePicture) {
      handlePickImage();
      return;
    }

    setConfirmModal({
      visible: true,
      title: "Use your avatar?",
      message:
        "Your profile photo will be removed and your character avatar will be shown instead. You can upload a new photo any time.",
      confirmText: "Remove Photo",
      isDestructive: true,
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, visible: false }));
        setUploadingPhoto(true);
        try {
          const res = await axiosInstance.delete("/users/profile-picture");
          dispatch(
            setUser({
              ...(user as any),
              ...(res.data?.user || {}),
              profilePicture: null,
            }),
          );
        } catch (err: any) {
          setConfirmModal({
            visible: true,
            title: "Couldn't Remove Photo",
            message: err?.response?.data?.message || "Please try again.",
            confirmText: "Close",
            onConfirm: () =>
              setConfirmModal((prev) => ({ ...prev, visible: false })),
          });
        } finally {
          setUploadingPhoto(false);
        }
      },
    });
  };

  // Browser version only: notifications and the home-screen guide.
  const [webPush, setWebPush] = useState<WebPushState>("unavailable");
  const [guideOpen, setGuideOpen] = useState(false);
  useEffect(() => {
    getWebPushState().then(setWebPush);
  }, []);
  const toggleWebPush = async () => {
    if (webPush === "install-first") return setGuideOpen(true);
    if (webPush === "blocked") {
      return appAlert("Notifications are blocked", "Allow notifications for Kokohor in your browser or phone settings, then try again.");
    }
    try {
      if (webPush === "on") {
        setWebPush("off");
        await disableWebPush();
      } else {
        setWebPush(await enableWebPush());
      }
    } catch {
      appAlert("Couldn't change notifications", "Check your connection and try again.");
      setWebPush(await getWebPushState());
    }
  };

  const handleSignOut = () => {
    setConfirmModal({
      visible: true,
      title: "Sign Out",
      message: "Are you sure you want to log out of your account?",
      confirmText: "Log Out",
      isDestructive: true,
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, visible: false }));
        if (user?._id) await removeAccount(String(user._id)).catch(() => {});
        await disableWebPush().catch(() => {});
        await removeAuthToken();
        router.replace("/(auth)/sign-in");
      },
    });
  };

  const handleToggle = async (category: UserCategory, field: string) => {
    if (!user) return;
    const currentCategorySettings = (user[category] || {}) as Record<
      string,
      any
    >;
    const updatedData = {
      [category]: {
        ...currentCategorySettings,
        [field]: !currentCategorySettings[field],
      },
    };

    try {
      await dispatch(updateNotificationSettings(updatedData)).unwrap();
    } catch (err: any) {
      setConfirmModal({
        visible: true,
        title: "Update Failed",
        message: typeof err === "string" ? err : "Could not update settings.",
        confirmText: "Close",
        onConfirm: () =>
          setConfirmModal((prev) => ({ ...prev, visible: false })),
      });
    }
  };

  const applyToggleVerifiedBadge = async () => {
    if (!user) return;
    const nextVisible = !(user.verificationBadgeVisible !== false);
    try {
      await axiosInstance.patch("/users/verification/badge-visibility", {
        visible: nextVisible,
      });
      dispatch(
        setUser({ ...(user as any), verificationBadgeVisible: nextVisible }),
      );
    } catch {
      setConfirmModal({
        visible: true,
        title: "Update Failed",
        message: "Could not update badge visibility.",
        confirmText: "Close",
        onConfirm: () =>
          setConfirmModal((prev) => ({ ...prev, visible: false })),
      });
    }
  };

  const toggleVerifiedBadge = () => {
    if (!user) return;
    const nextVisible = !(user.verificationBadgeVisible !== false);
    setConfirmModal({
      visible: true,
      title: nextVisible ? "Show Verified Badge?" : "Hide Verified Badge?",
      message: nextVisible
        ? "Your checkmark will be visible to everyone who sees your name."
        : "Your checkmark will be hidden everywhere your name appears, until you turn it back on.",
      confirmText: nextVisible ? "Show Badge" : "Hide Badge",
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, visible: false }));
        await applyToggleVerifiedBadge();
      },
    });
  };

  const applyRequestVerification = async () => {
    try {
      const res = await axiosInstance.post("/users/verification/submit", {});
      dispatch(
        setUser({
          ...(user as any),
          verificationStatus: res.data.verificationStatus,
        }),
      );
      setConfirmModal({
        visible: true,
        title: "Request Sent",
        message: "Your verification request is pending review.",
        confirmText: "Close",
        onConfirm: () =>
          setConfirmModal((prev) => ({ ...prev, visible: false })),
      });
    } catch (err: any) {
      setConfirmModal({
        visible: true,
        title: "Couldn't Submit",
        message: err?.response?.data?.message || "Please try again.",
        confirmText: "Close",
        onConfirm: () =>
          setConfirmModal((prev) => ({ ...prev, visible: false })),
      });
    }
  };

  const requestVerification = () => {
    setConfirmModal({
      visible: true,
      title: "Request Verification?",
      message: "We'll review your account and let you know once it's verified.",
      confirmText: "Send Request",
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, visible: false }));
        await applyRequestVerification();
      },
    });
  };

  const chatReset = () => {
    setConfirmModal({
      visible: true,
      title: "Reset Chat Settings?",
      message:
        "This clears your chat lock, pinned chats and favorites. Messages themselves are kept.",
      confirmText: "Reset",
      isDestructive: true,
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, visible: false }));
        try {
          await axiosInstance.post("/users/chat-reset", {});
          if (user) {
            dispatch(
              setUser({
                ...(user as any),
                pinnedChats: [],
                favoriteUserIds: [],
              }),
            );
          }
        } catch {
          // non-fatal
        }
      },
    });
  };

  const formatSize = (bytes: number) => {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  const totalStorageBytes = cacheItems.reduce(
    (acc, curr) => acc + curr.size,
    0,
  );

  const deleteSelected = async () => {
    setConfirmModal({
      visible: true,
      title: "Clear Cache",
      message: `Delete ${selectedKeys.length} item(s) permanently from local storage?`,
      confirmText: "Delete",
      isDestructive: true,
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, visible: false }));
        setIsDeleting(true);
        try {
          await AsyncStorage.multiRemove(selectedKeys);
          await calculateStorage();
          setSelectedKeys([]);
        } finally {
          setIsDeleting(false);
        }
      },
    });
  };

  const handleOpenSwitchAccounts = useTapGuard(() =>
    router.push("/(routers)/profile/accounts" as any),
  );

  const handleOpenStorage = useTapGuard(() => {
    calculateStorage();
    setIsStorageModalVisible(true);
  });

  const handleOpenAvatarCustomizer = useTapGuard(() =>
    router.push("/(routers)/profile/avatar-customizer" as any),
  );

  return (
    <SafeAreaView style={styles.container}>
      {/* Top Bar: Centered Title + Top-Right Dark/Light Icon */}
      <View style={styles.topHeader}>
        <View style={styles.headerSpacer} />
        <AppText type="bold" style={styles.pageTitle}>
          Settings
        </AppText>
        <TouchableOpacity
          onPress={handleQuickThemeToggle}
          style={styles.themeIconBtn}
          activeOpacity={0.75}
          accessibilityLabel={
            isDark ? "Switch to light mode" : "Switch to dark mode"
          }
        >
          {isDark ? (
            <Sun size={18} color={COLORS.black} />
          ) : (
            <Moon size={18} color={COLORS.black} />
          )}
        </TouchableOpacity>
      </View>

      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        style={{ opacity: fadeAnim }}
      >
        {/* Centered Profile Identity Hero (Inspired by reference) */}
        <View style={styles.centeredHero}>
          <TouchableOpacity
            onPress={handlePickImage}
            disabled={uploadingPhoto}
            style={styles.avatarWrapper}
            activeOpacity={0.85}
          >
            <View style={styles.avatarMain}>
              {user?.profilePicture ? (
                <Image
                  source={{ uri: user.profilePicture }}
                  style={styles.profileImg}
                />
              ) : (
                <CharacterAvatar
                  config={(user as any)?.avatarConfig}
                  size={86}
                />
              )}
            </View>
            <View style={styles.cameraBtn}>
              {uploadingPhoto ? (
                <ActivityIndicator size="small" color="#1A1A1A" />
              ) : (
                <Camera size={12} color="#1A1A1A" />
              )}
            </View>
          </TouchableOpacity>

          <View style={styles.nameRow}>
            <AppText type="bold" style={styles.nameLabel} numberOfLines={1}>
              {user?.firstName || "User"} {user?.lastName || ""}
            </AppText>
            <VerifiedBadge
              user={user as any}
              size={17}
              style={{ marginLeft: 6 }}
            />
          </View>

          <AppText style={styles.contactLabel} numberOfLines={1}>
            {user?.email || "email@example.com"}
          </AppText>
          {user?.phone ? (
            <AppText style={styles.contactSubLabel} numberOfLines={1}>
              {user.phone}
            </AppText>
          ) : null}
        </View>

        {/* Featured Banner Card: Switch Account (Below hero like "Invite friends" banner) */}
        <TouchableOpacity
          style={styles.featuredBannerCard}
          activeOpacity={0.8}
          onPress={handleOpenSwitchAccounts}
        >
          <View style={styles.featuredBannerLeft}>
            <Users size={19} color={COLORS.black} />
            <View style={{ marginLeft: 12, flex: 1 }}>
              <AppText type="bold" style={styles.featuredBannerTitle}>
                Switch account
              </AppText>
              <AppText style={styles.featuredBannerSub} numberOfLines={1}>
                Manage or jump between your accounts
              </AppText>
            </View>
          </View>
          <View style={styles.featuredBannerBadge}>
            <ArrowRight size={15} color={COLORS.black} />
          </View>
        </TouchableOpacity>

        {(webPush !== "unavailable" || canOfferInstall()) && (
          <View style={styles.groupedCard}>
            {webPush !== "unavailable" && (
              <ToggleItem
                icon={<Bell size={18} color={COLORS.black} />}
                title="Notifications"
                desc={
                  webPush === "install-first"
                    ? "Add Kokohor to your home screen first"
                    : webPush === "blocked"
                      ? "Blocked in your browser settings"
                      : "Messages, calls and family updates on this device"
                }
                value={webPush === "on"}
                onToggle={toggleWebPush}
                isLast={!canOfferInstall()}
              />
            )}
            {canOfferInstall() && (
              <NavRow
                icon={<Smartphone size={18} color={COLORS.black} />}
                title="Add to home screen"
                desc="Steps for iPhone and Android"
                onPress={() => setGuideOpen(true)}
                isLast
              />
            )}
          </View>
        )}
        <InstallGuide visible={guideOpen} onClose={() => setGuideOpen(false)} />

        {/* Group 1: Profile & Customization */}
        <View style={styles.groupedCard}>
          <NavRow
            icon={<Edit3 size={18} color={COLORS.black} />}
            title="Manage profile"
            desc="Edit name, birthday & bio"
            onPress={() => setIsEditModalVisible(true)}
          />
          <NavRow
            icon={<Sparkles size={18} color={COLORS.black} />}
            title="Customize avatar"
            desc="Style your character look"
            onPress={handleOpenAvatarCustomizer}
            isLast
          />
        </View>

        {/* Group 2: Identity & Verification */}
        <View style={styles.groupedCard}>
          <ToggleItem
            icon={<UserIcon size={18} color={COLORS.black} />}
            title="Use avatar"
            desc={
              user?.profilePicture
                ? "Remove photo and show your avatar"
                : "Avatar active — turn off to upload photo"
            }
            value={!user?.profilePicture}
            onToggle={toggleUseAvatar}
          />
          <ToggleItem
            icon={<CheckCircle2 size={18} color={COLORS.black} />}
            title="Verified badge"
            desc={
              user?.verificationStatus === "verified"
                ? "Show checkmark next to your name"
                : "Request verification to unlock"
            }
            value={
              !!user &&
              user.verificationStatus === "verified" &&
              user.verificationBadgeVisible !== false
            }
            onToggle={
              user?.verificationStatus === "verified"
                ? toggleVerifiedBadge
                : requestVerification
            }
            isLast
          />
        </View>

        {/* Group 3: Privacy & Chat */}
        <View style={styles.groupedCard}>
          <ToggleItem
            icon={<Eye size={18} color={COLORS.black} />}
            title="Public name"
            desc="Show name on public activities"
            value={!!user?.privacySettings?.showNameInDonations}
            onToggle={() =>
              handleToggle("privacySettings", "showNameInDonations")
            }
          />
          <ToggleItem
            icon={<ShieldCheck size={18} color={COLORS.black} />}
            title="Contact privacy"
            desc="Show phone to family members"
            value={!!user?.privacySettings?.showContactDetailsToFamily}
            onToggle={() =>
              handleToggle("privacySettings", "showContactDetailsToFamily")
            }
          />
          <NavRow
            icon={<Gift size={18} color={COLORS.black} />}
            title="Invite & referrals"
            desc="Your invite link, who joined, and their status"
            onPress={() => router.push("/referrals" as any)}
          />
          <NavRow
            icon={<Wallet size={18} color={COLORS.black} />}
            title="Wallet"
            desc="Referral earnings and withdrawals"
            onPress={() => router.push("/wallet" as any)}
          />
          <NavRow
            icon={<ShieldCheck size={18} color={COLORS.black} />}
            title="Parental controls"
            desc={
              (user as any)?.parentalProfile?.guardianId
                ? "Your account is managed by a parent"
                : "Add a child and set their safety limits"
            }
            onPress={() =>
              (user as any)?.parentalProfile?.guardianId
                ? appAlert(
                    "Managed by your parent",
                    "Your parent looks after some settings on this account, like who can message or call you, quiet hours and daily screen time. These are removed automatically when you turn 18. Ask your parent if you'd like something changed."
                  )
                : router.push("/(routers)/profile/parental-controls" as any)
            }
          />
          <NavRow
            icon={<BellOff size={18} color={COLORS.black} />}
            title="Blocked & snoozed"
            desc="People and families you've muted"
            onPress={() => setModerationVisible(true)}
          />
          <NavRow
            icon={<Trash2 size={18} color={COLORS.black} />}
            title="Chat reset"
            desc="Clear lock, pinned chats and favorites"
            onPress={chatReset}
            isLast
          />
        </View>

        {/* Admin / Authorized Sender Tools (if eligible) */}
        {isAnnouncementSender(user?.email) && (
          <View style={styles.groupedCard}>
            <NavRow
              icon={<Megaphone size={18} color={COLORS.black} />}
              title="Announcements"
              desc="Post an app-wide banner"
              onPress={() =>
                router.push("/(routers)/profile/announcements" as any)
              }
            />
            <NavRow
              icon={<ListFilter size={18} color={COLORS.black} />}
              title="Features"
              desc="Turn app features on or off"
              onPress={() => router.push("/(routers)/profile/features" as any)}
            />
            <NavRow
              icon={<Flag size={18} color={COLORS.danger} />}
              title="Moderation"
              desc="Flagged posts and account suspensions"
              onPress={() =>
                router.push("/(routers)/profile/moderation" as any)
              }
            />
            <NavRow
              icon={<Bot size={18} color={COLORS.black} />}
              title="Bot engine"
              desc="Generated posts, trends and schedule"
              onPress={() =>
                router.push("/(routers)/profile/bot-engine" as any)
              }
            />
            <NavRow
              icon={<Play size={18} color={COLORS.black} />}
              title="Test runner"
              desc="Run batched bot activity with live progress"
              onPress={() =>
                router.push("/(routers)/profile/bot-test-run" as any)
              }
              isLast
            />
          </View>
        )}

        {/* Group 4: Notifications, Storage & Support (Storage sits just like every other item) */}
        <View style={styles.groupedCard}>
          <ToggleItem
            icon={<Bell size={18} color={COLORS.black} />}
            title="Donation notifications"
            desc="Alerts for contributions"
            value={!!user?.notificationPreferences?.donationNotifications}
            onToggle={() =>
              handleToggle("notificationPreferences", "donationNotifications")
            }
          />
          <ToggleItem
            icon={<Wallet size={18} color={COLORS.black} />}
            title="Withdrawal notifications"
            desc="Alerts for fund usage"
            value={!!user?.notificationPreferences?.withdrawalNotifications}
            onToggle={() =>
              handleToggle("notificationPreferences", "withdrawalNotifications")
            }
          />
          <NavRow
            icon={<Database size={18} color={COLORS.black} />}
            title="Storage"
            desc={`${formatSize(totalStorageBytes)} used locally`}
            onPress={handleOpenStorage}
          />
          <NavRow
            icon={<LifeBuoy size={18} color={COLORS.black} />}
            title="Support & help center"
            desc="Get help or contact our team"
            onPress={() => router.push("/(routers)/profile/support")}
            isLast
          />
        </View>

        {/* Logout */}
        <TouchableOpacity
          style={styles.logoutBtn}
          activeOpacity={0.8}
          onPress={handleSignOut}
        >
          <LogOut size={17} color={COLORS.danger} />
          <AppText type="bold" style={styles.logoutText}>
            Log out
          </AppText>
        </TouchableOpacity>
      </Animated.ScrollView>

      {/* STORAGE MODAL */}
      <Modal
        visible={isStorageModalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setIsStorageModalVisible(false)}
      >
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <TouchableOpacity
              onPress={() => setIsStorageModalVisible(false)}
              style={styles.modalCloseBtn}
            >
              <X size={20} color={COLORS.black} />
            </TouchableOpacity>
            <AppText type="bold" style={styles.modalTitle}>
              Storage Manager
            </AppText>
            <TouchableOpacity
              onPress={() =>
                setSelectedKeys(
                  selectedKeys.length === cacheItems.length
                    ? []
                    : cacheItems.map((i) => i.key),
                )
              }
              style={styles.modalSaveBtn}
            >
              <AppText type="bold" style={styles.modalActionText}>
                {selectedKeys.length === cacheItems.length
                  ? "Deselect All"
                  : "Select All"}
              </AppText>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.storageList}>
            <View style={styles.storageHeader}>
              <AppText style={styles.totalSizeLabel}>
                TOTAL LOCAL FOOTPRINT
              </AppText>
              <AppText type="bold" style={styles.totalSizeValue}>
                {formatSize(totalStorageBytes)}
              </AppText>
            </View>

            {cacheItems.map((item) => (
              <Pressable
                key={item.key}
                style={styles.cacheRow}
                onPress={() =>
                  setSelectedKeys((prev) =>
                    prev.includes(item.key)
                      ? prev.filter((k) => k !== item.key)
                      : [...prev, item.key],
                  )
                }
              >
                <View style={styles.rowCenter}>
                  {selectedKeys.includes(item.key) ? (
                    <CheckSquare size={20} color={COLORS.primary} />
                  ) : (
                    <Square size={20} color={COLORS.muted} />
                  )}
                  <View style={{ marginLeft: 14 }}>
                    <AppText type="bold" style={styles.itemLabel}>
                      {item.label}
                    </AppText>
                    <AppText style={styles.itemSize}>
                      {formatSize(item.size)}
                    </AppText>
                  </View>
                </View>
              </Pressable>
            ))}
          </ScrollView>

          {selectedKeys.length > 0 && (
            <View style={styles.deleteBottomBar}>
              <TouchableOpacity
                style={styles.deleteActionBtn}
                onPress={deleteSelected}
                disabled={isDeleting}
                activeOpacity={0.85}
              >
                {isDeleting ? (
                  <ActivityIndicator color={COLORS.surface} />
                ) : (
                  <>
                    <Trash2 size={18} color={COLORS.surface} />
                    <AppText type="bold" style={styles.deleteActionText}>
                      Clear {selectedKeys.length} Items
                    </AppText>
                  </>
                )}
              </TouchableOpacity>
            </View>
          )}
        </View>
      </Modal>

      <EditProfileModal
        visible={isEditModalVisible}
        onClose={() => setIsEditModalVisible(false)}
        user={user}
        loading={loading}
      />

      <ConfirmBottomSheet
        visible={confirmModal.visible}
        title={confirmModal.title}
        message={confirmModal.message}
        confirmText={confirmModal.confirmText}
        isDestructive={confirmModal.isDestructive}
        onClose={() => setConfirmModal((prev) => ({ ...prev, visible: false }))}
        onConfirm={confirmModal.onConfirm}
      />

      <ParentalControlsComingSoon
        visible={parentalSoonVisible}
        onClose={() => setParentalSoonVisible(false)}
      />

      <ModerationManagerModal
        visible={moderationVisible}
        onClose={() => setModerationVisible(false)}
      />
    </SafeAreaView>
  );
};

// --- BOTTOM SHEET CONFIRMATION ---
const ConfirmBottomSheet = ({
  visible,
  title,
  message,
  confirmText = "Confirm",
  isDestructive = false,
  onClose,
  onConfirm,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmText?: string;
  isDestructive?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) => {
  const { COLORS } = usePalette();
  const styles = useStyles();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.bottomSheetOverlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.bottomSheetContent}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <View
              style={[
                styles.sheetIconBox,
                isDestructive && { backgroundColor: COLORS.dangerBg },
              ]}
            >
              <AlertTriangle
                size={22}
                color={isDestructive ? COLORS.danger : COLORS.black}
              />
            </View>
            <AppText type="bold" style={styles.sheetTitle}>
              {title}
            </AppText>
            <AppText style={styles.sheetMessage}>{message}</AppText>
          </View>
          <View style={styles.sheetActions}>
            <TouchableOpacity
              style={styles.sheetCancelBtn}
              onPress={onClose}
              activeOpacity={0.7}
            >
              <AppText type="bold" style={styles.sheetCancelText}>
                Cancel
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.sheetConfirmBtn,
                isDestructive
                  ? { backgroundColor: COLORS.danger }
                  : { backgroundColor: COLORS.primary },
              ]}
              onPress={onConfirm}
              activeOpacity={0.85}
            >
              <AppText
                type="bold"
                style={[
                  styles.sheetConfirmText,
                  isDestructive
                    ? { color: COLORS.surface }
                    : { color: COLORS.black },
                ]}
              >
                {confirmText}
              </AppText>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

// --- EDIT MODAL ---
const EditProfileModal = ({ visible, onClose, user, loading }: any) => {
  const sheetInset = useModalBottomInset();
  const { COLORS } = usePalette();
  const styles = useStyles();

  const dispatch = useDispatch<AppDispatch>();
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    phone: "",
    dateOfBirth: "",
    bio: "",
  });

  useEffect(() => {
    if (user && visible) {
      setForm({
        firstName: user.firstName || "",
        lastName: user.lastName || "",
        phone: user.phone || "",
        dateOfBirth: user.dateOfBirth || "",
        bio: user.bio || "",
      });
    }
  }, [user, visible]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <KeyboardAvoider>
        <View
          style={[
            styles.modalContainer,
            sheetBottomPadding(styles.modalContainer, sheetInset),
          ]}
        >
          <View style={styles.modalHeader}>
            <TouchableOpacity onPress={onClose} style={styles.modalCloseBtn}>
              <X size={20} color={COLORS.black} />
            </TouchableOpacity>
            <AppText type="bold" style={styles.modalTitle}>
              Edit Profile
            </AppText>
            <TouchableOpacity
              onPress={() => {
                dispatch(updateUserProfile(form)).unwrap().then(onClose);
              }}
              style={styles.modalSaveBtn}
            >
              {loading ? (
                <ActivityIndicator size="small" color={COLORS.black} />
              ) : (
                <AppText type="bold" style={styles.modalActionText}>
                  Save
                </AppText>
              )}
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.modalScroll}>
            <View style={styles.inputGroup}>
              <AppText style={styles.inputLabel}>First Name</AppText>
              <TextInput
                style={styles.modalInput}
                value={form.firstName}
                placeholderTextColor={COLORS.muted}
                onChangeText={(t) => setForm({ ...form, firstName: t })}
              />
            </View>
            <View style={styles.inputGroup}>
              <AppText style={styles.inputLabel}>Last Name</AppText>
              <TextInput
                style={styles.modalInput}
                value={form.lastName}
                placeholderTextColor={COLORS.muted}
                onChangeText={(t) => setForm({ ...form, lastName: t })}
              />
            </View>
            <View style={styles.inputGroup}>
              <AppText style={styles.inputLabel}>Date of Birth</AppText>
              <TouchableOpacity
                onPress={() => setShowDatePicker(true)}
                style={styles.datePickerTrigger}
                activeOpacity={0.7}
              >
                <AppText
                  style={{
                    color: form.dateOfBirth ? COLORS.black : COLORS.muted,
                  }}
                >
                  {form.dateOfBirth || "Select birthday"}
                </AppText>
                <Calendar size={18} color={COLORS.muted} />
              </TouchableOpacity>
            </View>
            {showDatePicker && (
              <ThemedDateTimePicker
                // Midday, so the saved day is the picked one in every time zone.
                value={new Date(`${(form.dateOfBirth || "2000-01-01").slice(0, 10)}T12:00:00`)}
                maximumDate={new Date()}
                mode="date"
                display="spinner"
                onChange={(e, d) => {
                  setShowDatePicker(false);
                  if (d)
                    setForm({
                      ...form,
                      dateOfBirth: d.toISOString().split("T")[0],
                    });
                }}
              />
            )}
            <View style={styles.inputGroup}>
              <AppText style={styles.inputLabel}>Bio</AppText>
              <TextInput
                style={[styles.modalInput, styles.textArea]}
                value={form.bio}
                multiline
                placeholderTextColor={COLORS.muted}
                onChangeText={(t) => setForm({ ...form, bio: t })}
              />
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoider>
    </Modal>
  );
};

// --- UNIFIED MINIMALIST LIST ROWS (Matching reference card aesthetic) ---
const ToggleItem = ({
  icon,
  title,
  desc,
  value,
  onToggle,
  isLast,
}: {
  icon: React.ReactNode;
  title: string;
  desc?: string;
  value: boolean;
  onToggle: () => void;
  isLast?: boolean;
}) => {
  const { COLORS } = usePalette();
  const styles = useStyles();
  return (
    <View style={[styles.rowItem, isLast && { borderBottomWidth: 0 }]}>
      <View style={styles.rowLeft}>
        <View style={styles.rowIconWrap}>{icon}</View>
        <View style={{ flex: 1 }}>
          <AppText type="bold" style={styles.rowTitle}>
            {title}
          </AppText>
          {desc ? <AppText style={styles.rowDesc}>{desc}</AppText> : null}
        </View>
      </View>
      <Switch
        value={value}
        onValueChange={onToggle}
        trackColor={{ false: COLORS.border, true: COLORS.primary }}
        thumbColor={COLORS.surface}
      />
    </View>
  );
};

const NavRow = ({
  icon,
  title,
  desc,
  onPress,
  isLast,
}: {
  icon: React.ReactNode;
  title: string;
  desc?: string;
  onPress: () => void;
  isLast?: boolean;
}) => {
  const { COLORS } = usePalette();
  const styles = useStyles();
  const handlePress = useTapGuard(onPress || (() => {}));
  return (
    <TouchableOpacity
      style={[styles.rowItem, isLast && { borderBottomWidth: 0 }]}
      activeOpacity={0.7}
      onPress={handlePress}
    >
      <View style={styles.rowLeft}>
        <View style={styles.rowIconWrap}>{icon}</View>
        <View style={{ flex: 1 }}>
          <AppText type="bold" style={styles.rowTitle}>
            {title}
          </AppText>
          {desc ? <AppText style={styles.rowDesc}>{desc}</AppText> : null}
        </View>
      </View>
      <ArrowRight size={17} color={COLORS.textGrey} />
    </TouchableOpacity>
  );
};

const useStyles = makeThemedStyles((c) => {
  const { COLORS } = buildPalette(c);
  return {
    container: {
      flex: 1,
      backgroundColor: COLORS.background,
    },
    topHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingHorizontal: 20,
      paddingTop: 8,
      paddingBottom: 10,
      backgroundColor: COLORS.background,
    },
    headerSpacer: {
      width: 38,
      height: 38,
    },
    pageTitle: {
      fontSize: 17,
      color: COLORS.black,
    },
    themeIconBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      justifyContent: "center",
      alignItems: "center",
    },
    scrollContent: {
      paddingHorizontal: 18,
      paddingTop: 10,
      paddingBottom: 110,
    },

    // Centered Hero (Reference layout)
    centeredHero: {
      alignItems: "center",
      paddingTop: 6,
      paddingBottom: 22,
    },
    avatarWrapper: {
      position: "relative",
      marginBottom: 14,
    },
    avatarMain: {
      width: 88,
      height: 88,
      borderRadius: 44,
      backgroundColor: COLORS.surface,
      justifyContent: "center",
      alignItems: "center",
      overflow: "hidden",
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    profileImg: {
      width: "100%",
      height: "100%",
    },
    cameraBtn: {
      position: "absolute",
      bottom: 0,
      right: 0,
      backgroundColor: COLORS.primary,
      padding: 6,
      borderRadius: 14,
      borderWidth: 2,
      borderColor: COLORS.background,
    },
    nameRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      maxWidth: "85%",
    },
    nameLabel: {
      fontSize: 22,
      color: COLORS.black,
      textAlign: "center",
    },
    contactLabel: {
      fontSize: 13.5,
      color: COLORS.textGrey,
      marginTop: 4,
      textAlign: "center",
    },
    contactSubLabel: {
      fontSize: 12.5,
      color: COLORS.muted,
      marginTop: 2,
      textAlign: "center",
    },

    // Switch Account Featured Card (Positioned right below hero)
    featuredBannerCard: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: COLORS.surface,
      borderRadius: 20,
      paddingVertical: 16,
      paddingHorizontal: 18,
      borderWidth: 1,
      borderColor: COLORS.border,
      marginBottom: 14,
    },
    featuredBannerLeft: {
      flexDirection: "row",
      alignItems: "center",
      flex: 1,
      paddingRight: 10,
    },
    featuredBannerTitle: {
      fontSize: 15,
      color: COLORS.black,
    },
    featuredBannerSub: {
      fontSize: 12.5,
      color: COLORS.textGrey,
      marginTop: 2,
    },
    featuredBannerBadge: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: COLORS.primaryMuted,
      justifyContent: "center",
      alignItems: "center",
    },

    // Grouped Clean Cards (Reference style)
    groupedCard: {
      backgroundColor: COLORS.surface,
      borderRadius: 20,
      paddingHorizontal: 18,
      borderWidth: 1,
      borderColor: COLORS.border,
      marginBottom: 14,
    },
    rowItem: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 16,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.border,
      gap: 12,
    },
    rowLeft: {
      flexDirection: "row",
      flex: 1,
      alignItems: "center",
      gap: 14,
    },
    rowIconWrap: {
      width: 24,
      alignItems: "center",
      justifyContent: "center",
    },
    rowTitle: {
      fontSize: 15,
      color: COLORS.black,
    },
    rowDesc: {
      fontSize: 12.5,
      color: COLORS.textGrey,
      marginTop: 2,
    },

    logoutBtn: {
      flexDirection: "row",
      backgroundColor: COLORS.dangerBg,
      paddingVertical: 16,
      borderRadius: 20,
      justifyContent: "center",
      alignItems: "center",
      gap: 8,
      marginTop: 4,
      borderWidth: 1,
      borderColor: COLORS.dangerBg,
    },
    logoutText: {
      color: COLORS.danger,
      fontSize: 15,
    },
    rowCenter: {
      flexDirection: "row",
      alignItems: "center",
    },

    // Modals
    modalContainer: {
      flex: 1,
      backgroundColor: COLORS.surface,
    },
    modalHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingHorizontal: 18,
      paddingVertical: 16,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.border,
    },
    modalCloseBtn: {
      padding: 6,
    },
    modalTitle: {
      fontSize: 17,
      color: COLORS.black,
    },
    modalSaveBtn: {
      paddingVertical: 6,
      paddingHorizontal: 10,
    },
    modalActionText: {
      color: COLORS.black,
      fontSize: 15,
    },
    storageList: {
      padding: 18,
    },
    storageHeader: {
      backgroundColor: COLORS.background,
      padding: 20,
      borderRadius: 18,
      marginBottom: 18,
      alignItems: "center",
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    totalSizeLabel: {
      fontSize: 11,
      color: COLORS.textGrey,
      letterSpacing: 0.5,
    },
    totalSizeValue: {
      fontSize: 28,
      color: COLORS.black,
      marginTop: 4,
    },
    cacheRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 15,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.border,
    },
    itemLabel: {
      fontSize: 15,
      color: COLORS.black,
    },
    itemSize: {
      fontSize: 12,
      color: COLORS.textGrey,
      marginTop: 2,
    },
    deleteBottomBar: {
      padding: 18,
      backgroundColor: COLORS.surface,
      borderTopWidth: 1,
      borderTopColor: COLORS.border,
    },
    deleteActionBtn: {
      backgroundColor: COLORS.danger,
      flexDirection: "row",
      padding: 16,
      borderRadius: 16,
      justifyContent: "center",
      alignItems: "center",
      gap: 8,
    },
    deleteActionText: {
      color: COLORS.surface,
      fontSize: 15,
    },
    modalScroll: {
      padding: 18,
    },
    inputGroup: {
      marginBottom: 18,
    },
    inputLabel: {
      fontSize: 13,
      color: COLORS.textGrey,
      marginBottom: 6,
    },
    modalInput: {
      backgroundColor: COLORS.background,
      borderRadius: 14,
      padding: 14,
      fontSize: 15,
      color: COLORS.black,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    datePickerTrigger: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      backgroundColor: COLORS.background,
      borderRadius: 14,
      padding: 14,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    textArea: {
      height: 100,
      textAlignVertical: "top",
    },
    bottomSheetOverlay: {
      flex: 1,
      backgroundColor: COLORS.overlay,
      justifyContent: "flex-end",
    },
    bottomSheetContent: {
      backgroundColor: COLORS.surface,
      borderTopLeftRadius: 26,
      borderTopRightRadius: 26,
      padding: 24,
      paddingBottom: 36,
    },
    sheetHandle: {
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: COLORS.border,
      alignSelf: "center",
      marginBottom: 20,
    },
    sheetHeader: {
      alignItems: "center",
      marginBottom: 24,
    },
    sheetIconBox: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: COLORS.background,
      justifyContent: "center",
      alignItems: "center",
      marginBottom: 12,
    },
    sheetTitle: {
      fontSize: 18,
      color: COLORS.black,
      marginBottom: 6,
    },
    sheetMessage: {
      fontSize: 14,
      color: COLORS.textGrey,
      textAlign: "center",
      paddingHorizontal: 12,
    },
    sheetActions: {
      flexDirection: "row",
      gap: 12,
      marginBottom: 32,
    },
    sheetCancelBtn: {
      flex: 1,
      paddingVertical: 14,
      borderRadius: 14,
      backgroundColor: COLORS.background,
      alignItems: "center",
    },
    sheetCancelText: {
      color: COLORS.black,
      fontSize: 15,
    },
    sheetConfirmBtn: {
      flex: 1,
      paddingVertical: 14,
      borderRadius: 14,
      alignItems: "center",
    },
    sheetConfirmText: {
      fontSize: 15,
    },
  };
});

export default ProfilePage;