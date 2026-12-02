import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  ScrollView,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  ChevronLeft,
  Lock,
  Unlock,
  MessageCircle,
  Users as UsersIcon,
  CheckSquare,
  Square,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import { setUser } from "@/src/redux/slices/userSlice";
import { useSocket } from "@/src/contexts/SocketProvider";
import { ChatLockPad, ChatLockDots } from "@/src/components/chat/ChatLockPad";
import {
  setChatLock,
  verifyChatLock,
  disableChatLock,
  ChatLockMode,
} from "@/src/services/chatLockApi";
import { setChatUnlockedThisSession } from "@/src/utils/chatLockSession";
import { appAlert } from "@/src/ui/Dialog";

type Step =
  | "status" // overview + actions
  | "verifyCurrent" // re-enter current passcode before changing/disabling
  | "newPasscode" // step 1: new passcode
  | "confirmPasscode" // step 2: confirm
  | "chooseMode" // step 3: all vs specific
  | "chooseChats"; // step 4: pick which chats, if specific

type Intent = "enable" | "changePasscode" | "changeChats" | "disable";

interface ChatRow {
  roomUuid: string;
  name: string;
}

export default function ChatLockScreen() {
  const styles = useStyles();
  const tc = useTheme().colors;
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { socket } = useSocket();
  const { user } = useSelector((s: RootState) => s.user);

  const chatLock = (user as any)?.chatLock as
    | { hasPasscode: boolean; mode: ChatLockMode; lockedChatIds: string[] }
    | undefined;
  const hasPasscode = !!chatLock?.hasPasscode;

  const [step, setStep] = useState<Step>("status");
  const [intent, setIntent] = useState<Intent | null>(null);
  const [loading, setLoading] = useState(false);

  const [currentPasscode, setCurrentPasscode] = useState(""); // typed to verify identity
  const [confirmedPasscode, setConfirmedPasscode] = useState(""); // verified value to reuse in setChatLock
  const [newPasscode, setNewPasscode] = useState("");
  const [confirmNewPasscode, setConfirmNewPasscode] = useState("");
  const [mode, setMode] = useState<ChatLockMode>(chatLock?.mode || "all");
  const [selectedChatIds, setSelectedChatIds] = useState<string[]>(
    chatLock?.lockedChatIds || []
  );

  const [chats, setChats] = useState<ChatRow[]>([]);
  const [chatsLoading, setChatsLoading] = useState(false);
  // True only while THIS screen is actively waiting on a "get_conversations"
  // response it itself requested. Any "conversations_list" broadcast that
  // arrives while this is false (e.g. a stray refresh from another screen
  // still mounted in the background) is ignored — it must never reopen the
  // spinner or touch the list while the user is mid-selection.
  const awaitingChatsRef = useRef(false);
  const chatsLoadedOnceRef = useRef(false);

  const reset = () => {
    setStep("status");
    setIntent(null);
    setCurrentPasscode("");
    setConfirmedPasscode("");
    setNewPasscode("");
    setConfirmNewPasscode("");
  };

  const fetchChats = useCallback(() => {
    if (!socket || !user?._id) return;
    // Only show the spinner on the very first load for this visit to the
    // step — a background refresh (if one ever happens) should never blank
    // out a list the user is actively tapping through.
    if (!chatsLoadedOnceRef.current) setChatsLoading(true);
    awaitingChatsRef.current = true;
    socket.emit("get_conversations", { userId: user._id });
  }, [socket, user?._id]);

  useEffect(() => {
    if (!socket) return;
    const handler = (data: any[]) => {
      if (!awaitingChatsRef.current) return; // not expecting this — ignore
      awaitingChatsRef.current = false;
      chatsLoadedOnceRef.current = true;
      setChats(
        (data || []).map((c) => ({
          roomUuid: c._id,
          name: c.senderName || "Chat",
        }))
      );
      setChatsLoading(false);
    };
    socket.on("conversations_list", handler);
    return () => {
      socket.off("conversations_list", handler);
    };
  }, [socket]);

  const updateLocalChatLock = (next: {
    hasPasscode: boolean;
    mode: ChatLockMode;
    lockedChatIds: string[];
  }) => {
    if (!user) return;
    dispatch(setUser({ ...(user as any), chatLock: next }));
  };

  const startFlow = (nextIntent: Intent) => {
    setIntent(nextIntent);
    if (nextIntent === "enable") {
      setMode("all");
      setSelectedChatIds([]);
      setStep("newPasscode");
      return;
    }
    // changePasscode / changeChats / disable all need to prove identity first.
    setStep("verifyCurrent");
  };

  const handleVerifyCurrent = async (passcode: string) => {
    setLoading(true);
    try {
      await verifyChatLock(passcode);
      setConfirmedPasscode(passcode);
      setCurrentPasscode("");
      if (intent === "disable") {
        setLoading(false);
        confirmDisable(passcode);
        return;
      }
      if (intent === "changeChats") {
        setMode(chatLock?.mode === "specific" ? "specific" : "specific");
        fetchChats();
        setStep("chooseChats");
      } else {
        // changePasscode
        setStep("newPasscode");
      }
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        (typeof err === "string" ? err : "Incorrect passcode");
      appAlert("Couldn't verify", msg);
      setCurrentPasscode("");
    } finally {
      setLoading(false);
    }
  };

  const confirmDisable = (passcode: string) => {
    appAlert("Turn off Chat Lock?", "Your chats will no longer require a passcode.", [
      { text: "Cancel", style: "cancel", onPress: reset },
      {
        text: "Turn Off",
        style: "destructive",
        onPress: async () => {
          setLoading(true);
          try {
            await disableChatLock();
            updateLocalChatLock({ hasPasscode: false, mode: "all", lockedChatIds: [] });
            setChatUnlockedThisSession(false);
            reset();
          } catch {
            appAlert("Something went wrong", "Please try again.");
          } finally {
            setLoading(false);
          }
        },
      },
    ]);
  };

  const handleContinueNewPasscode = () => {
    if (newPasscode.length < 4) {
      appAlert("Too short", "Your passcode must be at least 4 digits.");
      return;
    }
    setStep("confirmPasscode");
  };

  const handleConfirmNewPasscode = () => {
    if (confirmNewPasscode !== newPasscode) {
      appAlert("Passcodes don't match", "Please try again.");
      setConfirmNewPasscode("");
      return;
    }
    if (intent === "changePasscode") {
      // Keep the existing mode / locked chats, just rotate the passcode.
      void submitChatLock(
        newPasscode,
        chatLock?.mode || "all",
        chatLock?.lockedChatIds || []
      );
      return;
    }
    setStep("chooseMode");
  };

  const handleChooseMode = (nextMode: ChatLockMode) => {
    setMode(nextMode);
    if (nextMode === "all") {
      void submitChatLock(newPasscode, "all", []);
    } else {
      fetchChats();
      setStep("chooseChats");
    }
  };

  const toggleChatSelected = (roomUuid: string) => {
    setSelectedChatIds((prev) =>
      prev.includes(roomUuid) ? prev.filter((id) => id !== roomUuid) : [...prev, roomUuid]
    );
  };

  const submitChatLock = async (
    passcode: string,
    finalMode: ChatLockMode,
    lockedChatIds: string[]
  ) => {
    setLoading(true);
    try {
      await setChatLock(passcode, finalMode, lockedChatIds);
      updateLocalChatLock({ hasPasscode: true, mode: finalMode, lockedChatIds });
      setChatUnlockedThisSession(true);
      reset();
    } catch (err: any) {
      appAlert(
        "Couldn't save",
        err?.response?.data?.message || "Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitChosenChats = () => {
    if (intent === "changeChats") {
      void submitChatLock(confirmedPasscode, "specific", selectedChatIds);
    } else {
      void submitChatLock(newPasscode, "specific", selectedChatIds);
    }
  };

  const handleBack = () => {
    if (step === "status") {
      router.back();
      return;
    }
    reset();
  };

  // ---------------- RENDER ----------------

  const Header = ({ title }: { title: string }) => (
    <View style={styles.headerRow}>
      <TouchableOpacity onPress={handleBack} style={styles.backBtn}>
        <ChevronLeft size={24} color={tc.text} />
      </TouchableOpacity>
      <AppText type="bold" style={styles.headerTitle}>
        {title}
      </AppText>
      <View style={{ width: 40 }} />
    </View>
  );

  if (step === "status") {
    return (
      <SafeAreaView style={styles.container}>
        <Header title="Chat Lock" />
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.statusCard}>
            <View style={styles.statusIconWrap}>
              {hasPasscode ? (
                <Lock size={28} color={tc.primary} />
              ) : (
                <Unlock size={28} color={tc.textMuted} />
              )}
            </View>
            <AppText type="bold" style={styles.statusTitle}>
              {hasPasscode
                ? chatLock?.mode === "all"
                  ? "All chats are locked"
                  : `${chatLock?.lockedChatIds?.length || 0} chat(s) locked`
                : "Chat Lock is off"}
            </AppText>
            <AppText style={styles.statusSubtitle}>
              {hasPasscode
                ? "A passcode is required to open locked chats."
                : "Protect specific chats, or every chat, with a passcode."}
            </AppText>
          </View>

          {!hasPasscode ? (
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => startFlow("enable")}
            >
              <AppText type="bold" style={styles.primaryBtnText}>
                Set Up Chat Lock
              </AppText>
            </TouchableOpacity>
          ) : (
            <>
              <TouchableOpacity
                style={styles.row}
                onPress={() => startFlow("changeChats")}
              >
                <MessageCircle size={18} color={tc.text} />
                <AppText style={styles.rowText}>
                  {chatLock?.mode === "all" ? "Switch to Specific Chats" : "Choose Locked Chats"}
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.row}
                onPress={() => startFlow("changePasscode")}
              >
                <Lock size={18} color={tc.text} />
                <AppText style={styles.rowText}>Change Passcode</AppText>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.row, { borderColor: tc.danger }]}
                onPress={() => startFlow("disable")}
              >
                <Unlock size={18} color={tc.danger} />
                <AppText style={[styles.rowText, { color: tc.danger }]}>
                  Turn Off Chat Lock
                </AppText>
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (step === "verifyCurrent") {
    return (
      <SafeAreaView style={styles.container}>
        <Header title="Enter Passcode" />
        <View style={styles.padScreen}>
          <AppText style={styles.padHint}>
            Enter your current chat lock passcode to continue.
          </AppText>
          <ChatLockDots length={currentPasscode.length} />
          <ChatLockPad value={currentPasscode} onChange={setCurrentPasscode} />
          {loading ? (
            <ActivityIndicator color={tc.primary} style={{ marginTop: 16 }} />
          ) : (
            currentPasscode.length >= 4 && (
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => handleVerifyCurrent(currentPasscode)}
              >
                <AppText type="bold" style={styles.primaryBtnText}>
                  Continue
                </AppText>
              </TouchableOpacity>
            )
          )}
        </View>
      </SafeAreaView>
    );
  }

  if (step === "newPasscode" || step === "confirmPasscode") {
    const isConfirm = step === "confirmPasscode";
    const value = isConfirm ? confirmNewPasscode : newPasscode;
    return (
      <SafeAreaView style={styles.container}>
        <Header title={isConfirm ? "Confirm Passcode" : "New Passcode"} />
        <View style={styles.padScreen}>
          <AppText style={styles.padHint}>
            {isConfirm
              ? "Re-enter your new passcode to confirm."
              : "Choose a 4–6 digit passcode for your chats."}
          </AppText>
          <ChatLockDots length={value.length} />
          <ChatLockPad
            value={value}
            onChange={isConfirm ? setConfirmNewPasscode : setNewPasscode}
          />
          {value.length >= 4 && (
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={
                isConfirm ? handleConfirmNewPasscode : handleContinueNewPasscode
              }
            >
              <AppText type="bold" style={styles.primaryBtnText}>
                Continue
              </AppText>
            </TouchableOpacity>
          )}
        </View>
      </SafeAreaView>
    );
  }

  if (step === "chooseMode") {
    return (
      <SafeAreaView style={styles.container}>
        <Header title="Lock Which Chats?" />
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <TouchableOpacity style={styles.optionCard} onPress={() => handleChooseMode("all")}>
            <Lock size={22} color={tc.primary} />
            <View style={{ flex: 1 }}>
              <AppText type="bold" style={styles.optionTitle}>
                Lock All Chats
              </AppText>
              <AppText style={styles.optionDesc}>
                Every conversation needs the passcode to open.
              </AppText>
            </View>
          </TouchableOpacity>
          <TouchableOpacity style={styles.optionCard} onPress={() => handleChooseMode("specific")}>
            <UsersIcon size={22} color={tc.primary} />
            <View style={{ flex: 1 }}>
              <AppText type="bold" style={styles.optionTitle}>
                Choose Specific Chats
              </AppText>
              <AppText style={styles.optionDesc}>
                Pick exactly which chats are locked.
              </AppText>
            </View>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (step === "chooseChats") {
    return (
      <SafeAreaView style={styles.container}>
        <Header title="Choose Chats to Lock" />
        {chatsLoading ? (
          <ActivityIndicator color={tc.primary} style={{ marginTop: 40 }} />
        ) : chats.length === 0 ? (
          <AppText style={[styles.statusSubtitle, { marginTop: 24 }]}>No chats yet.</AppText>
        ) : (
          <FlatList
            data={chats}
            keyExtractor={(c) => c.roomUuid}
            contentContainerStyle={styles.scrollContent}
            // Taps only ever toggle local selection state below — this list
            // is never re-fetched or re-rendered from a loading flag again
            // once it's loaded, so selecting chats stays instant.
            renderItem={({ item }) => {
              const selected = selectedChatIds.includes(item.roomUuid);
              return (
                <TouchableOpacity
                  style={styles.chatRow}
                  activeOpacity={0.7}
                  onPress={() => toggleChatSelected(item.roomUuid)}
                >
                  {selected ? (
                    <CheckSquare size={20} color={tc.primary} />
                  ) : (
                    <Square size={20} color={tc.textMuted} />
                  )}
                  <AppText style={styles.rowText} numberOfLines={1}>
                    {item.name}
                  </AppText>
                  {selected && <Lock size={16} color={tc.primary} />}
                </TouchableOpacity>
              );
            }}
          />
        )}
        {loading ? (
          <ActivityIndicator color={tc.primary} style={{ marginBottom: 24 }} />
        ) : (
          <TouchableOpacity
            style={[styles.primaryBtn, { marginHorizontal: 20, marginBottom: 24 }]}
            onPress={handleSubmitChosenChats}
          >
            <AppText type="bold" style={styles.primaryBtnText}>
              Save
            </AppText>
          </TouchableOpacity>
        )}
      </SafeAreaView>
    );
  }

  return null;
}

const useStyles = makeThemedStyles((c) => ({
  container: { flex: 1, backgroundColor: c.background },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  backBtn: { padding: 8, width: 40 },
  headerTitle: { fontSize: 17, color: c.text },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 40 },
  statusCard: {
    backgroundColor: c.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.border,
    padding: 24,
    alignItems: "center",
    marginBottom: 20,
  },
  statusIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: c.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  statusTitle: { fontSize: 16, color: c.text, textAlign: "center", marginBottom: 4 },
  statusSubtitle: { fontSize: 13, color: c.textMuted, textAlign: "center" },
  primaryBtn: {
    backgroundColor: c.primary,
    height: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  primaryBtnText: { color: "#1A1A1A", fontSize: 15 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.card,
    marginBottom: 12,
  },
  rowText: { fontSize: 15, color: c.text, flex: 1 },
  padScreen: { flex: 1, alignItems: "center", paddingTop: 24, paddingHorizontal: 20 },
  padHint: { fontSize: 14, color: c.textMuted, textAlign: "center", marginBottom: 8, maxWidth: 300 },
  optionCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.card,
    marginBottom: 14,
  },
  optionTitle: { fontSize: 15, color: c.text, marginBottom: 2 },
  optionDesc: { fontSize: 12, color: c.textMuted },
  chatRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
}));
