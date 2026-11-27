import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from "react";
import {
  View,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Modal,
  Dimensions,
  Pressable,
  ActivityIndicator,
  Keyboard,
  Animated,
  } from "react-native";
import { TextInput } from "@/src/ui/TextInput";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image } from "expo-image";
import { Audio } from "expo-av";
import * as ImagePicker from "expo-image-picker";
import * as FileSystemLegacy from "expo-file-system/legacy";
import { AppText } from "@/src/ui/AppText";
import {
  Send,
  ChevronLeft,
  Mic,
  Square,
  Play,
  User as UserIcon,
  Trash2,
  Pause,
  Plus,
  Image as ImageIcon,
  X,
  Check,
  CheckCheck,
  Clock,
  Phone,
  Video,
  AlertTriangle,
  MoreVertical,
  BellOff,
  Search,
} from "lucide-react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSocket } from "@/src/contexts/SocketProvider";
import { useSelector } from "react-redux";
import { RootState } from "@/src/redux/store";
import { isUserBlocked, activeSnooze } from "@/src/redux/slices/moderationSlice";
import { MuteBlockSheet } from "@/src/components/MuteBlockSheet";
import { cleanSystemText } from "@/src/utils/chatText";
import { SearchBar } from "@/src/components/SearchBar";
import { useChatSearch, highlightParts } from "@/src/hooks/useChatSearch";
import { useVoicePlayer, useVoicePlayerSource } from "@/src/contexts/VoicePlayerProvider";

import { makeThemedStyles, makeThemedPalette } from "@/src/theme/themed";
import { ThemeColors } from "@/src/theme/tokens";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { appAlert } from "@/src/ui/Dialog";
interface Message {
  uuid: string;
  message: string;
  senderName: string;
  senderId: string;
  timestamp: string;
  messageType?: "text" | "voice" | "image" | "call";
  imageuri?: string;
  audioUri?: string;
  duration?: number;
  status?: "pending" | "sent" | "delivered" | "read" | "failed";
  isRead?: boolean;
  canEdit?: boolean;
}

type ListRow =
  | { rowType: "separator"; uuid: string; label: string }
  | { rowType: "message"; uuid: string; data: Message };

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const EDIT_DELETE_WINDOW_MINUTES = 5;

const buildPalette = (c: ThemeColors) => ({
  PRIMARY_YELLOW: c.primary,
  PRIMARY_YELLOW_DARK: c.warning,
  BG_COLOR: c.background,
  GRAY: c.placeholder,
  READ_BLUE: c.accent,
});
const usePalette = makeThemedPalette(buildPalette);


const TYPING_DEBOUNCE_MS = 400;
const TYPING_STOP_MS = 1800;

// ── Date helpers ─────────────────────────────────────────────
const isSameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

const formatDayLabel = (dateStr: string) => {
  const date = new Date(dateStr);
  const now = new Date();
  const yesterday = new Date();
  yesterday.setDate(now.getDate() - 1);

  if (isSameDay(date, now)) return "Today";
  if (isSameDay(date, yesterday)) return "Yesterday";

  const withinWeek = now.getTime() - date.getTime() < 6 * 24 * 60 * 60 * 1000;
  if (withinWeek) {
    return date.toLocaleDateString([], { weekday: "long" });
  }

  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString([], {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: sameYear ? undefined : "numeric",
  });
};

// ── Animated typing bubble ──────────────────────────────────
const TypingBubble = () => {
  const styles = useStyles();

  const d1 = useRef(new Animated.Value(0)).current;
  const d2 = useRef(new Animated.Value(0)).current;
  const d3 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const bounce = (val: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(val, {
            toValue: -5,
            duration: 280,
            useNativeDriver: true,
          }),
          Animated.timing(val, {
            toValue: 0,
            duration: 280,
            useNativeDriver: true,
          }),
          Animated.delay(200),
        ])
      );
    const a1 = bounce(d1, 0);
    const a2 = bounce(d2, 120);
    const a3 = bounce(d3, 240);
    a1.start();
    a2.start();
    a3.start();
    return () => {
      a1.stop();
      a2.stop();
      a3.stop();
    };
  }, [d1, d2, d3]);

  return (
    <View style={styles.typingRow}>
      <View style={styles.typingBubble}>
        <Animated.View
          style={[styles.typingDot, { transform: [{ translateY: d1 }] }]}
        />
        <Animated.View
          style={[styles.typingDot, { transform: [{ translateY: d2 }] }]}
        />
        <Animated.View
          style={[styles.typingDot, { transform: [{ translateY: d3 }] }]}
        />
      </View>
    </View>
  );
};

