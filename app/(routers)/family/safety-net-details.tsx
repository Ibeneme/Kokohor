import React, { useEffect, useMemo, useState } from "react";
import { withVaultLock } from "@/src/components/VaultLockGate";
import {
  View,
  ScrollView,
  Image,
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
  BookLock,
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
import { AttachmentsPanel } from "@/src/components/AttachmentsPanel";
import { getPrivateNotes } from "@/src/redux/slices/notesSlice";
import {
  useModalBottomInset,
  sheetBottomPadding,
} from "@/src/hooks/useBottomInset";

const { width, height } = Dimensions.get("window");

const SafetyNetDetails = () => {
  const sheetInset = useModalBottomInset();
  const styles = useStyles();
  const tc = useTheme().colors;

  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();

  // Get item from params (initial data)
  // `item` = the vault passed from the list; `id` = opened from a link or
  // notification (kokohorcircle.com/safety-net/<id>), fetched below.
  const { item, id: idParam } = useLocalSearchParams<{ item?: string; id?: string }>();
  const initialData = useMemo(() => {
    if (!item) return null;
    try {
      return JSON.parse(item);
    } catch {
      return null;
    }
  }, [item]);
  const vaultId: string = initialData?._id || (idParam ? String(idParam) : "");
  const [loadError, setLoadError] = useState("");
  const linkedNote = useSelector((state: RootState) =>
    vaultId
      ? [...state.notes.notes, ...state.notes.trashedNotes].find(
          (n) => String(n.sourceSafetyNetId || "") === vaultId,
        )
      : undefined,
  );

  // Get fresh data from Redux
  const {
    selectedNet: data,
    loading,
    isSubmitting,
  } = useSelector((state: RootState) => state.safetyNet);
  const { user: currentUser } = useSelector((state: RootState) => state.user);
  const currentUserId = String(
    currentUser?._id || (currentUser as any)?.id || "",
  );

  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);

  // Edit Form States
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  // 1. FETCH FRESH DATA BY ID ON MOUNT
  useEffect(() => {
    if (vaultId) {
      setLoadError("");
      dispatch(getPrivateNotes());
      dispatch(getSafetyNetById(vaultId))
        .unwrap()
        .then((res) => {
          setTitle(res.title || "");
          setDescription(res.description || "");
        })
        .catch((err) =>
          setLoadError(
            typeof err === "string" ? err : err?.message || "Couldn't open this vault.",
          ),
        );
    } else if (initialData) {
      setTitle(initialData.title || "");
      setDescription(initialData.description || "");
    }

    return () => {
      dispatch(clearSelectedNet());
    };
  }, [vaultId, dispatch]);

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
      <View className="flex-1 justify-center items-center">
        <ActivityIndicator size="large" color={tc.text} />
        <AppText className="mt-2.5">Decrypting Vault...</AppText>
      </View>
    );
  }

  if (!activeData) {
    // Opened from a link: still loading, sealed, or not yours to see.
    return (
      <SafeAreaView className="flex-1 bg-background">
        <View className="flex-row items-center justify-between p-4 bg-background border-b border-b-border">
          <TouchableOpacity onPress={() => router.back()} className="w-10 h-10 rounded-[20px] bg-surface-alt justify-center items-center">
            <ArrowLeft size={22} color={tc.text} />
          </TouchableOpacity>
          <AppText type="bold" className="text-[16px] text-text">
            Vault Details
          </AppText>
          <View className="w-10" />
        </View>
        <View className="flex-1 justify-center items-center">
          {loadError ? (
            <>
              <Lock size={32} color={tc.placeholder} />
              <AppText className="mt-3 text-center px-7.5" style={{ color: tc.textMuted }}>
                {loadError}
              </AppText>
            </>
          ) : (
            <ActivityIndicator size="large" color={tc.text} />
          )}
        </View>
      </SafeAreaView>
    );
  }

  const creatorId =
    typeof activeData.createdBy === "object"
      ? String(activeData.createdBy?._id || "")
      : String(activeData.createdBy || "");
  const isOwner = creatorId ? creatorId === currentUserId : false;

  // Enforce strict owner visibility when shareToMe is enabled
  if (activeData.shareToMe && !isOwner) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        <View className="flex-row items-center justify-between p-4 bg-background border-b border-b-border">
          <TouchableOpacity
            onPress={() => router.back()}
            className="w-10 h-10 rounded-[20px] bg-surface-alt justify-center items-center"
          >
            <ArrowLeft size={22} color={tc.text} />
          </TouchableOpacity>
          <AppText type="bold" className="text-[16px] text-text">
            Vault Details
          </AppText>
          <View className="w-10" />
        </View>
        <View className="flex-1 justify-center items-center">
          <Lock size={32} color={tc.placeholder} />
          <AppText className="mt-3" style={{ color: tc.textMuted }}>
            This item is private to its owner.
          </AppText>
        </View>
      </SafeAreaView>
    );
  }

  const triggerDate = new Date(activeData.triggerDate);
  const isReleased = triggerDate <= new Date();

  const images = activeData.imageUrls || [];
  const audios = activeData.audioUrls || [];
  const videos = activeData.videoUrls || [];
  const documents = activeData.documents || [];

  const handleDelete = async (permanent: boolean) => {
    try {
      await dispatch(
        deleteSafetyNet({ id: activeData._id, permanent }),
      ).unwrap();
      setDeleteModalVisible(false);
      router.back();
    } catch (err: any) {
      appAlert("Error", typeof err === "string" ? err : err?.message || "Failed to delete");
    }
  };

  const handleUpdate = async () => {
    if (!title.trim()) {
      appAlert("Error", "Title cannot be empty.");
      return;
    }

    try {
      const formData = new FormData();
      formData.append("title", title.trim());
      formData.append("description", description.trim());
      if (activeData.triggerDate) {
        formData.append("triggerDate", activeData.triggerDate);
      }
      formData.append("shareToMe", String(Boolean(activeData.shareToMe)));
      formData.append(
        "assignedUsers",
        JSON.stringify(
          activeData.shareToMe
            ? []
            : (activeData.assignedUsers || []).map((u: any) =>
                typeof u === "string" ? u : u._id,
              ),
        ),
      );

      await dispatch(
        updateSafetyNet({
          id: activeData._id,
          formData,
        }),
      ).unwrap();

      setEditModalVisible(false);
      appAlert("Success", "Vault updated successfully.");
      dispatch(getSafetyNetById(activeData._id));
    } catch (err: any) {
      appAlert("Error", typeof err === "string" ? err : err?.message || "Failed to update vault");
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      {/* HEADER */}
      <View className="flex-row items-center justify-between p-4 bg-background border-b border-b-border">
        <TouchableOpacity onPress={() => router.back()} className="w-10 h-10 rounded-[20px] bg-surface-alt justify-center items-center">
          <ArrowLeft size={22} color={tc.text} />
        </TouchableOpacity>
        <AppText type="bold" className="text-[16px] text-text">
          Vault Details
        </AppText>
        <View className="flex-row gap-2">
          {isOwner && (
            <TouchableOpacity
              onPress={() => setEditModalVisible(true)}
              className="w-10 h-10 rounded-[20px] bg-surface-alt justify-center items-center"
            >
              <Edit3 size={18} color="#4F46E5" />
            </TouchableOpacity>
          )}
          {isOwner && (
            <TouchableOpacity
              onPress={() => setDeleteModalVisible(true)}
              className="w-10 h-10 rounded-[20px] bg-surface-alt justify-center items-center"
            >
              <Trash2 size={20} color={tc.danger} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerClassName="pb-10"
      >
        {/* HERO STATUS */}
        <View className="items-center bg-card pb-7.5 rounded-bl-[32px] rounded-br-[32px]">
          <View
            className="w-16 h-16 rounded-[20px] justify-center items-center mb-3 mt-2.5"
            style={{ backgroundColor: isReleased ? tc.successSoft : tc.primarySoft }}
          >
            {isReleased ? (
              <Unlock size={32} color={tc.success} />
            ) : (
              <Lock size={32} color={tc.warning} />
            )}
          </View>
          <AppText type="bold" className="text-[22px] text-text text-center px-5">
            {activeData.title}
          </AppText>
          {activeData.shareToMe && (
            <View className="flex-row items-center gap-1.5 mt-2">
              <BookLock size={14} color="#4F46E5" />
              <AppText className="text-[12px] text-[#4F46E5] font-semibold">
                Shared to Me · Saved in Your Private Notes
              </AppText>
            </View>
          )}
          <View className="flex-row gap-2 mt-3">
            <View className="flex-row items-center gap-1.5 bg-surface-alt px-3 py-1.5 rounded-[12px]">
              <Calendar size={14} color={tc.textMuted} />
              <AppText className="text-[12px] text-text-muted font-medium">
                {triggerDate.toLocaleDateString()} at{" "}
                {triggerDate.toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </AppText>
            </View>
            <View
              className="px-3 py-1.5 rounded-[12px]"
              style={{ backgroundColor: isReleased ? tc.success : tc.warning }}
            >
              <AppText className="text-[10px] text-white font-bold">
                {isReleased ? "RELEASED" : "LOCKED"}
              </AppText>
            </View>
          </View>
        </View>

        <View className="p-5">
          {/* DESCRIPTION (Legacy Message) */}
          <View className="bg-card rounded-[24px] p-4 mb-5">
            <View className="flex-row items-center gap-1.5 mb-2.5">
              <Info size={18} color="#4F46E5" />
              <AppText type="bold" className="text-[11px] text-[#4F46E5] tracking-[1px] font-bold">
                LEGACY MESSAGE
              </AppText>
            </View>
            <AppText className="text-[15px] text-text-secondary leading-[22px]">
              {activeData.description ||
                "No specific instructions provided for this vault."}
            </AppText>
          </View>

          <AppText type="bold" className="text-[16px] text-text mb-[15px] font-bold">
            Vault Contents
          </AppText>

          {isReleased ? (
            <View>
              {/* IMAGES */}
              {images.length > 0 && (
                <View className="mb-[15px]">
                  <AppText className="text-[11px] text-placeholder font-bold mb-2 uppercase">Photos</AppText>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    className="mb-[15px]"
                  >
                    {images.map((url: string, i: number) => (
                      <TouchableOpacity
                        key={`img-${i}`}
                        onPress={() => setSelectedImage(url)}
                      >
                        <Image
                          source={{ uri: url }}
                          className="w-32.5 h-32.5 rounded-[16px] mr-3 bg-surface-alt"
                        />
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              )}

              {/* AUDIOS */}
              {audios.length > 0 && (
                <View className="mb-[15px]">
                  <AppText className="text-[11px] text-placeholder font-bold mb-2 uppercase">Audio Recordings</AppText>
                  {audios.map((url: string, i: number) => (
                    <TouchableOpacity
                      key={`aud-${i}`}
                      className="flex-row items-center bg-card p-3 rounded-[16px] mb-2.5 border border-border"
                      onPress={() => Linking.openURL(url)}
                    >
                      <View
                        className="w-11 h-11 rounded-[14px] justify-center items-center mr-3 bg-[#F5F3FF]"
                      >
                        <FileAudio size={20} color="#8B5CF6" />
                      </View>
                      <AppText className="flex-1 text-[14px] text-text-secondary font-medium">
                        Voice Note {i + 1}
                      </AppText>
                      <PlayCircle size={20} color={tc.placeholder} />
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              {/* VIDEOS */}
              {videos.length > 0 && (
                <View className="mb-[15px]">
                  <AppText className="text-[11px] text-placeholder font-bold mb-2 uppercase">Videos</AppText>
                  {videos.map((url: string, i: number) => (
                    <TouchableOpacity
                      key={`vid-${i}`}
                      className="flex-row items-center bg-card p-3 rounded-[16px] mb-2.5 border border-border"
                      onPress={() => Linking.openURL(url)}
                    >
                      <View
                        className="w-11 h-11 rounded-[14px] justify-center items-center mr-3"
                        style={{ backgroundColor: tc.dangerSoft }}
                      >
                        <Video size={20} color={tc.danger} />
                      </View>
                      <AppText className="flex-1 text-[14px] text-text-secondary font-medium">
                        Video Message {i + 1}
                      </AppText>
                      <PlayCircle size={20} color={tc.placeholder} />
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              {documents.length > 0 && (
                <AttachmentsPanel
                  title="Documents"
                  value={{ imageUrls: [], audioUrls: [], videoUrls: [], documents }}
                  scope="safety-net"
                  readOnly
                />
              )}

              {!!linkedNote && (
                <TouchableOpacity
                  className="flex-row items-center bg-card p-3 rounded-[16px] mb-2.5 border border-border mt-[15px]"
                  onPress={() =>
                    router.push({
                      pathname: "/(routers)/family/notes",
                      params: { noteId: linkedNote._id },
                    })
                  }
                >
                  <View className="w-11 h-11 rounded-[14px] justify-center items-center mr-3" style={{ backgroundColor: tc.primarySoft }}>
                    <Lock size={18} color={tc.primary} />
                  </View>
                  <AppText className="flex-1 text-[14px] text-text-secondary font-medium">
                    Locked into your Personal Notes — open note
                  </AppText>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <View className="items-center p-[35px] bg-surface-alt rounded-[24px] border-dashed border border-border">
              <Lock size={30} color={tc.placeholder} />
              <AppText className="text-placeholder text-[12px] mt-2 text-center">
                Media files are encrypted until the trigger date.
              </AppText>
            </View>
          )}

          {/* BENEFICIARIES */}
          {!activeData.shareToMe && (
            <>
              <AppText
                type="bold"
                className="text-[16px] text-text mb-[15px] font-bold mt-[25px]"
              >
                Assigned Beneficiaries
              </AppText>
              <View className="gap-3">
                {activeData.assignedUsers?.length > 0 ? (
                  activeData.assignedUsers.map((user: any, index: number) => (
                    <View key={user._id || index} className="bg-card p-3.5 rounded-[20px] border border-border">
                      <View className="flex-row items-center">
                        <View className="w-12 h-12 rounded-[24px] bg-surface-alt justify-center items-center">
                          {user.profilePicture ? (
                            <Image
                              source={{ uri: user.profilePicture }}
                              className="w-12 h-12 rounded-[24px]"
                            />
                          ) : (
                            <UserIcon size={20} color={tc.textMuted} />
                          )}
                        </View>
                        <View className="flex-1 ml-3">
                          <AppText type="bold" className="text-[15px] text-text font-semibold">
                            {user.firstName} {user.lastName}
                          </AppText>
                          <View className="flex-row items-center gap-1">
                            <Mail size={12} color={tc.placeholder} />
                            <AppText className="text-[12px] text-text-muted">
                              {user.email}
                            </AppText>
                          </View>
                        </View>
                      </View>
                    </View>
                  ))
                ) : (
                  <AppText className="text-[14px] text-text-muted py-2">
                    No beneficiaries assigned.
                  </AppText>
                )}
              </View>
            </>
          )}
        </View>
      </ScrollView>

      {/* EDIT MODAL */}
      <Modal visible={editModalVisible} transparent animationType="slide">
        <KeyboardAvoider sheet>
          <View className="flex-1 bg-[rgba(0,0,0,0.6)] justify-center p-6">
            <View
              className="bg-modal-background rounded-[24px] p-6"
              style={sheetBottomPadding(styles.editModalContent, sheetInset)}
            >
              <View className="flex-row justify-between items-center mb-4">
                <AppText type="bold" className="text-[18px] text-text">
                  Edit Vault
                </AppText>
                <TouchableOpacity onPress={() => setEditModalVisible(false)}>
                  <X size={22} color={tc.text} />
                </TouchableOpacity>
              </View>

              <AppText className="text-[13px] text-text-secondary font-semibold mb-1.5 mt-3">Vault Title</AppText>
              <TextInput
                className="bg-card border border-border rounded-[12px] p-3 text-[15px] text-text"
                value={title}
                onChangeText={setTitle}
                placeholder="Vault Title"
                placeholderTextColor={tc.placeholder}
              />

              <AppText className="text-[13px] text-text-secondary font-semibold mb-1.5 mt-3">
                Legacy Message / Description
              </AppText>
              <TextInput
                className="bg-card border border-border rounded-[12px] p-3 text-[15px] text-text h-25"
                style={{ textAlignVertical: "top" }}
                value={description}
                onChangeText={setDescription}
                placeholder="Instructions..."
                placeholderTextColor={tc.placeholder}
                multiline
              />

              <View className="flex-row gap-2 mt-5">
                <TouchableOpacity
                  className="flex-1 p-3.5 items-center rounded-[12px] bg-surface-alt"
                  onPress={() => setEditModalVisible(false)}
                  disabled={isSubmitting}
                >
                  <AppText>Cancel</AppText>
                </TouchableOpacity>
                <TouchableOpacity
                  className="flex-1 p-3.5 items-center rounded-[12px] bg-success"
                  onPress={handleUpdate}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <ActivityIndicator color="#FFF" size="small" />
                  ) : (
                    <AppText className="text-white font-bold">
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
        <View className="flex-1 bg-black justify-center items-center">
          <TouchableOpacity
            className="absolute top-12.5 right-5 z-20 p-2.5"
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

      {/* DELETE MODAL (90-DAY TRASH OR HARD DELETE) */}
      <Modal visible={deleteModalVisible} transparent animationType="fade">
        <View className="flex-1 bg-[rgba(0,0,0,0.6)] justify-center p-6">
          <View
            className="bg-modal-background rounded-[28px] p-6 items-center"
            style={sheetBottomPadding(styles.modalContent, sheetInset)}
          >
            <View className="w-14 h-14 rounded-[28px] bg-danger-soft justify-center items-center mb-4">
              <Trash2 size={28} color={tc.danger} />
            </View>
            <AppText type="bold" className="text-[18px] text-text mb-2">
              Delete this Vault?
            </AppText>
            <AppText className="text-center text-text-muted mb-6 text-[14px]">
              Move to Trash for 90 days before automatic deletion, or
              hard-delete permanently now.
            </AppText>
            <View className="flex-row gap-2">
              <TouchableOpacity
                className="flex-1 p-3.5 items-center rounded-[12px] bg-surface-alt"
                onPress={() => setDeleteModalVisible(false)}
              >
                <AppText>Cancel</AppText>
              </TouchableOpacity>
              <TouchableOpacity
                className="flex-[1.1] p-3.5 items-center rounded-[12px] bg-[#FEF3C7]"
                onPress={() => handleDelete(false)}
              >
                <AppText className="text-[#92400E] font-bold">
                  Trash (90d)
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                className="flex-[1.1] p-3.5 items-center rounded-[12px] bg-danger"
                onPress={() => handleDelete(true)}
              >
                <AppText className="text-white font-bold">
                  Hard Delete
                </AppText>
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
    editModalContent: {
      backgroundColor: c.modalBackground,
      borderRadius: 24,
      padding: 24,
    },
    zoomedImage: { width: width, height: height * 0.8 },
    modalContent: {
      backgroundColor: c.modalBackground,
      borderRadius: 28,
      padding: 24,
      alignItems: "center",
    },
  };
});

// A vault opened from a notification or link is locked too.
export default withVaultLock(SafetyNetDetails);
