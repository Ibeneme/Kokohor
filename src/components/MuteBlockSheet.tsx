import React, { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  TouchableOpacity,
  View,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { BellOff, Bell, Ban, ShieldCheck } from "lucide-react-native";
import { useDispatch, useSelector } from "react-redux";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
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

export interface MuteBlockSheetProps {
  visible: boolean;
  onClose: () => void;
  targetType: ModerationTarget;
  targetId?: string;
  targetName?: string;
}

function untilLabel(iso: string) {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Snooze (1h / 8h / 24h / 1 week) or block a user or a family. */
export function MuteBlockSheet({ visible, onClose, targetType, targetId, targetName }: MuteBlockSheetProps) {
  const { colors } = useTheme();
  const dispatch = useDispatch<AppDispatch>();
  const moderation = useSelector((s: RootState) => s.moderation);
  const [busy, setBusy] = useState<string | null>(null);

  const snooze = activeSnooze(moderation, targetType, targetId);
  const blocked =
    targetType === "user" ? isUserBlocked(moderation, targetId) : isFamilyBlocked(moderation, targetId);
  const noun = targetType === "user" ? "person" : "family";
  const name = targetName || (targetType === "user" ? "this person" : "this family");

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
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 bg-overlay justify-end">
        <Pressable className="flex-1" onPress={onClose} />
        <View className="bg-modal-background rounded-tl-[28px] rounded-tr-[28px] px-5 pt-2.5 pb-8.5">
          <View className="w-10 h-1 rounded-[2px] bg-border self-center mb-4" />
          <AppText type="bold" className="text-[19px] text-text mb-1.5" numberOfLines={1}>
            {name}
          </AppText>

          <AppText type="bold" className="text-[11px] tracking-[1px] text-text-muted mt-4 mb-2">
            SNOOZE NOTIFICATIONS
          </AppText>
          {snooze ? (
            <TouchableOpacity
              className="flex-row items-center gap-3 p-3.5 rounded-[14px] bg-surface border border-border"
              onPress={() => run("unsnooze", { action: "unsnooze", targetType, targetId: targetId! })}
              disabled={!!busy}
            >
              <Bell size={18} color={colors.primary} />
              <View className="flex-1">
                <AppText type="bold" className="text-[15px] text-text">
                  Unsnooze
                </AppText>
                <AppText className="text-[12px] text-text-muted mt-0.5">Snoozed until {untilLabel(snooze.until)}</AppText>
              </View>
              {busy === "unsnooze" && <ActivityIndicator color={colors.primary} />}
            </TouchableOpacity>
          ) : (
            <View className="flex-row flex-wrap gap-2">
              {SNOOZE_OPTIONS.map((o) => (
                <TouchableOpacity
                  key={o.hours}
                  className="flex-row items-center gap-1.5 px-3.5 py-2.5 rounded-[14px] bg-surface border border-border min-w-21 justify-center"
                  disabled={!!busy}
                  onPress={() => run(`s${o.hours}`, { action: "snooze", targetType, targetId: targetId!, hours: o.hours })}
                >
                  {busy === `s${o.hours}` ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <>
                      <BellOff size={14} color={colors.textMuted} />
                      <AppText className="text-[13.5px] text-text">{o.label}</AppText>
                    </>
                  )}
                </TouchableOpacity>
              ))}
            </View>
          )}
          <AppText className="text-[12px] text-text-muted mt-2">
            You'll still see new posts — notifications and call ringing pause until then.
          </AppText>

          <AppText type="bold" className="text-[11px] tracking-[1px] text-text-muted mt-4 mb-2">
            BLOCK
          </AppText>
          <TouchableOpacity className="flex-row items-center gap-3 p-3.5 rounded-[14px] bg-surface border border-border" onPress={confirmBlock} disabled={!!busy}>
            {blocked ? <ShieldCheck size={18} color={colors.success} /> : <Ban size={18} color={colors.danger} />}
            <View className="flex-1">
              <AppText type="bold" className={`text-[15px] ${!blocked ? "text-danger" : "text-text"}`}>
                {blocked ? `Unblock ${noun}` : `Block ${noun}`}
              </AppText>
              <AppText className="text-[12px] text-text-muted mt-0.5">
                {blocked ? "You're not receiving anything from them." : "Hide them and stop all notifications & calls."}
              </AppText>
            </View>
            {busy === "block" && <ActivityIndicator color={colors.primary} />}
          </TouchableOpacity>

          <TouchableOpacity className="mt-4 items-center py-3.5 rounded-[14px] bg-surface-alt" onPress={onClose}>
            <AppText type="bold" className="text-[15px] text-text">
              Close
            </AppText>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>

  );
}
