import React, { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  TouchableOpacity,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { Modal } from "@/src/ui/AppModal";
import { BellOff, Bell, Ban, ShieldCheck, Lock, Unlock } from "lucide-react-native";
import { useDispatch, useSelector } from "react-redux";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import { AppDispatch, RootState } from "@/src/redux/store";
import {
  SNOOZE_OPTIONS,
  activeSnooze,
  isFamilyBlocked,
  isUserBlocked,
  updateModeration,
  ModerationTarget,
} from "@/src/redux/slices/moderationSlice";
import { fetchUnreadCounts } from "@/src/redux/slices/feedSlice";
import { appAlert } from "@/src/ui/Dialog";
import { setUser } from "@/src/redux/slices/userSlice";
import { setChatLock, verifyChatLock } from "@/src/services/chatLockApi";
import { ChatLockPad, ChatLockDots } from "@/src/components/chat/ChatLockPad";

export interface MuteBlockSheetProps {
  visible: boolean;
  onClose: () => void;
  targetType: ModerationTarget;
  targetId?: string;
  targetName?: string;
  /** Pass the chat's roomUuid to show a "Lock this chat" / "Unlock this chat" row. */
  roomUuid?: string;
}

function untilLabel(iso: string) {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Snooze (1h / 8h / 24h / 1 week) or block a user or a family. */
export function MuteBlockSheet({ visible, onClose, targetType, targetId, targetName, roomUuid }: MuteBlockSheetProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const moderation = useSelector((s: RootState) => s.moderation);
  const { user } = useSelector((s: RootState) => s.user);
  const [busy, setBusy] = useState<string | null>(null);

  const snooze = activeSnooze(moderation, targetType, targetId);
  const blocked =
    targetType === "user" ? isUserBlocked(moderation, targetId) : isFamilyBlocked(moderation, targetId);
  const noun = targetType === "user" ? "person" : "family";
  const name = targetName || (targetType === "user" ? "this person" : "this family");

  const chatLock = (user as any)?.chatLock as
    | { hasPasscode: boolean; mode: "all" | "specific"; lockedChatIds: string[] }
    | undefined;
  const chatIsLockedHere =
    !!chatLock?.hasPasscode &&
    (chatLock.mode === "all" || (roomUuid ? chatLock.lockedChatIds?.includes(roomUuid) : false));

  // Toggling a per-chat lock needs the current passcode first.
  const [lockPromptVisible, setLockPromptVisible] = useState(false);
  const [lockPasscode, setLockPasscode] = useState("");
  const [lockBusy, setLockBusy] = useState(false);

  const submitChatLockToggle = async () => {
    if (!roomUuid || lockPasscode.length < 4) return;
    setLockBusy(true);
    try {
      await verifyChatLock(lockPasscode);
      const current = chatLock?.lockedChatIds || [];
      const nextIds = chatIsLockedHere
        ? current.filter((id) => id !== roomUuid)
        : [...current, roomUuid];
      await setChatLock(lockPasscode, "specific", nextIds);
      dispatch(
        setUser({
          ...(user as any),
          chatLock: { hasPasscode: true, mode: "specific", lockedChatIds: nextIds },
        })
      );
      setLockPromptVisible(false);
      setLockPasscode("");
      onClose();
    } catch (err: any) {
      appAlert(
        "Couldn't verify",
        err?.response?.data?.message || "Incorrect passcode."
      );
      setLockPasscode("");
    } finally {
      setLockBusy(false);
    }
  };

  const run = async (key: string, args: Parameters<typeof updateModeration>[0]) => {
    if (!targetId) return;
    setBusy(key);
    try {
      await dispatch(updateModeration(args)).unwrap();
      dispatch(fetchUnreadCounts());
      onClose();
    } catch (e: any) {
      appAlert("Couldn't update", typeof e === "string" ? e : "Please try again.");
    } finally {
      setBusy(null);
    }
  };

  const confirmBlock = () => {
    if (!targetId) return;
    if (blocked) {
      run("block", { action: "unblock", targetType, targetId });
      return;
    }
    const detail =
      targetType === "user"
        ? `${name} won't be able to message or call you, their posts will be hidden, and you won't get notifications from them.`
        : `${name} will be hidden from your feed and you won't get notifications or calls from it. You stay a member and can unblock any time.`;
    appAlert(`Block ${name}?`, detail, [
      { text: "Cancel", style: "cancel" },
      { text: "Block", style: "destructive", onPress: () => run("block", { action: "block", targetType, targetId }) },
    ]);
  };

  return (
    <>
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <AppText type="bold" style={styles.title} numberOfLines={1}>
            {name}
          </AppText>

          <AppText type="bold" style={styles.section}>
            SNOOZE NOTIFICATIONS
          </AppText>
          {snooze ? (
            <TouchableOpacity
              style={styles.row}
              onPress={() => run("unsnooze", { action: "unsnooze", targetType, targetId: targetId! })}
              disabled={!!busy}
            >
              <Bell size={18} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <AppText type="bold" style={styles.rowText}>
                  Unsnooze
                </AppText>
                <AppText style={styles.rowHint}>Snoozed until {untilLabel(snooze.until)}</AppText>
              </View>
              {busy === "unsnooze" && <ActivityIndicator color={colors.primary} />}
            </TouchableOpacity>
          ) : (
            <View style={styles.chips}>
              {SNOOZE_OPTIONS.map((o) => (
                <TouchableOpacity
                  key={o.hours}
                  style={styles.chip}
                  disabled={!!busy}
                  onPress={() => run(`s${o.hours}`, { action: "snooze", targetType, targetId: targetId!, hours: o.hours })}
                >
                  {busy === `s${o.hours}` ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <>
                      <BellOff size={14} color={colors.textMuted} />
                      <AppText style={styles.chipText}>{o.label}</AppText>
                    </>
                  )}
                </TouchableOpacity>
              ))}
            </View>
          )}
          <AppText style={styles.note}>
            You'll still see new posts — notifications and call ringing pause until then.
          </AppText>

          <AppText type="bold" style={styles.section}>
            BLOCK
          </AppText>
          <TouchableOpacity style={styles.row} onPress={confirmBlock} disabled={!!busy}>
            {blocked ? <ShieldCheck size={18} color={colors.success} /> : <Ban size={18} color={colors.danger} />}
            <View style={{ flex: 1 }}>
              <AppText type="bold" style={[styles.rowText, !blocked && { color: colors.danger }]}>
                {blocked ? `Unblock ${noun}` : `Block ${noun}`}
              </AppText>
              <AppText style={styles.rowHint}>
                {blocked ? "You're not receiving anything from them." : "Hide them and stop all notifications & calls."}
              </AppText>
            </View>
            {busy === "block" && <ActivityIndicator color={colors.primary} />}
          </TouchableOpacity>

          {roomUuid && (
            <>
              <AppText type="bold" style={styles.section}>
                CHAT LOCK
              </AppText>
              {chatLock?.hasPasscode && chatLock.mode === "all" ? (
                <View style={styles.row}>
                  <Lock size={18} color={colors.textMuted} />
                  <AppText style={styles.rowHint}>
                    All chats are locked — manage this in Chat Lock settings.
                  </AppText>
                </View>
              ) : chatLock?.hasPasscode ? (
                <TouchableOpacity
                  style={styles.row}
                  onPress={() => setLockPromptVisible(true)}
                  disabled={!!busy}
                >
                  {chatIsLockedHere ? (
                    <Unlock size={18} color={colors.primary} />
                  ) : (
                    <Lock size={18} color={colors.primary} />
                  )}
                  <View style={{ flex: 1 }}>
                    <AppText type="bold" style={styles.rowText}>
                      {chatIsLockedHere ? "Unlock this chat" : "Lock this chat"}
                    </AppText>
                    <AppText style={styles.rowHint}>Requires your chat lock passcode.</AppText>
                  </View>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={styles.row}
                  onPress={() => {
                    onClose();
                    router.push("/(routers)/profile/chat-lock" as any);
                  }}
                >
                  <Lock size={18} color={colors.primary} />
                  <AppText type="bold" style={styles.rowText}>
                    Set Up Chat Lock
                  </AppText>
                </TouchableOpacity>
              )}
            </>
          )}

          <TouchableOpacity style={styles.cancel} onPress={onClose}>
            <AppText type="bold" style={styles.cancelText}>
              Close
            </AppText>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>

      <Modal
        visible={lockPromptVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setLockPromptVisible(false)}
      >
        <View style={styles.overlay}>
          <Pressable style={{ flex: 1 }} onPress={() => setLockPromptVisible(false)} />
          <View style={styles.sheet}>
            <View style={styles.handle} />
            <AppText type="bold" style={[styles.title, { textAlign: "center" }]}>
              Enter Passcode
            </AppText>
            <ChatLockDots length={lockPasscode.length} />
            <ChatLockPad value={lockPasscode} onChange={setLockPasscode} />
            {lockBusy ? (
              <ActivityIndicator color={colors.primary} style={{ marginTop: 16 }} />
            ) : (
              lockPasscode.length >= 4 && (
                <TouchableOpacity style={styles.cancel} onPress={submitChatLockToggle}>
                  <AppText type="bold" style={[styles.cancelText, { color: colors.primary }]}>
                    Confirm
                  </AppText>
                </TouchableOpacity>
              )
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}

const useStyles = makeThemedStyles((c) => ({
  overlay: { flex: 1, backgroundColor: c.overlay, justifyContent: "flex-end" },
  sheet: {
    backgroundColor: c.modalBackground,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 34,
  },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: c.border, alignSelf: "center", marginBottom: 16 },
  title: { fontSize: 19, color: c.text, marginBottom: 6 },
  section: { fontSize: 11, letterSpacing: 1, color: c.textMuted, marginTop: 16, marginBottom: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    minWidth: 84,
    justifyContent: "center",
  },
  chipText: { fontSize: 13.5, color: c.text },
  note: { fontSize: 12, color: c.textMuted, marginTop: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
  },
  rowText: { fontSize: 15, color: c.text },
  rowHint: { fontSize: 12, color: c.textMuted, marginTop: 2 },
  cancel: { marginTop: 16, alignItems: "center", paddingVertical: 14, borderRadius: 14, backgroundColor: c.surfaceAlt },
  cancelText: { fontSize: 15, color: c.text },
}));
