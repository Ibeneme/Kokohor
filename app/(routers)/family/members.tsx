import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Image,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { useLocalSearchParams, useRouter, useFocusEffect } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ChevronLeft,
  ChevronRight,
  Edit2,
  UserPlus,
  UserX,
  UserCheck,
  MoreVertical,
  BellOff,
  Ban,
  MessageCircle,
} from "lucide-react-native";
import { directChatRoomId } from "@/src/utils/directCall";
import { MuteBlockSheet } from "@/src/components/MuteBlockSheet";
import { isUserBlocked, activeSnooze } from "@/src/redux/slices/moderationSlice";
import { AppText } from "@/src/ui/AppText";
import { useSelector, useDispatch } from "react-redux";
import { RootState } from "@/src/redux/store";
import { updateFamilyMember } from "@/src/redux/slices/familyMemberSlice";
import {
  suspendFamilyMember,
  unsuspendFamilyMember,
} from "@/src/redux/slices/familySlice";
import axiosInstance from "@/src/redux/services/axiosInstance";
import { fetchUserProfile } from "@/src/redux/slices/userSlice";
import { useSocket } from "@/src/contexts/SocketProvider";

import { makeThemedStyles } from "@/src/theme/themed";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { appAlert } from "@/src/ui/Dialog";
const ROLES = ["Member", "Moderator", "Admin"] as const;
const ALL_RIGHTS_KEYS = [
  "canManageMembers",
  "canPostNews",
  "canDeleteAnyContent",
  "canCreatePolls",
  "canPostSuggestions",
  "canParticipateInPolls",
  "canMakeDonations",
  "canCommentInteract",
  "isAdmin",
  "isModerator",
] as const;

type Role = (typeof ROLES)[number];

interface Member {
  _id: string;
  userId: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  profilePicture?: string;
  role: string;
  isOnline?: boolean;
  suspended?: boolean;
  uuid?: string | null;
  rights: Record<(typeof ALL_RIGHTS_KEYS)[number], boolean>;
}

interface Conversation {
  _id: string; // roomUuid
  lastMessage: string;
  timestamp: string;
  senderName: string;
  senderId: string;
  receiverId: string;
  unreadCount: number;
  profilePicture?: string;
  isOnline?: boolean;
}

const AVATAR_COLORS = [
  "#FBBF24",
  "#A78BFA",
  "#F472B6",
  "#60A5FA",
  "#34D399",
  "#FB923C",
];

