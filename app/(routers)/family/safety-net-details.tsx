import React, { useEffect, useState } from "react";
import {
  View,
  ScrollView,
  Image,
  StyleSheet,
  TouchableOpacity,
  Linking,
  ActivityIndicator,
  Dimensions,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { TextInput } from "@/src/ui/TextInput";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ArrowLeft,
  PlayCircle,
  FileAudio,
  Lock,
  Unlock,
  Calendar,
  Trash2,
  Info,
  Mail,
  User as UserIcon,
  Video,
  X,
  Edit3,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import {
  deleteSafetyNet,
  getSafetyNetById,
  clearSelectedNet,
  updateSafetyNet,
} from "@/src/redux/slices/safetyNet";

import { makeThemedStyles } from "@/src/theme/themed";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { KeyboardAvoider } from "@/src/ui/KeyboardAvoider";
import { appAlert } from "@/src/ui/Dialog";
import { useModalBottomInset, sheetBottomPadding } from "@/src/hooks/useBottomInset";
const { width, height } = Dimensions.get("window");

const SafetyNetDetails = () => {
  const sheetInset = useModalBottomInset();
  const styles = useStyles();
  const tc = useTheme().colors;

  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();

  // Get item from params (initial data)
  const { item } = useLocalSearchParams<{ item: string }>();
  const initialData = item ? JSON.parse(item) : null;

  // Get fresh data from Redux
  const {
    selectedNet: data,
    loading,
    isSubmitting,
  } = useSelector((state: RootState) => state.safetyNet);
  const { user: currentUser } = useSelector((state: RootState) => state.user);

  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);

  // Edit Form States
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  // 1. FETCH FRESH DATA BY ID ON MOUNT
  useEffect(() => {
    if (initialData?._id) {
      dispatch(getSafetyNetById(initialData._id))
        .unwrap()
        .then((res) => {
          setTitle(res.title || "");
          setDescription(res.description || "");
        })
        .catch((err) => console.error("❌ [FETCH ERROR]:", err));
    } else if (initialData) {
      setTitle(initialData.title || "");
      setDescription(initialData.description || "");
    }

    return () => {
      dispatch(clearSelectedNet());
    };
  }, [initialData?._id]);

  // Use fresh data if available, otherwise fallback to initial data from params
  const activeData = data || initialData;

  useEffect(() => {
    if (activeData) {
      setTitle(activeData.title || "");
      setDescription(activeData.description || "");
    }
  }, [activeData]);

  if (!activeData && loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={tc.text} />
        <AppText style={{ marginTop: 10 }}>Decrypting Vault...</AppText>
      </View>
    );
  }

  if (!activeData) return null;

  const triggerDate = new Date(activeData.triggerDate);
  const isReleased = triggerDate <= new Date();
  const isOwner = activeData.createdBy?._id === currentUser?._id;
  const isEditable = activeData.isEditable !== false; // Check if vault allows editing

  const images = activeData.imageUrls || [];
  const audios = activeData.audioUrls || [];
  const videos = activeData.videoUrls || [];

  const handleDelete = async () => {
    try {
      await dispatch(deleteSafetyNet(activeData._id)).unwrap();
      setDeleteModalVisible(false);
      router.back();
    } catch (err: any) {
      appAlert("Error", err || "Failed to delete");
    }
  };

  const handleUpdate = async () => {
    if (!title.trim()) {
      appAlert("Error", "Title cannot be empty.");
      return;
    }

    try {
      await dispatch(
        updateSafetyNet({
          id: activeData._id,
          data: { title, description },
        })
      ).unwrap();

      setEditModalVisible(false);
      appAlert("Success", "Vault updated successfully.");
      // Refresh details
      dispatch(getSafetyNetById(activeData._id));
    } catch (err: any) {
      appAlert("Error", err || "Failed to update vault");
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* HEADER */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.roundBtn}>
          <ArrowLeft size={22} color={tc.text} />
        </TouchableOpacity>
        <AppText type="bold" style={styles.headerTitle}>
          Vault Details
        </AppText>
        <View style={styles.headerActions}>
          {isOwner && isEditable && !isReleased && (
            <TouchableOpacity
              onPress={() => setEditModalVisible(true)}
              style={styles.roundBtn}
            >
              <Edit3 size={18} color="#4F46E5" />
            </TouchableOpacity>
          )}
          {isOwner && (
            <TouchableOpacity
              onPress={() => setDeleteModalVisible(true)}
              style={styles.roundBtn}
            >
              <Trash2 size={20} color={tc.danger} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 40 }}
      >
        {/* HERO STATUS */}
        <View style={styles.heroSection}>
          <View
            style={[
              styles.statusIconBox,
              { backgroundColor: isReleased ? tc.successSoft : tc.primarySoft },
            ]}
          >
            {isReleased ? (
              <Unlock size={32} color={tc.success} />
            ) : (
              <Lock size={32} color={tc.warning} />
            )}
          </View>
          <AppText type="bold" style={styles.mainTitle}>
            {activeData.title}
          </AppText>
          <View style={styles.badgeRow}>
            <View style={styles.timeBadge}>
              <Calendar size={14} color={tc.textMuted} />
              <AppText style={styles.badgeText}>
                {triggerDate.toLocaleDateString()} at{" "}
                {triggerDate.toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </AppText>
            </View>
            <View
              style={[
                styles.statusBadge,
                { backgroundColor: isReleased ? tc.success : tc.warning },
              ]}
            >
              <AppText style={styles.statusBadgeText}>
                {isReleased ? "RELEASED" : "LOCKED"}
              </AppText>
            </View>
          </View>
        </View>

        <View style={styles.body}>
          {/* DESCRIPTION (Legacy Message) */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Info size={18} color="#4F46E5" />
              <AppText type="bold" style={styles.cardLabel}>
                LEGACY MESSAGE
              </AppText>
            </View>
            <AppText style={styles.descriptionText}>
              {activeData.description ||
                "No specific instructions provided for this vault."}
            </AppText>
          </View>

          <AppText type="bold" style={styles.sectionTitle}>
            Vault Contents
          </AppText>

          {isReleased ? (
            <View>
              {/* IMAGES */}
              {images.length > 0 && (
                <View style={{ marginBottom: 15 }}>
                  <AppText style={styles.mediaLabel}>Photos</AppText>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.imageScroll}
                  >
                    {images.map((url: string, i: number) => (
                      <TouchableOpacity
                        key={`img-${i}`}
                        onPress={() => setSelectedImage(url)}
                      >
                        <Image
                          source={{ uri: url }}
                          style={styles.mediaImage}
                        />
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              )}

              {/* AUDIOS */}
              {audios.length > 0 && (
                <View style={{ marginBottom: 15 }}>
                  <AppText style={styles.mediaLabel}>Audio Recordings</AppText>
                  {audios.map((url: string, i: number) => (
                    <TouchableOpacity
                      key={`aud-${i}`}
                      style={styles.mediaRow}
                      onPress={() => Linking.openURL(url)}
                    >
                      <View
                        style={[
                          styles.mediaIconCircle,
                          { backgroundColor: "#F5F3FF" },
                        ]}
                      >
                        <FileAudio size={20} color="#8B5CF6" />
                      </View>
                      <AppText style={styles.mediaName}>
                        Voice Note {i + 1}
                      </AppText>
                      <PlayCircle size={20} color={tc.placeholder} />
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              {/* VIDEOS */}
              {videos.length > 0 && (
                <View style={{ marginBottom: 15 }}>
                  <AppText style={styles.mediaLabel}>Videos</AppText>
                  {videos.map((url: string, i: number) => (
                    <TouchableOpacity
                      key={`vid-${i}`}
                      style={styles.mediaRow}
                      onPress={() => Linking.openURL(url)}
                    >
                      <View
                        style={[
                          styles.mediaIconCircle,
                          { backgroundColor: tc.dangerSoft },
                        ]}
                      >
                        <Video size={20} color={tc.danger} />
                      </View>
                      <AppText style={styles.mediaName}>
                        Video Message {i + 1}
                      </AppText>
                      <PlayCircle size={20} color={tc.placeholder} />
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          ) : (
            <View style={styles.lockedState}>
              <Lock size={30} color={tc.placeholder} />
              <AppText style={styles.lockedText}>
                Media files are encrypted until the trigger date.
              </AppText>
            </View>
          )}

          {/* BENEFICIARIES */}
          <AppText type="bold" style={[styles.sectionTitle, { marginTop: 25 }]}>
            Assigned Beneficiaries
          </AppText>
          <View style={styles.assignedContainer}>
            {activeData.assignedUsers?.length > 0 ? (
              activeData.assignedUsers.map((user: any, index: number) => (
                <View key={user._id || index} style={styles.userFullCard}>
                  <View style={styles.userCardHeader}>
                    <View style={styles.avatarContainer}>
                      {user.profilePicture ? (
                        <Image
                          source={{ uri: user.profilePicture }}
                          style={styles.avatarImg}
                        />
                      ) : (
                        <UserIcon size={20} color={tc.textMuted} />
                      )}
                    </View>
                    <View style={styles.userInfo}>
                      <AppText type="bold" style={styles.userNameText}>
                        {user.firstName} {user.lastName}
                      </AppText>
                      <View style={styles.emailRow}>
                        <Mail size={12} color={tc.placeholder} />
                        <AppText style={styles.userEmailText}>
                          {user.email}
                        </AppText>
                      </View>
                    </View>
                  </View>
                </View>
              ))
            ) : (
              <AppText style={styles.noUsersText}>
                No beneficiaries assigned.
              </AppText>
            )}
          </View>
        </View>
      </ScrollView>

      {/* EDIT MODAL */}
      <Modal visible={editModalVisible} transparent animationType="slide">
        <KeyboardAvoider sheet>
        <View style={styles.modalOverlay}>
          <View style={[styles.editModalContent, sheetBottomPadding(styles.editModalContent, sheetInset)]}>
            <View style={styles.modalHeaderRow}>
              <AppText type="bold" style={styles.modalHeading}>
                Edit Vault
              </AppText>
              <TouchableOpacity onPress={() => setEditModalVisible(false)}>
                <X size={22} color={tc.text} />
              </TouchableOpacity>
            </View>

            <AppText style={styles.inputLabel}>Vault Title</AppText>
            <TextInput
              style={styles.inputField}
              value={title}
              onChangeText={setTitle}
              placeholder="Vault Title"
              placeholderTextColor={tc.placeholder}
            />

            <AppText style={styles.inputLabel}>
              Legacy Message / Description
            </AppText>
            <TextInput
              style={[
                styles.inputField,
                { height: 100, textAlignVertical: "top" },
              ]}
              value={description}
              onChangeText={setDescription}
              placeholder="Instructions..."
              placeholderTextColor={tc.placeholder}
              multiline
            />

            <View style={[styles.modalBtns, { marginTop: 20 }]}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setEditModalVisible(false)}
                disabled={isSubmitting}
              >
                <AppText>Cancel</AppText>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleUpdate}
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <ActivityIndicator color="#FFF" size="small" />
                ) : (
                  <AppText style={{ color: "#FFF", fontWeight: "bold" }}>
                    Save Changes
                  </AppText>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
        </KeyboardAvoider>
      </Modal>

      {/* IMAGE ZOOM MODAL */}
      <Modal visible={!!selectedImage} transparent animationType="fade">
        <View style={styles.zoomOverlay}>
          <TouchableOpacity
            style={styles.closeZoomBtn}
            onPress={() => setSelectedImage(null)}
          >
            <X size={32} color="#FFF" />
          </TouchableOpacity>
          {selectedImage && (
            <Image
              source={{ uri: selectedImage }}
              style={styles.zoomedImage}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>

      {/* DELETE MODAL */}
      <Modal visible={deleteModalVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, sheetBottomPadding(styles.modalContent, sheetInset)]}>
            <View style={styles.warningIcon}>
              <Trash2 size={28} color={tc.danger} />
            </View>
            <AppText type="bold" style={styles.modalTitle}>
              Delete this Vault?
            </AppText>
            <AppText style={styles.modalSub}>This action is permanent.</AppText>
            <View style={styles.modalBtns}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setDeleteModalVisible(false)}
              >
                <AppText>Cancel</AppText>
              </TouchableOpacity>
              <TouchableOpacity style={styles.deleteBtn} onPress={handleDelete}>
                <AppText style={{ color: "#FFF" }}>Confirm</AppText>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const useStyles = makeThemedStyles((c) => {
  return {
  noUsersText: {
    fontSize: 14,
    color: c.textMuted,
    fontStyle: "italic",
    paddingVertical: 8,
  },
  container: { flex: 1, backgroundColor: c.background },
  centered: { flex: 1, justifyContent: "center", alignItems: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
    backgroundColor: c.background,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  headerTitle: { fontSize: 16, color: c.text },
  headerActions: { flexDirection: "row", gap: 8 },
  roundBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.surfaceAlt,
    justifyContent: "center",
    alignItems: "center",
  },
  heroSection: {
    alignItems: "center",
    backgroundColor: c.card,
    paddingBottom: 30,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  statusIconBox: {
    width: 64,
    height: 64,
    borderRadius: 20,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 12,
    marginTop: 10,
  },
  mainTitle: {
    fontSize: 22,
    color: c.text,
    textAlign: "center",
    paddingHorizontal: 20,
  },
  badgeRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  timeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: c.surfaceAlt,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  badgeText: { fontSize: 12, color: c.textMuted, fontWeight: "500" },
  statusBadge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12 },
  statusBadgeText: { fontSize: 10, color: "#FFF", fontWeight: "bold" },
  body: { padding: 20 },
  card: {
    backgroundColor: c.card,
    borderRadius: 24,
    padding: 16,
    marginBottom: 20,
    elevation: 1,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 10,
  },
  cardLabel: {
    fontSize: 11,
    color: "#4F46E5",
    letterSpacing: 1,
    fontWeight: "700",
  },
  descriptionText: { fontSize: 15, color: c.textSecondary, lineHeight: 22 },
  sectionTitle: {
    fontSize: 16,
    color: c.text,
    marginBottom: 15,
    fontWeight: "700",
  },
  mediaLabel: {
    fontSize: 11,
    color: c.placeholder,
    fontWeight: "700",
    marginBottom: 8,
    textTransform: "uppercase",
  },
  imageScroll: { marginBottom: 15 },
  mediaImage: {
    width: 130,
    height: 130,
    borderRadius: 16,
    marginRight: 12,
    backgroundColor: c.surfaceAlt,
  },
  mediaRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.card,
    padding: 12,
    borderRadius: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: c.border,
  },
  mediaIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  mediaName: { flex: 1, fontSize: 14, color: c.textSecondary, fontWeight: "500" },
  lockedState: {
    alignItems: "center",
    padding: 35,
    backgroundColor: c.surfaceAlt,
    borderRadius: 24,
    borderStyle: "dashed",
    borderWidth: 1,
    borderColor: c.border,
  },
  lockedText: {
    color: c.placeholder,
    fontSize: 12,
    marginTop: 8,
    textAlign: "center",
  },
  assignedContainer: { gap: 12 },
  userFullCard: {
    backgroundColor: c.card,
    padding: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.border,
  },
  userCardHeader: { flexDirection: "row", alignItems: "center" },
  avatarContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: c.surfaceAlt,
    justifyContent: "center",
    alignItems: "center",
  },
  avatarImg: { width: 48, height: 48, borderRadius: 24 },
  userInfo: { flex: 1, marginLeft: 12 },
  userNameText: { fontSize: 15, color: c.text, fontWeight: "600" },
  emailRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  userEmailText: { fontSize: 12, color: c.textMuted },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "center",
    padding: 24,
  },
  editModalContent: {
    backgroundColor: c.modalBackground,
    borderRadius: 24,
    padding: 24,
  },
  modalHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  modalHeading: { fontSize: 18, color: c.text },
  inputLabel: {
    fontSize: 13,
    color: c.textSecondary,
    fontWeight: "600",
    marginBottom: 6,
    marginTop: 12,
  },
  inputField: {
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    color: c.text,
  },
  zoomOverlay: {
    flex: 1,
    backgroundColor: "#000",
    justifyContent: "center",
    alignItems: "center",
  },
  closeZoomBtn: {
    position: "absolute",
    top: 50,
    right: 20,
    zIndex: 20,
    padding: 10,
  },
  zoomedImage: { width: width, height: height * 0.8 },
  modalContent: {
    backgroundColor: c.modalBackground,
    borderRadius: 28,
    padding: 24,
    alignItems: "center",
  },
  warningIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: c.dangerSoft,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
  },
  modalTitle: { fontSize: 18, color: c.text, marginBottom: 8 },
  modalSub: {
    textAlign: "center",
    color: c.textMuted,
    marginBottom: 24,
    fontSize: 14,
  },
  modalBtns: { flexDirection: "row", gap: 12 },
  cancelBtn: {
    flex: 1,
    padding: 14,
    alignItems: "center",
    borderRadius: 12,
    backgroundColor: c.surfaceAlt,
  },
  deleteBtn: {
    flex: 1,
    padding: 14,
    alignItems: "center",
    borderRadius: 12,
    backgroundColor: c.danger,
  },
  saveBtn: {
    flex: 1,
    padding: 14,
    alignItems: "center",
    borderRadius: 12,
    backgroundColor: c.success,
  },
};
});

export default SafetyNetDetails;
