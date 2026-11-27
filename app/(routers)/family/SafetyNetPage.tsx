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
  StyleSheet,
  RefreshControl,
  ScrollView,
  Modal,
  Image,
  Platform,
  Pressable,
  Animated,
  Dimensions,
} from "react-native";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import DateTimePicker from "@react-native-community/datetimepicker";
import {
  Plus,
  X,
  ArrowLeft,
  Shield,
  Clock,
  Image as ImageIcon,
  Mic,
  Video,
  Trash2,
  Search,
  Check,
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

import { makeThemedStyles } from "@/src/theme/themed";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { KeyboardAvoider } from "@/src/ui/KeyboardAvoider";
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
  const styles = useStyles();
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
    type === "success" ? tc.success : type === "error" ? tc.danger : tc.textMuted;
  const Icon = type === "success" ? CheckCircle : AlertCircle;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <Pressable style={styles.modalBackdrop} onPress={onClose}>
        <Animated.View
          style={[
            styles.modalSheet,
            { transform: [{ translateY: slideAnim }] },
          ]}
        >
          <Pressable>
            <View style={styles.modalHandle} />
            <View style={styles.modalIconWrap}>
              <Icon size={36} color={iconColor} />
            </View>
            <AppText type="bold" style={styles.sheetTitle}>
              {title}
            </AppText>
            <AppText style={styles.modalMessage}>{message}</AppText>
            <TouchableOpacity
              style={[
                styles.modalPrimaryBtn,
                type === "error" && styles.modalPrimaryBtnError,
                type === "success" && styles.modalPrimaryBtnSuccess,
              ]}
              onPress={() => {
                onPrimary?.();
                onClose();
              }}
            >
              <AppText type="bold" style={styles.modalPrimaryBtnText}>
                {primaryLabel}
              </AppText>
            </TouchableOpacity>
            {secondaryLabel && (
              <TouchableOpacity
                style={styles.modalSecondaryBtn}
                onPress={() => {
                  onSecondary?.();
                  onClose();
                }}
              >
                <AppText style={styles.modalSecondaryBtnText}>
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
  const styles = useStyles();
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
    (state: RootState) => state.safetyNet
  );
  const { user } = useSelector((state: RootState) => state.user);

  // ==========================================
  // 1. ALL HOOKS DECLARED UP TOP (before any conditional return)
  // ==========================================
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [profileChecked, setProfileChecked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState<"created" | "assigned">("created");
  const [modalVisible, setModalVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [userSelectorVisible, setUserSelectorVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [date, setDate] = useState(new Date());
  const [showPicker, setShowPicker] = useState(false);
  const [pickerMode, setPickerMode] = useState<"date" | "time">("date");

  // Edit State
  const [editingId, setEditingId] = useState<string | null>(null);

  // Delete confirmation
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Form State
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [images, setImages] = useState<any[]>([]);
  const [audios, setAudios] = useState<any[]>([]);
  const [videos, setVideos] = useState<any[]>([]);
  const [isEditable, setIsEditable] = useState<boolean>(true);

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
  const filteredMembers = useMemo(() => {
    return familyMembers.filter((m: any) =>
      `${m.firstName} ${m.lastName}`
        .toLowerCase()
        .includes(searchQuery.toLowerCase())
    );
  }, [familyMembers, searchQuery]);

  const displayData = useMemo(() => {
    return activeTab === "created" ? safetyNets : assignedNets;
  }, [activeTab, safetyNets, assignedNets]);

  const selectedUsersLabel = useMemo(() => {
    if (selectedUsers.length === 0) return "Select Beneficiaries";
    return `${selectedUsers.length} Member(s) Selected`;
  }, [selectedUsers]);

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
        style={[
          styles.container,
          { justifyContent: "center", alignItems: "center" },
        ]}
      >
        <ActivityIndicator size="large" color={tc.success} />
      </SafeAreaView>
    );
  }

  if (!isUnlocked) {
    return (
      <SecurityPasscodeScreen
        onSuccessUnlock={() => setIsUnlocked(true)}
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
    if (!item.isEditable) {
      showBottomModal({
        type: "error",
        title: "Not Editable",
        message: "This vault is locked and cannot be modified.",
      });
      return;
    }
    setEditingId(item._id);
    setTitle(item.title || "");
    setDescription(item.description || "");
    setDate(new Date(item.triggerDate));
    setSelectedUsers(
      item.assignedUsers
        ? item.assignedUsers.map((u: any) =>
            typeof u === "string" ? u : u._id
          )
        : []
    );
    setIsEditable(item.isEditable ?? true);
    setImages([]);
    setAudios([]);
    setVideos([]);
    setModalVisible(true);
  };

  const onChangeDate = (event: any, selectedDate?: Date) => {
    if (Platform.OS === "android") setShowPicker(false);
    if (selectedDate) {
      if (selectedDate < new Date() && !editingId) {
        setDate(new Date());
      } else {
        setDate(selectedDate);
      }
    }
  };

  const showMode = (mode: "date" | "time") => {
    setPickerMode(mode);
    setShowPicker(true);
  };

  const toggleUser = (id: string) => {
    setSelectedUsers((prev) =>
      prev.includes(id) ? prev.filter((u) => u !== id) : [...prev, id]
    );
  };

  const pickImage = async () => {
    if (images.length >= 4) {
      showBottomModal({
        type: "error",
        title: "Limit Reached",
        message: "You can only select up to 4 images.",
      });
      return;
    }
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      selectionLimit: 4 - images.length,
      quality: 0.6,
    });
    if (!result.canceled) {
      setImages((prev) => [...prev, ...result.assets].slice(0, 4));
    }
  };

  const pickVideo = async () => {
    if (videos.length >= 4) {
      showBottomModal({
        type: "error",
        title: "Limit Reached",
        message: "You can only select up to 4 videos.",
      });
      return;
    }
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Videos,
      allowsEditing: true,
    });
    if (!result.canceled) {
      setVideos((prev) => [...prev, ...result.assets].slice(0, 4));
    }
  };

  const pickAudio = async () => {
    if (audios.length >= 4) {
      showBottomModal({
        type: "error",
        title: "Limit Reached",
        message: "You can only select up to 4 audio files.",
      });
      return;
    }
    let result = await DocumentPicker.getDocumentAsync({
      type: "audio/*",
      multiple: true,
    });
    if (!result.canceled) {
      setAudios((prev) => [...prev, ...result.assets].slice(0, 4));
    }
  };

  const removeMedia = (type: "image" | "video" | "audio", index: number) => {
    if (type === "image")
      setImages((prev) => prev.filter((_, i) => i !== index));
    if (type === "video")
      setVideos((prev) => prev.filter((_, i) => i !== index));
    if (type === "audio")
      setAudios((prev) => prev.filter((_, i) => i !== index));
  };

  const resetForm = () => {
    setTitle("");
    setDescription("");
    setDate(new Date());
    setSelectedUsers([]);
    setImages([]);
    setAudios([]);
    setVideos([]);
    setIsEditable(true);
    setEditingId(null);
  };

  const handleSave = async () => {
    // Comprehensive Validation Checks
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

    if (!selectedUsers || selectedUsers.length === 0) {
      setModalVisible(false);
      showBottomModal({
        type: "error",
        title: "Validation Error",
        message: "Please select at least one beneficiary.",
      });
      return;
    }

    if (date <= new Date() && !editingId) {
      setModalVisible(false);
      showBottomModal({
        type: "error",
        title: "Validation Error",
        message: "Trigger date and time must be in the future.",
      });
      return;
    }

    const formData = new FormData();
    formData.append("title", title.trim());
    formData.append("description", description.trim());
    formData.append("triggerDate", date.toISOString());
    formData.append("assignedUsers", JSON.stringify(selectedUsers));
    formData.append("isEditable", String(isEditable));

    images.forEach((img, i) => {
      // @ts-ignore
      formData.append("images", {
        uri: img.uri,
        type: "image/jpeg",
        name: `img_${i}.jpg`,
      });
    });

    audios.forEach((aud, i) => {
      // @ts-ignore
      formData.append("audios", {
        uri: aud.uri,
        type: aud.mimeType || "audio/mpeg",
        name: aud.name || `aud_${i}.mp3`,
      });
    });

    videos.forEach((vid, i) => {
      // @ts-ignore
      formData.append("videos", {
        uri: vid.uri,
        type: "video/mp4",
        name: `vid_${i}.mp4`,
      });
    });

    setIsSubmitting(true);
    try {
      if (editingId) {
        await dispatch(updateSafetyNet({ id: editingId, formData })).unwrap();
      } else {
        await dispatch(
          createSafetyNet({ familyId: familyId!, formData })
        ).unwrap();
      }

      setModalVisible(false);
      setUserSelectorVisible(false);
      resetForm();
      fetchData();
      showBottomModal({
        type: "success",
        title: editingId ? "Vault Updated" : "Vault Secured",
        message: editingId
          ? "Changes saved successfully."
          : "Safety Net Vault created successfully.",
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

  const confirmDelete = async () => {
    if (!itemToDelete) return;
    setIsDeleting(true);
    try {
      await dispatch(deleteSafetyNet(itemToDelete)).unwrap();
      setDeleteModalVisible(false);
      setItemToDelete(null);
      fetchData();
      showBottomModal({
        type: "success",
        title: "Removed",
        message: "Vault has been removed from your view.",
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
    const isOwner = creator ? creator._id === user?._id : false;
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
        style={styles.netCard}
      >
        <View style={styles.netHeader}>
          <View
            style={[
              styles.iconContainer,
              { backgroundColor: isReleased ? tc.successSoft : tc.primarySoft },
            ]}
          >
            {isReleased ? (
              <Unlock size={20} color={tc.success} />
            ) : (
              <Lock size={20} color={tc.warning} />
            )}
          </View>
          <AppText type="bold" style={styles.netTitle}>
            {item.title}
          </AppText>
          {canDelete && (
            <View
              style={{ flexDirection: "row", gap: 12, alignItems: "center" }}
            >
              {isOwner && item.isEditable && (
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

        <View style={styles.detailRow}>
          <Clock size={14} color={tc.textMuted} />
          <AppText style={styles.detailText}>
            {isReleased ? "Released on: " : "Releases: "}
            {new Date(item.triggerDate).toLocaleString([], {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </AppText>
        </View>

        <View style={styles.creatorFooter}>
          <View style={styles.creatorInfo}>
            {creator?.profilePicture ? (
              <Image
                source={{ uri: creator.profilePicture }}
                style={styles.creatorImage}
              />
            ) : (
              <View style={styles.creatorAvatarPlaceholder}>
                <User size={12} color={tc.placeholder} />
              </View>
            )}
            <View>
              <AppText style={styles.creatorLabel}>Vault Creator</AppText>
              <AppText type="bold" style={styles.creatorName}>
                {!creator
                  ? "Loading creator..."
                  : isOwner
                  ? "You"
                  : `${creator?.firstName || ""} ${creator?.lastName || ""}`}
              </AppText>
            </View>
          </View>

          <View style={styles.mediaCountRow}>
            <View style={styles.mediaTag}>
              <ImageIcon size={10} color={tc.textMuted} />
              <AppText style={styles.mediaTagText}>
                {item.imageUrls?.length || 0}
              </AppText>
            </View>
            <View style={styles.mediaTag}>
              <Mic size={10} color={tc.textMuted} />
              <AppText style={styles.mediaTagText}>
                {item.audioUrls?.length || 0}
              </AppText>
            </View>
            <View style={styles.mediaTag}>
              <Video size={10} color={tc.textMuted} />
              <AppText style={styles.mediaTagText}>
                {item.videoUrls?.length || 0}
              </AppText>
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <ArrowLeft size={24} color={tc.text} />
        </TouchableOpacity>
        <View style={{ alignItems: "center" }}>
          <AppText type="bold" style={styles.headerTitle}>
            Safety Net
          </AppText>
          <AppText style={styles.headerSub}>{familyName}</AppText>
        </View>
        <View style={{ width: 24 }} />
      </View>

      <View style={styles.tabContainer}>
        <TouchableOpacity
          onPress={() => setActiveTab("created")}
          style={[styles.tab, activeTab === "created" && styles.activeTab]}
        >
          <AppText
            type="bold"
            style={[
              styles.tabText,
              activeTab === "created" && styles.activeTabText,
            ]}
          >
            My Vaults
          </AppText>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setActiveTab("assigned")}
          style={[styles.tab, activeTab === "assigned" && styles.activeTab]}
        >
          <AppText
            type="bold"
            style={[
              styles.tabText,
              activeTab === "assigned" && styles.activeTabText,
            ]}
          >
            Shared With Me
          </AppText>
        </TouchableOpacity>
      </View>

      {loading && !refreshing ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={tc.success} />
        </View>
      ) : (
        <FlatList
          data={displayData}
          keyExtractor={(item) => item._id}
          renderItem={renderNetItem}
          contentContainerStyle={{ padding: 20, flexGrow: 1 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={tc.success}
            />
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Shield size={40} color={tc.placeholder} />
              <AppText style={{ color: tc.placeholder, marginTop: 10 }}>
                {activeTab === "created"
                  ? "You haven't created any vaults."
                  : "No shared vaults yet."}
              </AppText>
            </View>
          }
        />
      )}

      {activeTab === "created" && (
        <TouchableOpacity style={styles.fab} onPress={openCreateModal}>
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
        <SafeAreaView style={{ flex: 1, backgroundColor: tc.card }}>
          <View style={styles.modalHeader}>
            <AppText type="bold" style={styles.modalTitle}>
              {editingId ? "Edit Vault" : "Setup New Vault"}
            </AppText>
            <TouchableOpacity onPress={() => setModalVisible(false)}>
              <X size={24} color={tc.text} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            style={{ padding: 20 }}
          >
            <AppText style={styles.label}>Vault Title *</AppText>
            <TextInput
              style={styles.input}
              value={title}
              onChangeText={setTitle}
              placeholder="e.g. A message for the future"
              placeholderTextColor={tc.placeholder}
            />

            <AppText style={styles.label}>
              Description (Instructions/Legacy Message) *
            </AppText>
            <TextInput
              style={[styles.input, { height: 120, textAlignVertical: "top" }]}
              value={description}
              onChangeText={setDescription}
              placeholder="Write a message or instructions for your beneficiaries..."
              placeholderTextColor={tc.placeholder}
              multiline
            />

            <AppText style={styles.label}>Release Date & Time *</AppText>
            <View style={styles.dateTimeContainer}>
              <TouchableOpacity
                style={styles.dateTimeBtn}
                onPress={() => showMode("date")}
              >
                <Calendar size={18} color={tc.text} />
                <AppText style={styles.dateTimeText}>
                  {date.toLocaleDateString()}
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.dateTimeBtn}
                onPress={() => showMode("time")}
              >
                <Clock size={18} color={tc.text} />
                <AppText style={styles.dateTimeText}>
                  {date.toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </AppText>
              </TouchableOpacity>
            </View>

            {showPicker && (
              <DateTimePicker
                value={date}
                mode={pickerMode}
                is24Hour={true}
                display={Platform.OS === "ios" ? "spinner" : "default"}
                themeVariant="light"
                onChange={onChangeDate}
                minimumDate={new Date()}
              />
            )}

            <AppText style={styles.label}>Vault Edit Mode *</AppText>
            <View style={styles.editModeToggleContainer}>
              <TouchableOpacity
                style={[styles.modeCard, isEditable && styles.activeModeCard]}
                onPress={() => setIsEditable(true)}
              >
                <Unlock size={20} color={isEditable ? tc.success : tc.textMuted} />
                <AppText
                  type="bold"
                  style={[
                    styles.modeTitle,
                    isEditable && styles.activeModeText,
                  ]}
                >
                  Editable
                </AppText>
                <AppText style={styles.modeDesc}>
                  Can be modified as long as it has not been triggered.
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modeCard, !isEditable && styles.activeModeCard]}
                onPress={() => setIsEditable(false)}
              >
                <Lock size={20} color={!isEditable ? tc.danger : tc.textMuted} />
                <AppText
                  type="bold"
                  style={[
                    styles.modeTitle,
                    !isEditable && styles.activeModeText,
                  ]}
                >
                  Non-Editable
                </AppText>
                <AppText style={styles.modeDesc}>
                  Can never be edited once set.
                </AppText>
              </TouchableOpacity>
            </View>

            <AppText style={styles.label}>
              Multimedia Assets (Max 4 each)
            </AppText>
            <View style={styles.mediaPickerRow}>
              <TouchableOpacity style={styles.pickerBtn} onPress={pickImage}>
                <ImageIcon size={18} color={tc.success} />
                <AppText style={styles.pickerText}>
                  Images ({images.length}/4)
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity style={styles.pickerBtn} onPress={pickAudio}>
                <Mic size={18} color="#8B5CF6" />
                <AppText style={styles.pickerText}>
                  Audio ({audios.length}/4)
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity style={styles.pickerBtn} onPress={pickVideo}>
                <Video size={18} color={tc.danger} />
                <AppText style={styles.pickerText}>
                  Video ({videos.length}/4)
                </AppText>
              </TouchableOpacity>
            </View>

            {(images.length > 0 || videos.length > 0 || audios.length > 0) && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.previewScroll}
              >
                {images.map((item, index) => (
                  <View key={`img-${index}`} style={styles.previewItem}>
                    <Image
                      source={{ uri: item.uri }}
                      style={styles.previewMedia}
                    />
                    <TouchableOpacity
                      style={styles.removeMediaBtn}
                      onPress={() => removeMedia("image", index)}
                    >
                      <X size={12} color="#FFF" />
                    </TouchableOpacity>
                  </View>
                ))}
                {videos.map((item, index) => (
                  <View key={`vid-${index}`} style={styles.previewItem}>
                    <View
                      style={[
                        styles.previewMedia,
                        styles.videoPreviewPlaceholder,
                      ]}
                    >
                      <PlayCircle size={24} color="#FFF" />
                    </View>
                    <TouchableOpacity
                      style={styles.removeMediaBtn}
                      onPress={() => removeMedia("video", index)}
                    >
                      <X size={12} color="#FFF" />
                    </TouchableOpacity>
                  </View>
                ))}
                {audios.map((item, index) => (
                  <View key={`aud-${index}`} style={styles.previewItem}>
                    <View
                      style={[
                        styles.previewMedia,
                        styles.audioPreviewPlaceholder,
                      ]}
                    >
                      <FileAudio size={24} color="#8B5CF6" />
                      <AppText
                        style={styles.audioPreviewText}
                        numberOfLines={1}
                      >
                        {item.name}
                      </AppText>
                    </View>
                    <TouchableOpacity
                      style={styles.removeMediaBtn}
                      onPress={() => removeMedia("audio", index)}
                    >
                      <X size={12} color="#FFF" />
                    </TouchableOpacity>
                  </View>
                ))}
              </ScrollView>
            )}

            <AppText style={styles.label}>Assign Beneficiaries *</AppText>
            <TouchableOpacity
              style={styles.dropdownButton}
              onPress={() => setUserSelectorVisible(true)}
            >
              <AppText
                style={{
                  color: selectedUsers.length > 0 ? tc.text : tc.placeholder,
                }}
              >
                {selectedUsersLabel}
              </AppText>
              <ChevronDown size={20} color={tc.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.submitBtn}
              onPress={handleSave}
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <AppText type="bold" style={{ color: "#FFF", fontSize: 16 }}>
                  {editingId ? "Update Vault" : "Secure Vault"}
                </AppText>
              )}
            </TouchableOpacity>

            <View style={{ height: 50 }} />
          </ScrollView>
        </SafeAreaView>

        {/* User selector modal */}
        <Modal
          visible={userSelectorVisible}
          animationType="fade"
          transparent
          onRequestClose={() => setUserSelectorVisible(false)}
        >
          <KeyboardAvoider sheet>
          <View style={styles.dropdownOverlay}>
            <SafeAreaView style={styles.dropdownContent}>
              <View style={styles.dropdownHeader}>
                <AppText type="bold" style={{ fontSize: 16 }}>
                  Select Beneficiaries
                </AppText>
                <TouchableOpacity onPress={() => setUserSelectorVisible(false)}>
                  <X size={24} color={tc.text} />
                </TouchableOpacity>
              </View>

              <View style={styles.searchContainer}>
                <Search size={18} color={tc.placeholder} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search members..."
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholderTextColor={tc.placeholder}
                />
              </View>

              <FlatList
                data={filteredMembers}
                keyExtractor={(item) => item._id}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={styles.userRow}
                    onPress={() => toggleUser(item._id)}
                  >
                    <View style={styles.userAvatar}>
                      <User size={20} color={tc.textMuted} />
                    </View>
                    <AppText style={styles.userName}>
                      {item.firstName} {item.lastName}
                    </AppText>
                    {selectedUsers.includes(item._id) && (
                      <Check size={20} color={tc.success} />
                    )}
                  </TouchableOpacity>
                )}
                contentContainerStyle={{ paddingHorizontal: 20 }}
              />

              <TouchableOpacity
                style={styles.doneBtn}
                onPress={() => setUserSelectorVisible(false)}
              >
                <AppText type="bold" style={{ color: tc.background }}>
                  Done
                </AppText>
              </TouchableOpacity>
            </SafeAreaView>
          </View>
          </KeyboardAvoider>
        </Modal>
        </KeyboardAvoider>
      </Modal>

      {/* DELETE CONFIRMATION */}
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
        <View style={styles.deleteOverlay}>
          <View style={styles.deleteModal}>
            <View style={styles.deleteIconWrap}>
              <Trash2 size={28} color={tc.danger} />
            </View>
            <AppText type="bold" style={styles.deleteTitle}>
              Remove From View?
            </AppText>
            <AppText style={styles.deleteMessage}>
              This will remove this vault from your personal list only.
            </AppText>
            <View style={styles.deleteActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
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
                style={styles.confirmDeleteBtn}
                onPress={confirmDelete}
                disabled={isDeleting}
              >
                {isDeleting ? (
                  <ActivityIndicator color="#FFF" size="small" />
                ) : (
                  <AppText type="bold" style={{ color: "#FFF" }}>
                    Remove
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

const useStyles = makeThemedStyles((c) => {
  return {
  // ---------- BOTTOM MODAL ----------
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: c.modalBackground,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: Platform.OS === "ios" ? 40 : 28,
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.skeleton,
    alignSelf: "center",
    marginBottom: 20,
  },
  modalIconWrap: {
    alignItems: "center",
    marginBottom: 12,
  },
  sheetTitle: {
    fontSize: 20,
    color: c.text,
    textAlign: "center",
    marginBottom: 8,
  },
  modalMessage: {
    fontSize: 15,
    color: c.textMuted,
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 24,
  },
  modalPrimaryBtn: {
    backgroundColor: c.success,
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: "center",
  },
  modalPrimaryBtnSuccess: {
    backgroundColor: c.success,
  },
  modalPrimaryBtnError: {
    backgroundColor: c.danger,
  },
  modalPrimaryBtnText: {
    color: "#FFF",
    fontSize: 16,
  },
  modalSecondaryBtn: {
    marginTop: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  modalSecondaryBtnText: {
    color: c.textMuted,
    fontSize: 15,
  },
  // ---------- PAGE STYLES ----------
  container: { flex: 1, backgroundColor: c.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
    backgroundColor: c.background,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  headerTitle: { fontSize: 18 },
  headerSub: { fontSize: 12, color: c.textMuted },
  tabContainer: {
    flexDirection: "row",
    backgroundColor: c.card,
    padding: 5,
    marginHorizontal: 20,
    marginTop: 10,
    borderRadius: 15,
    borderColor: c.border,
  },
  tab: { flex: 1, paddingVertical: 10, alignItems: "center", borderRadius: 12 },
  activeTab: { backgroundColor: c.text },
  tabText: { color: c.textMuted, fontSize: 13 },
  activeTabText: { color: c.background },
  fab: {
    position: "absolute",
    bottom: 96,
    right: 20,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: c.primary,
    justifyContent: "center",
    alignItems: "center",
    elevation: 5,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  netCard: {
    backgroundColor: c.card,
    padding: 20,
    borderRadius: 24,
    marginBottom: 15,
    elevation: 3,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 10,
  },
  netHeader: { flexDirection: "row", alignItems: "center", marginBottom: 10 },
  iconContainer: { padding: 8, borderRadius: 12, marginRight: 12 },
  netTitle: { flex: 1, fontSize: 16, color: c.text },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  creatorFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 15,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: c.border,
  },
  creatorInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  creatorImage: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: c.surfaceAlt,
  },
  creatorAvatarPlaceholder: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: c.surfaceAlt,
    justifyContent: "center",
    alignItems: "center",
  },
  creatorLabel: {
    fontSize: 10,
    color: c.placeholder,
    marginBottom: 1,
  },
  creatorName: {
    fontSize: 13,
    color: c.text,
  },
  detailText: { fontSize: 13, color: c.textMuted },
  mediaCountRow: { flexDirection: "row", gap: 8 },
  mediaTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: c.surfaceAlt,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  mediaTagText: { fontSize: 12, color: c.textSecondary, fontWeight: "600" },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    padding: 20,
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  modalTitle: { fontSize: 18, color: c.text },
  label: {
    fontSize: 14,
    color: c.textSecondary,
    marginTop: 22,
    marginBottom: 10,
    fontWeight: "700",
  },
  input: {
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 14,
    padding: 16,
    fontSize: 16,
    color: c.text,
  },
  dateTimeContainer: { flexDirection: "row", gap: 12 },
  dateTimeBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 14,
    padding: 16,
    gap: 10,
  },
  dateTimeText: { fontSize: 14, color: c.text, fontWeight: "500" },
  editModeToggleContainer: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 10,
  },
  modeCard: {
    flex: 1,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 14,
    padding: 14,
    alignItems: "flex-start",
  },
  activeModeCard: {
    borderColor: c.text,
    backgroundColor: c.card,
    elevation: 2,
  },
  modeTitle: {
    fontSize: 14,
    color: c.textSecondary,
    marginTop: 8,
    marginBottom: 2,
  },
  activeModeText: {
    color: c.text,
  },
  modeDesc: {
    fontSize: 10,
    color: c.placeholder,
    lineHeight: 14,
  },
  mediaPickerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 15,
  },
  pickerBtn: {
    flex: 1,
    alignItems: "center",
    padding: 14,
    backgroundColor: c.card,
    borderRadius: 14,
    marginHorizontal: 4,
    borderWidth: 1,
    borderColor: c.border,
  },
  pickerText: {
    fontSize: 9,
    color: c.textMuted,
    marginTop: 6,
    fontWeight: "bold",
  },
  previewScroll: { marginTop: 10, marginBottom: 10 },
  previewItem: { marginRight: 12, position: "relative" },
  previewMedia: {
    width: 80,
    height: 80,
    borderRadius: 12,
    backgroundColor: c.surfaceAlt,
  },
  videoPreviewPlaceholder: {
    backgroundColor: "#111827",
    justifyContent: "center",
    alignItems: "center",
  },
  audioPreviewPlaceholder: {
    backgroundColor: "#F5F3FF",
    justifyContent: "center",
    alignItems: "center",
    padding: 5,
  },
  audioPreviewText: {
    fontSize: 8,
    color: "#8B5CF6",
    marginTop: 4,
    width: 70,
    textAlign: "center",
  },
  removeMediaBtn: {
    position: "absolute",
    top: -5,
    right: -5,
    backgroundColor: c.danger,
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: c.card,
  },
  dropdownButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 14,
    padding: 16,
  },
  submitBtn: {
    backgroundColor: c.success,
    padding: 20,
    borderRadius: 18,
    alignItems: "center",
    marginTop: 40,
    elevation: 4,
  },
  empty: { alignItems: "center", marginTop: 120 },
  dropdownOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  dropdownContent: {
    backgroundColor: c.card,
    height: "85%",
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
  },
  dropdownHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 24,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.surfaceAlt,
    margin: 20,
    paddingHorizontal: 16,
    borderRadius: 14,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 14,
    marginLeft: 10,
    fontSize: 15,
    color: c.text,
  },
  userRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: c.card,
  },
  userAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.surfaceAlt,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 15,
  },
  userName: { flex: 1, fontSize: 15, color: c.text, fontWeight: "500" },
  doneBtn: {
    backgroundColor: c.text,
    margin: 24,
    padding: 20,
    borderRadius: 18,
    alignItems: "center",
  },
  // Delete modal
  deleteOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  deleteModal: {
    backgroundColor: c.modalBackground,
    borderRadius: 24,
    padding: 28,
    width: "100%",
    maxWidth: 340,
    alignItems: "center",
  },
  deleteIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: c.dangerSoft,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
  },
  deleteTitle: {
    fontSize: 18,
    color: c.text,
    marginBottom: 8,
  },
  deleteMessage: {
    fontSize: 14,
    color: c.textMuted,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 24,
  },
  deleteActions: {
    flexDirection: "row",
    gap: 12,
    width: "100%",
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: c.surfaceAlt,
    alignItems: "center",
  },
  confirmDeleteBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: c.danger,
    alignItems: "center",
  },
};
});

export default SafetyNetPage;