const ChatScreen = () => {
  const { PRIMARY_YELLOW_DARK, GRAY, READ_BLUE } = usePalette();
  const styles = useStyles();
  const tc = useTheme().colors;

  const router = useRouter();
  const { socket } = useSocket();
  const flatListRef = useRef<FlatList>(null);
  const insets = useSafeAreaInsets();
  const prevMsgCount = useRef(0);

  const {
    uuid,
    senderId,
    senderName,
    receiverId,
    receiverName,
    receiverProfilePicture,
    isOnline,
    senderProfilePicture,
  } = useLocalSearchParams<{
    uuid: string;
    senderId: string;
    senderName: string;
    receiverId: string;
    receiverName: string;
    receiverProfilePicture?: string;
    isOnline?: string;
    senderProfilePicture?: string;
  }>();

  const CHAT_STORAGE_KEY = `messages_${uuid}`;
  const INBOX_KEY = `last_msg_${receiverId}`;

  const [messages, setMessages] = useState<Message[]>([]);
  const [muteSheetVisible, setMuteSheetVisible] = useState(false);
  const moderation = useSelector((state: RootState) => state.moderation);
  const iBlockedThem = isUserBlocked(moderation, receiverId);
  const userSnoozed = !!activeSnooze(moderation, "user", receiverId);
  const [inputText, setInputText] = useState("");
  const [isOtherUserTyping, setIsOtherUserTyping] = useState(false);
  const [typingName, setTypingName] = useState("");
  const [showOptions, setShowOptions] = useState(false);
  const [isPeerOnline, setIsPeerOnline] = useState(
    isOnline === "true" || isOnline === true
  );

  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordDuration, setRecordDuration] = useState(0);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const voicePlayer = useVoicePlayer();
  // Hide the global mini-player while this DM (which has inline controls) is open.
  useVoicePlayerSource(uuid ? `dm:${uuid}` : undefined);
  const playingId = voicePlayer.playing && voicePlayer.track ? voicePlayer.track.id : null;
  const [isAudioBusy, setIsAudioBusy] = useState(false);
  const [imageViewerVisible, setImageViewerVisible] = useState(false);
  const [currentImageUri, setCurrentImageUri] = useState<string>("");

  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [selectedMessage, setSelectedMessage] = useState<Message | null>(null);
  const [messageOptionsVisible, setMessageOptionsVisible] = useState(false);

  // Beta Call Warning Modal States
  const [showBetaModal, setShowBetaModal] = useState(false);
  const [pendingCallType, setPendingCallType] = useState<"audio" | "video">(
    "audio"
  );

  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isTypingRef = useRef(false);
  const typingDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const typingStopRef = useRef<NodeJS.Timeout | null>(null);

  // ---------- persistence ----------
  const saveToLocal = async (msgs: Message[]) => {
    try {
      await AsyncStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(msgs));
      if (msgs.length > 0) {
        const last = msgs[msgs.length - 1];
        await AsyncStorage.setItem(
          INBOX_KEY,
          JSON.stringify({
            receiverId,
            receiverName,
            receiverProfilePicture,
            lastMessage:
              last.messageType === "text"
                ? last.message
                : `[${last.messageType}]`,
            timestamp: last.timestamp,
          })
        );
      }
    } catch (e) {
      console.error("Local save failed", e);
    }
  };

  const updateAndPersist = (updater: (prev: Message[]) => Message[]) => {
    setMessages((prev) => {
      const next = updater(prev);
      saveToLocal(next);
      return next;
    });
  };

  const emitMarkMessagesRead = useCallback(() => {
    if (!socket || !uuid || !senderId) return;
    socket.emit("mark_messages_read", {
      uuid,
      userId: senderId,
    });
  }, [socket, uuid, senderId]);

  const ensureSocketAndJoin = useCallback(() => {
    if (!socket || !uuid) return false;

    socket.emit("join_room", {
      uuid,
      fullName: senderName,
      userId: senderId,
    });

    if (senderId) {
      socket.emit("register_user", { userId: senderId });
    }

    return socket.connected;
  }, [socket, uuid, senderName, senderId]);

  // ---------- typing ----------
  const emitStopTyping = useCallback(() => {
    if (!socket || !uuid || !isTypingRef.current) return;
    isTypingRef.current = false;
    socket.emit("stop_typing", { uuid });
  }, [socket, uuid]);

  const emitTyping = useCallback(() => {
    if (!socket || !uuid) return;
    if (!isTypingRef.current) {
      isTypingRef.current = true;
      socket.emit("typing", {
        uuid,
        fullName: senderName || "Someone",
      });
    }
    if (typingStopRef.current) clearTimeout(typingStopRef.current);
    typingStopRef.current = setTimeout(emitStopTyping, TYPING_STOP_MS);
  }, [socket, uuid, senderName, emitStopTyping]);

  const handleInputChange = useCallback(
    (text: string) => {
      if (editingMessageId) {
        setEditText(text);
        return;
      }
      setInputText(text);
      if (!text.trim()) {
        if (typingDebounceRef.current) clearTimeout(typingDebounceRef.current);
        emitStopTyping();
        return;
      }
      if (typingDebounceRef.current) clearTimeout(typingDebounceRef.current);
      typingDebounceRef.current = setTimeout(emitTyping, TYPING_DEBOUNCE_MS);
    },
    [editingMessageId, emitTyping, emitStopTyping]
  );

  // ---------- initial load ----------
  useEffect(() => {
    (async () => {
      const cached = await AsyncStorage.getItem(CHAT_STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        prevMsgCount.current = parsed.length;
        setMessages(parsed);
      }
      try {
        const { status } = await Audio.requestPermissionsAsync();
        if (status === "granted") {
          await Audio.setAudioModeAsync({
            allowsRecordingIOS: true,
            playsInSilentModeIOS: true,
            shouldDuckAndroid: true,
            interruptionModeAndroid: 2,
            playThroughEarpieceAndroid: false,
          });
        }
      } catch (err) {
        console.error("Audio setup error:", err);
      }
    })();
  }, [uuid]);

  useEffect(() => {
    if (messages.length > prevMsgCount.current || isOtherUserTyping) {
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 80);
    }
    prevMsgCount.current = messages.length;
  }, [messages, isOtherUserTyping]);

  // ---------- socket ----------
  useEffect(() => {
    if (!socket || !uuid) return;

    ensureSocketAndJoin();
    emitMarkMessagesRead();

    const onConnect = () => {
      ensureSocketAndJoin();
      emitMarkMessagesRead();
    };

    socket.on("connect", onConnect);
    socket.on("reconnect", onConnect);

    socket.on("load_messages", (history: any[]) => {
      const now = Date.now();
      const processed: Message[] = history.map((m) => {
        const isMine = m.senderId === senderId;
        const read = Boolean(m.isRead);
        let status: Message["status"] = "sent";
        if (isMine) status = read ? "read" : "delivered";
        return {
          ...m,
          uuid: m.messageUuid || m.uuid,
          imageuri:
            m.messageType === "image" ? m.imageuri || m.mediaUri : undefined,
          audioUri:
            m.messageType === "voice" ? m.audioUri || m.mediaUri : undefined,
          isRead: read,
          status,
          canEdit:
            isMine &&
            (now - new Date(m.timestamp).getTime()) / 60000 <=
              EDIT_DELETE_WINDOW_MINUTES,
        };
      });
      updateAndPersist(() => processed);
      emitMarkMessagesRead();
    });

    socket.on("receive_message", (data: any) => {
      setIsPeerOnline(true);
      const targetUuid = data.messageUuid || data.uuid;
      const fromPeer = data.senderId !== senderId;

      updateAndPersist((prev) => {
        const exists = prev.some((m) => m.uuid === targetUuid);

        if (exists) {
          return prev.map((m) => {
            if (m.uuid !== targetUuid) return m;
            if (m.senderId !== senderId)
              return { ...m, ...data, uuid: targetUuid };
            const nextStatus: Message["status"] =
              m.status === "read"
                ? "read"
                : isPeerOnline
                ? "delivered"
                : "sent";
            return {
              ...m,
              ...data,
              uuid: targetUuid,
              status: nextStatus,
              isRead: m.isRead || Boolean(data.isRead),
            };
          });
        }

        return [
          ...prev,
          {
            ...data,
            uuid: targetUuid,
            status: "sent" as const,
            isRead: false,
          },
        ];
      });

      if (fromPeer) {
        emitMarkMessagesRead();
      }
    });

    socket.on("messages_marked_read", (payload: any) => {
      if (payload?.roomUuid && payload.roomUuid !== uuid) return;
      const readerId = payload?.readerId;
      if (readerId && String(readerId) === String(senderId)) return;

      updateAndPersist((prev) =>
        prev.map((m) => {
          if (m.senderId !== senderId) return m;
          if (m.status === "pending" || m.status === "failed") return m;
          return { ...m, isRead: true, status: "read" as const };
        })
      );
    });

    // Server refused delivery (one of us blocked the other).
    const onMessageError = (payload: any) => {
      if (!payload?.messageUuid) return;
      updateAndPersist((prev) =>
        prev.map((m) => (m.uuid === payload.messageUuid ? { ...m, status: "failed" as const } : m))
      );
      if (payload.error === "blocked") {
        appAlert("Message not sent", payload.message || "You can't message this user.");
      }
    };
    socket.on("message_error", onMessageError);
    const onCallBlocked = (payload: any) => {
      appAlert("Call not placed", payload?.message || "You can't call this user.");
    };
    socket.on("kookohor-call-blocked", onCallBlocked);

    socket.on("message_deleted", ({ uuid: msgUuid }: any) => {
      updateAndPersist((prev) => prev.filter((m) => m.uuid !== msgUuid));
    });

    socket.on("user_typing", (data: any) => {
      if (data.roomUuid !== uuid) return;
      if (data.isTyping) {
        setIsOtherUserTyping(true);
        setTypingName(data.name || receiverName || "Someone");
        setIsPeerOnline(true);
        updateAndPersist((prev) =>
          prev.map((m) =>
            m.senderId === senderId && m.status === "sent"
              ? { ...m, status: "delivered" as const }
              : m
          )
        );
      } else {
        setIsOtherUserTyping(false);
      }
    });

    return () => {
      emitStopTyping();
      if (typingDebounceRef.current) clearTimeout(typingDebounceRef.current);
      if (typingStopRef.current) clearTimeout(typingStopRef.current);
      socket.off("connect", onConnect);
      socket.off("reconnect", onConnect);
      socket.off("load_messages");
      socket.off("receive_message");
      socket.off("messages_marked_read");
      socket.off("message_deleted");
      socket.off("user_typing");
      socket.off("message_error", onMessageError);
      socket.off("kookohor-call-blocked", onCallBlocked);
    };
  }, [
    socket,
    uuid,
    senderId,
    senderName,
    receiverId,
    receiverName,
    emitStopTyping,
    emitMarkMessagesRead,
    ensureSocketAndJoin,
    isPeerOnline,
  ]);

  // ---------- call interception ----------
  const handleInitiateCall = (type: "audio" | "video") => {
    if (iBlockedThem) {
      appAlert("Blocked", `Unblock ${receiverName || "this user"} to call them.`);
      return;
    }
    setPendingCallType(type);
    setShowBetaModal(true);
  };

  const executeCall = () => {
    setShowBetaModal(false);
    if (pendingCallType === "video") {
      router.push({
        pathname: "/call/audio-call",
        params: {
          roomId: uuid,
          callerId: senderId,
          receiverId,
          receiverName,
          receiverProfilePicture: receiverProfilePicture || "",
          isCaller: "true",
          callType: "video",
          initialMode: "video",
        },
      });
    } else {
      router.push({
        pathname: "/call/audio-call",
        params: {
          roomId: uuid,
          callerId: senderId,
          receiverId,
          receiverName,
          receiverProfilePicture: receiverProfilePicture || "",
          isCaller: "true",
          callType: "audio",
        },
      });
    }
  };

  // ---------- send / edit ----------
  const handleSendOrEditMessage = () => {
    if (!socket) return;
    if (iBlockedThem) {
      appAlert("Blocked", `Unblock ${receiverName || "this user"} to send messages.`);
      return;
    }

    ensureSocketAndJoin();

    emitStopTyping();
    if (typingDebounceRef.current) clearTimeout(typingDebounceRef.current);
    if (typingStopRef.current) clearTimeout(typingStopRef.current);

    if (editingMessageId) {
      if (!editText.trim()) return;
      socket.emit("edit_message", {
        uuid,
        messageUuid: editingMessageId,
        newMessage: editText.trim(),
        userId: senderId,
      });
      updateAndPersist((prev) =>
        prev.map((m) =>
          m.uuid === editingMessageId ? { ...m, message: editText.trim() } : m
        )
      );
      setEditingMessageId(null);
      setEditText("");
    } else {
      if (!inputText.trim()) return;
      const msgUuid = `${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 10)}`;
      updateAndPersist((prev) => [
        ...prev,
        {
          uuid: msgUuid,
          message: inputText.trim(),
          senderName: senderName || "You",
          senderId: senderId!,
          timestamp: new Date().toISOString(),
          messageType: "text",
          status: "pending",
          isRead: false,
          canEdit: true,
        },
      ]);
      socket.emit("send_message", {
        uuid,
        message: inputText.trim(),
        fullName: senderName,
        userId: senderId,
        receiverId,
        messageUuid: msgUuid,
        messageType: "text",
        receiverProfilePicture: receiverProfilePicture || "",
        senderProfilePicture: senderProfilePicture || "",
      });
      setInputText("");
    }
  };

  const fileToBase64 = async (uri: string) =>
    FileSystemLegacy.readAsStringAsync(uri, {
      encoding: FileSystemLegacy.EncodingType.Base64,
    });

  const startRecording = async () => {
    // Stop any voice note that's playing before the mic opens.
    await voicePlayer.stop();
    try {
      emitStopTyping();
      const { status } = await Audio.requestPermissionsAsync();
      if (status !== "granted") return;
      setRecording(null);
      setPreviewUri(null);
      setRecordDuration(0);
      const newRec = new Audio.Recording();
      await newRec.prepareToRecordAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      await newRec.startAsync();
      setRecording(newRec);
      setIsRecording(true);
      recordingTimerRef.current = setInterval(
        () => setRecordDuration((p) => p + 1),
        1000
      );
    } catch (err) {
      console.error(err);
    }
  };

  const stopRecording = async () => {
    if (!recording) return;
    setIsRecording(false);
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    try {
      await recording.stopAndUnloadAsync();
      const uri = recording.getURI();
      if (uri) setPreviewUri(uri);
    } catch (err) {
      console.error(err);
    }
  };

  const sendVoiceNote = async () => {
    if (!previewUri || !socket) return;

    ensureSocketAndJoin();

    const msgUuid = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    updateAndPersist((p) => [
      ...p,
      {
        uuid: msgUuid,
        message: "",
        senderName: senderName || "You",
        senderId: senderId!,
        timestamp: new Date().toISOString(),
        messageType: "voice",
        audioUri: previewUri,
        duration: recordDuration,
        status: "pending",
        isRead: false,
      },
    ]);
    try {
      const base64 = await fileToBase64(previewUri);
      socket.emit("send_message", {
        uuid,
        fullName: senderName,
        userId: senderId,
        receiverId,
        messageUuid: msgUuid,
        messageType: "voice",
        mediaUri: `data:audio/m4a;base64,${base64}`,
        duration: recordDuration,
        receiverProfilePicture: receiverProfilePicture || "",
        senderProfilePicture: senderProfilePicture || "",
      });
      setPreviewUri(null);
    } catch {
      updateAndPersist((p) =>
        p.map((m) => (m.uuid === msgUuid ? { ...m, status: "failed" } : m))
      );
    }
  };

  const handlePickImage = async () => {
    if (!socket) return;

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.6,
      base64: true,
    });
    if (result.canceled || !result.assets?.[0]) return;

    ensureSocketAndJoin();

    const { uri, base64 } = result.assets[0];
    const msgUuid = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    updateAndPersist((p) => [
      ...p,
      {
        uuid: msgUuid,
        message: "",
        senderName: senderName || "You",
        senderId: senderId!,
        timestamp: new Date().toISOString(),
        messageType: "image",
        imageuri: uri,
        status: "pending",
        isRead: false,
      },
    ]);
    setShowOptions(false);
    socket.emit("send_message", {
      uuid,
      fullName: senderName,
      userId: senderId,
      receiverId,
      messageUuid: msgUuid,
      messageType: "image",
      mediaUri: `data:image/jpeg;base64,${base64}`,
      receiverProfilePicture: receiverProfilePicture || "",
      senderProfilePicture: senderProfilePicture || "",
    });
  };

  // Voice notes play through the global player (src/contexts/VoicePlayerProvider)
  // so they keep playing — with a top mini-player — after leaving this chat.
  const handleToggleAudioPlayback = async (uri: string, messageUuid: string) => {
    const msg = messages.find((m) => m.uuid === messageUuid);
    const fromMe = msg?.senderId === senderId;
    await voicePlayer.toggle({
      id: messageUuid,
      uri,
      title: fromMe ? "You" : receiverName || "Voice note",
      subtitle: `Voice note${receiverName ? ` · ${fromMe ? `to ${receiverName}` : "DM"}` : ""}`,
      sourceId: `dm:${uuid}`,
    });
  };

  const renderStatusIcon = (item: Message) => {
    if (item.senderId !== senderId) return null;
    const status = item.isRead ? "read" : item.status || "sent";
    switch (status) {
      case "pending":
        return <Clock size={12} color="rgba(255,255,255,0.7)" />;
      case "sent":
        return <Check size={14} color="rgba(255,255,255,0.75)" />;
      case "delivered":
        return <CheckCheck size={14} color="rgba(255,255,255,0.75)" />;
      case "read":
        return <CheckCheck size={14} color={READ_BLUE} />;
      case "failed":
        return <Clock size={12} color={tc.danger} />;
      default:
        return <Check size={14} color="rgba(255,255,255,0.75)" />;
    }
  };

  // ---------- build day-grouped rows ----------
  const rows: ListRow[] = useMemo(() => {
    const out: ListRow[] = [];
    let lastDay: string | null = null;

    for (const m of messages) {
      const dayKey = new Date(m.timestamp).toDateString();
      if (dayKey !== lastDay) {
        out.push({
          rowType: "separator",
          uuid: `sep-${dayKey}`,
          label: formatDayLabel(m.timestamp),
        });
        lastDay = dayKey;
      }
      out.push({ rowType: "message", uuid: m.uuid, data: m });
    }

    return out;
  }, [messages]);

  // ---- Find in chat ----
  const search = useChatSearch<ListRow>(
    rows,
    (row) =>
      row.rowType === "message" &&
      (row.data.messageType === "text" || row.data.messageType === "call")
        ? row.data.messageType === "call"
          ? cleanSystemText(row.data.message)
          : row.data.message
        : null,
    (row) => row.uuid
  );
  const searchQuery = search.open ? search.query : "";
  const searchActiveId = search.activeId;
  const searchOpenRef = useRef(false);
  searchOpenRef.current = search.open;

  useEffect(() => {
    if (search.activeRowIndex === null) return;
    const index = search.activeRowIndex;
    requestAnimationFrame(() =>
      flatListRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 })
    );
  }, [search.activeRowIndex, search.activeId]);

  // Matches are marked inside the bubble; on my (yellow) bubbles the mark
  // is dark so it stays visible.
  const renderHighlighted = (text: string, onPrimary: boolean) =>
    searchQuery
      ? highlightParts(text, searchQuery).map((part, i) =>
          part.hit ? (
            <AppText
              key={i}
              style={{
                backgroundColor: onPrimary ? "#111111" : tc.warning,
                color: onPrimary ? "#FFFFFF" : "#111111",
              }}
            >
              {part.text}
            </AppText>
          ) : (
            part.text
          )
        )
      : text;

  const renderMessageBubble = useCallback(
    (item: Message) => {
      const isMe = item.senderId === senderId;
      const time = new Date(item.timestamp).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });

      if (item.messageType === "call") {
        return (
          <View style={styles.callMsgWrapper}>
            <View style={styles.callBubble}>
              <Phone
                size={14}
                color={
                  item.message?.toLowerCase().includes("missed")
                    ? tc.danger
                    : PRIMARY_YELLOW_DARK
                }
              />
              <AppText style={styles.callText}>
                {renderHighlighted(cleanSystemText(item.message), false)}
              </AppText>
            </View>
            <AppText style={styles.callTime}>{time}</AppText>
          </View>
        );
      }

      return (
        <View
          style={[
            styles.msgWrapper,
            isMe ? styles.myMsgWrapper : styles.theirMsgWrapper,
          ]}
        >
          <Pressable
            onLongPress={() =>
              isMe && (setSelectedMessage(item), setMessageOptionsVisible(true))
            }
            style={[
              styles.bubble,
              isMe ? styles.myBubble : styles.theirBubble,
              item.messageType === "image" && styles.imageBubble,
              searchActiveId === item.uuid && {
                borderWidth: 2,
                borderColor: isMe ? tc.text : tc.warning,
              },
            ]}
          >
            {item.messageType === "image" && item.imageuri && (
              <TouchableOpacity
                onPress={() => {
                  setCurrentImageUri(item.imageuri!);
                  setImageViewerVisible(true);
                }}
              >
                <View style={styles.imageWrapper}>
                  <Image
                    source={{ uri: item.imageuri }}
                    style={styles.messageImage}
                    contentFit="cover"
                  />
                  {item.status === "pending" && (
                    <View style={styles.pendingOverlay}>
                      <ActivityIndicator color="#FFF" />
                    </View>
                  )}
                </View>
              </TouchableOpacity>
            )}

            {item.messageType === "voice" &&
              (item.audioUri || item.status === "pending") && (
                <TouchableOpacity
                  style={styles.voiceRow}
                  disabled={item.status === "pending"}
                  onPress={() =>
                    handleToggleAudioPlayback(item.audioUri!, item.uuid)
                  }
                >
                  <View
                    style={[
                      styles.playBtnCircle,
                      {
                        backgroundColor: isMe
                          ? "rgba(255,255,255,0.2)"
                          : "rgba(0,0,0,0.05)",
                      },
                    ]}
                  >
                    {playingId === item.uuid ? (
                      <Pause
                        size={20}
                        color={isMe ? "#FFF" : PRIMARY_YELLOW_DARK}
                        fill={isMe ? tc.card : PRIMARY_YELLOW_DARK}
                      />
                    ) : (
                      <Play
                        size={20}
                        color={isMe ? "#FFF" : PRIMARY_YELLOW_DARK}
                        fill={isMe ? tc.card : PRIMARY_YELLOW_DARK}
                      />
                    )}
                  </View>
                  <View style={styles.voiceMeta}>
                    <AppText
                      style={[
                        styles.voiceLabel,
                        { color: isMe ? "#FFF" : tc.text },
                      ]}
                    >
                      {item.status === "pending"
                        ? "Uploading..."
                        : "Voice Note"}
                    </AppText>
                    <AppText
                      style={[
                        styles.voiceDuration,
                        {
                          color: isMe ? "rgba(255,255,255,0.7)" : tc.textMuted,
                        },
                      ]}
                    >
                      {Math.floor((item.duration || 0) / 60)}:
                      {((item.duration || 0) % 60).toString().padStart(2, "0")}
                    </AppText>
                  </View>
                </TouchableOpacity>
              )}

            {item.messageType === "text" && (
              <AppText
                style={[
                  styles.messageText,
                  isMe ? styles.myText : styles.theirText,
                ]}
              >
                {renderHighlighted(item.message, isMe)}
              </AppText>
            )}

            <View style={styles.bubbleFooter}>
              <AppText
                style={[
                  styles.msgTime,
                  { color: isMe ? "rgba(255,255,255,0.7)" : tc.placeholder },
                ]}
              >
                {time}
              </AppText>
              {isMe && (
                <View style={styles.statusIcon}>{renderStatusIcon(item)}</View>
              )}
            </View>
          </Pressable>
        </View>
      );
    },
    [senderId, playingId, isAudioBusy, searchQuery, searchActiveId]
  );

  const renderRow = useCallback(
    ({ item }: { item: ListRow }) => {
      if (item.rowType === "separator") {
        return (
          <View style={styles.daySeparatorRow}>
            <View style={styles.daySeparatorPill}>
              <AppText style={styles.daySeparatorText}>{item.label}</AppText>
            </View>
          </View>
        );
      }
      return renderMessageBubble(item.data);
    },
    [renderMessageBubble]
  );

  const statusSubtitle = isOtherUserTyping
    ? `${typingName} is typing...`
    : isPeerOnline
    ? "Online"
    : "Offline";
  const statusColor = isOtherUserTyping
    ? PRIMARY_YELLOW_DARK
    : isPeerOnline
    ? tc.success
    : GRAY;

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      {/* Header: person full width, actions in their own row below */}
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.backBtn}
          >
            <ChevronLeft size={24} color={tc.text} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.headerInfo}
            onPress={() =>
              router.push({
                pathname: "/profile/profile",
                params: { id: receiverId },
              })
            }
          >
            <View style={styles.avatarBox}>
              {receiverProfilePicture ? (
                <Image
                  source={{ uri: receiverProfilePicture }}
                  style={styles.avatar}
                />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback]}>
                  <UserIcon size={18} color={GRAY} />
                </View>
              )}
              <View
                style={[
                  styles.onlineStatus,
                  { backgroundColor: isPeerOnline ? tc.success : GRAY },
                ]}
              />
            </View>
            <View style={styles.nameContainer}>
              <AppText type="bold" style={styles.receiverName} numberOfLines={1}>
                {receiverName || "Chat"}
              </AppText>
              <AppText
                style={[styles.onlineSub, { color: statusColor }]}
                numberOfLines={1}
              >
                {statusSubtitle}
              </AppText>
            </View>
          </TouchableOpacity>
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={search.openSearch}
            activeOpacity={0.8}
            accessibilityLabel="Search in chat"
          >
            <Search size={17} color={PRIMARY_YELLOW_DARK} />
            <AppText type="medium" style={styles.actionLabel} numberOfLines={1}>
              Search
            </AppText>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => handleInitiateCall("audio")}
            activeOpacity={0.8}
            accessibilityLabel="Voice call"
          >
            <Phone size={17} color={PRIMARY_YELLOW_DARK} />
            <AppText type="medium" style={styles.actionLabel} numberOfLines={1}>
              Call
            </AppText>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => handleInitiateCall("video")}
            activeOpacity={0.8}
            accessibilityLabel="Video call"
          >
            <Video size={17} color={PRIMARY_YELLOW_DARK} />
            <AppText type="medium" style={styles.actionLabel} numberOfLines={1}>
              Video
            </AppText>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => setMuteSheetVisible(true)}
            activeOpacity={0.8}
            accessibilityLabel="More options"
          >
            {iBlockedThem || userSnoozed ? (
              <BellOff size={17} color={iBlockedThem ? tc.danger : tc.textMuted} />
            ) : (
              <MoreVertical size={17} color={tc.textMuted} />
            )}
            <AppText type="medium" style={styles.actionLabel} numberOfLines={1}>
              More
            </AppText>
          </TouchableOpacity>
        </View>
      </View>

      {search.open && (
        <SearchBar
          value={search.query}
          onChangeText={search.setQuery}
          onClose={search.close}
          placeholder="Search messages"
          matchCount={search.matches.length}
          activeIndex={search.activeIndex}
          onPrev={search.prev}
          onNext={search.next}
        />
      )}

      <MuteBlockSheet
        visible={muteSheetVisible}
        onClose={() => setMuteSheetVisible(false)}
        targetType="user"
        targetId={receiverId}
        targetName={receiverName}
      />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={0}
      >
        <FlatList
          ref={flatListRef}
          data={rows}
          renderItem={renderRow}
          keyExtractor={(row) => row.uuid}
          contentContainerStyle={styles.messagesList}
          initialNumToRender={rows.length > 0 ? rows.length : 15}
          onLayout={() => {
            // Don't jump to the bottom while the user is looking at a search hit.
            if (!searchOpenRef.current) flatListRef.current?.scrollToEnd({ animated: false });
          }}
          onScrollToIndexFailed={(info: { index: number; averageItemLength: number }) => {
            flatListRef.current?.scrollToOffset({
              offset: info.averageItemLength * info.index,
              animated: false,
            });
            setTimeout(
              () =>
                flatListRef.current?.scrollToIndex({
                  index: info.index,
                  animated: true,
                  viewPosition: 0.5,
                }),
              250
            );
          }}
          ListFooterComponent={isOtherUserTyping ? <TypingBubble /> : null}
        />

        <View
          style={[
            styles.bottomWrapper,
            { paddingBottom: Math.max(insets.bottom, 16) },
          ]}
        >
          {showOptions && (
            <View style={styles.optionsPopup}>
              <TouchableOpacity
                style={styles.optionPill}
                onPress={handlePickImage}
              >
                <View
                  style={[styles.optionRound, { backgroundColor: tc.accentSoft }]}
                >
                  <ImageIcon color={tc.accent} size={20} />
                </View>
                <AppText style={styles.optionLabel}>Gallery</AppText>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.optionPill}
                onPress={startRecording}
              >
                <View
                  style={[styles.optionRound, { backgroundColor: tc.successSoft }]}
                >
                  <Mic color={tc.success} size={20} />
                </View>
                <AppText style={styles.optionLabel}>Voice</AppText>
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.inputBarWrapper}>
            {isRecording ? (
              <View style={styles.recordingPanel}>
                <View style={styles.recLeft}>
                  <View style={styles.pulseDot} />
                  <AppText style={styles.recTime}>{recordDuration}s</AppText>
                </View>
                <AppText style={styles.recHint}>Recording...</AppText>
                <TouchableOpacity
                  onPress={stopRecording}
                  style={styles.stopRecCircle}
                >
                  <Square size={16} color="#FFF" fill={tc.card} />
                </TouchableOpacity>
              </View>
            ) : previewUri ? (
              <View style={styles.previewPanel}>
                <TouchableOpacity onPress={() => setPreviewUri(null)}>
                  <Trash2 size={20} color={tc.danger} />
                </TouchableOpacity>
                <AppText style={styles.previewText}>Voice Note Ready</AppText>
                <TouchableOpacity
                  onPress={sendVoiceNote}
                  style={styles.sendFab}
                >
                  <Send size={20} color="#FFF" />
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.textInputRow}>
                <TouchableOpacity
                  onPress={() => {
                    setShowOptions(!showOptions);
                    Keyboard.dismiss();
                    emitStopTyping();
                  }}
                  style={styles.attachBtn}
                >
                  <Plus
                    size={24}
                    color={showOptions ? PRIMARY_YELLOW_DARK : GRAY}
                  />
                </TouchableOpacity>
                <TextInput
                  style={styles.mainInput}
                  placeholder="Type something..."
                  placeholderTextColor={GRAY}
                  value={editingMessageId ? editText : inputText}
                  onChangeText={handleInputChange}
                  multiline
                  onBlur={emitStopTyping}
                />
                <TouchableOpacity
                  onPress={handleSendOrEditMessage}
                  style={styles.sendFab}
                >
                  <Send size={20} color="#FFF" />
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>

      <Modal visible={imageViewerVisible} transparent animationType="fade">
        <View style={styles.fullScreenImg}>
          <TouchableOpacity
            style={styles.fullScreenClose}
            onPress={() => setImageViewerVisible(false)}
          >
            <X size={28} color="#FFF" />
          </TouchableOpacity>
          <Image
            source={{ uri: currentImageUri }}
            style={styles.fullImage}
            contentFit="contain"
          />
        </View>
      </Modal>

      <Modal visible={messageOptionsVisible} transparent animationType="slide">
        <Pressable
          style={styles.sheetBackdrop}
          onPress={() => setMessageOptionsVisible(false)}
        >
          <View style={styles.bottomSheet}>
            <View style={styles.sheetHandle} />
            <TouchableOpacity
              style={styles.sheetAction}
              onPress={() => {
                updateAndPersist((p) =>
                  p.filter((m) => m.uuid !== selectedMessage?.uuid)
                );
                setMessageOptionsVisible(false);
              }}
            >
              <Trash2 size={20} color={tc.danger} />
              <AppText style={{ color: tc.danger, marginLeft: 10 }}>
                Delete Message
              </AppText>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Modal>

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
                <AlertTriangle size={32} color={tc.warning} />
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
              <AppText type="bold" style={{ color: tc.text }}>
                {receiverName || "this user"}
              </AppText>
              .
            </AppText>

            <TouchableOpacity
              style={styles.continueButton}
              onPress={executeCall}
              activeOpacity={0.8}
            >
              <Phone size={18} color={tc.text} style={{ marginRight: 8 }} />
              <AppText type="bold" style={styles.continueButtonText}>
                Proceed to Call
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelButton}
              onPress={() => setShowBetaModal(false)}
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
  const { PRIMARY_YELLOW, PRIMARY_YELLOW_DARK, BG_COLOR, GRAY, READ_BLUE } = buildPalette(c);
  return {
  safeArea: { flex: 1, backgroundColor: BG_COLOR },
  header: {
    paddingHorizontal: 8,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 10,
    backgroundColor: c.background,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  headerTop: { flexDirection: "row", alignItems: "center", gap: 2 },
  backBtn: { padding: 8 },
  headerActions: { flexDirection: "row", gap: 8, paddingHorizontal: 8 },
  actionBtn: {
    flex: 1,
    minWidth: 0,
    height: 38,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 6,
    backgroundColor: c.card,
  },
  actionLabel: { fontSize: 12.5, color: c.text },
  headerIconBtn: { padding: 8, borderRadius: 12, backgroundColor: c.card },
  headerInfo: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 4,
  },
  avatarBox: { position: "relative" },
  avatar: { width: 40, height: 40, borderRadius: 14 },
  avatarFallback: {
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: c.surfaceAlt,
  },
  onlineStatus: {
    position: "absolute",
    bottom: -1,
    right: -1,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: c.card,
  },
  nameContainer: { marginLeft: 10, flex: 1, minWidth: 0 },
  receiverName: { fontSize: 16, color: c.text },
  onlineSub: { fontSize: 11 },
  messagesList: {
    paddingHorizontal: 16,
    paddingVertical: 20,
    paddingBottom: 100,
  },
  daySeparatorRow: {
    alignItems: "center",
    marginVertical: 14,
  },
  daySeparatorPill: {
    backgroundColor: c.surfaceAlt,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 14,
  },
  daySeparatorText: {
    fontSize: 11.5,
    color: c.textMuted,
    fontWeight: "600",
    letterSpacing: 0.2,
  },
  msgWrapper: { marginBottom: 12, maxWidth: "80%" },
  myMsgWrapper: { alignSelf: "flex-end" },
  theirMsgWrapper: { alignSelf: "flex-start" },
  bubble: { padding: 12, borderRadius: 20 },
  myBubble: { backgroundColor: PRIMARY_YELLOW, borderBottomRightRadius: 4 },
  theirBubble: { backgroundColor: c.card, borderBottomLeftRadius: 4 },
  imageBubble: { padding: 4 },
  messageText: { fontSize: 15, lineHeight: 22 },
  myText: { color: c.text },
  theirText: { color: c.text },
  bubbleFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    marginTop: 4,
    gap: 4,
  },
  msgTime: { fontSize: 10 },
  statusIcon: { marginLeft: 2 },
  imageWrapper: { borderRadius: 16, overflow: "hidden" },
  messageImage: { width: SCREEN_WIDTH * 0.65, height: 200 },
  pendingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.3)",
    justifyContent: "center",
    alignItems: "center",
  },
  voiceRow: { flexDirection: "row", alignItems: "center", minWidth: 150 },
  playBtnCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: "center",
    alignItems: "center",
  },
  voiceMeta: { marginLeft: 10, flex: 1 },
  voiceLabel: { fontSize: 14, fontWeight: "600" },
  voiceDuration: { fontSize: 11 },
  bottomWrapper: { backgroundColor: c.card },
  optionsPopup: {
    flexDirection: "row",
    backgroundColor: c.modalBackground,
    padding: 15,
    position: "absolute",
    top: -85,
    left: 10,
    right: 10,
    borderRadius: 20,
    elevation: 10,
    justifyContent: "space-around",
  },
  optionPill: { alignItems: "center" },
  optionRound: {
    width: 45,
    height: 45,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 5,
  },
  optionLabel: { fontSize: 11, color: c.textMuted },
  inputBarWrapper: { padding: 10, paddingHorizontal: 16 },
  textInputRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.card,
    borderRadius: 25,
    borderWidth: 1,
    borderColor: c.border,
  },
  attachBtn: { padding: 10 },
  mainInput: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 10,
    fontSize: 15,
    color: c.text,
  },
  sendFab: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: PRIMARY_YELLOW_DARK,
    justifyContent: "center",
    alignItems: "center",
    margin: 4,
  },
  recordingPanel: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: c.dangerSoft,
    borderRadius: 25,
    padding: 6,
    paddingHorizontal: 15,
  },
  recLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  pulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: c.danger,
  },
  recTime: { color: c.danger, fontWeight: "700" },
  recHint: { color: c.danger, fontSize: 12 },
  stopRecCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: c.danger,
    justifyContent: "center",
    alignItems: "center",
  },
  previewPanel: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.successSoft,
    borderRadius: 25,
    padding: 6,
    paddingHorizontal: 15,
    gap: 15,
  },
  previewText: { color: c.success, fontWeight: "700", flex: 1 },
  fullScreenImg: { flex: 1, backgroundColor: "#000", justifyContent: "center" },
  fullScreenClose: {
    position: "absolute",
    top: 60,
    right: 20,
    zIndex: 10,
    backgroundColor: "rgba(0,0,0,0.5)",
    padding: 10,
    borderRadius: 20,
  },
  fullImage: { width: SCREEN_WIDTH, height: "80%" },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "flex-end",
  },
  bottomSheet: {
    backgroundColor: c.modalBackground,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    padding: 24,
    paddingBottom: 40,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    backgroundColor: c.surfaceAlt,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 20,
  },
  sheetAction: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 15,
  },
  callMsgWrapper: {
    alignItems: "center",
    marginVertical: 10,
    paddingHorizontal: 20,
  },
  callBubble: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.surfaceAlt,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    gap: 8,
  },
  callText: {
    fontSize: 13,
    color: c.textSecondary,
    fontFamily: "DMSansMedium",
  },
  callTime: { fontSize: 10, color: c.placeholder, marginTop: 4 },
  typingRow: {
    alignSelf: "flex-start",
    marginBottom: 12,
    maxWidth: "40%",
  },
  typingBubble: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.card,
    borderRadius: 20,
    borderBottomLeftRadius: 4,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 5,
  },
  typingDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: c.skeleton,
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
    marginBottom: 10,
  },
  modalTitle: {
    fontSize: 20,
    color: c.text,
  },
  modalDescription: {
    fontSize: 14,
    color: c.textMuted,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 24,
  },
  continueButton: {
    width: "100%",
    backgroundColor: PRIMARY_YELLOW,
    paddingVertical: 16,
    borderRadius: 12,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 10,
  },
  continueButtonText: {
    fontSize: 16,
    color: c.text,
  },
  cancelButton: {
    width: "100%",
    paddingVertical: 12,
    alignItems: "center",
    marginBottom: 32
  },
  cancelButtonText: {
    fontSize: 15,
    color: c.textMuted,
  },
};
});

export default ChatScreen;
