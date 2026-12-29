import React, { useEffect, useState, useCallback, useRef } from "react";
import { useReconnectSync } from "@/src/contexts/NetworkProvider";
import { useOutbox } from "@/src/contexts/OutboxProvider";
import {
  View,
  FlatList,
  TouchableOpacity,
  Image,
  RefreshControl,
  Animated,
} from "react-native";
import { TextInput } from "@/src/ui/TextInput";
import { useSelector } from "react-redux";
import { RootState } from "@/src/redux/store";
import { useSocket } from "@/src/contexts/SocketProvider";
import { useRouter, useFocusEffect } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText } from "@/src/ui/AppText";
import { useCallAvailability } from "@/src/contexts/CallAvailabilityProvider";
import { appAlert } from "@/src/ui/Dialog";
import {
  User as UserIcon,
  Search,
  ListFilter,
  MessageSquarePlus,
  Phone,
  PhoneMissed,
  PhoneIncoming,
  PhoneOutgoing,
  Users,
  Video,
  VideoOff,
  Plus,
  PhoneCall,
  X,
  Clock,
} from "lucide-react-native";
import { requestAwareCall } from "@/src/utils/directCall";
import { useGroupCall } from "@/src/contexts/GroupCallProvider";
import { cleanSystemText } from "@/src/utils/chatText";
import { FamilyAvatar } from "@/src/ui/FamilyAvatar";
import { StoryStatusBar } from "@/src/components/status/StatusBar";

import { makeThemedStyles, makeThemedPalette } from "@/src/theme/themed";
import { ThemeColors } from "@/src/theme/tokens";
import { useTheme } from "@/src/contexts/ThemeProvider";

