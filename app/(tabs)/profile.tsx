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
    <SafeAreaView className="flex-1 bg-background">
      {/* Top Bar: Centered Title + Top-Right Dark/Light Icon */}
      <View className="flex-row justify-between items-center px-5 pt-2 pb-2.5 bg-background">
        <View className="w-9.5 h-9.5" />
        <AppText type="bold" className="text-[17px] text-text">
          Settings
        </AppText>
        <TouchableOpacity
          onPress={handleQuickThemeToggle}
          className="w-9.5 h-9.5 rounded-[19px] bg-card border border-border justify-center items-center"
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
        contentContainerClassName="px-4.5 pt-2.5 pb-27.5"
        style={{ opacity: fadeAnim }}
      >
        {/* Centered Profile Identity Hero (Inspired by reference) */}
        <View className="items-center pt-1.5 pb-5.5">
          <TouchableOpacity
            onPress={handlePickImage}
            disabled={uploadingPhoto}
            className="relative mb-3.5"
            activeOpacity={0.85}
          >
            <View className="w-22 h-22 rounded-[44px] bg-card justify-center items-center overflow-hidden border border-border">
              {user?.profilePicture ? (
                <Image
                  source={{ uri: user.profilePicture }}
                  className="w-full h-full"
                />
              ) : (
                <CharacterAvatar
                  config={(user as any)?.avatarConfig}
                  size={86}
                />
              )}
            </View>
            <View className="absolute bottom-0 right-0 bg-primary p-1.5 rounded-[14px] border-2 border-background">
              {uploadingPhoto ? (
                <ActivityIndicator size="small" color="#1A1A1A" />
              ) : (
                <Camera size={12} color="#1A1A1A" />
              )}
            </View>
          </TouchableOpacity>

          <View className="flex-row items-center justify-center max-w-[85%]">
            <AppText type="bold" className="text-[22px] text-text text-center" numberOfLines={1}>
              {user?.firstName || "User"} {user?.lastName || ""}
            </AppText>
            <VerifiedBadge
              user={user as any}
              size={17}
              style={{ marginLeft: 6 }}
            />
          </View>

          <AppText className="text-[13.5px] text-text-muted mt-1 text-center" numberOfLines={1}>
            {user?.email || "email@example.com"}
          </AppText>
          {user?.phone ? (
            <AppText className="text-[12.5px] text-placeholder mt-0.5 text-center" numberOfLines={1}>
              {user.phone}
            </AppText>
          ) : null}
        </View>

        {/* Featured Banner Card: Switch Account (Below hero like "Invite friends" banner) */}
        <TouchableOpacity
          className="flex-row items-center justify-between bg-card rounded-[20px] py-4 px-4.5 border border-border mb-3.5"
          activeOpacity={0.8}
          onPress={handleOpenSwitchAccounts}
        >
          <View className="flex-row items-center flex-1 pr-2.5">
            <Users size={19} color={COLORS.black} />
            <View className="ml-3 flex-1">
              <AppText type="bold" className="text-[15px] text-text">
                Switch account
              </AppText>
              <AppText className="text-[12.5px] text-text-muted mt-0.5" numberOfLines={1}>
                Manage or jump between your accounts
              </AppText>
            </View>
          </View>
          <View className="w-8.5 h-8.5 rounded-[17px] bg-primary-soft justify-center items-center">
            <ArrowRight size={15} color={COLORS.black} />
          </View>
        </TouchableOpacity>

        {(webPush !== "unavailable" || canOfferInstall()) && (
          <View className="bg-card rounded-[20px] px-4.5 border border-border mb-3.5">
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
        <View className="bg-card rounded-[20px] px-4.5 border border-border mb-3.5">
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
        <View className="bg-card rounded-[20px] px-4.5 border border-border mb-3.5">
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
        <View className="bg-card rounded-[20px] px-4.5 border border-border mb-3.5">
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
          <View className="bg-card rounded-[20px] px-4.5 border border-border mb-3.5">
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
        <View className="bg-card rounded-[20px] px-4.5 border border-border mb-3.5">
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
          className="flex-row bg-danger-soft py-4 rounded-[20px] justify-center items-center gap-2 mt-1 border border-danger-soft"
          activeOpacity={0.8}
          onPress={handleSignOut}
        >
          <LogOut size={17} color={COLORS.danger} />
          <AppText type="bold" className="text-danger text-[15px]">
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
        <View className="flex-1 bg-card">
          <View className="flex-row justify-between items-center px-4.5 py-4 border-b border-b-border">
            <TouchableOpacity
              onPress={() => setIsStorageModalVisible(false)}
              className="p-1.5"
            >
              <X size={20} color={COLORS.black} />
            </TouchableOpacity>
            <AppText type="bold" className="text-[17px] text-text">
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
              className="py-1.5 px-2.5"
            >
              <AppText type="bold" className="text-text text-[15px]">
                {selectedKeys.length === cacheItems.length
                  ? "Deselect All"
                  : "Select All"}
              </AppText>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerClassName="p-4.5">
            <View className="bg-background p-5 rounded-[18px] mb-4.5 items-center border border-border">
              <AppText className="text-[11px] text-text-muted tracking-[0.5px]">
                TOTAL LOCAL FOOTPRINT
              </AppText>
              <AppText type="bold" className="text-[28px] text-text mt-1">
                {formatSize(totalStorageBytes)}
              </AppText>
            </View>

            {cacheItems.map((item) => (
              <Pressable
                key={item.key}
                className="flex-row items-center py-[15px] border-b border-b-border"
                onPress={() =>
                  setSelectedKeys((prev) =>
                    prev.includes(item.key)
                      ? prev.filter((k) => k !== item.key)
                      : [...prev, item.key],
                  )
                }
              >
                <View className="flex-row items-center">
                  {selectedKeys.includes(item.key) ? (
                    <CheckSquare size={20} color={COLORS.primary} />
                  ) : (
                    <Square size={20} color={COLORS.muted} />
                  )}
                  <View className="ml-3.5">
                    <AppText type="bold" className="text-[15px] text-text">
                      {item.label}
                    </AppText>
                    <AppText className="text-[12px] text-text-muted mt-0.5">
                      {formatSize(item.size)}
                    </AppText>
                  </View>
                </View>
              </Pressable>
            ))}
          </ScrollView>

          {selectedKeys.length > 0 && (
            <View className="p-4.5 bg-card border-t border-t-border">
              <TouchableOpacity
                className="bg-danger flex-row p-4 rounded-[16px] justify-center items-center gap-2"
                onPress={deleteSelected}
                disabled={isDeleting}
                activeOpacity={0.85}
              >
                {isDeleting ? (
                  <ActivityIndicator color={COLORS.surface} />
                ) : (
                  <>
                    <Trash2 size={18} color={COLORS.surface} />
                    <AppText type="bold" className="text-card text-[15px]">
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
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View className="flex-1 bg-[rgba(0,0,0,0.5)] justify-end">
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View className="bg-card rounded-tl-[26px] rounded-tr-[26px] p-6 pb-9">
          <View className="w-9 h-1 rounded-[2px] bg-border self-center mb-5" />
          <View className="items-center mb-6">
            <View
              className={`w-12 h-12 rounded-[24px] justify-center items-center mb-3 ${isDestructive ? "bg-danger-soft" : "bg-background"}`}
            >
              <AlertTriangle
                size={22}
                color={isDestructive ? COLORS.danger : COLORS.black}
              />
            </View>
            <AppText type="bold" className="text-[18px] text-text mb-1.5">
              {title}
            </AppText>
            <AppText className="text-[14px] text-text-muted text-center px-3">{message}</AppText>
          </View>
          <View className="flex-row gap-3 mb-8">
            <TouchableOpacity
              className="flex-1 py-3.5 rounded-[14px] bg-background items-center"
              onPress={onClose}
              activeOpacity={0.7}
            >
              <AppText type="bold" className="text-text text-[15px]">
                Cancel
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity
              className={`flex-1 py-3.5 rounded-[14px] items-center ${isDestructive ? "bg-danger" : "bg-primary"}`}
              onPress={onConfirm}
              activeOpacity={0.85}
            >
              <AppText
                type="bold"
                className={`text-[15px] ${isDestructive ? "text-card" : "text-text"}`}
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
          className="flex-1 bg-card"
          style={sheetBottomPadding(styles.modalContainer, sheetInset)}
        >
          <View className="flex-row justify-between items-center px-4.5 py-4 border-b border-b-border">
            <TouchableOpacity onPress={onClose} className="p-1.5">
              <X size={20} color={COLORS.black} />
            </TouchableOpacity>
            <AppText type="bold" className="text-[17px] text-text">
              Edit Profile
            </AppText>
            <TouchableOpacity
              onPress={() => {
                dispatch(updateUserProfile(form)).unwrap().then(onClose);
              }}
              className="py-1.5 px-2.5"
            >
              {loading ? (
                <ActivityIndicator size="small" color={COLORS.black} />
              ) : (
                <AppText type="bold" className="text-text text-[15px]">
                  Save
                </AppText>
              )}
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerClassName="p-4.5">
            <View className="mb-4.5">
              <AppText className="text-[13px] text-text-muted mb-1.5">First Name</AppText>
              <TextInput
                className="bg-background rounded-[14px] p-3.5 text-[15px] text-text border border-border"
                value={form.firstName}
                placeholderTextColor={COLORS.muted}
                onChangeText={(t) => setForm({ ...form, firstName: t })}
              />
            </View>
            <View className="mb-4.5">
              <AppText className="text-[13px] text-text-muted mb-1.5">Last Name</AppText>
              <TextInput
                className="bg-background rounded-[14px] p-3.5 text-[15px] text-text border border-border"
                value={form.lastName}
                placeholderTextColor={COLORS.muted}
                onChangeText={(t) => setForm({ ...form, lastName: t })}
              />
            </View>
            <View className="mb-4.5">
              <AppText className="text-[13px] text-text-muted mb-1.5">Date of Birth</AppText>
              <TouchableOpacity
                onPress={() => setShowDatePicker(true)}
                className="flex-row justify-between items-center bg-background rounded-[14px] p-3.5 border border-border"
                activeOpacity={0.7}
              >
                <AppText
                  className={`${form.dateOfBirth ? "text-text" : "text-placeholder"}`}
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
            <View className="mb-4.5">
              <AppText className="text-[13px] text-text-muted mb-1.5">Bio</AppText>
              <TextInput
                className="bg-background rounded-[14px] p-3.5 text-[15px] text-text border border-border h-25"
                style={styles.textArea}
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
  return (
    <View className={`flex-row items-center justify-between py-4 border-b-border gap-3 ${isLast ? "border-b-0" : "border-b"}`}>
      <View className="flex-row flex-1 items-center gap-3.5">
        <View className="w-6 items-center justify-center">{icon}</View>
        <View className="flex-1">
          <AppText type="bold" className="text-[15px] text-text">
            {title}
          </AppText>
          {desc ? <AppText className="text-[12.5px] text-text-muted mt-0.5">{desc}</AppText> : null}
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
  const handlePress = useTapGuard(onPress || (() => {}));
  return (
    <TouchableOpacity
      className={`flex-row items-center justify-between py-4 border-b-border gap-3 ${isLast ? "border-b-0" : "border-b"}`}
      activeOpacity={0.7}
      onPress={handlePress}
    >
      <View className="flex-row flex-1 items-center gap-3.5">
        <View className="w-6 items-center justify-center">{icon}</View>
        <View className="flex-1">
          <AppText type="bold" className="text-[15px] text-text">
            {title}
          </AppText>
          {desc ? <AppText className="text-[12.5px] text-text-muted mt-0.5">{desc}</AppText> : null}
        </View>
      </View>
      <ArrowRight size={17} color={COLORS.textGrey} />
    </TouchableOpacity>
  );
};

const useStyles = makeThemedStyles((c) => {
  const { COLORS } = buildPalette(c);
  return {

    // Modals
    modalContainer: {
      flex: 1,
      backgroundColor: COLORS.surface,
    },
    textArea: { textAlignVertical: "top" },
  };
});

export default ProfilePage;