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
  Dimensions,
  Pressable,
  ActivityIndicator,
  Keyboard,
  Animated,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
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
  CornerUpLeft,
  Smile,
  Pencil,
  Film,
} from "lucide-react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSocket } from "@/src/contexts/SocketProvider";
import { useSelector } from "react-redux";
import { RootState } from "@/src/redux/store";
import {
  isUserBlocked,
  activeSnooze,
} from "@/src/redux/slices/moderationSlice";
import { MuteBlockSheet } from "@/src/components/MuteBlockSheet";
import { cleanSystemText } from "@/src/utils/chatText";
import { SearchBar } from "@/src/components/SearchBar";
import { useChatSearch, highlightParts } from "@/src/hooks/useChatSearch";
import {
  useVoicePlayer,
  useVoicePlayerSource,
} from "@/src/contexts/VoicePlayerProvider";

import { makeThemedStyles, makeThemedPalette } from "@/src/theme/themed";
import { ThemeColors } from "@/src/theme/tokens";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { appAlert } from "@/src/ui/Dialog";
import { useBottomInset } from "@/src/hooks/useBottomInset";
import { requestAwareCall } from "@/src/utils/directCall";

interface MessageReaction {
  userId: string;
  emoji: string;
}

interface ReplyPreview {
  messageUuid: string;
  preview: string;
  senderName: string;
}

interface Message {
  uuid: string;
  message: string;
  senderName: string;
  senderId: string;
  timestamp: string;
  messageType?: "text" | "voice" | "image" | "video" | "call" | "gif";
  imageuri?: string;
  gifPreviewUrl?: string;
  audioUri?: string;
  duration?: number;
  status?: "pending" | "sent" | "delivered" | "read" | "failed";
  isRead?: boolean;
  canEdit?: boolean;
  deleted?: boolean;
  edited?: boolean;
  reactions?: MessageReaction[];
  replyTo?: ReplyPreview;
}

type ListRow =
  | { rowType: "separator"; uuid: string; label: string }
  | { rowType: "message"; uuid: string; data: Message };

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const EDIT_DELETE_WINDOW_MINUTES = 60;

const buildPalette = (c: ThemeColors) => ({
  PRIMARY_YELLOW: c.primary,
  PRIMARY_TEXT: c.primaryText,
  PRIMARY_YELLOW_DARK: c.warning,
  BG_COLOR: c.background,
  GRAY: c.placeholder,
  READ_BLUE: c.accent,
});
const usePalette = makeThemedPalette(buildPalette);

