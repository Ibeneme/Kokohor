import React, {
  useEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
} from "react";
import {
  View,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  Image,
  Platform,
  Pressable,
  Animated,
  Dimensions,
  Switch,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { ThemedDateTimePicker } from "@/src/ui/ThemedDateTimePicker";
import {
  Plus,
  X,
  ArrowLeft,
  LockKeyhole,
  Shield,
  Clock,
  Image as ImageIcon,
  Mic,
  Video,
  Trash2,
  ChevronDown,
  User,
  Calendar,
  Lock,
  Unlock,
  PlayCircle,
  FileAudio,
  CheckCircle,
  AlertCircle,
  Edit3,
  BookLock,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import {
  getFamilySafetyNets,
  getAssignedSafetyNets,
  createSafetyNet,
  updateSafetyNet,
  deleteSafetyNet,
} from "@/src/redux/slices/safetyNet";
import { fetchUserProfile } from "@/src/redux/slices/userSlice";
import SecurityPasscodeScreen from "./security-passcode";
import PasscodeSettingsSheet from "@/src/components/PasscodeSettingsSheet";
import { isVaultUnlocked, markVaultUnlocked } from "@/src/services/vaultLock";

import { useTheme } from "@/src/contexts/ThemeProvider";
import { KeyboardAvoider } from "@/src/ui/KeyboardAvoider";
import { SelectModal } from "@/src/ui/Select";
import {
  AttachmentsPanel,
  Attachments,
  EMPTY_ATTACHMENTS,
  attachmentsOf,
} from "@/src/components/AttachmentsPanel";

const { height: SCREEN_HEIGHT } = Dimensions.get("window");

// ---------- BOTTOM MODAL ----------

type ModalType = "success" | "error" | "info";

interface BottomModalProps {
  visible: boolean;
  type?: ModalType;
  title: string;
  message: string;
  primaryLabel?: string;
  onPrimary?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  onClose: () => void;
}

const BottomModal: React.FC<BottomModalProps> = ({
  visible,
  type = "info",
  title,
  message,
  primaryLabel = "OK",
  onPrimary,
  secondaryLabel,
  onSecondary,
  onClose,
}) => {
  const tc = useTheme().colors;

  const slideAnim = useRef(new Animated.Value(SCREEN_HEIGHT)).current;

  useEffect(() => {
    if (visible) {
      Animated.spring(slideAnim, {
        toValue: 0,
        useNativeDriver: true,
        tension: 65,
        friction: 11,
      }).start();
    } else {
      Animated.timing(slideAnim, {
        toValue: SCREEN_HEIGHT,
        duration: 220,
        useNativeDriver: true,
      }).start();
    }
  }, [visible, slideAnim]);

  const iconColor =
    type === "success"
      ? tc.success
      : type === "error"
        ? tc.danger
        : tc.textMuted;
  const Icon = type === "success" ? CheckCircle : AlertCircle;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <Pressable className="flex-1 bg-[rgba(0,0,0,0.45)] justify-end" onPress={onClose}>
        <Animated.View
          className="bg-modal-background rounded-tl-[24px] rounded-tr-[24px] px-6 pt-3 pb-7 ios:pb-10"
          style={{ transform: [{ translateY: slideAnim }] }}
        >
          <Pressable>
            <View className="w-10 h-1 rounded-[2px] bg-skeleton self-center mb-5" />
            <View className="items-center mb-3">
              <Icon size={36} color={iconColor} />
            </View>
            <AppText type="bold" className="text-[20px] text-text text-center mb-2">
              {title}
            </AppText>
            <AppText className="text-[15px] text-text-muted text-center leading-[22px] mb-6">{message}</AppText>
            <TouchableOpacity
              className={`py-4 rounded-[14px] items-center ${type === "success" ? "bg-success" : type === "error" ? "bg-danger" : "bg-success"}`}
              onPress={() => {
                onPrimary?.();
                onClose();
              }}
            >
              <AppText type="bold" className="text-white text-[16px]">
                {primaryLabel}
              </AppText>
            </TouchableOpacity>
            {secondaryLabel && (
              <TouchableOpacity
                className="mt-3 py-3.5 items-center"
                onPress={() => {
                  onSecondary?.();
                  onClose();
                }}
              >
                <AppText className="text-text-muted text-[15px]">
                  {secondaryLabel}
                </AppText>
              </TouchableOpacity>
            )}
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
};

// ---------- MAIN PAGE ----------

const SafetyNetPage = () => {
  const [passcodeSheet, setPasscodeSheet] = useState(false);
  const tc = useTheme().colors;

  const router = useRouter();
  const { familyId, familyName, currentMembers } = useLocalSearchParams<{
    familyId: string;
    familyName: string;
    currentMembers: string;
  }>();
  const dispatch = useDispatch<AppDispatch>();

  const familyMembers = useMemo(() => {
    try {
      return currentMembers ? JSON.parse(currentMembers) : [];
    } catch (e) {
      return [];
    }
  }, [currentMembers]);

  const { safetyNets = [], assignedNets = [] } = useSelector(
    (state: RootState) => state.safetyNet,
  );
  const { user } = useSelector((state: RootState) => state.user);
  const currentUserId = String(user?._id || (user as any)?.id || "");

  // ==========================================
  // 1. ALL HOOKS DECLARED UP TOP (before any conditional return)
  // ==========================================
  // Shared with Personal Notes: unlocking either one unlocks both.
  const [isUnlocked, setIsUnlocked] = useState(isVaultUnlocked());
  const [profileChecked, setProfileChecked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState<"created" | "assigned">("created");
  const [modalVisible, setModalVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [userSelectorVisible, setUserSelectorVisible] = useState(false);
  const [date, setDate] = useState(new Date());
  const [showPicker, setShowPicker] = useState(false);
  const [pickerMode, setPickerMode] = useState<"date" | "time">("date");

  // Edit State
  const [editingId, setEditingId] = useState<string | null>(null);

  // Delete confirmation (supports 90-day Trash soft delete vs immediate Hard Delete)
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Form State
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  // Files are uploaded straight to storage as they are picked (any number,
  // any size); the vault is saved with their links.
  const [attachments, setAttachments] = useState<Attachments>(EMPTY_ATTACHMENTS);
  const [uploading, setUploading] = useState(false);
  const [isEditable, setIsEditable] = useState<boolean>(true);
  const [shareToMe, setShareToMe] = useState<boolean>(false);

  // Bottom modal state
  const [bottomModalVisible, setBottomModalVisible] = useState(false);
  const [bottomModalConfig, setBottomModalConfig] = useState<{
    type: ModalType;
    title: string;
    message: string;
    primaryLabel?: string;
    onPrimary?: () => void;
    secondaryLabel?: string;
    onSecondary?: () => void;
  }>({
    type: "info",
    title: "",
    message: "",
  });

  // Derived state (useMemo hooks)
  const visibleCreatedNets = useMemo(() => {
    return (safetyNets || []).filter((item: any) => {
      if (item?.deletedAt) return false;
      const creatorId =
        typeof item?.createdBy === "object"
          ? String(item.createdBy?._id || "")
          : String(item?.createdBy || "");
      if (item?.shareToMe && creatorId !== currentUserId) {
        return false;
      }
      return true;
    });
  }, [safetyNets, currentUserId]);

  const visibleAssignedNets = useMemo(() => {
    return (assignedNets || []).filter((item: any) => {
      if (item?.deletedAt) return false;
      if (item?.shareToMe) return false;
      return true;
    });
  }, [assignedNets]);

  const displayData = useMemo(() => {
    return activeTab === "created" ? visibleCreatedNets : visibleAssignedNets;
  }, [activeTab, visibleCreatedNets, visibleAssignedNets]);

  const selectedUsersLabel = useMemo(() => {
    if (shareToMe) return "Private to You (Share to Me enabled)";
    if (selectedUsers.length === 0) return "Select Beneficiaries";
    return `${selectedUsers.length} Member(s) Selected`;
  }, [selectedUsers, shareToMe]);

  useEffect(() => {
    dispatch(fetchUserProfile()).finally(() => setProfileChecked(true));
  }, [dispatch]);

  const fetchData = useCallback(async () => {
    if (!familyId) return;
    setLoading(true);
    try {
      await Promise.all([
        dispatch(getFamilySafetyNets(familyId)).unwrap(),
        dispatch(getAssignedSafetyNets(familyId)).unwrap(),
      ]);
    } catch (e) {
      // optional
    } finally {
      setLoading(false);
    }
  }, [familyId, dispatch]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  // ==========================================
  // 2. CONDITIONAL RETURNS PLACED AFTER ALL HOOKS
  // ==========================================

  if (!profileChecked) {
    return (
      <SafeAreaView
        className="flex-1 bg-background justify-center items-center"
      >
        <ActivityIndicator size="large" color={tc.success} />
      </SafeAreaView>
    );
  }

  if (!isUnlocked) {
    return (
      <SecurityPasscodeScreen
        onSuccessUnlock={() => {
          markVaultUnlocked();
          setIsUnlocked(true);
        }}
        onCancel={() => router.back()}
      />
    );
  }

  // ==========================================
  // 3. REST OF COMPONENT LOGIC & RENDER
  // ==========================================
  const showBottomModal = (config: typeof bottomModalConfig) => {
    setBottomModalConfig(config);
    setBottomModalVisible(true);
  };

  const openCreateModal = () => {
    resetForm();
    setModalVisible(true);
  };

  const openEditModal = (item: any) => {
    setEditingId(item._id);
    setTitle(item.title || "");
    setDescription(item.description || "");
    setDate(item.triggerDate ? new Date(item.triggerDate) : new Date());
    setShareToMe(Boolean(item.shareToMe));
    setSelectedUsers(
      item.shareToMe
        ? []
        : item.assignedUsers
          ? item.assignedUsers.map((u: any) =>
              typeof u === "string" ? u : u._id,
            )
          : [],
    );
    setIsEditable(item.isEditable ?? true);
    // Existing files are shown so they can be kept or removed (they used to
    // be invisible while editing).
    setAttachments(attachmentsOf(item));
    setModalVisible(true);
  };

  const onChangeDate = (event: any, selectedDate?: Date) => {
    if (Platform.OS !== "ios") setShowPicker(false);
    if (selectedDate) {
      setDate(selectedDate);
    }
  };

  const showMode = (mode: "date" | "time") => {
    setPickerMode(mode);
    setShowPicker(true);
  };

  const toggleUser = (id: string) => {
    setSelectedUsers((prev) =>
      prev.includes(id) ? prev.filter((u) => u !== id) : [...prev, id],
    );
  };

  const handleToggleShareToMe = (nextValue: boolean) => {
    setShareToMe(nextValue);
    if (nextValue) {
      setSelectedUsers([]);
    }
  };

  const resetForm = () => {
    setTitle("");
    setDescription("");
    setDate(new Date());
    setSelectedUsers([]);
    setAttachments(EMPTY_ATTACHMENTS);
    setUploading(false);
    setIsEditable(true);
    setShareToMe(false);
    setEditingId(null);
  };

  const handleSave = async () => {
    if (!title.trim()) {
      setModalVisible(false);
      showBottomModal({
        type: "error",
        title: "Validation Error",
        message: "Please enter a title for the vault.",
      });
      return;
    }

    if (!description.trim()) {
      setModalVisible(false);
      showBottomModal({
        type: "error",
        title: "Validation Error",
        message: "Please provide a description or legacy message.",
      });
      return;
    }

    if (uploading) {
      showBottomModal({
        type: "info",
        title: "Files still uploading",
        message: "Wait for the upload to finish (or cancel it) before saving the vault.",
      });
      return;
    }

    if (!shareToMe && (!selectedUsers || selectedUsers.length === 0)) {
      setModalVisible(false);
      showBottomModal({
        type: "error",
        title: "Validation Error",
        message:
          "Please select at least one beneficiary or turn on 'Share to me'.",
      });
      return;
    }

    const formData = new FormData();
    formData.append("title", title.trim());
    formData.append("description", description.trim());
    formData.append("triggerDate", date.toISOString());
    formData.append("shareToMe", String(shareToMe));
    formData.append(
      "assignedUsers",
      JSON.stringify(shareToMe ? [] : selectedUsers),
    );
    formData.append("isEditable", String(isEditable));

    // Already uploaded: only the links travel with the form.
    const urlKeys = editingId
      ? { images: "existingImageUrls", audios: "existingAudioUrls", videos: "existingVideoUrls" }
      : { images: "imageUrls", audios: "audioUrls", videos: "videoUrls" };
    formData.append(urlKeys.images, JSON.stringify(attachments.imageUrls));
    formData.append(urlKeys.audios, JSON.stringify(attachments.audioUrls));
    formData.append(urlKeys.videos, JSON.stringify(attachments.videoUrls));
    formData.append("documents", JSON.stringify(attachments.documents));

    setIsSubmitting(true);
    try {
      if (editingId) {
        await dispatch(updateSafetyNet({ id: editingId, formData })).unwrap();
      } else {
        await dispatch(
          createSafetyNet({ familyId: familyId!, formData }),
        ).unwrap();
      }

      setModalVisible(false);
      setUserSelectorVisible(false);
      resetForm();
      fetchData();
      showBottomModal({
        type: "success",
        title: editingId ? "Vault Updated" : "Vault Secured",
        message: shareToMe
          ? "Saved privately to your Personal Notes (visible only to you)."
          : editingId
            ? "Changes saved."
            : "Safety Net Vault created. Only the people you assigned will be told when it opens.",
      });
    } catch (err: any) {
      setModalVisible(false);
      setUserSelectorVisible(false);

      const errorMessage =
        typeof err === "string"
          ? err
          : err?.message || err || "Failed to save vault.";

      showBottomModal({
        type: "error",
        title: "Error",
        message: errorMessage,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const openDeleteModal = (id: string) => {
    setItemToDelete(id);
    setDeleteModalVisible(true);
  };

  const executeDelete = async (permanent: boolean) => {
    if (!itemToDelete) return;
    setIsDeleting(true);
    try {
      await dispatch(deleteSafetyNet({ id: itemToDelete, permanent })).unwrap();
      setDeleteModalVisible(false);
      setItemToDelete(null);
      fetchData();
      showBottomModal({
        type: "success",
        title: permanent ? "Permanently Deleted" : "Moved to Trash (90 Days)",
        message: permanent
          ? "This vault and any linked private note have been permanently deleted."
          : "Moved to Trash for 90 days unless you hard-delete it.",
      });
    } catch (err: any) {
      setDeleteModalVisible(false);
      const errorMessage =
        typeof err === "string"
          ? err
          : err?.message || err || "Failed to remove vault";
      showBottomModal({
        type: "error",
        title: "Error",
        message: errorMessage,
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const renderNetItem = ({ item }: { item: any }) => {
    const isReleased = new Date(item.triggerDate) <= new Date();
    const creator = item.createdBy;
    const creatorId = typeof creator === "object" ? creator?._id : creator;
    const isOwner = creatorId ? String(creatorId) === currentUserId : false;
    const canDelete =
      (isOwner && activeTab === "created") || activeTab === "assigned";

    return (
      <TouchableOpacity
        activeOpacity={0.7}
        onPress={() => {
          router.push({
            pathname: "/family/safety-net-details",
            params: { item: JSON.stringify(item) },
          });
        }}
        className="bg-card p-5 rounded-[24px] mb-[15px]"
      >
        <View className="flex-row items-center mb-2.5">
          <View
            className="p-2 rounded-[12px] mr-3"
            style={{ backgroundColor: isReleased ? tc.successSoft : tc.primarySoft }}
          >
            {isReleased ? (
              <Unlock size={20} color={tc.success} />
            ) : (
              <Lock size={20} color={tc.warning} />
            )}
          </View>
          <View className="flex-1">
            <AppText type="bold" className="text-[16px] text-text">
              {item.title}
            </AppText>
            {item.shareToMe && (
              <View className="flex-row items-center gap-1 mt-1">
                <BookLock size={12} color={tc.accent} />
                <AppText className="text-[11px] text-accent font-semibold">
                  Shared to Me · Private Note
                </AppText>
              </View>
            )}
          </View>
          {canDelete && (
            <View
              className="flex-row gap-3 items-center"
            >
              {isOwner && (
                <TouchableOpacity
                  onPress={(e) => {
                    e.stopPropagation?.();
                    openEditModal(item);
                  }}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Edit3 size={18} color={tc.accent} />
                </TouchableOpacity>
              )}
              <TouchableOpacity
                onPress={(e) => {
                  e.stopPropagation?.();
                  openDeleteModal(item._id);
                }}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Trash2 size={18} color={tc.danger} />
              </TouchableOpacity>
            </View>
          )}
        </View>

        <View className="flex-row items-center gap-1.5 mb-2">
          <Clock size={14} color={tc.textMuted} />
          <AppText className="text-[13px] text-text-muted">
            {isReleased ? "Released on: " : "Releases: "}
            {new Date(item.triggerDate).toLocaleString([], {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </AppText>
        </View>

        <View className="flex-row justify-between items-center mt-[15px] pt-3 border-t border-t-border">
          <View className="flex-row items-center gap-2.5">
            {creator?.profilePicture ? (
              <Image
                source={{ uri: creator.profilePicture }}
                className="w-8 h-8 rounded-[16px] bg-surface-alt"
              />
            ) : (
              <View className="w-8 h-8 rounded-[16px] bg-surface-alt justify-center items-center">
                <User size={12} color={tc.placeholder} />
              </View>
            )}
            <View>
              <AppText className="text-[10px] text-placeholder mb-px">Vault Creator</AppText>
              <AppText type="bold" className="text-[13px] text-text">
                {!creator
                  ? "Loading creator..."
                  : isOwner
                    ? "You"
                    : `${creator?.firstName || ""} ${creator?.lastName || ""}`}
              </AppText>
            </View>
          </View>

          <View className="flex-row gap-2">
            <View className="flex-row items-center gap-1 bg-surface-alt px-2.5 py-[5px] rounded-[8px]">
              <ImageIcon size={10} color={tc.textMuted} />
              <AppText className="text-[12px] text-text-secondary font-semibold">
                {item.imageUrls?.length || 0}
              </AppText>
            </View>
            <View className="flex-row items-center gap-1 bg-surface-alt px-2.5 py-[5px] rounded-[8px]">
              <Mic size={10} color={tc.textMuted} />
              <AppText className="text-[12px] text-text-secondary font-semibold">
                {item.audioUrls?.length || 0}
              </AppText>
            </View>
            <View className="flex-row items-center gap-1 bg-surface-alt px-2.5 py-[5px] rounded-[8px]">
              <Video size={10} color={tc.textMuted} />
              <AppText className="text-[12px] text-text-secondary font-semibold">
                {item.videoUrls?.length || 0}
              </AppText>
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row items-center justify-between p-4 bg-background border-b border-b-border">
        <TouchableOpacity onPress={() => router.back()}>
          <ArrowLeft size={24} color={tc.text} />
        </TouchableOpacity>
        <View className="items-center">
          <AppText type="bold" className="text-[18px]">
            Safety Net
          </AppText>
          <AppText className="text-[12px] text-text-muted">{familyName}</AppText>
        </View>
        <TouchableOpacity
          onPress={() => setPasscodeSheet(true)}
          hitSlop={10}
          accessibilityLabel="Passcode settings"
        >
          <LockKeyhole size={22} color={tc.text} />
        </TouchableOpacity>
      </View>
      <PasscodeSettingsSheet visible={passcodeSheet} onClose={() => setPasscodeSheet(false)} />

      <View className="flex-row bg-card p-[5px] mx-5 mt-2.5 rounded-[15px] border-border">
        <TouchableOpacity
          onPress={() => setActiveTab("created")}
          className={`flex-1 py-2.5 items-center rounded-[12px] ${activeTab === "created" ? "bg-text" : ""}`}
        >
          <AppText
            type="bold"
            className={`text-[13px] ${activeTab === "created" ? "text-background" : "text-text-muted"}`}
          >
            My Vaults
          </AppText>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setActiveTab("assigned")}
          className={`flex-1 py-2.5 items-center rounded-[12px] ${activeTab === "assigned" ? "bg-text" : ""}`}
        >
          <AppText
            type="bold"
            className={`text-[13px] ${activeTab === "assigned" ? "text-background" : "text-text-muted"}`}
          >
            Shared With Me
          </AppText>
        </TouchableOpacity>
      </View>

      {loading && !refreshing ? (
        <View className="flex-1 justify-center items-center">
          <ActivityIndicator size="large" color={tc.success} />
        </View>
      ) : (
        <FlatList
          data={displayData}
          keyExtractor={(item) => item._id}
          renderItem={renderNetItem}
          contentContainerClassName="p-5 grow"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={tc.success}
            />
          }
          ListEmptyComponent={
            <View className="items-center mt-30">
              <Shield size={40} color={tc.placeholder} />
              <AppText className="mt-2.5" style={{ color: tc.placeholder }}>
                {activeTab === "created"
                  ? "You haven't created any vaults."
                  : "No shared vaults yet."}
              </AppText>
            </View>
          }
        />
      )}

      {activeTab === "created" && (
        <TouchableOpacity className="absolute bottom-24 right-5 w-15 h-15 rounded-[30px] bg-primary justify-center items-center" onPress={openCreateModal}>
          <Plus size={28} color="#FFF" />
        </TouchableOpacity>
      )}

      {/* CREATE / EDIT MODAL */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoider>
          <SafeAreaView className="flex-1" style={{ backgroundColor: tc.card }}>
            <View className="flex-row justify-between p-5 items-center border-b border-b-border">
              <AppText type="bold" className="text-[18px] text-text">
                {editingId ? "Edit Vault" : "Setup New Vault"}
              </AppText>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <X size={24} color={tc.text} />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              className="p-5"
            >
              <AppText className="text-[14px] text-text-secondary mt-5.5 mb-2.5 font-bold">Vault Title *</AppText>
              <TextInput
                className="bg-card border border-border rounded-[14px] p-4 text-[16px] text-text"
                value={title}
                onChangeText={setTitle}
                placeholder="e.g. A message for the future"
                placeholderTextColor={tc.placeholder}
              />

              <AppText className="text-[14px] text-text-secondary mt-5.5 mb-2.5 font-bold">
                Description (Instructions/Legacy Message) *
              </AppText>
              <TextInput
                className="bg-card border border-border rounded-[14px] p-4 text-[16px] text-text h-30"
                style={{ textAlignVertical: "top" }}
                value={description}
                onChangeText={setDescription}
                placeholder="Write a message or instructions for your beneficiaries..."
                placeholderTextColor={tc.placeholder}
                multiline
              />

              <AppText className="text-[14px] text-text-secondary mt-5.5 mb-2.5 font-bold">Release Date & Time *</AppText>
              <View className="flex-row gap-3">
                <TouchableOpacity
                  className="flex-1 flex-row items-center bg-card border border-border rounded-[14px] p-4 gap-2.5"
                  onPress={() => showMode("date")}
                >
                  <Calendar size={18} color={tc.text} />
                  <AppText className="text-[14px] text-text font-medium">
                    {date.toLocaleDateString()}
                  </AppText>
                </TouchableOpacity>
                <TouchableOpacity
                  className="flex-1 flex-row items-center bg-card border border-border rounded-[14px] p-4 gap-2.5"
                  onPress={() => showMode("time")}
                >
                  <Clock size={18} color={tc.text} />
                  <AppText className="text-[14px] text-text font-medium">
                    {date.toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </AppText>
                </TouchableOpacity>
              </View>

              {showPicker && (
                <ThemedDateTimePicker
                  value={date}
                  mode={pickerMode}
                  is24Hour={true}
                  display={Platform.OS === "ios" ? "spinner" : "default"}
                  onChange={onChangeDate}
                />
              )}

              <AppText className="text-[14px] text-text-secondary mt-5.5 mb-2.5 font-bold">Personal Sharing *</AppText>
              <View className="flex-row items-center justify-between bg-card border border-border rounded-[14px] p-3.5">
                <View className="flex-1 pr-3">
                  <AppText type="bold" className="text-[14px] text-text mb-[3px]">
                    Share to me (Private Note)
                  </AppText>
                  <AppText className="text-[12px] text-text-muted leading-[16px]">
                    Save strictly to your own Notes so only you can view it.
                    Hidden from family members, other users, and family feeds.
                  </AppText>
                </View>
                <Switch
                  value={shareToMe}
                  onValueChange={handleToggleShareToMe}
                  trackColor={{ false: tc.border, true: tc.success }}
                />
              </View>

              <AppText className="text-[14px] text-text-secondary mt-5.5 mb-2.5 font-bold">Vault Edit Mode *</AppText>
              <View className="flex-row gap-3 mb-2.5">
                <TouchableOpacity
                  className={`flex-1 border rounded-[14px] p-3.5 items-start ${isEditable ? "bg-card border-text" : "bg-card border-border"}`}
                  onPress={() => setIsEditable(true)}
                >
                  <Unlock
                    size={20}
                    color={isEditable ? tc.success : tc.textMuted}
                  />
                  <AppText
                    type="bold"
                    className={`text-[14px] mt-2 mb-0.5 ${isEditable ? "text-text" : "text-text-secondary"}`}
                  >
                    Editable
                  </AppText>
                  <AppText className="text-[10px] text-placeholder leading-[14px]">
                    Full editing enabled anytime.
                  </AppText>
                </TouchableOpacity>
                <TouchableOpacity
                  className={`flex-1 border rounded-[14px] p-3.5 items-start ${!isEditable ? "bg-card border-text" : "bg-card border-border"}`}
                  onPress={() => setIsEditable(false)}
                >
                  <Lock
                    size={20}
                    color={!isEditable ? tc.danger : tc.textMuted}
                  />
                  <AppText
                    type="bold"
                    className={`text-[14px] mt-2 mb-0.5 ${!isEditable ? "text-text" : "text-text-secondary"}`}
                  >
                    Non-Editable
                  </AppText>
                  <AppText className="text-[10px] text-placeholder leading-[14px]">
                    Marked as sealed/non-editable.
                  </AppText>
                </TouchableOpacity>
              </View>

              <AttachmentsPanel
                title="Photos, videos, audio, documents & folders"
                value={attachments}
                onChange={setAttachments}
                onBusyChange={setUploading}
                scope="safety-net"
              />

              {!shareToMe && (
                <>
                  <AppText className="text-[14px] text-text-secondary mt-5.5 mb-2.5 font-bold">Assign Beneficiaries *</AppText>
                  <TouchableOpacity
                    className="flex-row items-center justify-between bg-card border border-border rounded-[14px] p-4"
                    onPress={() => setUserSelectorVisible(true)}
                  >
                    <AppText
                      style={{
                        color:
                          selectedUsers.length > 0 ? tc.text : tc.placeholder,
                      }}
                    >
                      {selectedUsersLabel}
                    </AppText>
                    <ChevronDown size={20} color={tc.textMuted} />
                  </TouchableOpacity>
                </>
              )}

              <TouchableOpacity
                className="bg-success p-5 rounded-[18px] items-center mt-10"
                onPress={handleSave}
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <ActivityIndicator color="#FFF" />
                ) : (
                  <AppText type="bold" className="text-white text-[16px]">
                    {editingId
                      ? "Update Vault"
                      : shareToMe
                        ? "Save to Private Notes"
                        : "Secure Vault"}
                  </AppText>
                )}
              </TouchableOpacity>

              <View className="h-12.5" />
            </ScrollView>
          </SafeAreaView>

          <SelectModal
            visible={userSelectorVisible}
            onClose={() => setUserSelectorVisible(false)}
            title="Select Beneficiaries"
            multiple
            options={familyMembers.map((m: any) => ({
              value: m._id,
              label: `${m.firstName} ${m.lastName}`,
            }))}
            value={selectedUsers}
            onSelect={toggleUser}
          />
        </KeyboardAvoider>
      </Modal>

      {/* DELETE CONFIRMATION: 90-DAY TRASH OR HARD DELETE */}
      <Modal
        visible={deleteModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!isDeleting) {
            setDeleteModalVisible(false);
            setItemToDelete(null);
          }
        }}
      >
        <View className="flex-1 bg-[rgba(0,0,0,0.5)] justify-center items-center p-6">
          <View className="bg-modal-background rounded-[24px] p-6 w-full max-w-90 items-center">
            <View className="w-14 h-14 rounded-[28px] bg-danger-soft justify-center items-center mb-4">
              <Trash2 size={28} color={tc.danger} />
            </View>
            <AppText type="bold" className="text-[18px] text-text mb-2">
              Delete Vault?
            </AppText>
            <AppText className="text-[13px] text-text-muted text-center leading-[20px] mb-5.5">
              Soft delete moves it to Trash for 90 days before automatic
              removal, or you can hard-delete it permanently right now.
            </AppText>
            <View className="flex-row gap-2 w-full">
              <TouchableOpacity
                className="flex-1 py-[13px] rounded-[12px] bg-surface-alt items-center"
                onPress={() => {
                  setDeleteModalVisible(false);
                  setItemToDelete(null);
                }}
                disabled={isDeleting}
              >
                <AppText type="bold" style={{ color: tc.textSecondary }}>
                  Cancel
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                className="flex-[1.1] py-[13px] rounded-[12px] bg-[#FEF3C7] items-center"
                onPress={() => executeDelete(false)}
                disabled={isDeleting}
              >
                {isDeleting ? (
                  <ActivityIndicator color="#92400E" size="small" />
                ) : (
                  <AppText
                    type="bold"
                    className="text-[#92400E] text-[13px]"
                  >
                    Trash (90d)
                  </AppText>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                className="flex-[1.1] py-[13px] rounded-[12px] bg-danger items-center"
                onPress={() => executeDelete(true)}
                disabled={isDeleting}
              >
                {isDeleting ? (
                  <ActivityIndicator color="#FFF" size="small" />
                ) : (
                  <AppText type="bold" className="text-white text-[13px]">
                    Hard Delete
                  </AppText>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* GLOBAL BOTTOM MODAL */}
      <BottomModal
        visible={bottomModalVisible}
        type={bottomModalConfig.type}
        title={bottomModalConfig.title}
        message={bottomModalConfig.message}
        primaryLabel={bottomModalConfig.primaryLabel}
        onPrimary={bottomModalConfig.onPrimary}
        secondaryLabel={bottomModalConfig.secondaryLabel}
        onSecondary={bottomModalConfig.onSecondary}
        onClose={() => setBottomModalVisible(false)}
      />
    </SafeAreaView>
  );
};

export default SafetyNetPage;
