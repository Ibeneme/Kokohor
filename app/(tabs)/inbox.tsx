import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Image,
  RefreshControl,
  Animated,
  Modal,
} from "react-native";
import { TextInput } from "@/src/ui/TextInput";
import { useSelector } from "react-redux";
import { RootState } from "@/src/redux/store";
import { useSocket } from "@/src/contexts/SocketProvider";
import { useRouter, useFocusEffect } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText } from "@/src/ui/AppText";
import {
  User as UserIcon,
  Search,
  ListFilter,
  MessageSquarePlus,
  Phone,
  PhoneMissed,
  PhoneIncoming,
  PhoneOutgoing,
  AlertTriangle,
  Users,
} from "lucide-react-native";
import { useGroupCall } from "@/src/contexts/GroupCallProvider";
import { cleanSystemText } from "@/src/utils/chatText";

import { makeThemedStyles, makeThemedPalette } from "@/src/theme/themed";
import { ThemeColors } from "@/src/theme/tokens";
import { useTheme } from "@/src/contexts/ThemeProvider";
export interface Conversation {
  _id: string; // This is the roomUuid
  lastMessage: string;
  timestamp: string;
  senderName: string;
  senderId: string;
  receiverId: string;
  unreadCount: number;
  profilePicture?: string;
  isOnline?: boolean;
}

export interface CallLogItem {
  _id: string;
  roomUuid: string;
  messageUuid: string;
  timestamp: string;
  duration: number;
  isOutgoing: boolean;
  callStatus: "missed" | "ended" | "rejected";
  otherPersonId: string;
  otherPersonName: string;
  otherPersonProfilePicture?: string | null;
  roomId: string;
  callerId: string;
  receiverId: string;
  receiverName: string;
  receiverProfilePicture: string;
  isCaller: string;
  /** Group call log (sockets/kokohor/groupCallSocket.js -> GroupCallLog). */
  isGroup?: boolean;
  familyIds?: string[];
  familyName?: string;
  participantsCount?: number;
  callType?: "audio" | "video";
}

type TabType = "messages" | "calls";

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
    blueBg: c.accentSoft,
    blueIcon: c.accent,
  },
});
const usePalette = makeThemedPalette(buildPalette);


const formatCallDuration = (totalSeconds: number) => {
  if (!totalSeconds) return "";
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const parts: string[] = [];
  if (hrs > 0) parts.push(`${hrs}h`);
  if (mins > 0 || hrs > 0) parts.push(`${mins}m`);
  parts.push(`${secs}s`);
  return parts.join(" ");
};

// Single source of truth for resolving call status.
const resolveCallStatus = (
  duration: number,
  isOutgoingCall: boolean,
  rawStatus?: "missed" | "ended" | "rejected",
  message?: string
): "missed" | "ended" | "rejected" => {
  if (duration > 1) {
    return rawStatus === "rejected" ? "rejected" : "ended";
  }
  if (message === "Missed voice call" || (!isOutgoingCall && duration === 0)) {
    return "missed";
  }
  return rawStatus || "ended";
};

// Shimmer Loader Component
const ShimmerLoader = () => {
  const styles = useStyles();
  const tc = useTheme().colors;

  const animatedValue = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(animatedValue, {
          toValue: 0.7,
          duration: 800,
          useNativeDriver: true,
        }),
        Animated.timing(animatedValue, {
          toValue: 0.3,
          duration: 800,
          useNativeDriver: true,
        }),
      ])
    ).start();
  }, [animatedValue]);

  const SkeletonCard = () => (
    <Animated.View style={[styles.convCard, { opacity: animatedValue }]}>
      <View style={[styles.avatarImg, { backgroundColor: tc.surfaceAlt }]} />
      <View style={styles.convContent}>
        <View
          style={{
            height: 16,
            width: "60%",
            backgroundColor: tc.surfaceAlt,
            borderRadius: 8,
            marginBottom: 10,
          }}
        />
        <View
          style={{
            height: 14,
            width: "90%",
            backgroundColor: tc.surfaceAlt,
            borderRadius: 8,
          }}
        />
      </View>
    </Animated.View>
  );

  return (
    <View style={styles.scrollList}>
      {[1, 2, 3, 4, 5].map((key) => (
        <SkeletonCard key={key} />
      ))}
    </View>
  );
};

