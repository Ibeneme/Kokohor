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
import { readBase64 } from "@/src/services/mediaUpload";
import { AppText } from "@/src/ui/AppText";
import { useCallAvailability } from "@/src/contexts/CallAvailabilityProvider";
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
  VideoOff,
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
import { useBottomInset, useAndroidKeyboardHeight } from "@/src/hooks/useBottomInset";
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
  callType?: "audio" | "video";
  imageuri?: string;
  gifPreviewUrl?: string;
  audioUri?: string;
  duration?: number;
  status?: "pending" | "sent" | "delivered" | "read" | "failed";
  isRead?: boolean;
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
    <View className="self-start mb-2.5">
      <View className="flex-row items-center bg-card border border-border rounded-[16px] rounded-bl-[4px] px-3.5 py-3 gap-[5px]">
        <Animated.View
          className="w-1.5 h-1.5 rounded-[3px] bg-text-muted"
          style={{ transform: [{ translateY: d1 }] }}
        />
        <Animated.View
          className="w-1.5 h-1.5 rounded-[3px] bg-text-muted"
          style={{ transform: [{ translateY: d2 }] }}
        />
        <Animated.View
          className="w-1.5 h-1.5 rounded-[3px] bg-text-muted"
          style={{ transform: [{ translateY: d3 }] }}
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
  // Android: lift the composer by the keyboard's height (see the hook).
  const androidKeyboard = useAndroidKeyboardHeight();
  useEffect(() => {
    if (androidKeyboard > 0) {
      requestAnimationFrame(() => flatListRef.current?.scrollToEnd({ animated: true }));
    }
  }, [androidKeyboard]);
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
        };
      });
      // History reloads on every send and can beat the save, so keep what
      // the server has not confirmed yet instead of wiping it.
      const known = new Set(processed.map((m) => m.uuid));
      updateAndPersist((prev) => [
        ...processed,
        ...prev.filter(
          (m) =>
            (m.status === "pending" || m.status === "failed") &&
            !known.has(m.uuid),
        ),
      ]);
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

  const { callsEnabled, disabledMessage } = useCallAvailability();

  const handleInitiateCall = (type: "audio" | "video") => {
    // Second line of defence: the button is hidden, but a stale render or
    // a deep link could still reach here.
    if (!callsEnabled) {
      appAlert("Calls unavailable", disabledMessage);
      return;
    }
    if (iBlockedThem) {
      appAlert(
        "Blocked",
        `Unblock ${receiverName || "this user"} to call them.`,
      );
      return;
    }
    requestAwareCall(
      router,
      {
        roomId: uuid,
        callerId: senderId,
        receiverId,
        receiverName,
        receiverProfilePicture: receiverProfilePicture || "",
      },
      type,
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
      const preset = Audio.RecordingOptionsPresets.HIGH_QUALITY;
      // iPhones can't play the webm that browsers record by default.
      const mp4 = Platform.OS === "web" && MediaRecorder.isTypeSupported("audio/mp4");
      await newRec.prepareToRecordAsync(
        mp4 ? { ...preset, web: { ...preset.web, mimeType: "audio/mp4" } } : preset,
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
      const base64 = await readBase64(previewUri);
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
    const seenRowIds = new Set<string>();
    let lastDay: string | null = null;

    for (const m of messages) {
      const dayKey = new Date(m.timestamp).toDateString();
      if (dayKey !== lastDay && !seenRowIds.has(`sep-${dayKey}`)) {
        seenRowIds.add(`sep-${dayKey}`);
        out.push({
          rowType: "separator",
          uuid: `sep-${dayKey}`,
          label: formatDayLabel(m.timestamp),
        });
        lastDay = dayKey;
      }
      // A message without a uuid (older call records, some media) used to
      // give the list a missing / duplicate key.
      const rowId = m.uuid || (m as any)._id || (m as any).messageUuid || `msg-${out.length}`;
      if (seenRowIds.has(rowId)) continue;
      seenRowIds.add(rowId);
      out.push({ rowType: "message", uuid: rowId, data: m });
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
              className={`${onPrimary ? "text-white" : "text-[#111111]"}`}
              style={{ backgroundColor: onPrimary ? "#111111" : tc.warning }}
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
          <View className="items-center my-2">
            <View className="flex-row items-center bg-card border border-border px-3 py-1.5 rounded-[14px] gap-1.5">
              {(() => {
                const missed = !!item.message?.toLowerCase().includes("missed");
                const CallIcon =
                  item.callType === "video" ||
                  item.message?.toLowerCase().includes("video")
                    ? missed
                      ? VideoOff
                      : Video
                    : Phone;
                return (
                  <CallIcon
                    size={13}
                    color={missed ? tc.danger : PRIMARY_YELLOW_DARK}
                  />
                );
              })()}
              <AppText className="text-[12.5px] text-text-secondary">
                {renderHighlighted(cleanSystemText(item.message), false)}
              </AppText>
              <AppText className="text-[11px] text-placeholder">· {time}</AppText>
            </View>
          </View>
        );
      }

      const myMetaColor = "rgba(0,0,0,0.58)";

      return (
        <View
          className={`mb-2.5 max-w-[80%] ${isMe ? "self-end" : "self-start"}`}
        >
          <Pressable
            onLongPress={() => {
              if (item.deleted) return;
              setSelectedMessage(item);
              setMessageOptionsVisible(true);
            }}
            className={`px-[13px] py-2.5 rounded-[18px] ${isMe ? "bg-primary" : "bg-card"} ${isMe ? "rounded-br-[4px]" : ""} ${isMe ? "" : "rounded-bl-[4px] border-border"} ${searchActiveId === item.uuid ? "border-2" : !isMe ? "border" : ""} ${(item.messageType === "image" || item.messageType === "gif") ? "p-1" : ""}`}
            style={[searchActiveId === item.uuid && { borderColor: isMe ? tc.text : tc.warning }]}
          >
            {item.replyTo && !item.deleted && (
              <View
                className="border-l-3 rounded-[8px] px-2 py-[5px] mb-1.5"
                style={{
                    backgroundColor: isMe ? "rgba(0,0,0,0.08)" : tc.background,
                    borderLeftColor: isMe ? PRIMARY_TEXT : tc.primary,
                  }}
              >
                <AppText
                  type="bold"
                  className="text-[11.5px]"
                  style={{ color: isMe ? PRIMARY_TEXT : tc.primary }}
                  numberOfLines={1}
                >
                  {item.replyTo.senderName}
                </AppText>
                <AppText
                  className="text-[12px] mt-px"
                  style={{ color: isMe ? myMetaColor : tc.textMuted }}
                  numberOfLines={1}
                >
                  {item.replyTo.preview}
                </AppText>
              </View>
            )}

            {item.deleted ? (
              <AppText
                className="text-[15px] leading-[21px] italic"
                style={{ color: isMe ? myMetaColor : tc.textMuted }}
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
                      <View className="rounded-[14px] overflow-hidden">
                        <Image
                          source={{ uri: item.imageuri }}
                          className="h-50"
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
                      className="flex-row items-center min-w-[155px]"
                      disabled={item.status === "pending"}
                      onPress={() =>
                        handleToggleAudioPlayback(item.audioUri!, item.uuid)
                      }
                    >
                      <View
                        className="w-8.5 h-8.5 rounded-[17px] justify-center items-center"
                        style={{
                            backgroundColor: isMe
                              ? "rgba(0,0,0,0.12)"
                              : tc.background,
                          }}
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
                      <View className="ml-2.5 flex-1">
                        <AppText
                          type="bold"
                          className="text-[13.5px]"
                          style={{ color: isMe ? PRIMARY_TEXT : tc.text }}
                        >
                          {item.status === "pending"
                            ? "Uploading..."
                            : "Voice Note"}
                        </AppText>
                        <AppText
                          className="text-[11px] mt-px"
                          style={{ color: isMe ? myMetaColor : tc.textMuted }}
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
                    className={`text-[15px] leading-[21px] ${isMe ? "text-primary-text" : "text-text"}`}
                  >
                    {renderHighlighted(item.message, isMe)}
                  </AppText>
                )}
              </>
            )}

            <View className="flex-row items-center justify-end mt-1 gap-[3px]">
              {item.edited && !item.deleted && (
                <AppText
                  className="text-[10px] mr-[3px]"
                  style={{ color: isMe ? myMetaColor : tc.placeholder }}
                >
                  edited
                </AppText>
              )}
              <AppText
                className="text-[10px]"
                style={{ color: isMe ? myMetaColor : tc.placeholder }}
              >
                {time}
              </AppText>
              {isMe && (
                <View className="ml-0.5">{renderStatusIcon(item)}</View>
              )}
            </View>
          </Pressable>

          {!!item.reactions?.length && !item.deleted && (
            <TouchableOpacity
              className={`bg-card rounded-[12px] px-2 py-0.5 -mt-1.5 mb-1 border border-border ${isMe ? "self-end" : "self-start"}`}
              onPress={() => openReactionPicker(item)}
              activeOpacity={0.7}
            >
              <AppText className="text-[12px]">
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
          <View className="flex-row items-center my-3.5 gap-2.5">
            <View className="flex-1 bg-border" style={styles.dayLine} />
            <View className="bg-card border border-border px-2.5 py-1 rounded-[10px]">
              <AppText className="text-[11px] text-text-muted tracking-[0.2px]">{item.label}</AppText>
            </View>
            <View className="flex-1 bg-border" style={styles.dayLine} />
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
    <SafeAreaView className="flex-1 bg-background" edges={["top", "left", "right"]}>
      {/* SLIM SINGLE-ROW HEADER */}
      <View className="flex-row items-center px-2.5 py-2.5 bg-card border-b-border gap-1.5" style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          className="w-8.5 h-8.5 rounded-[11px] items-center justify-center"
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <ChevronLeft size={22} color={tc.text} />
        </TouchableOpacity>

        <TouchableOpacity
          className="flex-1 min-w-0 flex-row items-center"
          activeOpacity={0.75}
          onPress={() =>
            router.push({
              pathname: "/profile/profile",
              params: { id: receiverId },
            })
          }
        >
          <View className="relative">
            {receiverProfilePicture ? (
              <Image
                source={{ uri: receiverProfilePicture }}
                className="w-9.5 h-9.5 rounded-[19px]"
              />
            ) : (
              <View className="w-9.5 h-9.5 rounded-[19px] justify-center items-center bg-surface-alt">
                <UserIcon size={17} color={GRAY} />
              </View>
            )}
            <View
              className="absolute bottom-0 right-0 w-[11px] h-[11px] rounded-[5.5px] border-2 border-card"
              style={{ backgroundColor: isPeerOnline ? tc.success : GRAY }}
            />
          </View>
          <View className="ml-[9px] flex-1 min-w-0">
            <AppText type="bold" className="text-[15px] text-text" numberOfLines={1}>
              {receiverName || "Chat"}
            </AppText>
            <AppText
              className="text-[11.5px] mt-px"
              style={{ color: statusColor }}
              numberOfLines={1}
            >
              {statusSubtitle}
            </AppText>
          </View>
        </TouchableOpacity>

        <View className="flex-row items-center gap-1.5">
          {/* Hidden while calling is switched off app-wide. The server
              refuses the call either way; this just avoids offering a
              button that cannot work. */}
          {callsEnabled && (
            <>
              <TouchableOpacity
                className="w-8.5 h-8.5 rounded-[11px] bg-background border border-border items-center justify-center"
                onPress={() => handleInitiateCall("audio")}
                activeOpacity={0.75}
                accessibilityLabel="Voice call"
              >
                <Phone size={16} color={tc.text} />
              </TouchableOpacity>
              <TouchableOpacity
                className="w-8.5 h-8.5 rounded-[11px] bg-background border border-border items-center justify-center"
                onPress={() => handleInitiateCall("video")}
                activeOpacity={0.75}
                accessibilityLabel="Video call"
              >
                <Video size={16} color={tc.text} />
              </TouchableOpacity>
            </>
          )}
          <TouchableOpacity
            className={`w-8.5 h-8.5 rounded-[11px] border items-center justify-center ${search.open ? "bg-primary-soft border-primary" : "bg-background border-border"}`}
            onPress={search.open ? search.close : search.openSearch}
            activeOpacity={0.75}
            accessibilityLabel="Search in chat"
          >
            <Search size={16} color={tc.text} />
          </TouchableOpacity>
          <TouchableOpacity
            className="w-8.5 h-8.5 rounded-[11px] bg-background border border-border items-center justify-center"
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
      />

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={0}
      >
        <FlatList
          ref={flatListRef}
          data={rows}
          renderItem={renderRow}
          keyExtractor={(row) => row.uuid}
          contentContainerClassName="px-3.5 pt-3.5 pb-6"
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
        <View
          className="bg-card border-t-border"
          style={[styles.bottomWrapper, { paddingBottom: androidKeyboard > 0 ? androidKeyboard + 8 : bottomInset }]}
        >
          {showOptions && (
            <View className="flex-row px-4 pt-3 pb-1.5 gap-2.5 border-b-border" style={styles.attachmentTray}>
              <TouchableOpacity
                className="flex-1 flex-row items-center justify-center gap-2 py-[9px] rounded-[12px] bg-background border border-border"
                onPress={handlePickImage}
                activeOpacity={0.75}
              >
                <View
                  className="w-7 h-7 rounded-[9px] justify-center items-center"
                  style={{ backgroundColor: tc.accentSoft }}
                >
                  <ImageIcon color={tc.accent} size={18} />
                </View>
                <AppText type="bold" className="text-[12.5px] text-text">
                  Gallery
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                className="flex-1 flex-row items-center justify-center gap-2 py-[9px] rounded-[12px] bg-background border border-border"
                onPress={startRecording}
                activeOpacity={0.75}
              >
                <View
                  className="w-7 h-7 rounded-[9px] justify-center items-center"
                  style={{ backgroundColor: tc.successSoft }}
                >
                  <Mic color={tc.success} size={18} />
                </View>
                <AppText type="bold" className="text-[12.5px] text-text">
                  Voice
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                className="flex-1 flex-row items-center justify-center gap-2 py-[9px] rounded-[12px] bg-background border border-border"
                onPress={() => {
                  setShowOptions(false);
                  setGifPickerVisible(true);
                }}
                activeOpacity={0.75}
              >
                <View
                  className="w-7 h-7 rounded-[9px] justify-center items-center"
                  style={{ backgroundColor: tc.primarySoft }}
                >
                  <Film color={tc.primary} size={18} />
                </View>
                <AppText type="bold" className="text-[12.5px] text-text">
                  GIF
                </AppText>
              </TouchableOpacity>
            </View>
          )}

          {replyingTo && (
            <View className="flex-row items-center px-3.5 py-2 gap-2.5 bg-background border-b-border" style={styles.contextBanner}>
              <View className="w-[3px] self-stretch rounded-[2px] bg-primary" />
              <View className="flex-1">
                <AppText
                  type="bold"
                  className="text-[12px]"
                  style={{ color: tc.primary }}
                  numberOfLines={1}
                >
                  Replying to{" "}
                  {replyingTo.senderId === senderId
                    ? "yourself"
                    : replyingTo.senderName}
                </AppText>
                <AppText
                  className="text-[12px]"
                  style={{ color: tc.textMuted }}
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

          {editingMessageId && (
            <View className="flex-row items-center px-3.5 py-2 gap-2.5 bg-background border-b-border" style={styles.contextBanner}>
              <View className="w-[3px] self-stretch rounded-[2px] bg-primary" />
              <View className="flex-1">
                <AppText
                  type="bold"
                  className="text-[12px]"
                  style={{ color: tc.primary }}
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

          <View className="px-3 pt-2 pb-1">
            {isRecording ? (
              <View className="flex-row items-center justify-between bg-danger-soft border border-danger rounded-[22px] py-1.5 px-3.5">
                <View className="flex-row items-center gap-2">
                  <View className="w-2 h-2 rounded-[4px] bg-danger" />
                  <AppText type="bold" className="text-danger text-[13.5px]">
                    {recordDuration}s
                  </AppText>
                </View>
                <AppText className="text-danger text-[12.5px]">
                  Recording voice note...
                </AppText>
                <TouchableOpacity
                  onPress={stopRecording}
                  className="w-8 h-8 rounded-[16px] bg-danger justify-center items-center"
                >
                  <Square size={14} color="#FFF" fill="#FFF" />
                </TouchableOpacity>
              </View>
            ) : previewUri ? (
              <View className="flex-row items-center bg-success-soft border border-success rounded-[22px] py-[5px] px-2.5 gap-2.5">
                <TouchableOpacity
                  onPress={() => setPreviewUri(null)}
                  className="w-8 h-8 rounded-[16px] items-center justify-center"
                >
                  <Trash2 size={18} color={tc.danger} />
                </TouchableOpacity>
                <AppText type="bold" className="text-success text-[13.5px] flex-1">
                  Voice note ready ({recordDuration}s)
                </AppText>
                <TouchableOpacity
                  onPress={sendVoiceNote}
                  className="w-8.5 h-8.5 rounded-[17px] bg-primary justify-center items-center"
                >
                  <Send size={17} color={PRIMARY_TEXT} />
                </TouchableOpacity>
              </View>
            ) : (
              <View className="flex-row items-end bg-background rounded-[22px] border border-border px-[5px] py-1">
                <TouchableOpacity
                  onPress={() => {
                    setShowOptions(!showOptions);
                    Keyboard.dismiss();
                    emitStopTyping();
                  }}
                  className={`w-8.5 h-8.5 rounded-[17px] items-center justify-center ${showOptions ? "bg-primary" : ""}`}
                >
                  <Plus
                    size={20}
                    color={showOptions ? PRIMARY_TEXT : tc.textMuted}
                  />
                </TouchableOpacity>
                <TextInput
                  className="flex-1 py-[7px] px-2 text-[15px] text-text max-h-27.5"
                  placeholder="Message..."
                  placeholderTextColor={GRAY}
                  value={editingMessageId ? editText : inputText}
                  onChangeText={handleInputChange}
                  multiline
                  onBlur={emitStopTyping}
                />
                <TouchableOpacity
                  onPress={handleSendOrEditMessage}
                  className="w-8.5 h-8.5 rounded-[17px] bg-primary justify-center items-center"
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
        <View className="flex-1 bg-black justify-center">
          <TouchableOpacity
            className="absolute top-14 right-4.5 z-10 bg-[rgba(255,255,255,0.16)] p-2.5 rounded-[20px]"
            onPress={() => setImageViewerVisible(false)}
          >
            <X size={24} color="#FFF" />
          </TouchableOpacity>
          <Image
            source={{ uri: currentImageUri }}
            className="h-[80%]"
            style={styles.fullImage}
            contentFit="contain"
          />
        </View>
      </Modal>

      {/* Message Options Sheet */}
      <Modal visible={messageOptionsVisible} transparent animationType="slide">
        <Pressable
          className="flex-1 bg-[rgba(0,0,0,0.45)] justify-end"
          onPress={() => setMessageOptionsVisible(false)}
        >
          <View className="bg-modal-background rounded-tl-[24px] rounded-tr-[24px] border-t border-border px-5 pt-3 pb-8.5">
            <View className="w-9 h-1 bg-surface-alt rounded-[2px] self-center mb-3.5" />

            <TouchableOpacity
              className="flex-row items-center py-3.5 border-b-border"
              style={styles.sheetAction}
              onPress={() => {
                setReplyingTo(selectedMessage);
                setMessageOptionsVisible(false);
              }}
            >
              <CornerUpLeft size={18} color={tc.text} />
              <AppText type="bold" className="text-text text-[14.5px] ml-3">
                Reply
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              className="flex-row items-center py-3.5 border-b-border"
              style={styles.sheetAction}
              onPress={() => {
                const target = selectedMessage;
                setMessageOptionsVisible(false);
                if (target) setReactionTarget(target);
              }}
            >
              <Smile size={18} color={tc.text} />
              <AppText type="bold" className="text-text text-[14.5px] ml-3">
                React
              </AppText>
            </TouchableOpacity>

            {selectedMessage?.senderId === senderId &&
              selectedMessage?.messageType === "text" &&
              !selectedMessage.deleted &&
              (Date.now() - new Date(selectedMessage.timestamp).getTime()) /
                60000 <=
                EDIT_DELETE_WINDOW_MINUTES && (
              <TouchableOpacity
                className="flex-row items-center py-3.5 border-b-border"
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
                <AppText type="bold" className="text-text text-[14.5px] ml-3">
                  Edit
                </AppText>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              className="flex-row items-center py-3.5 border-b-border"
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
              <AppText type="bold" className="text-text text-[14.5px] ml-3">
                Delete for Me
              </AppText>
            </TouchableOpacity>

            {selectedMessage?.senderId === senderId &&
              !selectedMessage?.deleted &&
              (Date.now() - new Date(selectedMessage.timestamp).getTime()) /
                60000 <=
                EDIT_DELETE_WINDOW_MINUTES && (
                <TouchableOpacity
                  className="flex-row items-center py-3.5 border-b-border"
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
                    className="text-text text-[14.5px] ml-3"
                    style={{ color: tc.danger }}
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
          className="flex-1 bg-[rgba(0,0,0,0.45)] justify-end"
          onPress={() => setReactionTarget(null)}
        >
          <View className="bg-modal-background rounded-tl-[24px] rounded-tr-[24px] border-t border-border px-5 pt-3 pb-8.5 py-5">
            <View
              className="flex-row justify-around"
            >
              {["👍", "❤️", "😂", "😮", "😢", "🙏"].map((emoji) => (
                <TouchableOpacity
                  key={emoji}
                  onPress={() => sendReaction(emoji)}
                  hitSlop={8}
                >
                  <AppText className="text-[28px]">{emoji}</AppText>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </Pressable>
      </Modal>

      {/* GIF Picker */}
      <Modal visible={gifPickerVisible} transparent animationType="slide">
        <View className="flex-1 bg-[rgba(0,0,0,0.45)] justify-end">
          <View className="bg-modal-background rounded-tl-[24px] rounded-tr-[24px] border-t border-border px-5 pt-3 pb-8.5 h-[75%] p-0">
            <View className="w-9 h-1 bg-surface-alt rounded-[2px] self-center mb-3.5 mt-3" />
            <View className="flex-1 px-4 pb-4">
              <View className="flex-row justify-between items-center mb-3">
                <AppText type="bold" className="text-[16px]" style={{ color: tc.text }}>
                  Send a GIF
                </AppText>
                <TouchableOpacity onPress={() => setGifPickerVisible(false)}>
                  <X size={20} color={tc.text} />
                </TouchableOpacity>
              </View>

              {tenorApiKey ? (
                <>
                  <View className="flex-row items-center gap-2 mb-3">
                    <TextInput
                      className="flex-1 h-10.5 bg-background rounded-[12px] border border-border px-3 text-[14px] text-text"
                      placeholder="Search GIFs..."
                      placeholderTextColor={GRAY}
                      value={gifQuery}
                      onChangeText={setGifQuery}
                      onSubmitEditing={() => searchGifs(gifQuery)}
                      returnKeyType="search"
                    />
                    <TouchableOpacity
                      onPress={() => searchGifs(gifQuery)}
                      className="w-10.5 h-10.5 rounded-[12px] bg-primary items-center justify-center"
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
                          className="h-28 rounded-[12px] overflow-hidden mb-2 border border-border"
                          style={styles.gifGridItem}
                          onPress={() => sendGif(item.url, item.preview)}
                        >
                          <Image
                            source={{ uri: item.preview }}
                            className="w-full h-full"
                            contentFit="cover"
                          />
                        </TouchableOpacity>
                      )}
                      ListEmptyComponent={
                        <AppText
                          className="text-center mt-7.5"
                          style={{ color: tc.textMuted }}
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
                    className="mb-2.5 text-[13px]"
                    style={{ color: tc.textMuted }}
                  >
                    GIF search isn't configured yet — paste a direct .gif URL
                    below.
                  </AppText>
                  <View className="flex-row items-center gap-2 mb-3">
                    <TextInput
                      className="flex-1 h-10.5 bg-background rounded-[12px] border border-border px-3 text-[14px] text-text"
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
                      className="w-10.5 h-10.5 rounded-[12px] bg-primary items-center justify-center"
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
    </SafeAreaView>
  );
};

const useStyles = makeThemedStyles((c) => {
  const { PRIMARY_YELLOW, PRIMARY_TEXT, BG_COLOR } = buildPalette(c);
  return {

    // Slim Single-Row Header
    header: { borderBottomWidth: StyleSheet.hairlineWidth },

    dayLine: { height: StyleSheet.hairlineWidth },

    messageImage: { width: Math.min(SCREEN_WIDTH * 0.64, 360) },
    pendingOverlay: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: "rgba(0,0,0,0.3)",
      justifyContent: "center",
      alignItems: "center",
    },

    // Docked Flat Composer
    bottomWrapper: { borderTopWidth: StyleSheet.hairlineWidth },
    attachmentTray: { borderBottomWidth: StyleSheet.hairlineWidth },

    contextBanner: { borderBottomWidth: StyleSheet.hairlineWidth },

    fullImage: { width: SCREEN_WIDTH },

    sheetAction: { borderBottomWidth: StyleSheet.hairlineWidth },

    gifGridItem: { width: (SCREEN_WIDTH - 40) / 2 },

  };
});

export default ChatScreen;