export interface Conversation {
  _id: string;
  lastMessage: string;
  timestamp: string;
  senderName: string;
  senderId: string;
  receiverId: string;
  unreadCount: number;
  profilePicture?: string;
  isOnline?: boolean;
  isRequest?: boolean;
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
    surfaceAlt: c.surfaceAlt,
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

const resolveCallStatus = (
  duration: number,
  isOutgoingCall: boolean,
  rawStatus?: "missed" | "ended" | "rejected",
  message?: string,
): "missed" | "ended" | "rejected" => {
  if (duration > 1) {
    return rawStatus === "rejected" ? "rejected" : "ended";
  }
  if (/^missed/i.test(message || "") || (!isOutgoingCall && duration === 0)) {
    return "missed";
  }
  return rawStatus || "ended";
};

const ShimmerLoader = () => {
  const styles = useStyles();
  const tc = useTheme().colors;
  const animatedValue = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(animatedValue, {
          toValue: 0.8,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(animatedValue, {
          toValue: 0.35,
          duration: 700,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [animatedValue]);

  return (
    <View style={styles.listContainer}>
      {[1, 2, 3, 4, 5, 6].map((key, idx, arr) => (
        <Animated.View
          key={key}
          style={[
            styles.row,
            idx === 0 && styles.rowFirst,
            idx === arr.length - 1 && styles.rowLast,
            { opacity: animatedValue },
          ]}
        >
          <View
            style={{
              width: 48,
              height: 48,
              borderRadius: 24,
              backgroundColor: tc.surfaceAlt,
            }}
          />
          <View style={styles.rowBody}>
            <View
              style={{
                height: 14,
                width: "52%",
                backgroundColor: tc.surfaceAlt,
                borderRadius: 6,
                marginBottom: 8,
              }}
            />
            <View
              style={{
                height: 12,
                width: "82%",
                backgroundColor: tc.surfaceAlt,
                borderRadius: 6,
              }}
            />
          </View>
        </Animated.View>
      ))}
    </View>
  );
};

const InboxScreen = () => {
  const { COLORS } = usePalette();
  const styles = useStyles();
  const { callsEnabled, disabledMessage } = useCallAvailability();

  const router = useRouter();
  const { socket } = useSocket();
  const { user } = useSelector((state: RootState) => state.user);
  const { startGroupCall } = useGroupCall();

  // ---------- CHAT LOCK ----------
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
  const [loadFailed, setLoadFailed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isFilterActive, setIsFilterActive] = useState(false);
  const [familiesOnly, setFamiliesOnly] = useState(false);
  const families = useSelector((state: RootState) => state.family.families);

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

  useReconnectSync("inbox", () => {
    fetchConversations();
    fetchCallHistory();
  });

  const { counts: pendingCounts, latest: pendingLatest } = useOutbox();

  useFocusEffect(
    useCallback(() => {
      fetchConversations();
      fetchCallHistory();
      const intervalId = setInterval(() => {
        fetchConversations();
        fetchCallHistory();
      }, 60000);
      return () => clearInterval(intervalId);
    }, [fetchConversations, fetchCallHistory]),
  );

  useEffect(() => {
    if (!socket || !user?._id) return;

    const handleConversations = (data: Conversation[]) => {
      setConversations(data);
      setFilteredConversations(data);
      setLoadingMessages(false);
      setRefreshing(false);
    };

    const handleCalls = (data: any[]) => {
      const mappedLogs: CallLogItem[] = data.map((item) => {
        if (item?.isGroup) {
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
          item?.message,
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
          callType:
            item?.callType === "video" || /video/i.test(item?.message || "")
              ? "video"
              : "audio",
        };
      });

      setCallLogs(mappedLogs);
      setFilteredCallLogs(mappedLogs);
      setLoadingCalls(false);
      setRefreshing(false);
    };

    const handleLatestMsg = (updatedConv: any) => {
      setConversations((prev) => {
        const existingIndex = prev.findIndex(
          (c) => c._id === updatedConv.roomUuid,
        );
        const updatedList = [...prev];
        const isMeSender = updatedConv.senderId === user._id;
        const known = existingIndex !== -1 ? prev[existingIndex] : null;
        const chatPartnerName =
          (isMeSender ? updatedConv.receiverName : updatedConv.senderName) ||
          known?.senderName ||
          "Family Member";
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
          profilePicture:
            (isMeSender
              ? updatedConv.receiverProfilePicture
              : updatedConv.senderProfilePicture || updatedConv.profilePicture) ||
            known?.profilePicture ||
            null,
          isOnline:
            typeof updatedConv.isOnline === "boolean"
              ? updatedConv.isOnline
              : existingIsOnline,
          isRequest: isMeSender ? false : !!updatedConv.isRequest,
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
        msg.message,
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
          (c) => c.messageUuid !== entry.messageUuid,
        );
        return [entry, ...withoutDupe];
      });
    };

    const handleGroupCallLogged = () => {
      socket.emit("get_calls", { userId: user._id });
    };

    socket.on("conversations_list", handleConversations);
    socket.on("calls_list", handleCalls);
    socket.on(`latest_msg_${user._id}`, handleLatestMsg);
    socket.on("receive_message", handleCallMessage);
    socket.on("kokohor:group-call:logged", handleGroupCallLogged);

    return () => {
      // Named handlers: a bare off() also silenced the unread badges.
      socket.off("conversations_list", handleConversations);
      socket.off("calls_list", handleCalls);
      socket.off(`latest_msg_${user._id}`, handleLatestMsg);
      socket.off("receive_message", handleCallMessage);
      socket.off("kokohor:group-call:logged", handleGroupCallLogged);
    };
  }, [socket, user?._id]);

  useEffect(() => {
    // First messages from someone new ("requests") are shown here like any
    // other chat. They used to be filtered out for a Requests screen that
    // does not exist, so the person they were sent to never saw them.
    let filtered = conversations;
    if (searchQuery.trim()) {
      filtered = filtered.filter(
        (c) =>
          c.senderName.toLowerCase().includes(searchQuery.toLowerCase()) ||
          c.lastMessage.toLowerCase().includes(searchQuery.toLowerCase()),
      );
    }
    if (isFilterActive) {
      filtered = filtered.filter((c) => c.unreadCount > 0);
    }
    setFilteredConversations(filtered);
  }, [searchQuery, conversations, isFilterActive]);

  useEffect(() => {
    let filtered = callLogs.filter((c) =>
      familiesOnly ? !!c.isGroup : !c.isGroup,
    );
    if (searchQuery.trim()) {
      filtered = filtered.filter((c) =>
        c.otherPersonName.toLowerCase().includes(searchQuery.toLowerCase()),
      );
    }
    if (isFilterActive) {
      filtered = filtered.filter((c) => c.callStatus === "missed");
    }
    setFilteredCallLogs(filtered);
  }, [searchQuery, callLogs, isFilterActive, familiesOnly]);

  const handleTabChange = (tab: TabType) => {
    setActiveTab(tab);
    setIsFilterActive(false);
  };

  const openChat = (
    roomUuid: string,
    otherId: string,
    otherName: string,
    otherProfilePicture?: string | null,
    isOnline?: boolean,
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
        senderProfilePicture: user?.profilePicture || "",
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
      item.isOnline,
    );
  };

  const handleDialPress = (
    item: CallLogItem,
    type: "audio" | "video" = "audio",
  ) => {
    if (item.isGroup) {
      if (item.familyIds?.length) startGroupCall({ familyIds: item.familyIds });
      return;
    }
    if (!socket || !user?._id) return;

    const roomId =
      item.roomId || [user._id, item.otherPersonId].sort().join("_");
    requestAwareCall(
      router,
      {
        roomId,
        callerId: user._id,
        receiverId: item.otherPersonId,
        receiverName: item.otherPersonName,
        receiverProfilePicture: item.otherPersonProfilePicture || "",
      },
      type,
    );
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
      false,
    );
  };

  const renderConversationItem = ({
    item,
    index,
  }: {
    item: Conversation;
    index: number;
  }) => {
    const time = new Date(item.timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    const isUnread = item.unreadCount > 0;
    const isOnline = !!item.isOnline;
    const isFirst = index === 0;
    const isLast = index === filteredConversations.length - 1;

    return (
      <TouchableOpacity
        activeOpacity={0.72}
        style={[
          styles.row,
          isUnread && styles.rowUnread,
          isFirst && styles.rowFirst,
          isLast && styles.rowLast,
        ]}
        onPress={() => handleConversationPress(item)}
      >
        {isUnread && <View style={styles.unreadRail} />}

        <View style={styles.avatarContainer}>
          {item.profilePicture ? (
            <Image
              source={{ uri: item.profilePicture }}
              style={styles.avatarImg}
            />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <UserIcon size={20} color={COLORS.muted} />
            </View>
          )}
          {isOnline && <View style={styles.onlineDot} />}
        </View>

        <View style={styles.rowBody}>
          <View style={styles.rowTopLine}>
            <AppText type="bold" style={styles.senderName} numberOfLines={1}>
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
                <AppText type="bold" style={styles.unreadBadgeText}>
                  {item.unreadCount}
                </AppText>
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderCallItem = ({
    item,
    index,
  }: {
    item: CallLogItem;
    index: number;
  }) => {
    const time = new Date(item.timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    const isMissed = item.callStatus === "missed";
    const isRejected = item.callStatus === "rejected";
    const isOutgoing = item.isOutgoing;
    const isVideo = item.callType === "video";
    // Video calls get their own icons so they stand apart from voice calls.
    const DirectionIcon = isVideo
      ? isMissed
        ? VideoOff
        : Video
      : isMissed
        ? PhoneMissed
        : isOutgoing
          ? PhoneOutgoing
          : PhoneIncoming;
    const kindLabel = isVideo ? "video" : "voice";

    const callColor = isMissed || isRejected ? COLORS.danger : COLORS.textGrey;
    const callTimeDetail = item.isGroup
      ? `${
          isMissed
            ? `Missed group ${kindLabel} call`
            : `Group ${kindLabel} · ${item.participantsCount || 0} joined`
        } · ${item.duration > 0 ? formatCallDuration(item.duration) : time}`
      : `${
          isMissed
            ? `Missed ${kindLabel} call`
            : isRejected
              ? `Declined ${kindLabel} call`
              : `${isOutgoing ? "Outgoing" : "Incoming"} ${kindLabel} call`
        } · ${item.duration > 0 ? formatCallDuration(item.duration) : time}`;

    const isFirst = index === 0;
    const isLast = index === filteredCallLogs.length - 1;

    return (
      <TouchableOpacity
        activeOpacity={0.72}
        style={[
          styles.row,
          isFirst && styles.rowFirst,
          isLast && styles.rowLast,
        ]}
        onPress={() => handleMessagePress(item)}
      >
        <View style={styles.avatarContainer}>
          {item.isGroup ? (
            <View style={styles.avatarPlaceholder}>
              <Users size={20} color={COLORS.muted} />
            </View>
          ) : item.otherPersonProfilePicture ? (
            <Image
              source={{ uri: item.otherPersonProfilePicture }}
              style={styles.avatarImg}
            />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <UserIcon size={20} color={COLORS.muted} />
            </View>
          )}
          {isMissed && <View style={styles.missedDot} />}
        </View>

        <View style={styles.rowBody}>
          <AppText
            type="bold"
            style={[
              styles.senderName,
              (isMissed || isRejected) && { color: COLORS.danger },
            ]}
            numberOfLines={1}
          >
            {item.otherPersonName}
          </AppText>
          <View style={styles.callStatusRow}>
            <DirectionIcon size={13} color={callColor} />
            <AppText style={[styles.callStatusText, { color: callColor }]}>
              {callTimeDetail}
            </AppText>
          </View>
        </View>

        <View style={styles.rowActions}>
          {!item.isGroup && (
            <TouchableOpacity
              style={styles.actionIconBtn}
              onPress={() => handleDialPress(item, "video")}
              activeOpacity={0.8}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              accessibilityLabel={`Video call ${item.otherPersonName}`}
            >
              <Video size={17} color={COLORS.black} />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.actionIconBtn}
            onPress={() => handleDialPress(item, "audio")}
            activeOpacity={0.8}
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
            accessibilityLabel={`Call ${item.otherPersonName}`}
          >
            <Phone size={17} color={COLORS.black} />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  const isMessagesTab = activeTab === "messages";
  const isLoading = isMessagesTab ? loadingMessages : loadingCalls;

  // The server sends nothing back when it fails, so stop waiting after 10s.
  // A late answer still fills the list.
  useEffect(() => {
    if (!refreshing && (!isLoading || loadFailed)) return;
    const t = setTimeout(() => {
      setRefreshing(false);
      setLoadFailed(true);
    }, 10000);
    return () => clearTimeout(t);
  }, [isLoading, refreshing, loadFailed]);

  return (
    <SafeAreaView style={styles.mainContainer}>
      {/* Compact Header */}
      <View style={styles.topHeader}>
        <View style={styles.headerLeft}>
          <AppText type="bold" style={styles.pageTitle}>
            {isMessagesTab ? "Messages" : "Calls"}
          </AppText>
          <View style={styles.countPill}>
            <AppText type="bold" style={styles.countPillText}>
              {isMessagesTab ? conversations.length : callLogs.length}
            </AppText>
          </View>
          {!isMessagesTab && (
            <View style={styles.betaPill}>
              <AppText type="bold" style={styles.betaPillText}>
                BETA
              </AppText>
            </View>
          )}
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            onPress={() => {
              if (searchOpen) setSearchQuery("");
              setSearchOpen((v) => !v);
            }}
            style={[styles.iconBtn, searchOpen && styles.iconBtnActive]}
          >
            {searchOpen ? (
              <X size={18} color={COLORS.black} />
            ) : (
              <Search size={18} color={COLORS.black} />
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setIsFilterActive((v) => !v)}
            style={[styles.iconBtn, isFilterActive && styles.iconBtnActive]}
          >
            <ListFilter
              size={18}
              color={isFilterActive ? COLORS.black : COLORS.textGrey}
            />
          </TouchableOpacity>

          {isMessagesTab ? (
            <TouchableOpacity
              onPress={() => {
                const knownIds = conversations.map((c) => c.senderId);
                router.push({
                  pathname: "/(routers)/messages/new",
                  params: { knownIds: JSON.stringify(knownIds) },
                });
              }}
              style={[styles.iconBtn, styles.iconBtnPrimary]}
              accessibilityLabel="New message or call"
            >
              <Plus size={19} color="#1A1A1A" />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={() => {
                if (!callsEnabled) {
                  appAlert("Calls unavailable", disabledMessage);
                  return;
                }
                router.push("/(routers)/family/group-call-new");
              }}
              style={[styles.iconBtn, styles.iconBtnPrimary]}
              accessibilityLabel="New group call"
            >
              <PhoneCall size={17} color="#1A1A1A" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Expandable Search */}
      {searchOpen && (
        <View style={styles.searchWrapper}>
          <View style={styles.searchBar}>
            <Search size={16} color={COLORS.muted} />
            <TextInput
              placeholder={
                isMessagesTab
                  ? "Search people or messages..."
                  : "Search calls..."
              }
              placeholderTextColor={COLORS.muted}
              style={styles.searchField}
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoFocus
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery("")}>
                <X size={16} color={COLORS.muted} />
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      <StoryStatusBar currentUserId={user?._id} />

      {/* Unified Controls Row: Messages/Calls + Direct/Families */}
      <View style={styles.controlsRow}>
        <View style={styles.primaryPills}>
          <TouchableOpacity
            style={[styles.modePill, isMessagesTab && styles.modePillActive]}
            onPress={() => handleTabChange("messages")}
            activeOpacity={0.8}
          >
            <AppText
              type="bold"
              style={[
                styles.modePillText,
                isMessagesTab && styles.modePillTextActive,
              ]}
            >
              Messages
            </AppText>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.modePill, !isMessagesTab && styles.modePillActive]}
            onPress={() => handleTabChange("calls")}
            activeOpacity={0.8}
          >
            <AppText
              type="bold"
              style={[
                styles.modePillText,
                !isMessagesTab && styles.modePillTextActive,
              ]}
            >
              Calls
            </AppText>
            <View style={styles.tabBetaBadge}>
              <AppText type="bold" style={styles.tabBetaText}>
                BETA
              </AppText>
            </View>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[styles.scopeToggle, familiesOnly && styles.scopeToggleActive]}
          onPress={() => setFamiliesOnly((v) => !v)}
          activeOpacity={0.8}
        >
          <Users size={13} color={familiesOnly ? "#1A1A1A" : COLORS.textGrey} />
          <AppText
            type="bold"
            style={[
              styles.scopeToggleText,
              familiesOnly && styles.scopeToggleTextActive,
            ]}
          >
            {familiesOnly ? "Families" : "Direct"}
          </AppText>
        </TouchableOpacity>
      </View>

      {!isMessagesTab && (
        <View style={styles.betaNoticeCard}>
          <AppText type="bold" style={styles.betaNoticeTitle}>
            Calls are currently in Beta
          </AppText>
          <AppText style={styles.betaNoticeBody}>
            You may experience call bugs such as dropped audio, delayed
            connections, or missed rings while we improve reliability.
          </AppText>
        </View>
      )}

      {/* Content Lists */}
      {isLoading && !refreshing && loadFailed ? (
        <View style={styles.emptyState}>
          <AppText type="bold" style={styles.emptyTitle}>
            {isMessagesTab ? "Couldn't load messages" : "Couldn't load calls"}
          </AppText>
          <AppText style={styles.emptyText}>
            Check your connection and try again.
          </AppText>
          <TouchableOpacity
            accessibilityRole="button"
            style={{ padding: 14 }}
            onPress={() => {
              setLoadFailed(false);
              fetchConversations();
              fetchCallHistory();
            }}
          >
            <AppText type="bold" style={styles.emptyTitle}>
              Try again
            </AppText>
          </TouchableOpacity>
        </View>
      ) : isLoading && !refreshing ? (
        <ShimmerLoader />
      ) : isMessagesTab && familiesOnly ? (
        <FlatList
          data={families}
          keyExtractor={(item) => item._id}
          contentContainerStyle={styles.listContainer}
          showsVerticalScrollIndicator={false}
          renderItem={({ item, index }) => {
            const isFirst = index === 0;
            const isLast = index === families.length - 1;
            return (
              <TouchableOpacity
                style={[
                  styles.row,
                  isFirst && styles.rowFirst,
                  isLast && styles.rowLast,
                ]}
                activeOpacity={0.72}
                onPress={() =>
                  router.push({
                    pathname: "/family/chat",
                    params: { familyId: item._id, familyName: item.familyName },
                  })
                }
              >
                <FamilyAvatar
                  name={item.familyName}
                  photo={(item as any).familyPhoto}
                  seed={item._id}
                  size={48}
                />
                <View style={styles.rowBody}>
                  <AppText type="bold" style={styles.senderName}>
                    {item.familyName}
                  </AppText>
                  {pendingCounts[item._id] ? (
                    <View style={styles.pendingRow}>
                      <Clock size={11} color={COLORS.muted} />
                      <AppText style={styles.pendingText} numberOfLines={1}>
                        {pendingLatest[item._id]?.body || "Message queued"}
                      </AppText>
                    </View>
                  ) : (
                    <AppText style={styles.msgSnippet}>
                      {(item.members || []).length} members · family chat
                    </AppText>
                  )}
                </View>
                {pendingCounts[item._id] ? (
                  <View style={styles.pendingBadge}>
                    <AppText type="bold" style={styles.pendingBadgeText}>
                      {pendingCounts[item._id]}
                    </AppText>
                  </View>
                ) : null}
              </TouchableOpacity>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <View style={styles.emptyIconCircle}>
                <Users size={28} color={COLORS.muted} />
              </View>
              <AppText type="bold" style={styles.emptyTitle}>
                No families yet
              </AppText>
              <AppText style={styles.emptyText}>
                Join or create a family to see its group chat here.
              </AppText>
            </View>
          }
        />
      ) : isMessagesTab ? (
        <FlatList
          data={filteredConversations}
          keyExtractor={(item) => item._id}
          renderItem={renderConversationItem}
          contentContainerStyle={styles.listContainer}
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
                <MessageSquarePlus size={28} color={COLORS.muted} />
              </View>
              <AppText type="bold" style={styles.emptyTitle}>
                {isFilterActive ? "No unread chats" : "No conversations yet"}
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
          contentContainerStyle={styles.listContainer}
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
                <PhoneMissed size={28} color={COLORS.danger} />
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
      paddingHorizontal: 18,
      paddingTop: 10,
      paddingBottom: 10,
    },
    headerLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    pageTitle: {
      fontSize: 24,
      color: COLORS.black,
      letterSpacing: -0.4,
    },
    countPill: {
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 10,
    },
    countPillText: {
      fontSize: 12,
      color: COLORS.textGrey,
    },
    betaPill: {
      backgroundColor: COLORS.primaryMuted,
      borderWidth: 1,
      borderColor: COLORS.primary,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 8,
    },
    betaPillText: {
      fontSize: 10,
      color: COLORS.black,
      letterSpacing: 0.4,
    },
    headerActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    iconBtn: {
      width: 36,
      height: 36,
      borderRadius: 12,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      alignItems: "center",
      justifyContent: "center",
    },
    iconBtnActive: {
      borderColor: COLORS.primary,
      backgroundColor: COLORS.primaryMuted,
    },
    iconBtnPrimary: {
      backgroundColor: COLORS.primary,
      borderColor: COLORS.primary,
    },

    // Search
    searchWrapper: {
      paddingHorizontal: 16,
      paddingBottom: 10,
    },
    searchBar: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: COLORS.surface,
      paddingHorizontal: 14,
      borderRadius: 12,
      height: 42,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    searchField: {
      flex: 1,
      marginLeft: 8,
      fontSize: 14,
      color: COLORS.black,
    },

    // Controls Strip
    controlsRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 10,
    },
    primaryPills: {
      flexDirection: "row",
      gap: 8,
    },
    modePill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 20,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    modePillActive: {
      backgroundColor: COLORS.primary,
      borderColor: COLORS.primary,
    },
    modePillText: {
      fontSize: 13,
      color: COLORS.textGrey,
    },
    modePillTextActive: {
      color: "#1A1A1A",
    },
    tabBetaBadge: {
      paddingHorizontal: 5,
      paddingVertical: 1,
      borderRadius: 6,
      backgroundColor: "rgba(0,0,0,0.1)",
    },
    tabBetaText: {
      fontSize: 9,
      color: "#1A1A1A",
      letterSpacing: 0.3,
    },
    scopeToggle: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 20,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    scopeToggleActive: {
      backgroundColor: COLORS.primaryMuted,
      borderColor: COLORS.primary,
    },
    scopeToggleText: {
      fontSize: 12,
      color: COLORS.textGrey,
    },
    scopeToggleTextActive: {
      color: "#1A1A1A",
    },

    // Beta Notice Card
    betaNoticeCard: {
      marginHorizontal: 16,
      marginBottom: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 14,
      backgroundColor: COLORS.primaryMuted,
      borderWidth: 1,
      borderColor: COLORS.primary,
      gap: 2,
    },
    betaNoticeTitle: {
      fontSize: 12.5,
      color: COLORS.black,
    },
    betaNoticeBody: {
      fontSize: 12,
      color: COLORS.black,
      lineHeight: 16.5,
    },

    // Grouped Flat List
    listContainer: {
      paddingHorizontal: 16,
      paddingBottom: 120,
    },
    row: {
      position: "relative",
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 13,
      paddingHorizontal: 14,
      backgroundColor: COLORS.surface,
      borderLeftWidth: 1,
      borderRightWidth: 1,
      borderBottomWidth: 1,
      borderColor: COLORS.border,
    },
    rowFirst: {
      borderTopWidth: 1,
      borderTopLeftRadius: 16,
      borderTopRightRadius: 16,
    },
    rowLast: {
      borderBottomLeftRadius: 16,
      borderBottomRightRadius: 16,
    },
    rowUnread: {
      backgroundColor: COLORS.primaryMuted,
    },
    unreadRail: {
      position: "absolute",
      left: 0,
      top: 10,
      bottom: 10,
      width: 3,
      borderTopRightRadius: 3,
      borderBottomRightRadius: 3,
      backgroundColor: COLORS.primary,
    },
    avatarContainer: {
      position: "relative",
    },
    avatarImg: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: COLORS.surfaceAlt,
    },
    avatarPlaceholder: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: COLORS.surfaceAlt,
      alignItems: "center",
      justifyContent: "center",
    },
    onlineDot: {
      position: "absolute",
      bottom: 0,
      right: 0,
      width: 13,
      height: 13,
      backgroundColor: COLORS.success,
      borderRadius: 6.5,
      borderWidth: 2,
      borderColor: COLORS.surface,
    },
    missedDot: {
      position: "absolute",
      bottom: 0,
      right: 0,
      width: 13,
      height: 13,
      backgroundColor: COLORS.danger,
      borderRadius: 6.5,
      borderWidth: 2,
      borderColor: COLORS.surface,
    },
    rowBody: {
      flex: 1,
      marginLeft: 12,
    },
    rowTopLine: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: 3,
      gap: 8,
    },
    senderName: {
      flex: 1,
      fontSize: 15,
      color: COLORS.black,
    },
    timeText: {
      fontSize: 11.5,
      color: COLORS.muted,
    },
    unreadTime: {
      color: COLORS.black,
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
      marginRight: 8,
    },
    pendingRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      marginTop: 2,
    },
    pendingText: {
      flex: 1,
      fontSize: 12.5,
      color: COLORS.muted,
    },
    pendingBadge: {
      minWidth: 20,
      height: 20,
      borderRadius: 10,
      paddingHorizontal: 5,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: COLORS.muted,
    },
    pendingBadgeText: {
      color: "#FFFFFF",
      fontSize: 11,
    },
    msgSnippetUnread: {
      color: COLORS.black,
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
      color: "#1A1A1A",
      fontSize: 11,
    },
    callStatusRow: {
      flexDirection: "row",
      alignItems: "center",
      marginTop: 2,
    },
    callStatusText: {
      marginLeft: 5,
      fontSize: 12.5,
    },
    rowActions: {
      flexDirection: "row",
      marginLeft: 8,
      alignItems: "center",
      gap: 6,
    },
    actionIconBtn: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: COLORS.background,
      borderWidth: 1,
      borderColor: COLORS.border,
      alignItems: "center",
      justifyContent: "center",
    },

    emptyState: {
      alignItems: "center",
      paddingTop: 72,
      paddingHorizontal: 32,
    },
    emptyIconCircle: {
      width: 58,
      height: 58,
      borderRadius: 29,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 14,
    },
    emptyTitle: {
      fontSize: 16,
      color: COLORS.black,
      marginBottom: 5,
      textAlign: "center",
    },
    emptyText: {
      fontSize: 13,
      color: COLORS.textGrey,
      textAlign: "center",
      lineHeight: 18,
    },

    modalIndicator: {
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: c.surfaceAlt,
      marginBottom: 20,
    },
    cancelButton: {
      width: "100%",
      paddingVertical: 12,
      alignItems: "center",
    },
    cancelButtonText: {
      fontSize: 14.5,
      color: COLORS.textGrey,
      marginBottom: 24,
    },
  };
});

export default InboxScreen;
