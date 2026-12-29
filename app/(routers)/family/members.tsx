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
      <View className="flex-1 justify-center items-center bg-surface-alt">
        <ActivityIndicator size="large" color={tc.primary} />
        <AppText className="mt-3" style={{ color: tc.textMuted }}>
          Loading members...
        </AppText>
      </View>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-surface" edges={["top"]}>
      {/* Header */}
      <View className="flex-row justify-between items-center px-4 py-2">
        <TouchableOpacity
          onPress={() => router.back()}
          className="w-10.5 h-10.5 rounded-[21px] bg-card items-center justify-center"
        >
          <ChevronLeft size={24} color={tc.text} />
        </TouchableOpacity>

        {canEdit ? (
          <TouchableOpacity
            onPress={() => setEditMode(!editMode)}
            className={`w-10.5 h-10.5 rounded-[21px] items-center justify-center ${editMode ? "bg-primary-soft" : "bg-card"}`}
          >
            <Edit2 size={20} color={editMode ? tc.primary : tc.text} />
          </TouchableOpacity>
        ) : (
          <View className="w-10.5" />
        )}
      </View>

      {/* Floating Add (visual only for now) */}
      {canEdit && (
        <TouchableOpacity className="absolute top-14.5 right-5 w-12 h-12 rounded-[24px] bg-card items-center justify-center z-10" activeOpacity={0.85}>
          <UserPlus size={22} color={tc.text} />
        </TouchableOpacity>
      )}

      <ScrollView
        contentContainerClassName="pb-12"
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
        <View className="items-center pt-3 pb-7">
          <View className="flex-row items-center mb-4.5">
            {members.slice(0, 5).map((m, i) => (
              <View
                key={m._id}
                className={`w-13 h-13 rounded-[26px] border-3 border-border items-center justify-center overflow-hidden ${i === 0 ? "ml-0" : "-ml-3.5"}`}
                style={{ backgroundColor: AVATAR_COLORS[i % AVATAR_COLORS.length], zIndex: 5 - i }}
              >
                {m.profilePicture ? (
                  <Image
                    source={{ uri: m.profilePicture }}
                    className="w-full h-full"
                  />
                ) : (
                  <AppText type="bold" className="text-[16px] text-text">
                    {getInitials(m)}
                  </AppText>
                )}
              </View>
            ))}
          </View>

          <AppText type="bold" className="text-[28px] text-text tracking-[-0.5px]">
            {familyName || "Family"}
          </AppText>
          <AppText className="text-[15px] text-text-muted mt-1">
            {members.length} member{members.length !== 1 ? "s" : ""}
          </AppText>
        </View>

        {editMode && (
          <TouchableOpacity
            className={`mx-5 mb-4 bg-primary py-3.5 rounded-[14px] items-center ${saving ? "opacity-60" : ""}`}
            onPress={saveAllChanges}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator size="small" color={tc.text} />
            ) : (
              <AppText type="bold" className="text-text text-[16px]">
                Save Changes
              </AppText>
            )}
          </TouchableOpacity>
        )}

        {error && members.length === 0 && (
          <AppText className="text-center text-danger mt-5">{error}</AppText>
        )}

        {/* Members List – Apple style */}
        <View className="mx-4 bg-card rounded-[18px] overflow-hidden">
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
                  className="flex-row items-center py-3.5 px-4"
                  activeOpacity={0.7}
                  onPress={() => {
                    if (!editMode && !isMe && !member.suspended) {
                      handleMemberPress(member);
                    }
                  }}
                >
                  {/* Avatar */}
                  <View
                    className="w-11 h-11 rounded-[22px] items-center justify-center overflow-hidden relative"
                    style={{
                        backgroundColor:
                          AVATAR_COLORS[index % AVATAR_COLORS.length],
                      }}
                  >
                    {member.profilePicture ? (
                      <Image
                        source={{ uri: member.profilePicture }}
                        className="w-full h-full"
                      />
                    ) : (
                      <AppText type="bold" className="text-[15px] text-text">
                        {getInitials(member)}
                      </AppText>
                    )}
                    {/* Online green dot */}
                    {showOnline && !member.suspended && (
                      <View className="absolute bottom-0 right-0 w-3 h-3 rounded-[6px] bg-success border-2 border-card" />
                    )}
                  </View>

                  {/* Info */}
                  <View className="flex-1 ml-3.5">
                    <AppText
                      type="bold"
                      className={`text-[16px] ${member.suspended ? "text-placeholder" : "text-text"} ${member.suspended ? "line-through" : ""}`}
                    >
                      {member.firstName} {member.lastName}
                      {isMe ? " (You)" : ""}
                    </AppText>
                    <AppText className="text-[13px] text-text-muted mt-0.5">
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
                      className="px-1.5"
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
                      className="px-1.5"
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
                  <View className="px-4 pb-4">
                    <View className="flex-row gap-2 mb-2.5">
                      {ROLES.map((r) => (
                        <TouchableOpacity
                          key={r}
                          onPress={() => handleRoleChange(member._id, r)}
                          className={`flex-1 py-2 rounded-[10px] items-center ${member.role === r ? "bg-primary" : "bg-surface-alt"}`}
                        >
                          <AppText
                            className={`text-[13px] font-semibold ${member.role === r ? "text-text" : "text-text-muted"}`}
                          >
                            {r}
                          </AppText>
                        </TouchableOpacity>
                      ))}
                    </View>

                    <TouchableOpacity
                      className={`flex-row items-center justify-center gap-2 py-2.5 rounded-[12px] ${member.suspended ? "bg-success-soft" : "bg-danger-soft"}`}
                      onPress={() => handleToggleSuspension(member)}
                    >
                      {member.suspended ? (
                        <>
                          <UserCheck size={16} color={tc.success} />
                          <AppText className="text-success font-semibold text-[13px]">
                            Unsuspend
                          </AppText>
                        </>
                      ) : (
                        <>
                          <UserX size={16} color={tc.danger} />
                          <AppText className="text-danger font-semibold text-[13px]">Suspend</AppText>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>
                )}

                {!isLast && <View className="h-px bg-surface-alt ml-18.5" />}
              </View>
            );
          })}
        </View>

        <AppText className="text-center text-[13px] text-placeholder mt-5 mx-8 leading-[18px]">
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

export default FamilyMembersPage;
