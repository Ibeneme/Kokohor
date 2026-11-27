import React, { useState, useEffect, useRef } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Switch,
  ActivityIndicator,
  Animated,
  Modal,
  Image,
  Pressable,
} from "react-native";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import DateTimePicker from "@react-native-community/datetimepicker";
import * as ImagePicker from "expo-image-picker";
import {
  User as UserIcon,
  Phone,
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
  CreditCard,
  KeyRound,
  Users,
  Moon,
  BellOff,
} from "lucide-react-native";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { THEME_OPTIONS } from "@/src/theme/tokens";
import { ThemePickerModal } from "@/src/components/ThemePickerModal";
import { ModerationManagerModal } from "@/src/components/ModerationManagerModal";
import {
  updateUserProfile,
  updateNotificationSettings,
  fetchUserProfile,
  updateProfilePicture,
} from "@/src/redux/slices/userSlice";
import { removeAuthToken } from "@/src/redux/services/secureStore";
import { router } from "expo-router";

import { makeThemedStyles, makeThemedPalette } from "@/src/theme/themed";
import { ThemeColors } from "@/src/theme/tokens";
import { KeyboardAvoider } from "@/src/ui/KeyboardAvoider";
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
    border: c.border,
    textGrey: c.textMuted,
    muted: c.placeholder,
    danger: c.danger,
    dangerBg: c.dangerSoft,
    success: c.success,
    successBg: c.successSoft,
    overlay: "rgba(0,0,0,0.5)",
    // Pastel icon container colors matching reference style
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

  // Bottom Modal State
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
      duration: 600,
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

  const initials = `${user?.firstName?.charAt(0) || ""}${
    user?.lastName?.charAt(0) || ""
  }`.toUpperCase();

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
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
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
          })
        ).unwrap();
      } finally {
        setUploadingPhoto(false);
      }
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

  const formatSize = (bytes: number) => {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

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
      {/* Top Header matching reference image */}
      <View style={styles.topHeader}>
        <AppText type="bold" style={styles.pageTitle}>
          My profile
        </AppText>
        <TouchableOpacity
          onPress={() => setIsEditModalVisible(true)}
          style={styles.topEditBtn}
          activeOpacity={0.8}
        >
          <Edit3 size={18} color={COLORS.success} />
        </TouchableOpacity>
      </View>

      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        style={{ opacity: fadeAnim }}
      >
        {/* Profile Header Card */}
        <View style={styles.headerCard}>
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
                <AppText type="bold" style={styles.initialsText}>
                  {initials || "??"}
                </AppText>
              )}
            </View>
            <View style={styles.cameraBtn}>
              {uploadingPhoto ? (
                <ActivityIndicator size="small" color={COLORS.black} />
              ) : (
                <Camera size={12} color={COLORS.black} />
              )}
            </View>
          </TouchableOpacity>

          <View style={styles.infoBox}>
            <View style={styles.rowCenter}>
              <AppText type="bold" style={styles.nameLabel}>
                {user?.firstName || "User"} {user?.lastName || ""}
              </AppText>
              {user?.isVerified && (
                <CheckCircle2
                  size={16}
                  color={COLORS.success}
                  style={{ marginLeft: 6 }}
                />
              )}
            </View>
            <AppText style={styles.emailLabel}>
              {user?.email || "email@example.com"} |{" "}
              {user?.phone || "08103142216"}
            </AppText>
          </View>
        </View>

        {/* Preferences & Storage Section */}
        <View style={styles.section}>
          <AppText type="bold" style={styles.sectionTitle}>
            Preferences & Settings
          </AppText>
          <View style={styles.mainCard}>
            {/* Appearance — opens the Light / Dim / Dark / System picker */}
            <TouchableOpacity
              style={styles.storageTab}
              activeOpacity={0.7}
              onPress={() => setThemeModalVisible(true)}
            >
              <View style={[styles.toggleIconBox, { backgroundColor: COLORS.purpleBg }]}>
                <Moon size={18} color={COLORS.purpleIcon} />
              </View>
              <View style={{ flex: 1, marginLeft: 14 }}>
                <AppText type="bold" style={styles.toggleTitle}>
                  Appearance
                </AppText>
                <AppText style={styles.toggleDesc}>
                  {THEME_OPTIONS.find((o) => o.mode === themeMode)?.label || "System"}
                </AppText>
              </View>
              <ChevronRight size={18} color={COLORS.muted} />
            </TouchableOpacity>

            {/* Blocked & snoozed */}
            <TouchableOpacity
              style={styles.storageTab}
              activeOpacity={0.7}
              onPress={() => setModerationVisible(true)}
            >
              <View style={[styles.toggleIconBox, { backgroundColor: COLORS.dangerBg }]}>
                <BellOff size={18} color={COLORS.danger} />
              </View>
              <View style={{ flex: 1, marginLeft: 14 }}>
                <AppText type="bold" style={styles.toggleTitle}>
                  Blocked & snoozed
                </AppText>
                <AppText style={styles.toggleDesc}>People and families you've muted</AppText>
              </View>
              <ChevronRight size={18} color={COLORS.muted} />
            </TouchableOpacity>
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

            {/* Storage Tab */}
            <TouchableOpacity
              style={styles.storageTab}
              activeOpacity={0.7}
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
              <View style={{ flex: 1, marginLeft: 14 }}>
                <AppText type="bold" style={styles.toggleTitle}>
                  Storage & Cache
                </AppText>
                <AppText style={styles.toggleDesc}>Manage offline data</AppText>
              </View>
              <ChevronRight size={18} color={COLORS.muted} />
            </TouchableOpacity>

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
                  "withdrawalNotifications"
                )
              }
              isLast
            />
          </View>
        </View>

        {/* Support & Logout */}
        <TouchableOpacity
          style={styles.supportCard}
          activeOpacity={0.8}
          onPress={() => router.push("/(routers)/profile/support")}
        >
          <View style={styles.rowCenter}>
            <View
              style={[styles.iconCircle, { backgroundColor: COLORS.blueBg }]}
            >
              <LifeBuoy size={18} color={COLORS.blueIcon} />
            </View>
            <AppText type="bold" style={styles.supportLabel}>
              Support & Help Center
            </AppText>
          </View>
          <ChevronRight size={18} color={COLORS.muted} />
        </TouchableOpacity>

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
                    : cacheItems.map((i) => i.key)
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
                {formatSize(
                  cacheItems.reduce((acc, curr) => acc + curr.size, 0)
                )}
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
                      : [...prev, item.key]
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

      {/* BOTTOM SHEET CONFIRMATION MODAL */}
      <ConfirmBottomSheet
        visible={confirmModal.visible}
        title={confirmModal.title}
        message={confirmModal.message}
        confirmText={confirmModal.confirmText}
        isDestructive={confirmModal.isDestructive}
        onClose={() => setConfirmModal((prev) => ({ ...prev, visible: false }))}
        onConfirm={confirmModal.onConfirm}
      />

      <ThemePickerModal visible={themeModalVisible} onClose={() => setThemeModalVisible(false)} />
      <ModerationManagerModal visible={moderationVisible} onClose={() => setModerationVisible(false)} />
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
      <View style={styles.modalContainer}>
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
              value={form.dateOfBirth ? new Date(form.dateOfBirth) : new Date()}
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