const FamilyMembersPage = () => {
  const styles = useStyles();
  const tc = useTheme().colors;
  const moderation = useSelector((state: RootState) => state.moderation);
  const [muteTarget, setMuteTarget] = useState<{ id: string; name: string } | null>(null);

  const params = useLocalSearchParams<{
    familyName?: string;
    familyId: string;
    members?: string;
  }>();

  const { familyName, familyId, members: membersParam } = params;
  const router = useRouter();
  const dispatch = useDispatch<any>();
  const { user } = useSelector((state: RootState) => state.user);
  const { socket } = useSocket();

  useEffect(() => {
    dispatch(fetchUserProfile());
  }, [dispatch]);

  const [members, setMembers] = useState<Member[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [saving, setSaving] = useState(false);

  const currentUserMember = members.find(
    (m) => m.userId === user?._id || m._id === user?._id
  );
  const myFamilyRole = currentUserMember?.role?.toLowerCase() || "";
  const canEdit = ["admin", "owner"].includes(myFamilyRole);

  // ---------- Fetch conversations (same as Inbox) ----------
  const fetchConversations = useCallback(() => {
    if (socket && user?._id) {
      socket.emit("get_conversations", { userId: user._id });
    }
  }, [socket, user?._id]);

  useFocusEffect(
    useCallback(() => {
      fetchConversations();
    }, [fetchConversations])
  );

  useEffect(() => {
    if (!socket || !user?._id) return;

    const onConversationsList = (data: Conversation[]) => {
      setConversations(data || []);
    };

    socket.on("conversations_list", onConversationsList);

    return () => {
      socket.off("conversations_list", onConversationsList);
    };
  }, [socket, user?._id]);

  // ---------- Members helpers ----------
  const normalizeMembers = (data: any[]) => {
    return data.map((m: any) => {
      const role = m.role ?? "Member";
      const baseRights = Object.fromEntries(
        ALL_RIGHTS_KEYS.map((k) => [k, false])
      ) as Record<(typeof ALL_RIGHTS_KEYS)[number], boolean>;

      return {
        ...m,
        userId: m.userId || m._id,
        role,
        suspended: m.suspended || false,
        rights: {
          ...baseRights,
          ...m.rights,
          isAdmin: role.toLowerCase() === "admin",
          isModerator: role.toLowerCase() === "moderator",
        },
      };
    });
  };

  const fetchFamilyMembers = useCallback(async () => {
    setError(null);

    if (membersParam && !refreshing) {
      try {
        const parsed = JSON.parse(membersParam);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMembers(normalizeMembers(parsed));
          setLoading(false);
        }
      } catch (e) {
        console.error("Failed to parse members param", e);
      }
    }

    if (!familyId) {
      setLoading(false);
      return;
    }

    try {
      const res = await axiosInstance.post("/family-members/get-members", {
        familyId,
      });
      if (res.data.members && res.data.members.length > 0) {
        setMembers(normalizeMembers(res.data.members));
      } else if (members.length === 0) {
        setError("No members found.");
      }
    } catch (err: any) {
      if (members.length === 0) setError("Failed to load members.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [familyId, membersParam, refreshing, members.length]);

  useEffect(() => {
    fetchFamilyMembers();
  }, [fetchFamilyMembers]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchFamilyMembers();
    fetchConversations();
  };

  const handleToggleSuspension = async (member: Member) => {
    const actionLabel = member.suspended ? "unsuspend" : "suspend";
    const targetUserId = member.userId || member._id;

    appAlert(
      "Confirm Action",
      `Are you sure you want to ${actionLabel} ${member.firstName}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Confirm",
          style: member.suspended ? "default" : "destructive",
          onPress: async () => {
            try {
              if (member.suspended) {
                await dispatch(
                  unsuspendFamilyMember({ familyId, userId: targetUserId })
                ).unwrap();
              } else {
                await dispatch(
                  suspendFamilyMember({ familyId, userId: targetUserId })
                ).unwrap();
              }
              setMembers((prev) =>
                prev.map((m) =>
                  m._id === member._id || m.userId === targetUserId
                    ? { ...m, suspended: !m.suspended }
                    : m
                )
              );
              appAlert("Success", `User has been ${actionLabel}ed.`);
            } catch (err: any) {
              appAlert(
                "Error",
                typeof err === "string" ? err : `Failed to ${actionLabel} user.`
              );
            }
          },
        },
      ]
    );
  };

  // ---------- Open chat (reuse conversation room + isOnline) ----------
  const handleMemberPress = (member: Member) => {
    if (member.suspended) {
      appAlert("Access Denied", "You cannot message a suspended member.");
      return;
    }

    const receiverId = member.userId || member._id;
    const receiverName = `${member.firstName || ""} ${
      member.lastName || ""
    }`.trim();

    // Look for an existing conversation with this member
    const existingConv = conversations.find(
      (c) =>
        c.senderId === receiverId ||
        c.receiverId === receiverId ||
        String(c.senderId) === String(receiverId)
    );

    // Same room id as every other way into a 1-1 chat (Inbox, New message,
    // profile), so a member opened from here continues the existing thread.
    // This used to join the ids with "-" instead of "_", which opened a
    // second, empty conversation with the same person.
    const roomUuid =
      existingConv?._id ||
      (user?._id ? directChatRoomId(String(user._id), String(receiverId)) : member.uuid);

    // Prefer isOnline from conversations list, then from member object
    const isOnline =
      typeof existingConv?.isOnline === "boolean"
        ? existingConv.isOnline
        : !!member.isOnline;

    router.push({
      pathname: "/(routers)/messages/chat",
      params: {
        uuid: roomUuid,
        senderId: user?._id,
        senderName: `${user?.firstName || ""} ${user?.lastName || ""}`.trim(),
        receiverId,
        receiverName,
        receiverProfilePicture:
          existingConv?.profilePicture || member.profilePicture || "",
        isOnline: isOnline ? "true" : "false",
      },
    });
  };

  const handleRoleChange = (memberId: string, newRole: Role) => {
    setMembers((prev) =>
      prev.map((m) =>
        m._id === memberId
          ? {
              ...m,
              role: newRole,
              rights: {
                ...m.rights,
                isAdmin: newRole === "Admin",
                isModerator: newRole === "Moderator",
              },
            }
          : m
      )
    );
  };

  const saveAllChanges = useCallback(async () => {
    if (!familyId) return;
    setSaving(true);
    try {
      const updates = members
        .filter((m) => user?._id !== m.userId && user?._id !== m._id)
        .map((member) =>
          dispatch(
            updateFamilyMember({
              memberId: member._id,
              familyId,
              role: member.role.toLowerCase(),
              rights: member.rights,
              userId: member.userId,
            })
          ).unwrap()
        );
      await Promise.all(updates);
      setEditMode(false);
      appAlert("Success", "All changes have been saved.");
    } catch (err) {
      appAlert("Error", "Failed to save changes.");
    } finally {
      setSaving(false);
    }
  }, [members, familyId, user?._id, dispatch]);

  const getInitials = (m: Member) =>
    `${m.firstName?.[0] || ""}${m.lastName?.[0] || ""}`.toUpperCase() || "?";

  if (loading && !refreshing) {
    return (
      <View style={styles.loaderContainer}>
        <ActivityIndicator size="large" color={tc.primary} />
        <AppText style={{ marginTop: 12, color: tc.textMuted }}>
          Loading members...
        </AppText>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.headerBtn}
        >
          <ChevronLeft size={24} color={tc.text} />
        </TouchableOpacity>

        {canEdit ? (
          <TouchableOpacity
            onPress={() => setEditMode(!editMode)}
            style={[styles.headerBtn, editMode && styles.headerBtnActive]}
          >
            <Edit2 size={20} color={editMode ? tc.primary : tc.text} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 42 }} />
        )}
      </View>

      {/* Floating Add (visual only for now) */}
      {canEdit && (
        <TouchableOpacity style={styles.fab} activeOpacity={0.85}>
          <UserPlus size={22} color={tc.text} />
        </TouchableOpacity>
      )}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={tc.primary}
          />
        }
      >
        {/* Avatar Stack Hero */}
        <View style={styles.hero}>
          <View style={styles.stackRow}>
            {members.slice(0, 5).map((m, i) => (
              <View
                key={m._id}
                style={[
                  styles.stackAvatar,
                  {
                    backgroundColor: AVATAR_COLORS[i % AVATAR_COLORS.length],
                    marginLeft: i === 0 ? 0 : -14,
                    zIndex: 5 - i,
                  },
                ]}
              >
                {m.profilePicture ? (
                  <Image
                    source={{ uri: m.profilePicture }}
                    style={styles.stackImg}
                  />
                ) : (
                  <AppText type="bold" style={styles.stackInitials}>
                    {getInitials(m)}
                  </AppText>
                )}
              </View>
            ))}
          </View>

          <AppText type="bold" style={styles.heroTitle}>
            {familyName || "Family"}
          </AppText>
          <AppText style={styles.heroSub}>
            {members.length} member{members.length !== 1 ? "s" : ""}
          </AppText>
        </View>

        {editMode && (
          <TouchableOpacity
            style={[styles.saveBtn, saving && { opacity: 0.6 }]}
            onPress={saveAllChanges}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator size="small" color={tc.text} />
            ) : (
              <AppText type="bold" style={styles.saveBtnText}>
                Save Changes
              </AppText>
            )}
          </TouchableOpacity>
        )}

        {error && members.length === 0 && (
          <AppText style={styles.errorText}>{error}</AppText>
        )}

        {/* Members List – Apple style */}
        <View style={styles.listCard}>
          {members.map((member, index) => {
            const isMe =
              user?._id === member.userId || user?._id === member._id;
            const canEditThis = editMode && !isMe && canEdit;
            const isLast = index === members.length - 1;

            // Resolve online status from conversations if available
            const memberId = member.userId || member._id;
            const conv = conversations.find(
              (c) =>
                c.senderId === memberId ||
                String(c.senderId) === String(memberId)
            );
            const showOnline =
              typeof conv?.isOnline === "boolean"
                ? conv.isOnline
                : !!member.isOnline;

            return (
              <View key={member._id}>
                <TouchableOpacity
                  style={styles.memberRow}
                  activeOpacity={0.7}
                  onPress={() => {
                    if (!editMode && !isMe && !member.suspended) {
                      handleMemberPress(member);
                    }
                  }}
                >
                  {/* Avatar */}
                  <View
                    style={[
                      styles.rowAvatar,
                      {
                        backgroundColor:
                          AVATAR_COLORS[index % AVATAR_COLORS.length],
                      },
                    ]}
                  >
                    {member.profilePicture ? (
                      <Image
                        source={{ uri: member.profilePicture }}
                        style={styles.rowAvatarImg}
                      />
                    ) : (
                      <AppText type="bold" style={styles.rowInitials}>
                        {getInitials(member)}
                      </AppText>
                    )}
                    {/* Online green dot */}
                    {showOnline && !member.suspended && (
                      <View style={styles.onlineDot} />
                    )}
                  </View>

                  {/* Info */}
                  <View style={styles.rowInfo}>
                    <AppText
                      type="bold"
                      style={[
                        styles.rowName,
                        member.suspended && styles.suspendedText,
                      ]}
                    >
                      {member.firstName} {member.lastName}
                      {isMe ? " (You)" : ""}
                    </AppText>
                    <AppText style={styles.rowRole}>
                      {member.suspended
                        ? "Suspended"
                        : showOnline
                        ? "Online"
                        : member.role}
                    </AppText>
                  </View>

                  {/* Chevron / actions */}
                  {!editMode && !isMe && !member.suspended && (
                    <TouchableOpacity
                      hitSlop={10}
                      style={{ paddingHorizontal: 6 }}
                      onPress={() => handleMemberPress(member)}
                      accessibilityRole="button"
                      accessibilityLabel={`Message ${member.firstName || "member"}`}
                    >
                      <MessageCircle size={19} color={tc.primary} />
                    </TouchableOpacity>
                  )}
                  {!editMode && !isMe && (
                    <TouchableOpacity
                      hitSlop={10}
                      style={{ paddingHorizontal: 6 }}
                      onPress={() =>
                        setMuteTarget({
                          id: String(memberId),
                          name: `${member.firstName || ""} ${member.lastName || ""}`.trim(),
                        })
                      }
                    >
                      {isUserBlocked(moderation, String(memberId)) ? (
                        <Ban size={17} color={tc.danger} />
                      ) : activeSnooze(moderation, "user", String(memberId)) ? (
                        <BellOff size={17} color={tc.textMuted} />
                      ) : (
                        <MoreVertical size={17} color={tc.placeholder} />
                      )}
                    </TouchableOpacity>
                  )}
                  {!editMode && <ChevronRight size={18} color={tc.placeholder} />}
                </TouchableOpacity>

                {/* Edit Mode extras */}
                {canEditThis && (
                  <View style={styles.editSection}>
                    <View style={styles.roleRow}>
                      {ROLES.map((r) => (
                        <TouchableOpacity
                          key={r}
                          onPress={() => handleRoleChange(member._id, r)}
                          style={[
                            styles.roleChip,
                            member.role === r && styles.roleChipActive,
                          ]}
                        >
                          <AppText
                            style={[
                              styles.roleChipText,
                              member.role === r && styles.roleChipTextActive,
                            ]}
                          >
                            {r}
                          </AppText>
                        </TouchableOpacity>
                      ))}
                    </View>

                    <TouchableOpacity
                      style={[
                        styles.suspendBtn,
                        member.suspended && styles.unsuspendBtn,
                      ]}
                      onPress={() => handleToggleSuspension(member)}
                    >
                      {member.suspended ? (
                        <>
                          <UserCheck size={16} color={tc.success} />
                          <AppText style={styles.unsuspendText}>
                            Unsuspend
                          </AppText>
                        </>
                      ) : (
                        <>
                          <UserX size={16} color={tc.danger} />
                          <AppText style={styles.suspendText}>Suspend</AppText>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>
                )}

                {!isLast && <View style={styles.divider} />}
              </View>
            );
          })}
        </View>

        <AppText style={styles.footerNote}>
          See what family members can access and share, and manage roles &
          permissions.
        </AppText>
      </ScrollView>
    <MuteBlockSheet
        visible={!!muteTarget}
        onClose={() => setMuteTarget(null)}
        targetType="user"
        targetId={muteTarget?.id}
        targetName={muteTarget?.name}
      />
    </SafeAreaView>
  );
};

const useStyles = makeThemedStyles((c) => {
  return {
  container: {
    flex: 1,
    backgroundColor: c.surface,
  },
  loaderContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: c.surfaceAlt,
  },

  // Header
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  headerBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: c.card,
    alignItems: "center",
    justifyContent: "center",
  },
  headerBtnActive: {
    backgroundColor: c.primarySoft,
  },

  // FAB
  fab: {
    position: "absolute",
    top: 58,
    right: 20,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: c.card,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 10,
  },

  scrollContent: {
    paddingBottom: 48,
  },

  // Hero
  hero: {
    alignItems: "center",
    paddingTop: 12,
    paddingBottom: 28,
  },
  stackRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 18,
  },
  stackAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 3,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  stackImg: {
    width: "100%",
    height: "100%",
  },
  stackInitials: {
    fontSize: 16,
    color: c.text,
  },
  heroTitle: {
    fontSize: 28,
    color: c.text,
    letterSpacing: -0.5,
  },
  heroSub: {
    fontSize: 15,
    color: c.textMuted,
    marginTop: 4,
  },

  // Save
  saveBtn: {
    marginHorizontal: 20,
    marginBottom: 16,
    backgroundColor: c.primary,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: "center",
  },
  saveBtnText: {
    color: c.text,
    fontSize: 16,
  },

  // List Card
  listCard: {
    marginHorizontal: 16,
    backgroundColor: c.card,
    borderRadius: 18,
    overflow: "hidden",
  },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  rowAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    position: "relative",
  },
  rowAvatarImg: {
    width: "100%",
    height: "100%",
  },
  rowInitials: {
    fontSize: 15,
    color: c.text,
  },
  onlineDot: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: c.success,
    borderWidth: 2,
    borderColor: c.card,
  },
  rowInfo: {
    flex: 1,
    marginLeft: 14,
  },
  rowName: {
    fontSize: 16,
    color: c.text,
  },
  rowRole: {
    fontSize: 13,
    color: c.textMuted,
    marginTop: 2,
  },
  suspendedText: {
    color: c.placeholder,
    textDecorationLine: "line-through",
  },
  divider: {
    height: 1,
    backgroundColor: c.surfaceAlt,
    marginLeft: 74,
  },

  // Edit extras
  editSection: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  roleRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 10,
  },
  roleChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: c.surfaceAlt,
    alignItems: "center",
  },
  roleChipActive: {
    backgroundColor: c.primary,
  },
  roleChipText: {
    fontSize: 13,
    color: c.textMuted,
    fontWeight: "600",
  },
  roleChipTextActive: {
    color: c.text,
  },
  suspendBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: c.dangerSoft,
  },
  unsuspendBtn: {
    backgroundColor: c.successSoft,
  },
  suspendText: {
    color: c.danger,
    fontWeight: "600",
    fontSize: 13,
  },
  unsuspendText: {
    color: c.success,
    fontWeight: "600",
    fontSize: 13,
  },

  footerNote: {
    textAlign: "center",
    fontSize: 13,
    color: c.placeholder,
    marginTop: 20,
    marginHorizontal: 32,
    lineHeight: 18,
  },
  errorText: {
    textAlign: "center",
    color: c.danger,
    marginTop: 20,
  },
};
});

export default FamilyMembersPage;
