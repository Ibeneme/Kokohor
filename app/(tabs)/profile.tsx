import React, { useState, useEffect, useRef } from "react";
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
import { TextInput } from "@/src/ui/TextInput";
import { CharacterAvatar } from "@/src/components/Avatar";
import { SafeAreaView } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import DateTimePicker from "@react-native-community/datetimepicker";
import * as ImagePicker from "expo-image-picker";
import {
  User as UserIcon,
  Calendar,
  Bell,
  LogOut,
  CheckCircle2,
  Edit3,
  Eye,
  X,
  ShieldCheck,
  Wallet,
  LifeBuoy,
  ChevronRight,
  Camera,
  Database,
  Trash2,
  CheckSquare,
  Square,
  AlertTriangle,
  Lock,
  Moon,
  BellOff,
} from "lucide-react-native";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { THEME_OPTIONS, ThemeColors } from "@/src/theme/tokens";
import { ThemePickerModal } from "@/src/components/ThemePickerModal";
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
import { removeAuthToken } from "@/src/redux/services/secureStore";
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
  const { mode: themeMode } = useTheme();
  const [themeModalVisible, setThemeModalVisible] = useState(false);
  const [moderationVisible, setModerationVisible] = useState(false);

  const [isEditModalVisible, setIsEditModalVisible] = useState(false);
  const [isStorageModalVisible, setIsStorageModalVisible] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const fadeAnim = useRef(new Animated.Value(0)).current;

  const [cacheItems, setCacheItems] = useState<CacheItem[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [isDeleting, setIsDeleting] = useState(false);

  const [confirmModal, setConfirmModal] = useState<ConfirmState>({
    visible: false,
    title: "",
    message: "",
    onConfirm: () => {},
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

  const handleSignOut = () => {
    setConfirmModal({
      visible: true,
      title: "Sign Out",
      message: "Are you sure you want to log out of your account?",
      confirmText: "Log Out",
      isDestructive: true,
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, visible: false }));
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
                chatLock: {
                  hasPasscode: false,
                  mode: "all",
                  lockedChatIds: [],
                },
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
  const activeThemeLabel =
    THEME_OPTIONS.find((o) => o.mode === themeMode)?.label || "System";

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

  return (
    <SafeAreaView style={styles.container}>
      {/* Top Header */}
      <View style={styles.topHeader}>
        <AppText type="bold" style={styles.pageTitle}>
          Profile
        </AppText>
        <TouchableOpacity
          onPress={() => setIsEditModalVisible(true)}
          style={styles.topEditBtn}
          activeOpacity={0.8}
        >
          <Edit3 size={17} color={COLORS.black} />
        </TouchableOpacity>
      </View>

      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        style={{ opacity: fadeAnim }}
      >
        {/* Profile Hero Card */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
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
                    size={72}
                  />
                )}
              </View>
              <View style={styles.cameraBtn}>
                {uploadingPhoto ? (
                  <ActivityIndicator size="small" color={COLORS.black} />
                ) : (
                  <Camera size={11} color={COLORS.black} />
                )}
              </View>
            </TouchableOpacity>

            <View style={styles.heroInfo}>
              <View style={styles.rowCenter}>
                <AppText type="bold" style={styles.nameLabel} numberOfLines={1}>
                  {user?.firstName || "User"} {user?.lastName || ""}
                </AppText>
                <VerifiedBadge
                  user={user as any}
                  size={16}
                  style={{ marginLeft: 6 }}
                />
              </View>
              <AppText style={styles.contactLabel} numberOfLines={1}>
                {user?.email || "email@example.com"}
              </AppText>
              <AppText style={styles.contactSubLabel} numberOfLines={1}>
                {user?.phone || "08103142216"}
              </AppText>
            </View>
          </View>

          <View style={styles.heroActionRow}>
            <TouchableOpacity
              style={styles.heroActionBtn}
              activeOpacity={0.8}
              onPress={() => setIsEditModalVisible(true)}
            >
              <Edit3 size={14} color={COLORS.black} />
              <AppText type="bold" style={styles.heroActionText}>
                Edit Profile
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.heroActionBtn, styles.heroActionBtnPrimary]}
              activeOpacity={0.8}
              onPress={() =>
                router.push("/(routers)/profile/avatar-customizer" as any)
              }
            >
              <UserIcon size={14} color="#1A1A1A" />
              <AppText type="bold" style={styles.heroActionTextPrimary}>
                Customize Avatar
              </AppText>
            </TouchableOpacity>
          </View>
        </View>

        {/* Quick 2-Column Bento Row */}
        <View style={styles.bentoRow}>
          <TouchableOpacity
            style={styles.bentoCard}
            activeOpacity={0.75}
            onPress={() => setThemeModalVisible(true)}
          >
            <View
              style={[
                styles.toggleIconBox,
                { backgroundColor: COLORS.purpleBg },
              ]}
            >
              <Moon size={18} color={COLORS.purpleIcon} />
            </View>
            <AppText type="bold" style={styles.bentoTitle}>
              Appearance
            </AppText>
            <AppText style={styles.bentoSub}>{activeThemeLabel}</AppText>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.bentoCard}
            activeOpacity={0.75}
            onPress={() => {
              calculateStorage();
              setIsStorageModalVisible(true);
            }}
          >
            <View
              style={[
                styles.toggleIconBox,
                { backgroundColor: COLORS.orangeBg },
              ]}
            >
              <Database size={18} color={COLORS.orangeIcon} />
            </View>
            <AppText type="bold" style={styles.bentoTitle}>
              Storage
            </AppText>
            <AppText style={styles.bentoSub}>
              {formatSize(totalStorageBytes)} used
            </AppText>
          </TouchableOpacity>
        </View>

        {/* Identity & Verification */}
        <View style={styles.section}>
          <AppText type="bold" style={styles.sectionTitle}>
            Identity & Verification
          </AppText>
          <View style={styles.mainCard}>
            <ToggleItem
              icon={<UserIcon size={18} color={COLORS.greenIcon} />}
              iconBg={COLORS.greenBg}
              title="Use Avatar"
              desc={
                user?.profilePicture
                  ? "Remove photo and show your avatar"
                  : "Avatar active — turn off to upload photo"
              }
              value={!user?.profilePicture}
              onToggle={toggleUseAvatar}
            />
            <ToggleItem
              icon={<CheckCircle2 size={18} color={COLORS.greenIcon} />}
              iconBg={COLORS.greenBg}
              title="Verified Badge"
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
        </View>

        {/* Privacy & Chat */}
        <View style={styles.section}>
          <AppText type="bold" style={styles.sectionTitle}>
            Privacy & Chat
          </AppText>
          <View style={styles.mainCard}>
            <ToggleItem
              icon={<Eye size={18} color={COLORS.blueIcon} />}
              iconBg={COLORS.blueBg}
              title="Public Name"
              desc="Show name on public activities"
              value={!!user?.privacySettings?.showNameInDonations}
              onToggle={() =>
                handleToggle("privacySettings", "showNameInDonations")
              }
            />
            <ToggleItem
              icon={<ShieldCheck size={18} color={COLORS.purpleIcon} />}
              iconBg={COLORS.purpleBg}
              title="Contact Privacy"
              desc="Show phone to family members"
              value={!!user?.privacySettings?.showContactDetailsToFamily}
              onToggle={() =>
                handleToggle("privacySettings", "showContactDetailsToFamily")
              }
            />
            <NavRow
              icon={<Lock size={18} color={COLORS.greenIcon} />}
              iconBg={COLORS.greenBg}
              title="Chat Lock"
              desc={
                user?.chatLock?.hasPasscode
                  ? user.chatLock.mode === "all"
                    ? "All chats locked"
                    : `${user.chatLock.lockedChatIds?.length || 0} chat(s) locked`
                  : "Off"
              }
              onPress={() => router.push("/(routers)/profile/chat-lock" as any)}
            />
            <NavRow
              icon={<BellOff size={18} color={COLORS.danger} />}
              iconBg={COLORS.dangerBg}
              title="Blocked & Snoozed"
              desc="People and families you've muted"
              onPress={() => setModerationVisible(true)}
            />
            <NavRow
              icon={<Database size={18} color={COLORS.orangeIcon} />}
              iconBg={COLORS.orangeBg}
              title="Chat Reset"
              desc="Clear lock, pinned chats and favorites"
              onPress={chatReset}
              isLast
            />
          </View>
        </View>

        {/* Notifications */}
        <View style={styles.section}>
          <AppText type="bold" style={styles.sectionTitle}>
            Notifications
          </AppText>
          <View style={styles.mainCard}>
            <ToggleItem
              icon={<Bell size={18} color={COLORS.yellowIcon} />}
              iconBg={COLORS.yellowBg}
              title="Donations"
              desc="Alerts for contributions"
              value={!!user?.notificationPreferences?.donationNotifications}
              onToggle={() =>
                handleToggle("notificationPreferences", "donationNotifications")
              }
            />
            <ToggleItem
              icon={<Wallet size={18} color={COLORS.greenIcon} />}
              iconBg={COLORS.greenBg}
              title="Withdrawals"
              desc="Alerts for fund usage"
              value={!!user?.notificationPreferences?.withdrawalNotifications}
              onToggle={() =>
                handleToggle(
                  "notificationPreferences",
                  "withdrawalNotifications",
                )
              }
              isLast
            />
          </View>
        </View>

        {/* Support */}
        <View style={styles.section}>
          <AppText type="bold" style={styles.sectionTitle}>
            Support
          </AppText>
          <View style={styles.mainCard}>
            <NavRow
              icon={<LifeBuoy size={18} color={COLORS.blueIcon} />}
              iconBg={COLORS.blueBg}
              title="Support & Help Center"
              desc="Get help or contact our team"
              onPress={() => router.push("/(routers)/profile/support")}
              isLast
            />
          </View>
        </View>

        {/* Logout */}
        <TouchableOpacity
          style={styles.logoutBtn}
          activeOpacity={0.8}
          onPress={handleSignOut}
        >
          <LogOut size={18} color={COLORS.danger} />
          <AppText type="bold" style={styles.logoutText}>
            Logout of Account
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

      <ThemePickerModal
        visible={themeModalVisible}
        onClose={() => setThemeModalVisible(false)}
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
              <DateTimePicker
                value={
                  form.dateOfBirth ? new Date(form.dateOfBirth) : new Date()
                }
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

