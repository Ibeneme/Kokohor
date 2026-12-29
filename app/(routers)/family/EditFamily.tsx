import React, { useState, useEffect, useRef } from "react";
import {
  View,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Animated,
  Pressable,
  Dimensions,
  Image,
  ScrollView,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { TextInput } from "@/src/ui/TextInput";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useDispatch, useSelector } from "react-redux";
import {
  ChevronLeft,
  Pencil,
  LogOut,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  UserPlus,
  Crown,
  Camera,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import {
  updateFamilyName,
  leaveFamily,
  getFamilyById,
  transferOwnership,
  removeUser, // ← single remove endpoint
  updateFamilyPhoto,
  removeFamilyPhoto,
} from "@/src/redux/slices/familySlice";
import * as ImagePicker from "expo-image-picker";
import { FamilyAvatar } from "@/src/ui/FamilyAvatar";
import { AppDispatch, RootState } from "@/src/redux/store";

import { makeThemedStyles, makeThemedPalette } from "@/src/theme/themed";
import { ThemeColors } from "@/src/theme/tokens";
import { useTheme } from "@/src/contexts/ThemeProvider";
const { height } = Dimensions.get("window");

const buildPalette = (c: ThemeColors) => ({
  COLORS: {
    primary: c.primary,
    black: c.text,
    background: c.background,
    surface: c.card,
    border: c.border,
    textGrey: c.textMuted,
    muted: c.placeholder,
    danger: c.danger,
    success: c.success,
  },
});
const usePalette = makeThemedPalette(buildPalette);

const EditFamily = () => {
  const { COLORS } = usePalette();
  const styles = useStyles();
  const tc = useTheme().colors;

  const { familyId } = useLocalSearchParams<{ familyId: string }>();
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();

  const { user } = useSelector((state: RootState) => state.user);

  const [familyName, setFamilyName] = useState("");
  const [familyPhoto, setFamilyPhoto] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [originalName, setOriginalName] = useState("");
  const [isOwner, setIsOwner] = useState(false);
  const [memberCount, setMemberCount] = useState(0);
  const [members, setMembers] = useState<any[]>([]);
  const [owners, setOwners] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const [removing, setRemoving] = useState(false); // single loading flag
  const [showRemoveOwnerModal, setShowRemoveOwnerModal] = useState(false);
  const [showRemoveMemberModal, setShowRemoveMemberModal] = useState(false);
  const [selectedTarget, setSelectedTarget] = useState<any>(null);

  // Leave modal
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const slideAnim = useRef(new Animated.Value(height)).current;
  const backdropAnim = useRef(new Animated.Value(0)).current;

  // Transfer modal
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [selectedNewOwner, setSelectedNewOwner] = useState<any>(null);
  const transferSlideAnim = useRef(new Animated.Value(height)).current;
  const transferBackdropAnim = useRef(new Animated.Value(0)).current;

  // Toast
  const [showSuccessToast, setShowSuccessToast] = useState(false);
  const [toastMessage, setToastMessage] = useState("Family name updated");
  const toastAnim = useRef(new Animated.Value(100)).current;

  const isOnlyMember = memberCount === 1;
  const hasMultipleOwners = owners.length > 1;
  const canLeave = isOnlyMember || !isOwner || hasMultipleOwners;

  const normalizeOwners = (ownerField: any): any[] => {
    if (!ownerField) return [];
    if (Array.isArray(ownerField)) return ownerField;
    return [ownerField];
  };

  // Load family
  useEffect(() => {
    const load = async () => {
      if (!familyId) return;
      try {
        setLoading(true);
        const res: any = await dispatch(getFamilyById(familyId)).unwrap();
        const family = res.family;

        setFamilyName(family?.familyName || "");
        setFamilyPhoto(family?.familyPhoto || "");
        setOriginalName(family?.familyName || "");
        setIsOwner(!!res.isOwner);
        setMemberCount(family?.members?.length || 0);
        setOwners(normalizeOwners(family?.owner));
        setMembers(family?.members || []);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [familyId]);

  const pickFamilyPhoto = async () => {
    if (!familyId) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showToast("Allow photo access to choose a family photo");
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    const previous = familyPhoto;
    setFamilyPhoto(asset.uri); // instant preview
    setPhotoBusy(true);
    try {
      const out = await dispatch(
        updateFamilyPhoto({ familyId, uri: asset.uri, mimeType: asset.mimeType || undefined })
      ).unwrap();
      setFamilyPhoto(out.familyPhoto);
      showToast("Family photo updated");
    } catch {
      setFamilyPhoto(previous);
      showToast("Couldn't update the photo. Try again.");
    } finally {
      setPhotoBusy(false);
    }
  };

  const clearFamilyPhoto = async () => {
    if (!familyId) return;
    setPhotoBusy(true);
    try {
      await dispatch(removeFamilyPhoto(familyId)).unwrap();
      setFamilyPhoto("");
      showToast("Family photo removed");
    } catch {
      showToast("Couldn't remove the photo.");
    } finally {
      setPhotoBusy(false);
    }
  };

  // Members who are NOT already owners
  const transferableMembers = members.filter((m) => {
    const memberId = (m._id || m.userId || "").toString();
    return !owners.some((o) => (o._id || o).toString() === memberId);
  });

  // Regular members (non-owners) for the Members list
  const regularMembers = members.filter((m) => {
    const memberId = (m._id || m.userId || "").toString();
    return !owners.some((o) => (o._id || o).toString() === memberId);
  });

  // ── Anim helpers ──
  const openLeaveModal = () => {
    setShowLeaveModal(true);
    Animated.parallel([
      Animated.timing(backdropAnim, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true,
      }),
      Animated.spring(slideAnim, {
        toValue: 0,
        useNativeDriver: true,
        tension: 65,
        friction: 11,
      }),
    ]).start();
  };

  const closeLeaveModal = () => {
    Animated.parallel([
      Animated.timing(backdropAnim, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: height,
        duration: 250,
        useNativeDriver: true,
      }),
    ]).start(() => setShowLeaveModal(false));
  };

  const openTransferModal = (member: any) => {
    setSelectedNewOwner(member);
    setShowTransferModal(true);
    Animated.parallel([
      Animated.timing(transferBackdropAnim, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true,
      }),
      Animated.spring(transferSlideAnim, {
        toValue: 0,
        useNativeDriver: true,
        tension: 65,
        friction: 11,
      }),
    ]).start();
  };

  const closeTransferModal = () => {
    Animated.parallel([
      Animated.timing(transferBackdropAnim, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.timing(transferSlideAnim, {
        toValue: height,
        duration: 250,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setShowTransferModal(false);
      setSelectedNewOwner(null);
    });
  };

  const showToast = (message = "Family name updated") => {
    setToastMessage(message);
    setShowSuccessToast(true);
    Animated.spring(toastAnim, {
      toValue: 0,
      useNativeDriver: true,
      tension: 65,
      friction: 11,
    }).start();
    setTimeout(() => {
      Animated.timing(toastAnim, {
        toValue: 100,
        duration: 280,
        useNativeDriver: true,
      }).start(() => setShowSuccessToast(false));
    }, 2200);
  };

  // ── Single remove handler (works for both owners & members) ──
  const handleRemoveUser = async () => {
    if (!selectedTarget) return;
    try {
      setRemoving(true);
      const userId = (
        selectedTarget._id ||
        selectedTarget.userId ||
        selectedTarget
      ).toString();

      await dispatch(
        removeUser({ familyId: familyId as string, userId })
      ).unwrap();

      // Refresh
      const res: any = await dispatch(
        getFamilyById(familyId as string)
      ).unwrap();
      setOwners(normalizeOwners(res.family?.owner));
      setMembers(res.family?.members || []);
      setMemberCount(res.family?.members?.length || 0);
      setIsOwner(!!res.isOwner);

      setShowRemoveOwnerModal(false);
      setShowRemoveMemberModal(false);
      setSelectedTarget(null);
      showToast("User removed from family");
    } catch (err) {
      console.error(err);
    } finally {
      setRemoving(false);
    }
  };

  const handleSaveName = async () => {
    if (!familyName.trim() || familyName.trim() === originalName) return;
    try {
      setSaving(true);
      await dispatch(
        updateFamilyName({ id: familyId, familyName: familyName.trim() })
      ).unwrap();
      setOriginalName(familyName.trim());
      showToast("Family name updated");
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmLeave = async () => {
    try {
      setLeaving(true);
      await dispatch(leaveFamily(familyId)).unwrap();
      closeLeaveModal();
      router.replace("/(tabs)/home");
    } catch (err) {
      console.error(err);
      setLeaving(false);
    }
  };

  const handleConfirmTransfer = async () => {
    if (!selectedNewOwner) return;
    try {
      setTransferring(true);
      const newOwnerId = (
        selectedNewOwner._id ||
        selectedNewOwner.userId ||
        selectedNewOwner
      ).toString();

      await dispatch(
        transferOwnership({ familyId: familyId as string, newOwnerId })
      ).unwrap();

      const res: any = await dispatch(
        getFamilyById(familyId as string)
      ).unwrap();
      setOwners(normalizeOwners(res.family?.owner));
      setMembers(res.family?.members || []);
      setIsOwner(!!res.isOwner);

      closeTransferModal();
      showToast("Ownership granted successfully");
    } catch (err) {
      console.error(err);
    } finally {
      setTransferring(false);
    }
  };

  const hasChanges =
    familyName.trim() !== originalName && familyName.trim().length > 0;

  if (loading) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        <View className="flex-row items-center justify-between px-3 py-2 bg-card">
          <TouchableOpacity
            onPress={() => router.back()}
            className="w-10.5 h-10.5 rounded-[14px] bg-background items-center justify-center"
          >
            <ChevronLeft size={24} color={COLORS.black} />
          </TouchableOpacity>
        </View>
        <View
          className="flex-1 items-center justify-center"
        >
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        {/* Header */}
        <View className="flex-row items-center justify-between px-3 py-2 bg-card">
          <TouchableOpacity
            onPress={() => router.back()}
            className="w-10.5 h-10.5 rounded-[14px] bg-background items-center justify-center"
          >
            <ChevronLeft size={24} color={COLORS.black} />
          </TouchableOpacity>
          <AppText type="bold" className="text-[17px] text-text">
            Family Settings
          </AppText>
          <View className="w-10.5" />
        </View>

        <ScrollView
          contentContainerClassName="p-5 pb-10"
          showsVerticalScrollIndicator={false}
        >
          {/* Family photo */}
          <View className="bg-card rounded-[22px] p-5 items-center">
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={!isOwner || photoBusy}
              onPress={pickFamilyPhoto}
            >
              <FamilyAvatar name={familyName} photo={familyPhoto} seed={familyId} size={96} />
              {isOwner && (
                <View
                  className="absolute right-0 bottom-0 w-8 h-8 rounded-[16px] bg-primary items-center justify-center border-2"
                  style={{ borderColor: tc.card }}
                >
                  {photoBusy ? (
                    <ActivityIndicator size="small" color={tc.primaryText} />
                  ) : (
                    <Camera size={15} color={tc.primaryText} />
                  )}
                </View>
              )}
            </TouchableOpacity>
            <AppText type="bold" className="text-[17px] text-text mt-3">
              Family photo
            </AppText>
            <AppText className="text-text-muted text-[13px] mt-1 text-center">
              {isOwner
                ? "Shown on your family's chat, profile and invites."
                : "Only the family owner can change the photo."}
            </AppText>
            {isOwner && !!familyPhoto && !photoBusy && (
              <TouchableOpacity onPress={clearFamilyPhoto} className="mt-2.5">
                <AppText type="bold" className="text-danger text-[13px]">
                  Remove photo
                </AppText>
              </TouchableOpacity>
            )}
          </View>

          {/* Edit Name */}
          {isOwner && (
            <View className="bg-card rounded-[22px] p-5">
              <View className="flex-row items-center gap-3 mb-5">
                <View className="w-10 h-10 rounded-[12px] bg-primary-soft items-center justify-center">
                  <Pencil size={20} color={COLORS.black} />
                </View>
                <AppText type="bold" className="text-[17px] text-text">
                  Edit Family Name
                </AppText>
              </View>

              <AppText className="text-[13px] text-text-muted mb-2">Family Name</AppText>
              <TextInput
                className="bg-background rounded-[14px] px-4 py-3.5 text-[16px] text-text border-[1.5px] border-border"
                value={familyName}
                onChangeText={setFamilyName}
                placeholder="Enter family name"
                placeholderTextColor={COLORS.muted}
                maxLength={60}
                autoCapitalize="words"
              />

              <TouchableOpacity
                className={`bg-primary rounded-[14px] py-4 items-center mt-4 ${(!hasChanges || saving) ? "opacity-45" : ""}`}
                onPress={handleSaveName}
                disabled={!hasChanges || saving}
                activeOpacity={0.8}
              >
                {saving ? (
                  <ActivityIndicator color={COLORS.black} />
                ) : (
                  <AppText type="bold" className="text-[16px] text-text">
                    Save Changes
                  </AppText>
                )}
              </TouchableOpacity>
            </View>
          )}

          {/* Current Owners */}
          {isOwner && owners.length > 0 && (
            <View className="bg-card rounded-[22px] p-5 mt-5">
              <View className="flex-row items-center gap-3 mb-5">
                <View className="w-10 h-10 rounded-[12px] bg-primary-soft items-center justify-center" style={{ backgroundColor: tc.primarySoft }}>
                  <Crown size={20} color={tc.warning} />
                </View>
                <AppText type="bold" className="text-[17px] text-text">
                  Current Owners ({owners.length})
                </AppText>
              </View>

              {owners.map((o, idx) => {
                const name =
                  `${o.firstName || ""} ${o.lastName || ""}`.trim() || "Owner";
                const avatar = o.profilePicture;
                const isMe =
                  (o._id || o).toString() ===
                  (user?._id || user?.id || "").toString();
                const canRemoveThisOwner = owners.length > 1 && !isMe;

                return (
                  <View key={o._id || idx} className="justify-between py-3 gap-4">
                    <View className="flex-row items-center gap-3 flex-1">
                      {avatar ? (
                        <Image source={{ uri: avatar }} className="w-11 h-11 rounded-[22px]" />
                      ) : (
                        <View className="w-11 h-11 rounded-[22px] bg-primary-soft items-center justify-center">
                          <AppText type="bold" className="text-[18px] text-text">
                            {(o.firstName?.[0] || "O").toUpperCase()}
                          </AppText>
                        </View>
                      )}
                      <View>
                        <AppText type="bold" className="text-[15px] text-text">
                          {name}
                          {isMe ? " (You)" : ""}
                        </AppText>
                        <AppText className="text-[13px] text-text-muted mt-0.5">
                          {o.email || "Owner"}
                        </AppText>
                      </View>
                    </View>

                    <View
                      className="flex-row items-center gap-2"
                    >
                      <View className="flex-row items-center gap-1 bg-primary-soft px-2.5 py-1.5 rounded-[10px]">
                        <Crown size={14} color={tc.warning} />
                        <AppText type="bold" className="text-[12px] text-warning">
                          Admin
                        </AppText>
                      </View>

                      {canRemoveThisOwner && (
                        <TouchableOpacity
                          className="bg-danger-soft px-4 py-4 rounded-[10px] items-center"
                          onPress={() => {
                            setSelectedTarget(o);
                            setShowRemoveOwnerModal(true);
                          }}
                          activeOpacity={0.7}
                        >
                          <AppText type="bold" className="text-danger text-[12px]">
                            Remove
                          </AppText>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {/* Family Members (non-owners) – now visible so you can remove them */}
          {isOwner && regularMembers.length > 0 && (
            <View className="bg-card rounded-[22px] p-5 mt-5">
              <View className="flex-row items-center gap-3 mb-5">
                <View className="w-10 h-10 rounded-[12px] bg-primary-soft items-center justify-center" style={{ backgroundColor: tc.accentSoft }}>
                  <UserPlus size={20} color="#4F46E5" />
                </View>
                <AppText type="bold" className="text-[17px] text-text">
                  Family Members ({regularMembers.length})
                </AppText>
              </View>

              {regularMembers.map((item) => {
                const name =
                  `${item.firstName || ""} ${item.lastName || ""}`.trim() ||
                  "Member";
                const avatar = item.profilePicture;
                return (
                  <View key={item._id || item.userId} className="justify-between py-3 gap-4">
                    <View className="flex-row items-center gap-3 flex-1">
                      {avatar ? (
                        <Image source={{ uri: avatar }} className="w-11 h-11 rounded-[22px]" />
                      ) : (
                        <View className="w-11 h-11 rounded-[22px] bg-primary-soft items-center justify-center">
                          <AppText type="bold" className="text-[18px] text-text">
                            {(item.firstName?.[0] || "?").toUpperCase()}
                          </AppText>
                        </View>
                      )}
                      <View>
                        <AppText type="bold" className="text-[15px] text-text">
                          {name}
                        </AppText>
                        <AppText className="text-[13px] text-text-muted mt-0.5">
                          {item.email || "Member"}
                        </AppText>
                      </View>
                    </View>

                    <TouchableOpacity
                      className="bg-danger-soft px-4 py-4 rounded-[10px] items-center"
                      onPress={() => {
                        setSelectedTarget(item);
                        setShowRemoveMemberModal(true);
                      }}
                      activeOpacity={0.7}
                    >
                      <AppText type="bold" className="text-danger text-[12px]">
                        Remove
                      </AppText>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
          )}

          {/* Add Co-Owner */}
          {isOwner && transferableMembers.length > 0 && (
            <View className="bg-card rounded-[22px] p-5 mt-5">
              <View className="flex-row items-center gap-3 mb-5">
                <View className="w-10 h-10 rounded-[12px] bg-primary-soft items-center justify-center" style={{ backgroundColor: tc.primarySoft }}>
                  <UserPlus size={20} color={tc.warning} />
                </View>
                <AppText type="bold" className="text-[17px] text-text">
                  Add Admin
                </AppText>
              </View>

              <AppText className="text-[14px] text-text-muted leading-[21px] mb-4">
                Select a member to grant ownership. They will gain full admin
                rights. You remain an owner.
              </AppText>

              {transferableMembers.map((item) => {
                const name = `${item.firstName || ""} ${
                  item.lastName || ""
                }`.trim();
                const avatar = item.profilePicture;
                return (
                  <TouchableOpacity
                    key={item._id || item.userId}
                    className="justify-between py-3 gap-4"
                    onPress={() => openTransferModal(item)}
                    activeOpacity={0.7}
                  >
                    <View className="flex-row items-center gap-3 flex-1">
                      {avatar ? (
                        <Image source={{ uri: avatar }} className="w-11 h-11 rounded-[22px]" />
                      ) : (
                        <View className="w-11 h-11 rounded-[22px] bg-primary-soft items-center justify-center">
                          <AppText type="bold" className="text-[18px] text-text">
                            {(item.firstName?.[0] || "?").toUpperCase()}
                          </AppText>
                        </View>
                      )}
                      <View>
                        <AppText type="bold" className="text-[15px] text-text">
                          {name || "Unknown"}
                        </AppText>
                        <AppText className="text-[13px] text-text-muted mt-0.5">
                          {item.email || "Member"}
                        </AppText>
                      </View>
                    </View>

                    <View className="flex-row items-center gap-1.5 bg-primary-soft px-4 py-4 rounded-[10px]">
                      <UserPlus size={16} color={COLORS.black} />
                      <AppText type="bold" className="text-[13px] text-text">
                        Make Admin
                      </AppText>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Leave / Delete */}
          <View className="bg-card rounded-[22px] p-5 mt-5">
            <View className="flex-row items-center gap-3 mb-5">
              <View className="w-10 h-10 rounded-[12px] bg-primary-soft items-center justify-center" style={{ backgroundColor: tc.dangerSoft }}>
                {isOnlyMember ? (
                  <Trash2 size={20} color={COLORS.danger} />
                ) : (
                  <LogOut size={20} color={COLORS.danger} />
                )}
              </View>
              <AppText type="bold" className="text-[17px] text-text">
                {isOnlyMember ? "Delete Family" : "Leave Family"}
              </AppText>
            </View>

            <AppText className="text-[14px] text-text-muted leading-[21px] mb-4">
              {isOnlyMember
                ? "You are the only member. Leaving will permanently delete the family and all its content."
                : isOwner && !hasMultipleOwners
                ? "As the only owner you cannot leave while other members exist. Add a co-owner or delete the family."
                : isOwner && hasMultipleOwners
                ? "You will leave the family and lose admin rights. Other owners will remain."
                : "You will lose access to this family circle and all its content."}
            </AppText>

            {canLeave && (
              <TouchableOpacity
                className="bg-danger rounded-[14px] py-[15px] flex-row items-center justify-center gap-2.5"
                onPress={openLeaveModal}
                activeOpacity={0.8}
              >
                {isOnlyMember ? (
                  <Trash2 size={18} color="#FFF" />
                ) : (
                  <LogOut size={18} color="#FFF" />
                )}
                <AppText type="bold" className="text-[15px] text-white">
                  {isOnlyMember ? "Delete Family" : "Exit Family"}
                </AppText>
              </TouchableOpacity>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Remove Owner Modal (now uses removeUser) */}
      <Modal
        visible={showRemoveOwnerModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowRemoveOwnerModal(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setShowRemoveOwnerModal(false)}
        >
          <View style={styles.backdrop} />
        </Pressable>

        <View className="absolute top-0 left-0 right-0 bottom-0 justify-center items-center">
          <View className="w-[85%] bg-modal-background p-5 rounded-[20px] items-center">
            <AppText type="bold" className="text-[18px]">
              Remove Owner?
            </AppText>
            <AppText className="mt-2.5 text-center">
              This user will be removed from the family (including admin
              rights).
            </AppText>

            <TouchableOpacity
              className="bg-danger w-full py-3.5 rounded-[12px] items-center mt-5"
              onPress={handleRemoveUser}
              disabled={removing}
            >
              {removing ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <AppText type="bold" className="text-white">
                  Yes, Remove
                </AppText>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              className="w-full py-3.5 items-center"
              onPress={() => setShowRemoveOwnerModal(false)}
            >
              <AppText type="bold">Cancel</AppText>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Remove Member Modal (same handleRemoveUser) */}
      <Modal
        visible={showRemoveMemberModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowRemoveMemberModal(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setShowRemoveMemberModal(false)}
        >
          <View style={styles.backdrop} />
        </Pressable>

        <View className="absolute top-0 left-0 right-0 bottom-0 justify-center items-center">
          <View className="w-[85%] bg-modal-background p-5 rounded-[20px] items-center">
            <AppText type="bold" className="text-[18px]">
              Remove Member?
            </AppText>
            <AppText className="mt-2.5 text-center">
              This member will be removed from the family.
            </AppText>

            <TouchableOpacity
              className="bg-danger w-full py-3.5 rounded-[12px] items-center mt-5"
              onPress={handleRemoveUser}
              disabled={removing}
            >
              {removing ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <AppText type="bold" className="text-white">
                  Yes, Remove
                </AppText>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              className="w-full py-3.5 items-center"
              onPress={() => setShowRemoveMemberModal(false)}
            >
              <AppText type="bold">Cancel</AppText>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Leave Modal */}
      <Modal
        visible={showLeaveModal}
        transparent
        animationType="none"
        onRequestClose={closeLeaveModal}
      >
        <Pressable style={styles.modalOverlay} onPress={closeLeaveModal}>
          <Animated.View style={[styles.backdrop, { opacity: backdropAnim }]} />
        </Pressable>
        <Animated.View
          className="absolute bottom-0 left-0 right-0 bg-card rounded-tl-[28px] rounded-tr-[28px] px-6 pb-10 pt-3 items-center"
          style={{ transform: [{ translateY: slideAnim }] }}
        >
          <View className="w-10 h-1 rounded-[2px] bg-surface-alt mb-6" />
          <View className="w-16 h-16 rounded-[32px] bg-danger-soft items-center justify-center mb-4.5">
            <AlertTriangle size={32} color={COLORS.danger} />
          </View>
          <AppText type="bold" className="text-[20px] text-text mb-2.5 text-center">
            {isOnlyMember ? "Delete this family?" : "Leave this family?"}
          </AppText>
          <AppText className="text-[14px] text-text-muted text-center leading-[21px] mb-7 px-2">
            {isOnlyMember
              ? "This will permanently delete the family and all data. Cannot be undone."
              : isOwner && hasMultipleOwners
              ? "You will leave the family and lose admin rights. Other owners will remain. This cannot be undone."
              : "You will lose access to all content. This cannot be undone."}
          </AppText>
          <TouchableOpacity
            className="bg-danger w-full py-4 rounded-[16px] items-center mb-3"
            onPress={handleConfirmLeave}
            disabled={leaving}
            activeOpacity={0.85}
          >
            {leaving ? (
              <ActivityIndicator color="#FFF" />
            ) : (
              <AppText type="bold" className="text-[16px] text-white">
                {isOnlyMember ? "Yes, Delete Family" : "Yes, Leave Family"}
              </AppText>
            )}
          </TouchableOpacity>
          <TouchableOpacity className="w-full py-3.5 items-center" onPress={closeLeaveModal}>
            <AppText type="bold" className="text-[15px] text-text-muted">
              Cancel
            </AppText>
          </TouchableOpacity>
        </Animated.View>
      </Modal>

      {/* Transfer Modal */}
      <Modal
        visible={showTransferModal}
        transparent
        animationType="none"
        onRequestClose={closeTransferModal}
      >
        <Pressable style={styles.modalOverlay} onPress={closeTransferModal}>
          <Animated.View
            style={[styles.backdrop, { opacity: transferBackdropAnim }]}
          />
        </Pressable>
        <Animated.View
          className="absolute bottom-0 left-0 right-0 bg-card rounded-tl-[28px] rounded-tr-[28px] px-6 pb-10 pt-3 items-center"
          style={{ transform: [{ translateY: transferSlideAnim }] }}
        >
          <View className="w-10 h-1 rounded-[2px] bg-surface-alt mb-6" />
          <View className="w-16 h-16 rounded-[32px] bg-danger-soft items-center justify-center mb-4.5" style={{ backgroundColor: tc.primarySoft }}>
            <Crown size={32} color={tc.warning} />
          </View>
          <AppText type="bold" className="text-[20px] text-text mb-2.5 text-center">
            Make this member an owner?
          </AppText>
          <AppText className="text-[14px] text-text-muted text-center leading-[21px] mb-7 px-2">
            {selectedNewOwner
              ? `${selectedNewOwner.firstName || ""} ${
                  selectedNewOwner.lastName || ""
                } will become a co-owner with full admin rights. You remain an owner.`
              : ""}
          </AppText>
          <TouchableOpacity
            className="bg-primary w-full py-4 rounded-[16px] items-center mb-3"
            onPress={handleConfirmTransfer}
            disabled={transferring}
            activeOpacity={0.85}
          >
            {transferring ? (
              <ActivityIndicator color={COLORS.black} />
            ) : (
              <AppText
                type="bold"
                className="text-[16px] text-text"
              >
                Yes, Make Owner
              </AppText>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            className="w-full py-3.5 items-center"
            onPress={closeTransferModal}
          >
            <AppText type="bold" className="text-[15px] text-text-muted">
              Cancel
            </AppText>
          </TouchableOpacity>
        </Animated.View>
      </Modal>

      {/* Toast */}
      {showSuccessToast && (
        <View className="absolute bottom-10 left-0 right-0 items-center" pointerEvents="none">
          <Animated.View
            className="flex-row items-center bg-card py-3.5 px-5 rounded-[100px] gap-3 border border-border"
            style={{ transform: [{ translateY: toastAnim }] }}
          >
            <View className="w-7.5 h-7.5 rounded-[15px] bg-success-soft items-center justify-center">
              <CheckCircle2
                size={20}
                color={COLORS.success}
                strokeWidth={2.5}
              />
            </View>
            <AppText type="bold" className="text-[15px] text-text">
              {toastMessage}
            </AppText>
          </Animated.View>
        </View>
      )}
    </SafeAreaView>
  );
};

const useStyles = makeThemedStyles((c) => {
  const { COLORS } = buildPalette(c);
  return {

  modalOverlay: { ...StyleSheet.absoluteFillObject },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.45)",
  },

};
});

export default EditFamily;
