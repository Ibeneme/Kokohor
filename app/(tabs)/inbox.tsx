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

import { makeThemedPalette } from "@/src/theme/themed";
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
    <View className="px-4 pb-30">
      {[1, 2, 3, 4, 5, 6].map((key, idx, arr) => (
        <Animated.View
          key={key}
          className={`relative flex-row items-center py-[13px] px-3.5 bg-card border-l border-r border-b border-border ${idx === 0 ? "border-t rounded-tl-[16px] rounded-tr-[16px]" : ""} ${idx === arr.length - 1 ? "rounded-bl-[16px] rounded-br-[16px]" : ""}`}
          style={{ opacity: animatedValue }}
        >
          <View
            className="w-12 h-12 rounded-[24px]"
            style={{ backgroundColor: tc.surfaceAlt }}
          />
          <View className="flex-1 ml-3">
            <View
              className="h-3.5 w-[52%] rounded-[6px] mb-2"
              style={{ backgroundColor: tc.surfaceAlt }}
            />
            <View
              className="h-3 w-[82%] rounded-[6px]"
              style={{ backgroundColor: tc.surfaceAlt }}
            />
          </View>
        </Animated.View>
      ))}
    </View>
  );
};

const InboxScreen = () => {
  const { COLORS } = usePalette();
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
        className={`relative flex-row items-center py-[13px] px-3.5 border-l border-r border-b border-border ${isUnread ? "bg-primary-soft" : "bg-card"} ${isFirst ? "border-t rounded-tl-[16px] rounded-tr-[16px]" : ""} ${isLast ? "rounded-bl-[16px] rounded-br-[16px]" : ""}`}
        onPress={() => handleConversationPress(item)}
      >
        {isUnread && <View className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-tr-[3px] rounded-br-[3px] bg-primary" />}

        <View className="relative">
          {item.profilePicture ? (
            <Image
              source={{ uri: item.profilePicture }}
              className="w-12 h-12 rounded-[24px] bg-surface-alt"
            />
          ) : (
            <View className="w-12 h-12 rounded-[24px] bg-surface-alt items-center justify-center">
              <UserIcon size={20} color={COLORS.muted} />
            </View>
          )}
          {isOnline && <View className="absolute bottom-0 right-0 w-[13px] h-[13px] bg-success rounded-[6.5px] border-2 border-card" />}
        </View>

        <View className="flex-1 ml-3">
          <View className="flex-row justify-between items-center mb-[3px] gap-2">
            <AppText type="bold" className="flex-1 text-[15px] text-text" numberOfLines={1}>
              {item.senderName}
            </AppText>
            <AppText className={`text-[11.5px] ${isUnread ? "text-text" : "text-placeholder"}`}>
              {time}
            </AppText>
          </View>
          <View className="flex-row justify-between items-center">
            <AppText
              numberOfLines={1}
              className={`flex-1 text-[13px] mr-2 ${isUnread ? "text-text" : "text-text-muted"}`}
            >
              {cleanSystemText(item.lastMessage)}
            </AppText>
            {isUnread && (
              <View className="bg-primary min-w-5 px-1.5 py-0.5 rounded-[10px] items-center">
                <AppText type="bold" className="text-[#1A1A1A] text-[11px]">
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
        className={`relative flex-row items-center py-[13px] px-3.5 bg-card border-l border-r border-b border-border ${isFirst ? "border-t rounded-tl-[16px] rounded-tr-[16px]" : ""} ${isLast ? "rounded-bl-[16px] rounded-br-[16px]" : ""}`}
        onPress={() => handleMessagePress(item)}
      >
        <View className="relative">
          {item.isGroup ? (
            <View className="w-12 h-12 rounded-[24px] bg-surface-alt items-center justify-center">
              <Users size={20} color={COLORS.muted} />
            </View>
          ) : item.otherPersonProfilePicture ? (
            <Image
              source={{ uri: item.otherPersonProfilePicture }}
              className="w-12 h-12 rounded-[24px] bg-surface-alt"
            />
          ) : (
            <View className="w-12 h-12 rounded-[24px] bg-surface-alt items-center justify-center">
              <UserIcon size={20} color={COLORS.muted} />
            </View>
          )}
          {isMissed && <View className="absolute bottom-0 right-0 w-[13px] h-[13px] bg-danger rounded-[6.5px] border-2 border-card" />}
        </View>

        <View className="flex-1 ml-3">
          <AppText
            type="bold"
            className={`flex-1 text-[15px] ${(isMissed || isRejected) ? "text-danger" : "text-text"}`}
            numberOfLines={1}
          >
            {item.otherPersonName}
          </AppText>
          <View className="flex-row items-center mt-0.5">
            <DirectionIcon size={13} color={callColor} />
            <AppText className="ml-[5px] text-[12.5px]" style={{ color: callColor }}>
              {callTimeDetail}
            </AppText>
          </View>
        </View>

        <View className="flex-row ml-2 items-center gap-1.5">
          {!item.isGroup && (
            <TouchableOpacity
              className="w-9 h-9 rounded-[10px] bg-background border border-border items-center justify-center"
              onPress={() => handleDialPress(item, "video")}
              activeOpacity={0.8}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              accessibilityLabel={`Video call ${item.otherPersonName}`}
            >
              <Video size={17} color={COLORS.black} />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            className="w-9 h-9 rounded-[10px] bg-background border border-border items-center justify-center"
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
    <SafeAreaView className="flex-1 bg-background">
      {/* Compact Header */}
      <View className="flex-row justify-between items-center px-4.5 pt-2.5 pb-2.5">
        <View className="flex-row items-center gap-2">
          <AppText type="bold" className="text-[24px] text-text tracking-[-0.4px]">
            {isMessagesTab ? "Messages" : "Calls"}
          </AppText>
          <View className="bg-card border border-border px-2 py-0.5 rounded-[10px]">
            <AppText type="bold" className="text-[12px] text-text-muted">
              {isMessagesTab ? conversations.length : callLogs.length}
            </AppText>
          </View>
          {!isMessagesTab && (
            <View className="bg-primary-soft border border-primary px-[7px] py-0.5 rounded-[8px]">
              <AppText type="bold" className="text-[10px] text-text tracking-[0.4px]">
                BETA
              </AppText>
            </View>
          )}
        </View>

        <View className="flex-row items-center gap-2">
          <TouchableOpacity
            onPress={() => {
              if (searchOpen) setSearchQuery("");
              setSearchOpen((v) => !v);
            }}
            className={`w-9 h-9 rounded-[12px] border items-center justify-center ${searchOpen ? "bg-primary-soft border-primary" : "bg-card border-border"}`}
          >
            {searchOpen ? (
              <X size={18} color={COLORS.black} />
            ) : (
              <Search size={18} color={COLORS.black} />
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setIsFilterActive((v) => !v)}
            className={`w-9 h-9 rounded-[12px] border items-center justify-center ${isFilterActive ? "bg-primary-soft border-primary" : "bg-card border-border"}`}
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
              className="w-9 h-9 rounded-[12px] bg-primary border border-primary items-center justify-center"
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
              className="w-9 h-9 rounded-[12px] bg-primary border border-primary items-center justify-center"
              accessibilityLabel="New group call"
            >
              <PhoneCall size={17} color="#1A1A1A" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Expandable Search */}
      {searchOpen && (
        <View className="px-4 pb-2.5">
          <View className="flex-row items-center bg-card px-3.5 rounded-[12px] h-10.5 border border-border">
            <Search size={16} color={COLORS.muted} />
            <TextInput
              placeholder={
                isMessagesTab
                  ? "Search people or messages..."
                  : "Search calls..."
              }
              placeholderTextColor={COLORS.muted}
              className="flex-1 ml-2 text-[14px] text-text"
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
      <View className="flex-row items-center justify-between px-4 pt-2 pb-2.5">
        <View className="flex-row gap-2">
          <TouchableOpacity
            className={`flex-row items-center gap-1.5 px-3.5 py-[7px] rounded-[20px] border ${isMessagesTab ? "bg-primary border-primary" : "bg-card border-border"}`}
            onPress={() => handleTabChange("messages")}
            activeOpacity={0.8}
          >
            <AppText
              type="bold"
              className={`text-[13px] ${isMessagesTab ? "text-[#1A1A1A]" : "text-text-muted"}`}
            >
              Messages
            </AppText>
          </TouchableOpacity>

          <TouchableOpacity
            className={`flex-row items-center gap-1.5 px-3.5 py-[7px] rounded-[20px] border ${!isMessagesTab ? "bg-primary border-primary" : "bg-card border-border"}`}
            onPress={() => handleTabChange("calls")}
            activeOpacity={0.8}
          >
            <AppText
              type="bold"
              className={`text-[13px] ${!isMessagesTab ? "text-[#1A1A1A]" : "text-text-muted"}`}
            >
              Calls
            </AppText>
            <View className={`px-[5px] py-px rounded-[6px] ${!isMessagesTab ? "bg-[rgba(0,0,0,0.1)]" : "bg-surface-alt"}`}>
              <AppText type="bold" className={`text-[9px] tracking-[0.3px] ${!isMessagesTab ? "text-[#1A1A1A]" : "text-text-muted"}`}>
                BETA
              </AppText>
            </View>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          className={`flex-row items-center gap-[5px] px-3 py-[7px] rounded-[20px] border ${familiesOnly ? "bg-primary-soft border-primary" : "bg-card border-border"}`}
          onPress={() => setFamiliesOnly((v) => !v)}
          activeOpacity={0.8}
        >
          <Users size={13} color={familiesOnly ? "#1A1A1A" : COLORS.textGrey} />
          <AppText
            type="bold"
            className={`text-[12px] ${familiesOnly ? "text-[#1A1A1A]" : "text-text-muted"}`}
          >
            {familiesOnly ? "Families" : "Direct"}
          </AppText>
        </TouchableOpacity>
      </View>

      {!isMessagesTab && (
        <View className="mx-4 mb-3 px-3.5 py-2.5 rounded-[14px] bg-primary-soft border border-primary gap-0.5">
          <AppText type="bold" className="text-[12.5px] text-text">
            Calls are currently in Beta
          </AppText>
          <AppText className="text-[12px] text-text leading-[16.5px]">
            You may experience call bugs such as dropped audio, delayed
            connections, or missed rings while we improve reliability.
          </AppText>
        </View>
      )}

      {/* Content Lists */}
      {isLoading && !refreshing && loadFailed ? (
        <View className="items-center pt-18 px-8">
          <AppText type="bold" className="text-[16px] text-text mb-[5px] text-center">
            {isMessagesTab ? "Couldn't load messages" : "Couldn't load calls"}
          </AppText>
          <AppText className="text-[13px] text-text-muted text-center leading-[18px]">
            Check your connection and try again.
          </AppText>
          <TouchableOpacity
            accessibilityRole="button"
            className="p-3.5"
            onPress={() => {
              setLoadFailed(false);
              fetchConversations();
              fetchCallHistory();
            }}
          >
            <AppText type="bold" className="text-[16px] text-text mb-[5px] text-center">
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
          contentContainerClassName="px-4 pb-30"
          showsVerticalScrollIndicator={false}
          renderItem={({ item, index }) => {
            const isFirst = index === 0;
            const isLast = index === families.length - 1;
            return (
              <TouchableOpacity
                className={`relative flex-row items-center py-[13px] px-3.5 bg-card border-l border-r border-b border-border ${isFirst ? "border-t rounded-tl-[16px] rounded-tr-[16px]" : ""} ${isLast ? "rounded-bl-[16px] rounded-br-[16px]" : ""}`}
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
                <View className="flex-1 ml-3">
                  <AppText type="bold" className="flex-1 text-[15px] text-text">
                    {item.familyName}
                  </AppText>
                  {pendingCounts[item._id] ? (
                    <View className="flex-row items-center gap-1 mt-0.5">
                      <Clock size={11} color={COLORS.muted} />
                      <AppText className="flex-1 text-[12.5px] text-placeholder" numberOfLines={1}>
                        {pendingLatest[item._id]?.body || "Message queued"}
                      </AppText>
                    </View>
                  ) : (
                    <AppText className="flex-1 text-[13px] text-text-muted mr-2">
                      {(item.members || []).length} members · family chat
                    </AppText>
                  )}
                </View>
                {pendingCounts[item._id] ? (
                  <View className="min-w-5 h-5 rounded-[10px] px-[5px] items-center justify-center bg-placeholder">
                    <AppText type="bold" className="text-white text-[11px]">
                      {pendingCounts[item._id]}
                    </AppText>
                  </View>
                ) : null}
              </TouchableOpacity>
            );
          }}
          ListEmptyComponent={
            <View className="items-center pt-18 px-8">
              <View className="w-14.5 h-14.5 rounded-[29px] bg-card border border-border items-center justify-center mb-3.5">
                <Users size={28} color={COLORS.muted} />
              </View>
              <AppText type="bold" className="text-[16px] text-text mb-[5px] text-center">
                No families yet
              </AppText>
              <AppText className="text-[13px] text-text-muted text-center leading-[18px]">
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
          contentContainerClassName="px-4 pb-30"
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
            <View className="items-center pt-18 px-8">
              <View className="w-14.5 h-14.5 rounded-[29px] bg-card border border-border items-center justify-center mb-3.5">
                <MessageSquarePlus size={28} color={COLORS.muted} />
              </View>
              <AppText type="bold" className="text-[16px] text-text mb-[5px] text-center">
                {isFilterActive ? "No unread chats" : "No conversations yet"}
              </AppText>
              <AppText className="text-[13px] text-text-muted text-center leading-[18px]">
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
          contentContainerClassName="px-4 pb-30"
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
            <View className="items-center pt-18 px-8">
              <View className="w-14.5 h-14.5 rounded-[29px] bg-card border border-border items-center justify-center mb-3.5">
                <PhoneMissed size={28} color={COLORS.danger} />
              </View>
              <AppText type="bold" className="text-[16px] text-text mb-[5px] text-center">
                {isFilterActive ? "No missed calls" : "No calls yet"}
              </AppText>
              <AppText className="text-[13px] text-text-muted text-center leading-[18px]">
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

export default InboxScreen;