// --- HELPER ITEMS ---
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
  <View style={[styles.toggleItem, isLast && { borderBottomWidth: 0 }]}>
    <View style={styles.toggleTextContent}>
      <View style={[styles.toggleIconBox, { backgroundColor: iconBg }]}>
        {icon}
      </View>
      <View style={{ flex: 1 }}>
        <AppText type="bold" style={styles.toggleTitle}>
          {title}
        </AppText>
        <AppText style={styles.toggleDesc}>{desc}</AppText>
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
    paddingVertical: 12,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  pageTitle: {
    fontSize: 20,
    color: COLORS.black,
  },
  topEditBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.successBg,
    justifyContent: "center",
    alignItems: "center",
  },
  scrollContent: {
    paddingBottom: 60,
    paddingTop: 16,
  },
  headerCard: {
    alignItems: "center",
    marginBottom: 20,
    paddingHorizontal: 20,
  },
  avatarWrapper: {
    position: "relative",
    marginBottom: 12,
  },
  avatarMain: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: COLORS.surface,
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
    borderWidth: 2,
    borderColor: COLORS.border,
  },
  profileImg: {
    width: "100%",
    height: "100%",
  },
  initialsText: {
    fontSize: 28,
    color: COLORS.black,
  },
  cameraBtn: {
    position: "absolute",
    bottom: 0,
    right: 0,
    backgroundColor: COLORS.primary,
    padding: 6,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: COLORS.surface,
  },
  infoBox: {
    alignItems: "center",
  },
  nameLabel: {
    fontSize: 20,
    color: COLORS.black,
  },
  emailLabel: {
    fontSize: 13,
    color: COLORS.textGrey,
    marginTop: 2,
  },
  tierBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.successBg,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginTop: 8,
    gap: 4,
  },
  tierText: {
    fontSize: 12,
    color: COLORS.success,
  },
  section: {
    paddingHorizontal: 16,
    marginBottom: 16,
    marginTop: 32,
  },
  sectionTitle: {
    fontSize: 12,
    color: COLORS.muted,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 8,
    paddingLeft: 4,
  },
  mainCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  accountCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 14,
    paddingBottom: 6,
  },
  accountCardTitle: {
    fontSize: 15,
    color: COLORS.black,
  },
  transactionsText: {
    fontSize: 13,
    color: COLORS.success,
  },
  accountSubRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  accountNumberText: {
    fontSize: 13,
    color: COLORS.textGrey,
  },

  toggleItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  toggleTextContent: {
    flexDirection: "row",
    flex: 1,
    alignItems: "center",
    gap: 12,
  },
  toggleIconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  toggleTitle: {
    fontSize: 15,
    color: COLORS.black,
  },
  toggleDesc: {
    fontSize: 13,
    color: COLORS.textGrey,
    marginTop: 1,
  },
  themeChipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 10,
  },
  themeChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceAlt,
  },
  themeChipActive: {
    backgroundColor: c.primary,
    borderColor: c.primary,
  },
  themeChipText: {
    fontSize: 12.5,
    color: c.textMuted,
  },
  themeChipTextActive: {
    color: c.primaryText,
  },
  storageTab: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  supportCard: {
    marginHorizontal: 16,
    backgroundColor: COLORS.surface,
    padding: 16,
    borderRadius: 20,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  supportLabel: {
    fontSize: 14,
    color: COLORS.black,
  },
  logoutBtn: {
    flexDirection: "row",
    marginHorizontal: 16,
    backgroundColor: COLORS.dangerBg,
    padding: 16,
    borderRadius: 18,
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    marginBottom: 120,
  },
  logoutText: {
    color: COLORS.danger,
    fontSize: 14,
  },
  rowCenter: {
    flexDirection: "row",
    alignItems: "center",
  },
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
    borderRadius: 20,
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
    paddingVertical: 16,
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
    borderRadius: 18,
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
    borderRadius: 16,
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
    borderRadius: 16,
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
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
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
    marginBottom: 48,
  },
  sheetCancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 16,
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
    borderRadius: 16,
    alignItems: "center",
  },
  sheetConfirmText: {
    fontSize: 15,
  },
};
});

export default ProfilePage;