const TYPING_DEBOUNCE_MS = 400;
const TYPING_STOP_MS = 1800;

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
            toValue: -4,
            duration: 260,
            useNativeDriver: true,
          }),
          Animated.timing(val, {
            toValue: 0,
            duration: 260,
            useNativeDriver: true,
          }),
          Animated.delay(180),
        ]),
      );
    const a1 = bounce(d1, 0);
    const a2 = bounce(d2, 110);
    const a3 = bounce(d3, 220);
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
  const { PRIMARY_TEXT, PRIMARY_YELLOW_DARK, GRAY, READ_BLUE } = usePalette();
  const styles = useStyles();
  const tc = useTheme().colors;

  const router = useRouter();
  const { socket } = useSocket();
  const flatListRef = useRef<FlatList>(null);
  const bottomInset = useBottomInset(12);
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
  const [isPeerOnline, setIsPeerOnline] = useState(isOnline === "true");

  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordDuration, setRecordDuration] = useState(0);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const voicePlayer = useVoicePlayer();
  useVoicePlayerSource(uuid ? `dm:${uuid}` : undefined);
  const playingId =
    voicePlayer.playing && voicePlayer.track ? voicePlayer.track.id : null;
  const [isAudioBusy] = useState(false);
  const [imageViewerVisible, setImageViewerVisible] = useState(false);
  const [currentImageUri, setCurrentImageUri] = useState<string>("");

  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [selectedMessage, setSelectedMessage] = useState<Message | null>(null);
  const [messageOptionsVisible, setMessageOptionsVisible] = useState(false);
  const [reactionTarget, setReactionTarget] = useState<Message | null>(null);
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [gifPickerVisible, setGifPickerVisible] = useState(false);
  const [gifQuery, setGifQuery] = useState("");
  const [gifResults, setGifResults] = useState<
    { id: string; url: string; preview: string }[]
  >([]);
  const [gifLoading, setGifLoading] = useState(false);
  const [gifUrlInput, setGifUrlInput] = useState("");
  const tenorApiKey = process.env.EXPO_PUBLIC_TENOR_API_KEY;

  const searchGifs = async (query: string) => {
    if (!tenorApiKey) return;
    setGifLoading(true);
    try {
      const endpoint = query.trim()
        ? `https://tenor.googleapis.com/v2/search?q=${encodeURIComponent(
            query,
          )}&key=${tenorApiKey}&limit=20&media_filter=gif`
        : `https://tenor.googleapis.com/v2/featured?key=${tenorApiKey}&limit=20&media_filter=gif`;
      const res = await fetch(endpoint);
      const json = await res.json();
      const mapped = (json.results || []).map((r: any) => ({
        id: r.id,
        url: r.media_formats?.gif?.url || r.media_formats?.tinygif?.url,
        preview:
          r.media_formats?.tinygif?.url ||
          r.media_formats?.nanogif?.url ||
          r.media_formats?.gif?.url,
      }));
      setGifResults(mapped.filter((m: any) => m.url));
    } catch (e) {
      console.error("❌ [GIF search] failed:", e);
    } finally {
      setGifLoading(false);
    }
  };

  useEffect(() => {
    if (gifPickerVisible && tenorApiKey && gifResults.length === 0) {
      searchGifs("");
    }
  }, [gifPickerVisible]);

  const openReactionPicker = (item: Message) => {
    setReactionTarget(item);
  };

  const sendReaction = (emoji: string) => {
    if (!socket || !reactionTarget) return;
    socket.emit("react_to_message", {
      uuid,
      messageUuid: reactionTarget.uuid,
      userId: senderId,
      emoji,
    });
    setReactionTarget(null);
  };

  const [showBetaModal, setShowBetaModal] = useState(false);
  const [pendingCallType, setPendingCallType] = useState<"audio" | "video">(
    "audio",
  );

  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isTypingRef = useRef(false);
  const typingDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const typingStopRef = useRef<NodeJS.Timeout | null>(null);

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
          }),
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
    [editingMessageId, emitTyping, emitStopTyping],
  );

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
        const status: Message["status"] =
          m.status || (isMine ? (read ? "read" : "delivered") : "sent");
        return {
          ...m,
          uuid: m.messageUuid || m.uuid,
          imageuri:
            m.messageType === "image" || m.messageType === "gif"
              ? m.imageuri || m.mediaUri
              : undefined,
          audioUri:
            m.messageType === "voice" ? m.audioUri || m.mediaUri : undefined,
          isRead: read,
          status,
          deleted: !!m.deleted,
          edited: !!m.edited,
          reactions: m.reactions || [],
          replyTo: m.replyTo || undefined,
          canEdit:
            isMine &&
            !m.deleted &&
            m.messageType === "text" &&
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
        socket.emit("message_delivered", {
          uuid,
          messageUuid: targetUuid,
          userId: senderId,
        });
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
        }),
      );
    });

    const onMessageError = (payload: any) => {
      if (!payload?.messageUuid) return;
      updateAndPersist((prev) =>
        prev.map((m) =>
          m.uuid === payload.messageUuid
            ? { ...m, status: "failed" as const }
            : m,
        ),
      );
      if (payload.error === "blocked") {
        appAlert(
          "Message not sent",
          payload.message || "You can't message this user.",
        );
      }
    };
    socket.on("message_error", onMessageError);
    const onCallBlocked = (payload: any) => {
      appAlert(
        "Call not placed",
        payload?.message || "You can't call this user.",
      );
    };
    socket.on("kookohor-call-blocked", onCallBlocked);

    socket.on("message_deleted", ({ uuid: msgUuid, forEveryone }: any) => {
      updateAndPersist((prev) =>
        forEveryone
          ? prev.map((m) =>
              m.uuid === msgUuid
                ? {
                    ...m,
                    deleted: true,
                    message: "",
                    imageuri: undefined,
                    audioUri: undefined,
                    reactions: [],
                  }
                : m,
            )
          : prev.filter((m) => m.uuid !== msgUuid),
      );
    });

    socket.on("message_edited", ({ uuid: msgUuid, newMessage }: any) => {
      updateAndPersist((prev) =>
        prev.map((m) =>
          m.uuid === msgUuid ? { ...m, message: newMessage, edited: true } : m,
        ),
      );
    });

    socket.on("message_reaction", ({ uuid: msgUuid, reactions }: any) => {
      updateAndPersist((prev) =>
        prev.map((m) =>
          m.uuid === msgUuid ? { ...m, reactions: reactions || [] } : m,
        ),
      );
    });

    socket.on("message_status", ({ uuid: msgUuid, status }: any) => {
      updateAndPersist((prev) =>
        prev.map((m) =>
          m.uuid === msgUuid && m.senderId === senderId ? { ...m, status } : m,
        ),
      );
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
              : m,
          ),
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
      socket.off("message_edited");
      socket.off("message_reaction");
      socket.off("message_status");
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

  const handleInitiateCall = (type: "audio" | "video") => {
    if (iBlockedThem) {
      appAlert(
        "Blocked",
        `Unblock ${receiverName || "this user"} to call them.`,
      );
      return;
    }
    setPendingCallType(type);
    setShowBetaModal(true);
  };

  const executeCall = () => {
    setShowBetaModal(false);
    requestAwareCall(
      router,
      {
        roomId: uuid,
        callerId: senderId,
        receiverId,
        receiverName,
        receiverProfilePicture: receiverProfilePicture || "",
      },
      pendingCallType,
    );
  };

  const handleSendOrEditMessage = () => {
    if (!socket) return;
    if (iBlockedThem) {
      appAlert(
        "Blocked",
        `Unblock ${receiverName || "this user"} to send messages.`,
      );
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
          m.uuid === editingMessageId ? { ...m, message: editText.trim() } : m,
        ),
      );
      setEditingMessageId(null);
      setEditText("");
    } else {
      if (!inputText.trim()) return;
      const msgUuid = `${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 10)}`;
      const replyMeta = replyingTo
        ? {
            messageUuid: replyingTo.uuid,
            preview:
              replyingTo.messageType === "text"
                ? replyingTo.message.slice(0, 120)
                : replyingTo.messageType === "voice"
                  ? "Voice note"
                  : replyingTo.messageType === "gif"
                    ? "GIF"
                    : "Photo",
            senderName:
              replyingTo.senderId === senderId ? "You" : replyingTo.senderName,
          }
        : undefined;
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
          replyTo: replyMeta,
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
        replyTo: replyMeta,
      });
      setInputText("");
      setReplyingTo(null);
    }
  };

  const fileToBase64 = async (uri: string) =>
    FileSystemLegacy.readAsStringAsync(uri, {
      encoding: FileSystemLegacy.EncodingType.Base64,
    });

  const startRecording = async () => {
    await voicePlayer.stop();
    try {
      emitStopTyping();
      setShowOptions(false);
      const { status } = await Audio.requestPermissionsAsync();
      if (status !== "granted") return;
      setRecording(null);
      setPreviewUri(null);
      setRecordDuration(0);
      const newRec = new Audio.Recording();
      await newRec.prepareToRecordAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY,
      );
      await newRec.startAsync();
      setRecording(newRec);
      setIsRecording(true);
      recordingTimerRef.current = setInterval(
        () => setRecordDuration((p) => p + 1),
        1000,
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
        p.map((m) => (m.uuid === msgUuid ? { ...m, status: "failed" } : m)),
      );
    }
  };

  const handlePickImage = async () => {
    if (!socket) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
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

  const sendGif = (gifUrl: string, previewUrl?: string) => {
    if (!socket || !gifUrl) return;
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
        messageType: "gif",
        imageuri: gifUrl,
        gifPreviewUrl: previewUrl || gifUrl,
        status: "pending",
        isRead: false,
      },
    ]);
    setGifPickerVisible(false);
    socket.emit("send_message", {
      uuid,
      fullName: senderName,
      userId: senderId,
      receiverId,
      messageUuid: msgUuid,
      messageType: "gif",
      gifUrl,
      gifPreviewUrl: previewUrl || gifUrl,
      receiverProfilePicture: receiverProfilePicture || "",
      senderProfilePicture: senderProfilePicture || "",
    });
  };

  const handleToggleAudioPlayback = async (
    uri: string,
    messageUuid: string,
  ) => {
    const msg = messages.find((m) => m.uuid === messageUuid);
    const fromMe = msg?.senderId === senderId;
    await voicePlayer.toggle({
      id: messageUuid,
      uri,
      title: fromMe ? "You" : receiverName || "Voice note",
      subtitle: `Voice note${
        receiverName ? ` · ${fromMe ? `to ${receiverName}` : "DM"}` : ""
      }`,
      sourceId: `dm:${uuid}`,
    });
  };

  const renderStatusIcon = (item: Message) => {
    if (item.senderId !== senderId) return null;
    const status = item.isRead ? "read" : item.status || "sent";
    const subtleOnPrimary = "rgba(0,0,0,0.55)";
    switch (status) {
      case "pending":
        return <Clock size={11} color={subtleOnPrimary} />;
      case "sent":
        return <Check size={13} color={subtleOnPrimary} />;
      case "delivered":
        return <CheckCheck size={13} color={subtleOnPrimary} />;
      case "read":
        return <CheckCheck size={13} color={READ_BLUE} />;
      case "failed":
        return <Clock size={11} color={tc.danger} />;
      default:
        return <Check size={13} color={subtleOnPrimary} />;
    }
  };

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

  const search = useChatSearch<ListRow>(
    rows,
    (row) =>
      row.rowType === "message" &&
      (row.data.messageType === "text" || row.data.messageType === "call")
        ? row.data.messageType === "call"
          ? cleanSystemText(row.data.message)
          : row.data.message
        : null,
    (row) => row.uuid,
  );
  const searchQuery = search.open ? search.query : "";
  const searchActiveId = search.activeId;
  const searchOpenRef = useRef(false);
  searchOpenRef.current = search.open;

  useEffect(() => {
    if (search.activeRowIndex === null) return;
    const index = search.activeRowIndex;
    requestAnimationFrame(() =>
      flatListRef.current?.scrollToIndex({
        index,
        animated: true,
        viewPosition: 0.5,
      }),
    );
  }, [search.activeRowIndex, search.activeId]);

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
          ),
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
                size={13}
                color={
                  item.message?.toLowerCase().includes("missed")
                    ? tc.danger
                    : PRIMARY_YELLOW_DARK
                }
              />
              <AppText style={styles.callText}>
                {renderHighlighted(cleanSystemText(item.message), false)}
              </AppText>
              <AppText style={styles.callTime}>· {time}</AppText>
            </View>
          </View>
        );
      }

      const myMetaColor = "rgba(0,0,0,0.58)";

      return (
        <View
          style={[
            styles.msgWrapper,
            isMe ? styles.myMsgWrapper : styles.theirMsgWrapper,
          ]}
        >
          <Pressable
            onLongPress={() => {
              if (item.deleted) return;
              setSelectedMessage(item);
              setMessageOptionsVisible(true);
            }}
            style={[
              styles.bubble,
              isMe ? styles.myBubble : styles.theirBubble,
              (item.messageType === "image" || item.messageType === "gif") &&
                styles.imageBubble,
              searchActiveId === item.uuid && {
                borderWidth: 2,
                borderColor: isMe ? tc.text : tc.warning,
              },
            ]}
          >
            {item.replyTo && !item.deleted && (
              <View
                style={[
                  styles.replyPreview,
                  {
                    backgroundColor: isMe ? "rgba(0,0,0,0.08)" : tc.background,
                    borderLeftColor: isMe ? PRIMARY_TEXT : tc.primary,
                  },
                ]}
              >
                <AppText
                  type="bold"
                  style={[
                    styles.replyPreviewName,
                    { color: isMe ? PRIMARY_TEXT : tc.primary },
                  ]}
                  numberOfLines={1}
                >
                  {item.replyTo.senderName}
                </AppText>
                <AppText
                  style={[
                    styles.replyPreviewText,
                    { color: isMe ? myMetaColor : tc.textMuted },
                  ]}
                  numberOfLines={1}
                >
                  {item.replyTo.preview}
                </AppText>
              </View>
            )}

            {item.deleted ? (
              <AppText
                style={[
                  styles.messageText,
                  {
                    fontStyle: "italic",
                    color: isMe ? myMetaColor : tc.textMuted,
                  },
                ]}
              >
                This message was deleted
              </AppText>
            ) : (
              <>
                {(item.messageType === "image" || item.messageType === "gif") &&
                  item.imageuri && (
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
                              ? "rgba(0,0,0,0.12)"
                              : tc.background,
                          },
                        ]}
                      >
                        {playingId === item.uuid ? (
                          <Pause
                            size={16}
                            color={isMe ? PRIMARY_TEXT : PRIMARY_YELLOW_DARK}
                            fill={isMe ? PRIMARY_TEXT : PRIMARY_YELLOW_DARK}
                          />
                        ) : (
                          <Play
                            size={16}
                            color={isMe ? PRIMARY_TEXT : PRIMARY_YELLOW_DARK}
                            fill={isMe ? PRIMARY_TEXT : PRIMARY_YELLOW_DARK}
                          />
                        )}
                      </View>
                      <View style={styles.voiceMeta}>
                        <AppText
                          type="bold"
                          style={[
                            styles.voiceLabel,
                            { color: isMe ? PRIMARY_TEXT : tc.text },
                          ]}
                        >
                          {item.status === "pending"
                            ? "Uploading..."
                            : "Voice Note"}
                        </AppText>
                        <AppText
                          style={[
                            styles.voiceDuration,
                            { color: isMe ? myMetaColor : tc.textMuted },
                          ]}
                        >
                          {Math.floor((item.duration || 0) / 60)}:
                          {((item.duration || 0) % 60)
                            .toString()
                            .padStart(2, "0")}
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
              </>
            )}

            <View style={styles.bubbleFooter}>
              {item.edited && !item.deleted && (
                <AppText
                  style={[
                    styles.msgTime,
                    {
                      color: isMe ? myMetaColor : tc.placeholder,
                      marginRight: 3,
                    },
                  ]}
                >
                  edited
                </AppText>
              )}
              <AppText
                style={[
                  styles.msgTime,
                  { color: isMe ? myMetaColor : tc.placeholder },
                ]}
              >
                {time}
              </AppText>
              {isMe && (
                <View style={styles.statusIcon}>{renderStatusIcon(item)}</View>
              )}
            </View>
          </Pressable>

          {!!item.reactions?.length && !item.deleted && (
            <TouchableOpacity
              style={[
                styles.reactionsPill,
                isMe ? { alignSelf: "flex-end" } : { alignSelf: "flex-start" },
              ]}
              onPress={() => openReactionPicker(item)}
              activeOpacity={0.7}
            >
              <AppText style={styles.reactionsPillText}>
                {Object.entries(
                  item.reactions!.reduce((acc: Record<string, number>, r) => {
                    acc[r.emoji] = (acc[r.emoji] || 0) + 1;
                    return acc;
                  }, {}),
                )
                  .map(([emoji, count]) =>
                    count > 1 ? `${emoji}${count}` : emoji,
                  )
                  .join(" ")}
              </AppText>
            </TouchableOpacity>
          )}
        </View>
      );
    },
    [senderId, playingId, isAudioBusy, searchQuery, searchActiveId],
  );

  const renderRow = useCallback(
    ({ item }: { item: ListRow }) => {
      if (item.rowType === "separator") {
        return (
          <View style={styles.daySeparatorRow}>
            <View style={styles.dayLine} />
            <View style={styles.daySeparatorPill}>
              <AppText style={styles.daySeparatorText}>{item.label}</AppText>
            </View>
            <View style={styles.dayLine} />
          </View>
        );
      }
      return renderMessageBubble(item.data);
    },
    [renderMessageBubble],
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
      {/* SLIM SINGLE-ROW HEADER */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <ChevronLeft size={22} color={tc.text} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.headerInfo}
          activeOpacity={0.75}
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
                <UserIcon size={17} color={GRAY} />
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

        <View style={styles.headerRight}>
          <TouchableOpacity
            style={styles.headerIconBtn}
            onPress={() => handleInitiateCall("audio")}
            activeOpacity={0.75}
            accessibilityLabel="Voice call"
          >
            <Phone size={16} color={tc.text} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.headerIconBtn}
            onPress={() => handleInitiateCall("video")}
            activeOpacity={0.75}
            accessibilityLabel="Video call"
          >
            <Video size={16} color={tc.text} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.headerIconBtn,
              search.open && styles.headerIconBtnActive,
            ]}
            onPress={search.open ? search.close : search.openSearch}
            activeOpacity={0.75}
            accessibilityLabel="Search in chat"
          >
            <Search size={16} color={tc.text} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.headerIconBtn}
            onPress={() => setMuteSheetVisible(true)}
            activeOpacity={0.75}
            accessibilityLabel="More options"
          >
            {iBlockedThem || userSnoozed ? (
              <BellOff
                size={16}
                color={iBlockedThem ? tc.danger : tc.textMuted}
              />
            ) : (
              <MoreVertical size={16} color={tc.text} />
            )}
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
        roomUuid={uuid}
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
            if (!searchOpenRef.current)
              flatListRef.current?.scrollToEnd({ animated: false });
          }}
          onScrollToIndexFailed={(info: {
            index: number;
            averageItemLength: number;
          }) => {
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
              250,
            );
          }}
          ListFooterComponent={isOtherUserTyping ? <TypingBubble /> : null}
        />

        {/* DOCKED COMPOSER */}
        <View style={[styles.bottomWrapper, { paddingBottom: bottomInset }]}>
          {/* Inline Attachment Tray */}
          {showOptions && (
            <View style={styles.attachmentTray}>
              <TouchableOpacity
                style={styles.trayItem}
                onPress={handlePickImage}
                activeOpacity={0.75}
              >
                <View
                  style={[styles.trayIcon, { backgroundColor: tc.accentSoft }]}
                >
                  <ImageIcon color={tc.accent} size={18} />
                </View>
                <AppText type="bold" style={styles.trayLabel}>
                  Gallery
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.trayItem}
                onPress={startRecording}
                activeOpacity={0.75}
              >
                <View
                  style={[styles.trayIcon, { backgroundColor: tc.successSoft }]}
                >
                  <Mic color={tc.success} size={18} />
                </View>
                <AppText type="bold" style={styles.trayLabel}>
                  Voice
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.trayItem}
                onPress={() => {
                  setShowOptions(false);
                  setGifPickerVisible(true);
                }}
                activeOpacity={0.75}
              >
                <View
                  style={[styles.trayIcon, { backgroundColor: tc.primarySoft }]}
                >
                  <Film color={tc.primary} size={18} />
                </View>
                <AppText type="bold" style={styles.trayLabel}>
                  GIF
                </AppText>
              </TouchableOpacity>
            </View>
          )}

          {/* Reply Banner */}
          {replyingTo && (
            <View style={styles.contextBanner}>
              <View style={styles.contextBar} />
              <View style={{ flex: 1 }}>
                <AppText
                  type="bold"
                  style={{ color: tc.primary, fontSize: 12 }}
                  numberOfLines={1}
                >
                  Replying to{" "}
                  {replyingTo.senderId === senderId
                    ? "yourself"
                    : replyingTo.senderName}
                </AppText>
                <AppText
                  style={{ color: tc.textMuted, fontSize: 12 }}
                  numberOfLines={1}
                >
                  {replyingTo.messageType === "text"
                    ? replyingTo.message
                    : replyingTo.messageType === "voice"
                      ? "Voice note"
                      : replyingTo.messageType === "gif"
                        ? "GIF"
                        : "Photo"}
                </AppText>
              </View>
              <TouchableOpacity onPress={() => setReplyingTo(null)} hitSlop={8}>
                <X size={16} color={tc.textMuted} />
              </TouchableOpacity>
            </View>
          )}

          {/* Edit Banner */}
          {editingMessageId && (
            <View style={styles.contextBanner}>
              <View style={styles.contextBar} />
              <View style={{ flex: 1 }}>
                <AppText
                  type="bold"
                  style={{ color: tc.primary, fontSize: 12 }}
                >
                  Editing message
                </AppText>
              </View>
              <TouchableOpacity
                onPress={() => {
                  setEditingMessageId(null);
                  setEditText("");
                }}
                hitSlop={8}
              >
                <X size={16} color={tc.textMuted} />
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.inputBarWrapper}>
            {isRecording ? (
              <View style={styles.recordingPanel}>
                <View style={styles.recLeft}>
                  <View style={styles.pulseDot} />
                  <AppText type="bold" style={styles.recTime}>
                    {recordDuration}s
                  </AppText>
                </View>
                <AppText style={styles.recHint}>
                  Recording voice note...
                </AppText>
                <TouchableOpacity
                  onPress={stopRecording}
                  style={styles.stopRecCircle}
                >
                  <Square size={14} color="#FFF" fill="#FFF" />
                </TouchableOpacity>
              </View>
            ) : previewUri ? (
              <View style={styles.previewPanel}>
                <TouchableOpacity
                  onPress={() => setPreviewUri(null)}
                  style={styles.discardBtn}
                >
                  <Trash2 size={18} color={tc.danger} />
                </TouchableOpacity>
                <AppText type="bold" style={styles.previewText}>
                  Voice note ready ({recordDuration}s)
                </AppText>
                <TouchableOpacity
                  onPress={sendVoiceNote}
                  style={styles.sendFab}
                >
                  <Send size={17} color={PRIMARY_TEXT} />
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
                  style={[
                    styles.attachBtn,
                    showOptions && styles.attachBtnActive,
                  ]}
                >
                  <Plus
                    size={20}
                    color={showOptions ? PRIMARY_TEXT : tc.textMuted}
                  />
                </TouchableOpacity>
                <TextInput
                  style={styles.mainInput}
                  placeholder="Message..."
                  placeholderTextColor={GRAY}
                  value={editingMessageId ? editText : inputText}
                  onChangeText={handleInputChange}
                  multiline
                  onBlur={emitStopTyping}
                />
                <TouchableOpacity
                  onPress={handleSendOrEditMessage}
                  style={styles.sendFab}
                  activeOpacity={0.82}
                >
                  <Send size={17} color={PRIMARY_TEXT} />
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>

      {/* Full Screen Image Viewer */}
      <Modal visible={imageViewerVisible} transparent animationType="fade">
        <View style={styles.fullScreenImg}>
          <TouchableOpacity
            style={styles.fullScreenClose}
            onPress={() => setImageViewerVisible(false)}
          >
            <X size={24} color="#FFF" />
          </TouchableOpacity>
          <Image
            source={{ uri: currentImageUri }}
            style={styles.fullImage}
            contentFit="contain"
          />
        </View>
      </Modal>

      {/* Message Options Sheet */}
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
                setReplyingTo(selectedMessage);
                setMessageOptionsVisible(false);
              }}
            >
              <CornerUpLeft size={18} color={tc.text} />
              <AppText type="bold" style={styles.sheetActionText}>
                Reply
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.sheetAction}
              onPress={() => {
                const target = selectedMessage;
                setMessageOptionsVisible(false);
                if (target) setReactionTarget(target);
              }}
            >
              <Smile size={18} color={tc.text} />
              <AppText type="bold" style={styles.sheetActionText}>
                React
              </AppText>
            </TouchableOpacity>

            {selectedMessage?.canEdit && (
              <TouchableOpacity
                style={styles.sheetAction}
                onPress={() => {
                  if (selectedMessage) {
                    setEditingMessageId(selectedMessage.uuid);
                    setEditText(selectedMessage.message);
                  }
                  setMessageOptionsVisible(false);
                }}
              >
                <Pencil size={18} color={tc.text} />
                <AppText type="bold" style={styles.sheetActionText}>
                  Edit
                </AppText>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.sheetAction}
              onPress={() => {
                if (socket && selectedMessage) {
                  socket.emit("delete_message", {
                    uuid,
                    messageUuid: selectedMessage.uuid,
                    userId: senderId,
                    forEveryone: false,
                  });
                }
                setMessageOptionsVisible(false);
              }}
            >
              <Trash2 size={18} color={tc.text} />
              <AppText type="bold" style={styles.sheetActionText}>
                Delete for Me
              </AppText>
            </TouchableOpacity>

            {selectedMessage?.senderId === senderId &&
              !selectedMessage?.deleted &&
              (Date.now() - new Date(selectedMessage.timestamp).getTime()) /
                60000 <=
                EDIT_DELETE_WINDOW_MINUTES && (
                <TouchableOpacity
                  style={[styles.sheetAction, { borderBottomWidth: 0 }]}
                  onPress={() => {
                    if (socket && selectedMessage) {
                      socket.emit("delete_message", {
                        uuid,
                        messageUuid: selectedMessage.uuid,
                        userId: senderId,
                        forEveryone: true,
                      });
                    }
                    setMessageOptionsVisible(false);
                  }}
                >
                  <Trash2 size={18} color={tc.danger} />
                  <AppText
                    type="bold"
                    style={[styles.sheetActionText, { color: tc.danger }]}
                  >
                    Delete for Everyone
                  </AppText>
                </TouchableOpacity>
              )}
          </View>
        </Pressable>
      </Modal>

      {/* Quick Emoji Reaction Strip */}
      <Modal visible={!!reactionTarget} transparent animationType="fade">
        <Pressable
          style={styles.sheetBackdrop}
          onPress={() => setReactionTarget(null)}
        >
          <View style={[styles.bottomSheet, { paddingVertical: 20 }]}>
            <View
              style={{ flexDirection: "row", justifyContent: "space-around" }}
            >
              {["👍", "❤️", "😂", "😮", "😢", "🙏"].map((emoji) => (
                <TouchableOpacity
                  key={emoji}
                  onPress={() => sendReaction(emoji)}
                  hitSlop={8}
                >
                  <AppText style={{ fontSize: 28 }}>{emoji}</AppText>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </Pressable>
      </Modal>

      {/* GIF Picker */}
      <Modal visible={gifPickerVisible} transparent animationType="slide">
        <View style={[styles.sheetBackdrop, { justifyContent: "flex-end" }]}>
          <View style={[styles.bottomSheet, { height: "75%", padding: 0 }]}>
            <View style={[styles.sheetHandle, { marginTop: 12 }]} />
            <View style={styles.gifPickerContainer}>
              <View style={styles.header2Row}>
                <AppText type="bold" style={{ fontSize: 16, color: tc.text }}>
                  Send a GIF
                </AppText>
                <TouchableOpacity onPress={() => setGifPickerVisible(false)}>
                  <X size={20} color={tc.text} />
                </TouchableOpacity>
              </View>

              {tenorApiKey ? (
                <>
                  <View style={styles.gifSearchRow}>
                    <TextInput
                      style={styles.gifInput}
                      placeholder="Search GIFs..."
                      placeholderTextColor={GRAY}
                      value={gifQuery}
                      onChangeText={setGifQuery}
                      onSubmitEditing={() => searchGifs(gifQuery)}
                      returnKeyType="search"
                    />
                    <TouchableOpacity
                      onPress={() => searchGifs(gifQuery)}
                      style={styles.gifActionBtn}
                    >
                      <Search size={18} color={PRIMARY_TEXT} />
                    </TouchableOpacity>
                  </View>
                  {gifLoading ? (
                    <ActivityIndicator color={tc.primary} />
                  ) : (
                    <FlatList
                      data={gifResults}
                      keyExtractor={(item) => item.id}
                      numColumns={2}
                      columnWrapperStyle={{ justifyContent: "space-between" }}
                      renderItem={({ item }) => (
                        <TouchableOpacity
                          style={styles.gifGridItem}
                          onPress={() => sendGif(item.url, item.preview)}
                        >
                          <Image
                            source={{ uri: item.preview }}
                            style={{ width: "100%", height: "100%" }}
                            contentFit="cover"
                          />
                        </TouchableOpacity>
                      )}
                      ListEmptyComponent={
                        <AppText
                          style={{
                            color: tc.textMuted,
                            textAlign: "center",
                            marginTop: 30,
                          }}
                        >
                          No GIFs found
                        </AppText>
                      }
                    />
                  )}
                </>
              ) : (
                <View>
                  <AppText
                    style={{
                      color: tc.textMuted,
                      marginBottom: 10,
                      fontSize: 13,
                    }}
                  >
                    GIF search isn't configured yet — paste a direct .gif URL
                    below.
                  </AppText>
                  <View style={styles.gifSearchRow}>
                    <TextInput
                      style={styles.gifInput}
                      placeholder="Paste a .gif URL..."
                      placeholderTextColor={GRAY}
                      value={gifUrlInput}
                      onChangeText={setGifUrlInput}
                      autoCapitalize="none"
                    />
                    <TouchableOpacity
                      onPress={() => {
                        if (gifUrlInput.trim()) {
                          sendGif(gifUrlInput.trim(), gifUrlInput.trim());
                          setGifUrlInput("");
                        }
                      }}
                      style={styles.gifActionBtn}
                    >
                      <Send size={18} color={PRIMARY_TEXT} />
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          </View>
        </View>
      </Modal>

      {/* Beta Call Warning Bottom Modal */}
      <Modal
        visible={showBetaModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowBetaModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.bottomModalContainer}>
            <View style={styles.modalIndicator} />
            <View style={styles.warningIconCircle}>
              <AlertTriangle size={28} color={tc.warning} />
            </View>
            <AppText type="bold" style={styles.modalTitle}>
              Calls are in Beta
            </AppText>
            <AppText style={styles.modalDescription}>
              Voice and video calling features are currently in beta testing.
              You may experience occasional issues while calling{" "}
              <AppText type="bold" style={{ color: tc.text }}>
                {receiverName || "this user"}
              </AppText>
              .
            </AppText>

            <TouchableOpacity
              style={styles.continueButton}
              onPress={executeCall}
              activeOpacity={0.82}
            >
              {pendingCallType === "video" ? (
                <Video
                  size={17}
                  color={PRIMARY_TEXT}
                  style={{ marginRight: 8 }}
                />
              ) : (
                <Phone
                  size={17}
                  color={PRIMARY_TEXT}
                  style={{ marginRight: 8 }}
                />
              )}
              <AppText type="bold" style={styles.continueButtonText}>
                {pendingCallType === "video"
                  ? "Start Video Call"
                  : "Proceed to Call"}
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
  const { PRIMARY_YELLOW, PRIMARY_TEXT, BG_COLOR } = buildPalette(c);
  return {
    safeArea: { flex: 1, backgroundColor: BG_COLOR },

    // Slim Single-Row Header
    header: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 10,
      paddingVertical: 10,
      backgroundColor: c.card,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
      gap: 6,
    },
    backBtn: {
      width: 34,
      height: 34,
      borderRadius: 11,
      alignItems: "center",
      justifyContent: "center",
    },
    headerInfo: {
      flex: 1,
      minWidth: 0,
      flexDirection: "row",
      alignItems: "center",
    },
    avatarBox: { position: "relative" },
    avatar: { width: 38, height: 38, borderRadius: 19 },
    avatarFallback: {
      justifyContent: "center",
      alignItems: "center",
      backgroundColor: c.surfaceAlt,
    },
    onlineStatus: {
      position: "absolute",
      bottom: 0,
      right: 0,
      width: 11,
      height: 11,
      borderRadius: 5.5,
      borderWidth: 2,
      borderColor: c.card,
    },
    nameContainer: { marginLeft: 9, flex: 1, minWidth: 0 },
    receiverName: { fontSize: 15, color: c.text },
    onlineSub: { fontSize: 11.5, marginTop: 1 },
    headerRight: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    headerIconBtn: {
      width: 34,
      height: 34,
      borderRadius: 11,
      backgroundColor: c.background,
      borderWidth: 1,
      borderColor: c.border,
      alignItems: "center",
      justifyContent: "center",
    },
    headerIconBtnActive: {
      borderColor: c.primary,
      backgroundColor: c.primarySoft,
    },

    // Message List
    messagesList: {
      paddingHorizontal: 14,
      paddingTop: 14,
      paddingBottom: 24,
    },
    daySeparatorRow: {
      flexDirection: "row",
      alignItems: "center",
      marginVertical: 14,
      gap: 10,
    },
    dayLine: {
      flex: 1,
      height: StyleSheet.hairlineWidth,
      backgroundColor: c.border,
    },
    daySeparatorPill: {
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 10,
    },
    daySeparatorText: {
      fontSize: 11,
      color: c.textMuted,
      letterSpacing: 0.2,
    },
    msgWrapper: { marginBottom: 10, maxWidth: "80%" },
    myMsgWrapper: { alignSelf: "flex-end" },
    theirMsgWrapper: { alignSelf: "flex-start" },
    bubble: { paddingHorizontal: 13, paddingVertical: 10, borderRadius: 18 },
    myBubble: {
      backgroundColor: PRIMARY_YELLOW,
      borderBottomRightRadius: 4,
    },
    theirBubble: {
      backgroundColor: c.card,
      borderBottomLeftRadius: 4,
      borderWidth: 1,
      borderColor: c.border,
    },
    imageBubble: { padding: 4 },
    messageText: { fontSize: 15, lineHeight: 21 },
    myText: { color: PRIMARY_TEXT },
    theirText: { color: c.text },
    bubbleFooter: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "flex-end",
      marginTop: 4,
      gap: 3,
    },
    msgTime: { fontSize: 10 },
    statusIcon: { marginLeft: 2 },

    replyPreview: {
      borderLeftWidth: 3,
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 5,
      marginBottom: 6,
    },
    replyPreviewName: { fontSize: 11.5 },
    replyPreviewText: { fontSize: 12, marginTop: 1 },
    reactionsPill: {
      backgroundColor: c.card,
      borderRadius: 12,
      paddingHorizontal: 8,
      paddingVertical: 2,
      marginTop: -6,
      marginBottom: 4,
      borderWidth: 1,
      borderColor: c.border,
    },
    reactionsPillText: { fontSize: 12 },

    imageWrapper: { borderRadius: 14, overflow: "hidden" },
    messageImage: { width: SCREEN_WIDTH * 0.64, height: 200 },
    pendingOverlay: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: "rgba(0,0,0,0.3)",
      justifyContent: "center",
      alignItems: "center",
    },
    voiceRow: { flexDirection: "row", alignItems: "center", minWidth: 155 },
    playBtnCircle: {
      width: 34,
      height: 34,
      borderRadius: 17,
      justifyContent: "center",
      alignItems: "center",
    },
    voiceMeta: { marginLeft: 10, flex: 1 },
    voiceLabel: { fontSize: 13.5 },
    voiceDuration: { fontSize: 11, marginTop: 1 },

    // Docked Flat Composer
    bottomWrapper: {
      backgroundColor: c.card,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.border,
    },
    attachmentTray: {
      flexDirection: "row",
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 6,
      gap: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    trayItem: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      paddingVertical: 9,
      borderRadius: 12,
      backgroundColor: c.background,
      borderWidth: 1,
      borderColor: c.border,
    },
    trayIcon: {
      width: 28,
      height: 28,
      borderRadius: 9,
      justifyContent: "center",
      alignItems: "center",
    },
    trayLabel: { fontSize: 12.5, color: c.text },

    contextBanner: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 14,
      paddingVertical: 8,
      gap: 10,
      backgroundColor: c.background,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    contextBar: {
      width: 3,
      alignSelf: "stretch",
      borderRadius: 2,
      backgroundColor: c.primary,
    },
    inputBarWrapper: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 },
    textInputRow: {
      flexDirection: "row",
      alignItems: "flex-end",
      backgroundColor: c.background,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 5,
      paddingVertical: 4,
    },
    attachBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: "center",
      justifyContent: "center",
    },
    attachBtnActive: {
      backgroundColor: c.primary,
    },
    mainInput: {
      flex: 1,
      paddingVertical: 7,
      paddingHorizontal: 8,
      fontSize: 15,
      color: c.text,
      maxHeight: 110,
    },
    sendFab: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: PRIMARY_YELLOW,
      justifyContent: "center",
      alignItems: "center",
    },
    recordingPanel: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: c.dangerSoft,
      borderWidth: 1,
      borderColor: c.danger,
      borderRadius: 22,
      paddingVertical: 6,
      paddingHorizontal: 14,
    },
    recLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
    pulseDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: c.danger,
    },
    recTime: { color: c.danger, fontSize: 13.5 },
    recHint: { color: c.danger, fontSize: 12.5 },
    stopRecCircle: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: c.danger,
      justifyContent: "center",
      alignItems: "center",
    },
    previewPanel: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: c.successSoft,
      borderWidth: 1,
      borderColor: c.success,
      borderRadius: 22,
      paddingVertical: 5,
      paddingHorizontal: 10,
      gap: 10,
    },
    discardBtn: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
    },
    previewText: { color: c.success, fontSize: 13.5, flex: 1 },

    // Fullscreen image
    fullScreenImg: {
      flex: 1,
      backgroundColor: "#000",
      justifyContent: "center",
    },
    fullScreenClose: {
      position: "absolute",
      top: 56,
      right: 18,
      zIndex: 10,
      backgroundColor: "rgba(255,255,255,0.16)",
      padding: 10,
      borderRadius: 20,
    },
    fullImage: { width: SCREEN_WIDTH, height: "80%" },

    // Flat Bottom Sheets
    sheetBackdrop: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.45)",
      justifyContent: "flex-end",
    },
    bottomSheet: {
      backgroundColor: c.modalBackground,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      borderTopWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 34,
    },
    sheetHandle: {
      width: 36,
      height: 4,
      backgroundColor: c.surfaceAlt,
      borderRadius: 2,
      alignSelf: "center",
      marginBottom: 14,
    },
    sheetAction: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    sheetActionText: {
      color: c.text,
      fontSize: 14.5,
      marginLeft: 12,
    },

    // GIF Picker
    gifPickerContainer: { flex: 1, paddingHorizontal: 16, paddingBottom: 16 },
    header2Row: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: 12,
    },
    gifSearchRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginBottom: 12,
    },
    gifInput: {
      flex: 1,
      height: 42,
      backgroundColor: c.background,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 12,
      fontSize: 14,
      color: c.text,
    },
    gifActionBtn: {
      width: 42,
      height: 42,
      borderRadius: 12,
      backgroundColor: c.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    gifGridItem: {
      width: (SCREEN_WIDTH - 40) / 2,
      height: 112,
      borderRadius: 12,
      overflow: "hidden",
      marginBottom: 8,
      borderWidth: 1,
      borderColor: c.border,
    },

    // System Call Pill & Typing
    callMsgWrapper: {
      alignItems: "center",
      marginVertical: 8,
    },
    callBubble: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 14,
      gap: 6,
    },
    callText: {
      fontSize: 12.5,
      color: c.textSecondary,
    },
    callTime: { fontSize: 11, color: c.placeholder },
    typingRow: {
      alignSelf: "flex-start",
      marginBottom: 10,
    },
    typingBubble: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 16,
      borderBottomLeftRadius: 4,
      paddingHorizontal: 14,
      paddingVertical: 12,
      gap: 5,
    },
    typingDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: c.textMuted,
    },

    // Beta Call Modal (Flat)
    modalOverlay: {
      flex: 1,
      backgroundColor: "rgba(0, 0, 0, 0.55)",
      justifyContent: "flex-end",
    },
    bottomModalContainer: {
      backgroundColor: c.modalBackground,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      borderTopWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 24,
      paddingTop: 12,
      paddingBottom: 34,
      alignItems: "center",
    },
    modalIndicator: {
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: c.surfaceAlt,
      marginBottom: 18,
    },
    warningIconCircle: {
      width: 54,
      height: 54,
      borderRadius: 16,
      backgroundColor: c.primarySoft,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 12,
    },
    modalTitle: {
      fontSize: 19,
      color: c.text,
      marginBottom: 8,
    },
    modalDescription: {
      fontSize: 14,
      color: c.textMuted,
      textAlign: "center",
      lineHeight: 20,
      marginBottom: 22,
    },
    continueButton: {
      width: "100%",
      backgroundColor: PRIMARY_YELLOW,
      paddingVertical: 15,
      borderRadius: 14,
      flexDirection: "row",
      justifyContent: "center",
      alignItems: "center",
      marginBottom: 8,
    },
    continueButtonText: {
      fontSize: 15,
      color: PRIMARY_TEXT,
    },
    cancelButton: {
      width: "100%",
      paddingVertical: 12,
      alignItems: "center",
      marginBottom: 16,
    },
    cancelButtonText: {
      fontSize: 14.5,
      color: c.textMuted,
    },
  };
});

export default ChatScreen;
