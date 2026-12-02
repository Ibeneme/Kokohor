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
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.headerBtn}
          >
            <ChevronLeft size={24} color={COLORS.black} />
          </TouchableOpacity>
        </View>
        <View
          style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
        >
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.headerBtn}
          >
            <ChevronLeft size={24} color={COLORS.black} />
          </TouchableOpacity>
          <AppText type="bold" style={styles.headerTitle}>
            Family Settings
          </AppText>
          <View style={{ width: 42 }} />
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {/* Family photo */}
          <View style={[styles.card, { alignItems: "center" }]}>
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={!isOwner || photoBusy}
              onPress={pickFamilyPhoto}
            >
              <FamilyAvatar name={familyName} photo={familyPhoto} seed={familyId} size={96} />
              {isOwner && (
                <View
                  style={{
                    position: "absolute",
                    right: 0,
                    bottom: 0,
                    width: 32,
                    height: 32,
                    borderRadius: 16,
                    backgroundColor: COLORS.primary,
                    alignItems: "center",
                    justifyContent: "center",
                    borderWidth: 2,
                    borderColor: tc.card,
                  }}
                >
                  {photoBusy ? (
                    <ActivityIndicator size="small" color={tc.primaryText} />
                  ) : (
                    <Camera size={15} color={tc.primaryText} />
                  )}
                </View>
              )}
            </TouchableOpacity>
            <AppText type="bold" style={[styles.cardTitle, { marginTop: 12 }]}>
              Family photo
            </AppText>
            <AppText style={{ color: COLORS.textGrey, fontSize: 13, marginTop: 4, textAlign: "center" }}>
              {isOwner
                ? "Shown on your family's chat, profile and invites."
                : "Only the family owner can change the photo."}
            </AppText>
            {isOwner && !!familyPhoto && !photoBusy && (
              <TouchableOpacity onPress={clearFamilyPhoto} style={{ marginTop: 10 }}>
                <AppText type="bold" style={{ color: COLORS.danger, fontSize: 13 }}>
                  Remove photo
                </AppText>
              </TouchableOpacity>
            )}
          </View>

          {/* Edit Name */}
          {isOwner && (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={styles.iconBox}>
                  <Pencil size={20} color={COLORS.black} />
                </View>
                <AppText type="bold" style={styles.cardTitle}>
                  Edit Family Name
                </AppText>
              </View>

              <AppText style={styles.label}>Family Name</AppText>
              <TextInput
                style={styles.input}
                value={familyName}
                onChangeText={setFamilyName}
                placeholder="Enter family name"
                placeholderTextColor={COLORS.muted}
                maxLength={60}
                autoCapitalize="words"
              />

              <TouchableOpacity
                style={[
                  styles.saveBtn,
                  (!hasChanges || saving) && styles.saveBtnDisabled,
                ]}
                onPress={handleSaveName}
                disabled={!hasChanges || saving}
                activeOpacity={0.8}
              >
                {saving ? (
                  <ActivityIndicator color={COLORS.black} />
                ) : (
                  <AppText type="bold" style={styles.saveBtnText}>
                    Save Changes
                  </AppText>
                )}
              </TouchableOpacity>
            </View>
          )}

          {/* Current Owners */}
          {isOwner && owners.length > 0 && (
            <View style={[styles.card, { marginTop: 20 }]}>
              <View style={styles.cardHeader}>
                <View style={[styles.iconBox, { backgroundColor: tc.primarySoft }]}>
                  <Crown size={20} color={tc.warning} />
                </View>
                <AppText type="bold" style={styles.cardTitle}>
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
                  <View key={o._id || idx} style={styles.memberRow}>
                    <View style={styles.memberLeft}>
                      {avatar ? (
                        <Image source={{ uri: avatar }} style={styles.avatar} />
                      ) : (
                        <View style={styles.avatarPlaceholder}>
                          <AppText type="bold" style={styles.avatarInitial}>
                            {(o.firstName?.[0] || "O").toUpperCase()}
                          </AppText>
                        </View>
                      )}
                      <View>
                        <AppText type="bold" style={styles.memberName}>
                          {name}
                          {isMe ? " (You)" : ""}
                        </AppText>
                        <AppText style={styles.memberEmail}>
                          {o.email || "Owner"}
                        </AppText>
                      </View>
                    </View>

                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <View style={styles.ownerBadge}>
                        <Crown size={14} color={tc.warning} />
                        <AppText type="bold" style={styles.ownerBadgeText}>
                          Admin
                        </AppText>
                      </View>

                      {canRemoveThisOwner && (
                        <TouchableOpacity
                          style={styles.removeBtn}
                          onPress={() => {
                            setSelectedTarget(o);
                            setShowRemoveOwnerModal(true);
                          }}
                          activeOpacity={0.7}
                        >
                          <AppText type="bold" style={styles.removeBtnText}>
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
            <View style={[styles.card, { marginTop: 20 }]}>
              <View style={styles.cardHeader}>
                <View style={[styles.iconBox, { backgroundColor: tc.accentSoft }]}>
                  <UserPlus size={20} color="#4F46E5" />
                </View>
                <AppText type="bold" style={styles.cardTitle}>
                  Family Members ({regularMembers.length})
                </AppText>
              </View>

              {regularMembers.map((item) => {
                const name =
                  `${item.firstName || ""} ${item.lastName || ""}`.trim() ||
                  "Member";
                const avatar = item.profilePicture;
                return (
                  <View key={item._id || item.userId} style={styles.memberRow}>
                    <View style={styles.memberLeft}>
                      {avatar ? (
                        <Image source={{ uri: avatar }} style={styles.avatar} />
                      ) : (
                        <View style={styles.avatarPlaceholder}>
                          <AppText type="bold" style={styles.avatarInitial}>
                            {(item.firstName?.[0] || "?").toUpperCase()}
                          </AppText>
                        </View>
                      )}
                      <View>
                        <AppText type="bold" style={styles.memberName}>
                          {name}
                        </AppText>
                        <AppText style={styles.memberEmail}>
                          {item.email || "Member"}
                        </AppText>
                      </View>
                    </View>

                    <TouchableOpacity
                      style={styles.removeBtn}
                      onPress={() => {
                        setSelectedTarget(item);
                        setShowRemoveMemberModal(true);
                      }}
                      activeOpacity={0.7}
                    >
                      <AppText type="bold" style={styles.removeBtnText}>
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
            <View style={[styles.card, { marginTop: 20 }]}>
              <View style={styles.cardHeader}>
                <View style={[styles.iconBox, { backgroundColor: tc.primarySoft }]}>
                  <UserPlus size={20} color={tc.warning} />
                </View>
                <AppText type="bold" style={styles.cardTitle}>
                  Add Admin
                </AppText>
              </View>

              <AppText style={styles.leaveDescription}>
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
                    style={styles.memberRow}
                    onPress={() => openTransferModal(item)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.memberLeft}>
                      {avatar ? (
                        <Image source={{ uri: avatar }} style={styles.avatar} />
                      ) : (
                        <View style={styles.avatarPlaceholder}>
                          <AppText type="bold" style={styles.avatarInitial}>
                            {(item.firstName?.[0] || "?").toUpperCase()}
                          </AppText>
                        </View>
                      )}
                      <View>
                        <AppText type="bold" style={styles.memberName}>
                          {name || "Unknown"}
                        </AppText>
                        <AppText style={styles.memberEmail}>
                          {item.email || "Member"}
                        </AppText>
                      </View>
                    </View>

                    <View style={styles.giveOwnerBtn}>
                      <UserPlus size={16} color={COLORS.black} />
                      <AppText type="bold" style={styles.giveOwnerText}>
                        Make Admin
                      </AppText>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Leave / Delete */}
          <View style={[styles.card, { marginTop: 20 }]}>
            <View style={styles.cardHeader}>
              <View style={[styles.iconBox, { backgroundColor: tc.dangerSoft }]}>
                {isOnlyMember ? (
                  <Trash2 size={20} color={COLORS.danger} />
                ) : (
                  <LogOut size={20} color={COLORS.danger} />
                )}
              </View>
              <AppText type="bold" style={styles.cardTitle}>
                {isOnlyMember ? "Delete Family" : "Leave Family"}
              </AppText>
            </View>

            <AppText style={styles.leaveDescription}>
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
                style={styles.leaveBtn}
                onPress={openLeaveModal}
                activeOpacity={0.8}
              >
                {isOnlyMember ? (
                  <Trash2 size={18} color="#FFF" />
                ) : (
                  <LogOut size={18} color="#FFF" />
                )}
                <AppText type="bold" style={styles.leaveBtnText}>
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

        <View style={styles.centerModal}>
          <View style={styles.modalCard}>
            <AppText type="bold" style={{ fontSize: 18 }}>
              Remove Owner?
            </AppText>
            <AppText style={{ marginTop: 10, textAlign: "center" }}>
              This user will be removed from the family (including admin
              rights).
            </AppText>

            <TouchableOpacity
              style={styles.confirmDangerBtn}
              onPress={handleRemoveUser}
              disabled={removing}
            >
              {removing ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <AppText type="bold" style={{ color: "#fff" }}>
                  Yes, Remove
                </AppText>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelBtn}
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

        <View style={styles.centerModal}>
          <View style={styles.modalCard}>
            <AppText type="bold" style={{ fontSize: 18 }}>
              Remove Member?
            </AppText>
            <AppText style={{ marginTop: 10, textAlign: "center" }}>
              This member will be removed from the family.
            </AppText>

            <TouchableOpacity
              style={styles.confirmDangerBtn}
              onPress={handleRemoveUser}
              disabled={removing}
            >
              {removing ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <AppText type="bold" style={{ color: "#fff" }}>
                  Yes, Remove
                </AppText>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelBtn}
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
          style={[
            styles.bottomSheet,
            { transform: [{ translateY: slideAnim }] },
          ]}
        >
          <View style={styles.sheetHandle} />
          <View style={styles.warningIcon}>
            <AlertTriangle size={32} color={COLORS.danger} />
          </View>
          <AppText type="bold" style={styles.sheetTitle}>
            {isOnlyMember ? "Delete this family?" : "Leave this family?"}
          </AppText>
          <AppText style={styles.sheetSubtitle}>
            {isOnlyMember
              ? "This will permanently delete the family and all data. Cannot be undone."
              : isOwner && hasMultipleOwners
              ? "You will leave the family and lose admin rights. Other owners will remain. This cannot be undone."
              : "You will lose access to all content. This cannot be undone."}
          </AppText>
          <TouchableOpacity
            style={styles.confirmLeaveBtn}
            onPress={handleConfirmLeave}
            disabled={leaving}
            activeOpacity={0.85}
          >
            {leaving ? (
              <ActivityIndicator color="#FFF" />
            ) : (
              <AppText type="bold" style={styles.confirmLeaveText}>
                {isOnlyMember ? "Yes, Delete Family" : "Yes, Leave Family"}
              </AppText>
            )}
          </TouchableOpacity>
          <TouchableOpacity style={styles.cancelBtn} onPress={closeLeaveModal}>
            <AppText type="bold" style={styles.cancelText}>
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
          style={[
            styles.bottomSheet,
            { transform: [{ translateY: transferSlideAnim }] },
          ]}
        >
          <View style={styles.sheetHandle} />
          <View style={[styles.warningIcon, { backgroundColor: tc.primarySoft }]}>
            <Crown size={32} color={tc.warning} />
          </View>
          <AppText type="bold" style={styles.sheetTitle}>
            Make this member an owner?
          </AppText>
          <AppText style={styles.sheetSubtitle}>
            {selectedNewOwner
              ? `${selectedNewOwner.firstName || ""} ${
                  selectedNewOwner.lastName || ""
                } will become a co-owner with full admin rights. You remain an owner.`
              : ""}
          </AppText>
          <TouchableOpacity
            style={[
              styles.confirmLeaveBtn,
              { backgroundColor: COLORS.primary },
            ]}
            onPress={handleConfirmTransfer}
            disabled={transferring}
            activeOpacity={0.85}
          >
            {transferring ? (
              <ActivityIndicator color={COLORS.black} />
            ) : (
              <AppText
                type="bold"
                style={[styles.confirmLeaveText, { color: COLORS.black }]}
              >
                Yes, Make Owner
              </AppText>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.cancelBtn}
            onPress={closeTransferModal}
          >
            <AppText type="bold" style={styles.cancelText}>
              Cancel
            </AppText>
          </TouchableOpacity>
        </Animated.View>
      </Modal>

      {/* Toast */}
      {showSuccessToast && (
        <View style={styles.toastOverlay} pointerEvents="none">
          <Animated.View
            style={[styles.toast, { transform: [{ translateY: toastAnim }] }]}
          >
            <View style={styles.toastIcon}>
              <CheckCircle2
                size={20}
                color={COLORS.success}
                strokeWidth={2.5}
              />
            </View>
            <AppText type="bold" style={styles.toastText}>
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
  container: { flex: 1, backgroundColor: COLORS.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: COLORS.surface,
  },
  headerBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: COLORS.background,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 17, color: COLORS.black },
  content: { padding: 20, paddingBottom: 40 },

  card: { backgroundColor: COLORS.surface, borderRadius: 22, padding: 20 },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 20,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: c.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: { fontSize: 17, color: COLORS.black },
  label: { fontSize: 13, color: COLORS.textGrey, marginBottom: 8 },
  input: {
    backgroundColor: COLORS.background,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: COLORS.black,
    borderWidth: 1.5,
    borderColor: COLORS.border,
  },
  saveBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 16,
  },
  saveBtnDisabled: { opacity: 0.45 },
  saveBtnText: { fontSize: 16, color: COLORS.black },

  leaveDescription: {
    fontSize: 14,
    color: COLORS.textGrey,
    lineHeight: 21,
    marginBottom: 16,
  },
  leaveBtn: {
    backgroundColor: COLORS.danger,
    borderRadius: 14,
    paddingVertical: 15,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  leaveBtnText: { fontSize: 15, color: "#FFF" },

  memberRow: {

    justifyContent: "space-between",
    paddingVertical: 12,
    gap: 16,
  },
  memberLeft: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitial: { fontSize: 18, color: COLORS.black },
  memberName: { fontSize: 15, color: COLORS.black },
  memberEmail: { fontSize: 13, color: COLORS.textGrey, marginTop: 2 },
  giveOwnerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: c.primarySoft,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderRadius: 10,
  },
  giveOwnerText: { fontSize: 13, color: COLORS.black },
  ownerBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: c.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  ownerBadgeText: { fontSize: 12, color: c.warning },

  modalOverlay: { ...StyleSheet.absoluteFillObject },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  bottomSheet: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 24,
    paddingBottom: 40,
    paddingTop: 12,
    alignItems: "center",
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.surfaceAlt,
    marginBottom: 24,
  },
  warningIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: c.dangerSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },
  sheetTitle: {
    fontSize: 20,
    color: COLORS.black,
    marginBottom: 10,
    textAlign: "center",
  },
  sheetSubtitle: {
    fontSize: 14,
    color: COLORS.textGrey,
    textAlign: "center",
    lineHeight: 21,
    marginBottom: 28,
    paddingHorizontal: 8,
  },
  confirmLeaveBtn: {
    backgroundColor: COLORS.danger,
    width: "100%",
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: "center",
    marginBottom: 12,
  },
  confirmLeaveText: { fontSize: 16, color: "#FFF" },
  cancelBtn: { width: "100%", paddingVertical: 14, alignItems: "center" },
  cancelText: { fontSize: 15, color: COLORS.textGrey },

  toastOverlay: {
    position: "absolute",
    bottom: 40,
    left: 0,
    right: 0,
    alignItems: "center",
  },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.card,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 100,
    gap: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 10,
    borderWidth: 1,
    borderColor: c.border,
  },
  toastIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: c.successSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  toastText: { fontSize: 15, color: COLORS.black },

  centerModal: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "center",
    alignItems: "center",
  },
  modalCard: {
    width: "85%",
    backgroundColor: c.modalBackground,
    padding: 20,
    borderRadius: 20,
    alignItems: "center",
  },
  confirmDangerBtn: {
    backgroundColor: c.danger,
    width: "100%",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 20,
  },
  removeBtn: {
    backgroundColor: c.dangerSoft,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderRadius: 10,
    alignItems:'center'
  },
  removeBtnText: {
    color: c.danger,
    fontSize: 12,
  },
};
});

export default EditFamily;