// --- UNIFIED LIST ROWS ---
const ToggleItem = ({
  icon,
  iconBg,
  title,
  desc,
  value,
  onToggle,
  isLast,
}: any) => {
  const { COLORS } = usePalette();
  const styles = useStyles();
  return (
    <View style={[styles.rowItem, isLast && { borderBottomWidth: 0 }]}>
      <View style={styles.rowLeft}>
        <View style={[styles.toggleIconBox, { backgroundColor: iconBg }]}>
          {icon}
        </View>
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

const NavRow = ({ icon, iconBg, title, desc, onPress, isLast }: any) => {
  const { COLORS } = usePalette();
  const styles = useStyles();
  return (
    <TouchableOpacity
      style={[styles.rowItem, isLast && { borderBottomWidth: 0 }]}
      activeOpacity={0.7}
      onPress={onPress}
    >
      <View style={styles.rowLeft}>
        <View style={[styles.toggleIconBox, { backgroundColor: iconBg }]}>
          {icon}
        </View>
        <View style={{ flex: 1 }}>
          <AppText type="bold" style={styles.rowTitle}>
            {title}
          </AppText>
          {desc ? <AppText style={styles.rowDesc}>{desc}</AppText> : null}
        </View>
      </View>
      <ChevronRight size={18} color={COLORS.muted} />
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
      paddingVertical: 14,
      backgroundColor: COLORS.background,
    },
    pageTitle: {
      fontSize: 22,
      color: COLORS.black,
    },
    topEditBtn: {
      width: 38,
      height: 38,
      borderRadius: 12,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      justifyContent: "center",
      alignItems: "center",
    },
    scrollContent: {
      paddingHorizontal: 16,
      paddingTop: 6,
      paddingBottom: 110,
    },

    // Hero Card
    heroCard: {
      backgroundColor: COLORS.surface,
      borderRadius: 20,
      padding: 16,
      borderWidth: 1,
      borderColor: COLORS.border,
      marginBottom: 12,
    },
    heroTopRow: {
      flexDirection: "row",
      alignItems: "center",
    },
    avatarWrapper: {
      position: "relative",
      marginRight: 14,
    },
    avatarMain: {
      width: 74,
      height: 74,
      borderRadius: 37,
      backgroundColor: COLORS.background,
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
      borderColor: COLORS.surface,
    },
    heroInfo: {
      flex: 1,
    },
    nameLabel: {
      fontSize: 18,
      color: COLORS.black,
      flexShrink: 1,
    },
    contactLabel: {
      fontSize: 13,
      color: COLORS.textGrey,
      marginTop: 3,
    },
    contactSubLabel: {
      fontSize: 12.5,
      color: COLORS.muted,
      marginTop: 1,
    },
    heroActionRow: {
      flexDirection: "row",
      gap: 10,
      marginTop: 16,
      paddingTop: 14,
      borderTopWidth: 1,
      borderTopColor: COLORS.border,
    },
    heroActionBtn: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      height: 40,
      borderRadius: 12,
      backgroundColor: COLORS.background,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    heroActionBtnPrimary: {
      backgroundColor: COLORS.primary,
      borderColor: COLORS.primary,
    },
    heroActionText: {
      fontSize: 13,
      color: COLORS.black,
    },
    heroActionTextPrimary: {
      fontSize: 13,
      color: "#1A1A1A",
    },

    // Quick 2-Column Bento Row
    bentoRow: {
      flexDirection: "row",
      gap: 12,
      marginBottom: 22,
    },
    bentoCard: {
      flex: 1,
      backgroundColor: COLORS.surface,
      borderRadius: 18,
      padding: 14,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    bentoTitle: {
      fontSize: 14.5,
      color: COLORS.black,
      marginTop: 10,
    },
    bentoSub: {
      fontSize: 12.5,
      color: COLORS.textGrey,
      marginTop: 2,
    },

    // Grouped Sections
    section: {
      marginBottom: 20,
    },
    sectionTitle: {
      fontSize: 11.5,
      color: COLORS.muted,
      textTransform: "uppercase",
      letterSpacing: 0.7,
      marginBottom: 8,
      paddingLeft: 4,
    },
    mainCard: {
      backgroundColor: COLORS.surface,
      borderRadius: 18,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    rowItem: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.border,
      gap: 10,
    },
    rowLeft: {
      flexDirection: "row",
      flex: 1,
      alignItems: "center",
      gap: 12,
    },
    toggleIconBox: {
      width: 36,
      height: 36,
      borderRadius: 11,
      justifyContent: "center",
      alignItems: "center",
    },
    rowTitle: {
      fontSize: 14.5,
      color: COLORS.black,
    },
    rowDesc: {
      fontSize: 12.5,
      color: COLORS.textGrey,
      marginTop: 1,
    },

    logoutBtn: {
      flexDirection: "row",
      backgroundColor: COLORS.dangerBg,
      paddingVertical: 15,
      borderRadius: 16,
      justifyContent: "center",
      alignItems: "center",
      gap: 8,
      marginTop: 4,
      borderWidth: 1,
      borderColor: COLORS.dangerBg,
    },
    logoutText: {
      color: COLORS.danger,
      fontSize: 14.5,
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