const InboxScreen = () => {
  const { COLORS } = usePalette();
  const styles = useStyles();
  const tc = useTheme().colors;

  const router = useRouter();
  const { socket } = useSocket();
  const { user } = useSelector((state: RootState) => state.user);
  const { startGroupCall } = useGroupCall();

  const [activeTab, setActiveTab] = useState<TabType>("messages");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [filteredConversations, setFilteredConversations] = useState<
    Conversation[]
  >([]);
  const [callLogs, setCallLogs] = useState<CallLogItem[]>([]);
  const [filteredCallLogs, setFilteredCallLogs] = useState<CallLogItem[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [loadingCalls, setLoadingCalls] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isFilterActive, setIsFilterActive] = useState(false);

  // Beta Call Warning Modal States
  const [showBetaModal, setShowBetaModal] = useState(false);
  const [pendingCallItem, setPendingCallItem] = useState<CallLogItem | null>(
    null
  );

  const fetchConversations = useCallback(() => {
    if (socket && user?._id) {
      socket.emit("get_conversations", { userId: user._id });
    }
  }, [socket, user?._id]);

  const fetchCallHistory = useCallback(() => {
    if (socket && user?._id) {
      socket.emit("get_calls", { userId: user._id });
    }
  }, [socket, user?._id]);

  useFocusEffect(
    useCallback(() => {
      fetchConversations();
      fetchCallHistory();
      const intervalId = setInterval(() => {
        fetchConversations();
        fetchCallHistory();
      }, 60000);
      return () => clearInterval(intervalId);
    }, [fetchConversations, fetchCallHistory])
  );

  useEffect(() => {
    if (!socket || !user?._id) return;

    socket.on("conversations_list", (data: Conversation[]) => {
      setConversations(data);
      setFilteredConversations(data);
      setLoadingMessages(false);
      setRefreshing(false);
    });

    socket.on("calls_list", (data: any[]) => {
      const mappedLogs: CallLogItem[] = data.map((item) => {
        if (item?.isGroup) {
          // Server already resolved the status for this viewer.
          return {
            _id: item._id,
            roomUuid: item.roomUuid || item.roomId,
            messageUuid: item.uuid,
            timestamp: item.timestamp,
            duration: item.duration || 0,
            isOutgoing: item.isCaller === "true",
            callStatus: item.callStatus === "missed" ? "missed" : "ended",
            otherPersonId: item.receiverId || "",
            otherPersonName: item.familyName || "Family",
            otherPersonProfilePicture: null,
            roomId: item.roomId,
            callerId: item.senderId,
            receiverId: item.receiverId || "",
            receiverName: item.familyName || "Family",
            receiverProfilePicture: "",
            isCaller: item.isCaller,
            isGroup: true,
            familyIds: item.familyIds || [],
            familyName: item.familyName,
            participantsCount: item.participantsCount || 0,
            callType: item.callType,
          } as CallLogItem;
        }
        const isOutgoingCall = item?.senderId === user._id;
        const duration = item?.duration || 0;

        const resolvedCallStatus = resolveCallStatus(
          duration,
          isOutgoingCall,
          item?.callStatus,
          item?.message
        );

        const otherId =
          item?.receiverId === user._id ? item?.senderId : item?.receiverId;
        const isUserReceiver = !isOutgoingCall;

        return {
          _id: item?._id,
          roomUuid: item?.roomUuid || item?.roomId,
          messageUuid: item?.uuid || item?.messageUuid,
          timestamp: item?.timestamp,
          duration,
          isOutgoing: isOutgoingCall,
          callStatus: resolvedCallStatus,
          otherPersonId: otherId,
          otherPersonName: isUserReceiver
            ? item?.senderName || item?.receiverName
            : item?.receiverName || item?.senderName,
          otherPersonProfilePicture: isUserReceiver
            ? item?.senderProfilePicture || item?.receiverProfilePicture
            : item?.receiverProfilePicture || item?.senderProfilePicture,
          roomId: item?.roomId || item?.roomUuid,
          callerId: item?.callerId || item?.senderId,
          receiverId: item?.receiverId,
          receiverName: item?.receiverName,
          receiverProfilePicture: item?.receiverProfilePicture || "",
          isCaller: item?.isCaller || (isOutgoingCall ? "true" : "false"),
        };
      });

      setCallLogs(mappedLogs);
      setFilteredCallLogs(mappedLogs);
      setLoadingCalls(false);
      setRefreshing(false);
    });

    const handleLatestMsg = (updatedConv: any) => {
      setConversations((prev) => {
        const existingIndex = prev.findIndex(
          (c) => c._id === updatedConv.roomUuid
        );
        const updatedList = [...prev];
        const isMeSender = updatedConv.senderId === user._id;
        const chatPartnerName = isMeSender
          ? "Family Member"
          : updatedConv.senderName;
        const chatPartnerId = isMeSender
          ? updatedConv.receiverId
          : updatedConv.senderId;

        const existingIsOnline =
          existingIndex !== -1 ? prev[existingIndex].isOnline : false;

        const formattedConv: Conversation = {
          _id: updatedConv.roomUuid,
          lastMessage: updatedConv.lastMessage || updatedConv.message,
          timestamp: updatedConv.timestamp,
          senderName: chatPartnerName,
          senderId: chatPartnerId,
          receiverId: user._id,
          unreadCount: isMeSender ? 0 : updatedConv.unreadCount || 1,
          profilePicture: updatedConv.profilePicture,
          isOnline:
            typeof updatedConv.isOnline === "boolean"
              ? updatedConv.isOnline
              : existingIsOnline,
        };

        if (existingIndex !== -1) {
          updatedList.splice(existingIndex, 1);
        }
        updatedList.unshift(formattedConv);
        return updatedList;
      });
    };

    const handleCallMessage = (msg: any) => {
      if (msg.messageType !== "call") return;
      const isOutgoingCall = msg.senderId === user._id;
      const duration = msg.duration || 0;

      const resolvedCallStatus = resolveCallStatus(
        duration,
        isOutgoingCall,
        msg.callStatus,
        msg.message
      );

      const otherPersonId = isOutgoingCall ? msg.receiverId : msg.senderId;
      const isUserReceiver = !isOutgoingCall;

      const entry: CallLogItem = {
        _id: msg._id || msg.uuid,
        roomUuid: msg.roomUuid || msg.roomId || "",
        messageUuid: msg.uuid || msg.messageUuid,
        timestamp: msg.timestamp,
        duration,
        isOutgoing: isOutgoingCall,
        callStatus: resolvedCallStatus,
        otherPersonId,
        otherPersonName: isUserReceiver
          ? msg.senderName || "User"
          : msg.receiverName || "User",
        otherPersonProfilePicture: isUserReceiver
          ? msg.senderProfilePicture || null
          : msg.receiverProfilePicture || null,
        roomId: msg.roomId || msg.roomUuid || "",
        callerId: msg.callerId || msg.senderId || "",
        receiverId: msg.receiverId || otherPersonId,
        receiverName: msg.receiverName || "User",
        receiverProfilePicture: msg.receiverProfilePicture || "",
        isCaller: msg.isCaller || (isOutgoingCall ? "true" : "false"),
      };

      setCallLogs((prev) => {
        const withoutDupe = prev.filter(
          (c) => c.messageUuid !== entry.messageUuid
        );
        return [entry, ...withoutDupe];
      });
    };

    // A group call just ended (or was missed) — refresh the call list.
    const handleGroupCallLogged = () => {
      socket.emit("get_calls", { userId: user._id });
    };

    socket.on(`latest_msg_${user._id}`, handleLatestMsg);
    socket.on("receive_message", handleCallMessage);
    socket.on("kokohor:group-call:logged", handleGroupCallLogged);

    return () => {
      socket.off("conversations_list");
      socket.off("calls_list");
      socket.off(`latest_msg_${user._id}`, handleLatestMsg);
      socket.off("receive_message", handleCallMessage);
      socket.off("kokohor:group-call:logged", handleGroupCallLogged);
    };
  }, [socket, user?._id]);

  useEffect(() => {
    let filtered = conversations;
    if (searchQuery.trim()) {
      filtered = filtered.filter(
        (c) =>
          c.senderName.toLowerCase().includes(searchQuery.toLowerCase()) ||
          c.lastMessage.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }
    if (isFilterActive) {
      filtered = filtered.filter((c) => c.unreadCount > 0);
    }
    setFilteredConversations(filtered);
  }, [searchQuery, conversations, isFilterActive]);

  useEffect(() => {
    let filtered = callLogs;
    if (searchQuery.trim()) {
      filtered = filtered.filter((c) =>
        c.otherPersonName.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }
    if (isFilterActive) {
      filtered = filtered.filter((c) => c.callStatus === "missed");
    }
    setFilteredCallLogs(filtered);
  }, [searchQuery, callLogs, isFilterActive]);

  const handleTabChange = (tab: TabType) => {
    setActiveTab(tab);
    setIsFilterActive(false);
  };

  const openChat = (
    roomUuid: string,
    otherId: string,
    otherName: string,
    otherProfilePicture?: string | null,
    isOnline?: boolean
  ) => {
    router.push({
      pathname: "/(routers)/messages/chat",
      params: {
        uuid: roomUuid,
        senderId: user?._id,
        senderName: `${user?.firstName || ""} ${user?.lastName || ""}`.trim(),
        receiverId: otherId,
        receiverName: otherName,
        receiverProfilePicture: otherProfilePicture || "",
        senderProfilePicture:
          user?.profilePicture || user?.profilePicture || "",
        isOnline: isOnline ? "true" : "false",
      },
    });
  };

  const handleConversationPress = (item: Conversation) => {
    openChat(
      item._id,
      item.senderId,
      item.senderName,
      item.profilePicture,
      item.isOnline
    );
  };

  // Intercept the dial press with the beta warning modal
  const handleDialPress = (item: CallLogItem) => {
    if (item.isGroup) {
      if (item.familyIds?.length) startGroupCall({ familyIds: item.familyIds });
      return;
    }
    setPendingCallItem(item);
    setShowBetaModal(true);
  };

  // Proceed with the call after confirming the warning modal
  const executeCall = () => {
    if (!pendingCallItem || !socket || !user?._id) return;
    const item = pendingCallItem;
    setShowBetaModal(false);
    setPendingCallItem(null);

    const roomId =
      item.roomId || [user._id, item.otherPersonId].sort().join("-");
    router.push({
      pathname: "/call/audio-call" as any,
      params: {
        roomId,
        callerId: user._id,
        receiverId: item.otherPersonId,
        receiverName: item.otherPersonName,
        receiverProfilePicture: item.otherPersonProfilePicture || "",
        isCaller: "true",
      },
    });
  };

  const handleMessagePress = (item: CallLogItem) => {
    if (item.isGroup) {
      const familyId = item.familyIds?.[0];
      if (familyId) {
        router.push({
          pathname: "/family/chat",
          params: { familyId, familyName: item.familyName || "" },
        });
      }
      return;
    }
    openChat(
      item.roomUuid,
      item.otherPersonId,
      item.otherPersonName,
      item.otherPersonProfilePicture,
      false
    );
  };

  const renderConversationItem = ({ item }: { item: Conversation }) => {
    const time = new Date(item.timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    const isUnread = item.unreadCount > 0;
    const isOnline = !!item.isOnline;

    return (
      <TouchableOpacity
        activeOpacity={0.7}
        style={[styles.convCard, isUnread && styles.unreadCard]}
        onPress={() => handleConversationPress(item)}
      >
        <View style={styles.avatarContainer}>
          {item.profilePicture ? (
            <Image
              source={{ uri: item.profilePicture }}
              style={styles.avatarImg}
            />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <UserIcon size={22} color={COLORS.muted} />
            </View>
          )}

          {isOnline && <View style={styles.onlineDot} />}
          {isUnread && !isOnline && <View style={styles.activeDot} />}
        </View>

        <View style={styles.convContent}>
          <View style={styles.convHeader}>
            <AppText type="bold" style={styles.senderName}>
              {item.senderName}
            </AppText>
            <AppText style={[styles.timeText, isUnread && styles.unreadTime]}>
              {time}
            </AppText>
          </View>
          <View style={styles.msgPreviewRow}>
            <AppText
              numberOfLines={1}
              style={[styles.msgSnippet, isUnread && styles.msgSnippetUnread]}
            >
              {cleanSystemText(item.lastMessage)}
            </AppText>
            {isUnread && (
              <View style={styles.unreadBadge}>
                <AppText style={styles.unreadBadgeText}>
                  {item.unreadCount}
                </AppText>
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderCallItem = ({ item }: { item: CallLogItem }) => {
    const time = new Date(item.timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    const isMissed = item.callStatus === "missed";
    const isRejected = item.callStatus === "rejected";
    const isOutgoing = item.isOutgoing;
    const DirectionIcon = isMissed
      ? PhoneMissed
      : isOutgoing
      ? PhoneOutgoing
      : PhoneIncoming;

    const callColor = isMissed || isRejected ? COLORS.danger : COLORS.textGrey;
    const callTimeDetail = item.isGroup
      ? `${isMissed ? "Missed group call" : `Group call · ${item.participantsCount || 0} joined`} · ${
          item.duration > 0 ? formatCallDuration(item.duration) : time
        }`
      : item.duration > 0
      ? formatCallDuration(item.duration)
      : time;

    return (
      <TouchableOpacity
        activeOpacity={0.7}
        style={styles.convCard}
        onPress={() => handleMessagePress(item)}
      >
        <View style={styles.avatarContainer}>
          {item.isGroup ? (
            <View style={styles.avatarPlaceholder}>
              <Users size={22} color={COLORS.muted} />
            </View>
          ) : item.otherPersonProfilePicture ? (
            <Image
              source={{ uri: item.otherPersonProfilePicture }}
              style={styles.avatarImg}
            />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <UserIcon size={22} color={COLORS.muted} />
            </View>
          )}
          {isMissed && <View style={styles.missedDot} />}
        </View>

        <View style={styles.convContent}>
          <View style={styles.convHeader}>
            <AppText
              type="bold"
              style={[styles.senderName, { color: callColor }]}
            >
              {item.otherPersonName}
            </AppText>
          </View>
          <View style={styles.callStatusRow}>
            <DirectionIcon size={14} color={callColor} />
            <AppText style={[styles.callStatusText, { color: callColor }]}>
              {callTimeDetail}
            </AppText>
          </View>
        </View>

        <View style={styles.rowActions}>
          <TouchableOpacity
            style={styles.actionIconBtn}
            onPress={() => handleDialPress(item)}
            activeOpacity={0.8}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Phone size={18} color={COLORS.black} />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  const isMessagesTab = activeTab === "messages";
  const isLoading = isMessagesTab ? loadingMessages : loadingCalls;
  const subtitle = isMessagesTab
    ? `${conversations.length} total chats`
    : `${callLogs.length} calls`;

  return (
    <SafeAreaView style={styles.mainContainer}>
      {/* Top Header */}
      <View style={styles.topHeader}>
        <View>
          <AppText type="bold" style={styles.pageTitle}>
            Inbox
          </AppText>
          <AppText style={styles.subTitle}>{subtitle}</AppText>
        </View>
      </View>

      {/* Tabs Wrapper */}
      <View style={styles.tabsWrapper}>
        <TouchableOpacity
          style={[styles.tabButton, isMessagesTab && styles.tabButtonActive]}
          onPress={() => handleTabChange("messages")}
          activeOpacity={0.8}
        >
          <AppText
            type="bold"
            style={[styles.tabText, isMessagesTab && styles.tabTextActive]}
          >
            Messages
          </AppText>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabButton, !isMessagesTab && styles.tabButtonActive]}
          onPress={() => handleTabChange("calls")}
          activeOpacity={0.8}
        >
          <View style={styles.tabLabelRow}>
            <AppText
              type="bold"
              style={[styles.tabText, !isMessagesTab && styles.tabTextActive]}
            >
              Calls
            </AppText>
            <View style={styles.betaBadge}>
              <AppText style={styles.betaBadgeText}>BETA</AppText>
            </View>
          </View>
        </TouchableOpacity>
      </View>

      {!isMessagesTab && (
        <View style={styles.betaBanner}>
          <AppText style={styles.betaBannerText}>
            Calling is in beta testing — you may run into occasional issues.
          </AppText>
        </View>
      )}

      {/* Search Bar */}
      <View style={styles.searchWrapper}>
        <View style={styles.searchBar}>
          <Search size={18} color={COLORS.muted} />
          <TextInput
            placeholder={
              isMessagesTab ? "Search people or messages..." : "Search calls..."
            }
            placeholderTextColor={COLORS.muted}
            style={styles.searchField}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          <TouchableOpacity
            onPress={() => setIsFilterActive(!isFilterActive)}
            style={[
              styles.filterToggle,
              isFilterActive && styles.filterToggleActive,
            ]}
          >
            <ListFilter
              size={18}
              color={isFilterActive ? COLORS.black : COLORS.muted}
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* Content Lists */}
      {isLoading && !refreshing ? (
        <ShimmerLoader />
      ) : isMessagesTab ? (
        <FlatList
          data={filteredConversations}
          keyExtractor={(item) => item._id}
          renderItem={renderConversationItem}
          contentContainerStyle={styles.scrollList}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchConversations();
              }}
              tintColor={COLORS.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <View style={styles.emptyIconCircle}>
                <MessageSquarePlus size={36} color={COLORS.blueIcon} />
              </View>
              <AppText type="bold" style={styles.emptyTitle}>
                No conversations yet
              </AppText>
              <AppText style={styles.emptyText}>
                When you start a chat, it will appear here.
              </AppText>
            </View>
          }
        />
      ) : (
        <FlatList
          data={filteredCallLogs}
          keyExtractor={(item) => item.messageUuid}
          renderItem={renderCallItem}
          contentContainerStyle={styles.scrollList}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchCallHistory();
              }}
              tintColor={COLORS.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <View style={styles.emptyIconCircle}>
                <PhoneMissed size={36} color={COLORS.danger} />
              </View>
              <AppText type="bold" style={styles.emptyTitle}>
                {isFilterActive ? "No missed calls" : "No calls yet"}
              </AppText>
              <AppText style={styles.emptyText}>
                {isFilterActive
                  ? "Calls you missed will show up here."
                  : "Your call history will appear here."}
              </AppText>
            </View>
          }
        />
      )}

      {/* Beta Call Warning Bottom Modal */}
      <Modal
        visible={showBetaModal}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowBetaModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.bottomModalContainer}>
            <View style={styles.modalIndicator} />
            <View style={styles.warningIconCircle}>
              <AlertTriangle size={48} color={tc.warning} />
            </View>
            <View style={styles.modalHeaderRow}>
              <AppText type="bold" style={styles.modalTitle}>
                Calls are in Beta
              </AppText>
            </View>

            <AppText style={styles.modalDescription}>
              Voice and video calling features are currently in beta testing.
              You may experience connection drops or other occasional issues
              while calling{" "}
              <AppText type="bold" style={{ color: COLORS.black }}>
                {pendingCallItem?.otherPersonName || "this user"}
              </AppText>
              .
            </AppText>

            <TouchableOpacity
              style={styles.continueButton}
              onPress={executeCall}
              activeOpacity={0.8}
            >
              <Phone
                size={18}
                color={COLORS.black}
                style={{ marginRight: 8 }}
              />
              <AppText type="bold" style={styles.continueButtonText}>
                Proceed to Call
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelButton}
              onPress={() => {
                setShowBetaModal(false);
                setPendingCallItem(null);
              }}
              activeOpacity={0.8}
            >
              <AppText type="bold" style={styles.cancelButtonText}>
                Cancel
              </AppText>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const useStyles = makeThemedStyles((c) => {
  const { COLORS } = buildPalette(c);
  return {
  mainContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  topHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  pageTitle: {
    fontSize: 24,
    color: COLORS.black,
  },
  subTitle: {
    fontSize: 13,
    color: COLORS.textGrey,
    marginTop: 2,
  },
  tabsWrapper: {
    flexDirection: "row",
    marginHorizontal: 16,
    marginVertical: 14,
    backgroundColor: COLORS.border,
    borderRadius: 16,
    padding: 4,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  tabButtonActive: {
    backgroundColor: COLORS.surface,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  tabText: {
    fontSize: 14,
    color: COLORS.textGrey,
  },
  tabTextActive: {
    color: COLORS.black,
  },
  tabLabelRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  betaBadge: {
    marginLeft: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: COLORS.primaryMuted,
  },
  betaBadgeText: {
    fontSize: 9,
    fontWeight: "800",
    color: COLORS.black,
    letterSpacing: 0.3,
  },
  betaBanner: {
    marginHorizontal: 16,
    marginBottom: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: COLORS.primaryMuted,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  betaBannerText: {
    fontSize: 12,
    color: COLORS.black,
    lineHeight: 16,
  },
  searchWrapper: {
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.surface,
    paddingHorizontal: 16,
    borderRadius: 16,
    height: 48,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  searchField: {
    flex: 1,
    marginLeft: 10,
    fontSize: 14,
    color: COLORS.black,
  },
  filterToggle: {
    padding: 8,
    borderRadius: 10,
  },
  filterToggleActive: {
    backgroundColor: COLORS.primaryMuted,
  },
  scrollList: {
    paddingHorizontal: 16,
    paddingBottom: 120,
  },
  convCard: {
    flexDirection: "row",
    padding: 16,
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    marginBottom: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  unreadCard: {
    backgroundColor: COLORS.primaryMuted,
    borderColor: COLORS.primary,
  },
  avatarContainer: {
    position: "relative",
  },
  avatarImg: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: COLORS.border,
  },
  avatarPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  onlineDot: {
    position: "absolute",
    bottom: -2,
    right: -2,
    width: 14,
    height: 14,
    backgroundColor: COLORS.success,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: COLORS.surface,
  },
  activeDot: {
    position: "absolute",
    bottom: -2,
    right: -2,
    width: 14,
    height: 14,
    backgroundColor: COLORS.primary,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: COLORS.surface,
  },
  missedDot: {
    position: "absolute",
    bottom: -2,
    right: -2,
    width: 14,
    height: 14,
    backgroundColor: COLORS.danger,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: COLORS.surface,
  },
  convContent: {
    flex: 1,
    marginLeft: 14,
  },
  convHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  senderName: {
    fontSize: 15,
    color: COLORS.black,
  },
  timeText: {
    fontSize: 12,
    color: COLORS.muted,
  },
  unreadTime: {
    color: COLORS.black,
    fontWeight: "700",
  },
  msgPreviewRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  msgSnippet: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textGrey,
    marginRight: 10,
  },
  msgSnippetUnread: {
    color: COLORS.black,
    fontWeight: "600",
  },
  unreadBadge: {
    backgroundColor: COLORS.primary,
    minWidth: 20,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
    alignItems: "center",
  },
  unreadBadgeText: {
    color: COLORS.black,
    fontSize: 11,
    fontWeight: "800",
  },
  callStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 2,
  },
  callStatusText: {
    marginLeft: 6,
    fontSize: 13,
  },
  rowActions: {
    flexDirection: "row",
    marginLeft: 10,
    alignItems: "center",
  },
  actionIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: COLORS.background,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    justifyContent: "center",
  },
  emptyState: {
    alignItems: "center",
    paddingTop: 80,
    paddingHorizontal: 40,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 16,
    color: COLORS.black,
    marginBottom: 6,
    textAlign: "center",
  },
  emptyText: {
    fontSize: 13,
    color: COLORS.textGrey,
    textAlign: "center",
    lineHeight: 18,
  },
  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.6)",
    justifyContent: "flex-end",
  },
  bottomModalContainer: {
    backgroundColor: c.modalBackground,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 40,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 10,
  },
  modalIndicator: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.surfaceAlt,
    marginBottom: 20,
  },
  modalHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  warningIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 12,
    backgroundColor: c.primarySoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 20,
    color: COLORS.black,
  },
  modalDescription: {
    fontSize: 14,
    color: COLORS.textGrey,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 24,
  },
  continueButton: {
    width: "100%",
    backgroundColor: COLORS.primary,
    paddingVertical: 16,
    borderRadius: 12,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 10,
  },
  continueButtonText: {
    fontSize: 16,
    color: COLORS.black,
  },
  cancelButton: {
    width: "100%",
    paddingVertical: 12,
    alignItems: "center",
  },
  cancelButtonText: {
    fontSize: 15,
    color: COLORS.textGrey,
    marginBottom: 36,
  },
};
});

export default InboxScreen;
