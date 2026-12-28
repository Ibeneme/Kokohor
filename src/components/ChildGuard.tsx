import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Modal, StyleSheet, View } from "react-native";
import { useSelector } from "react-redux";
import { Moon, Hourglass } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import type { RootState } from "@/src/redux/store";
import {
  fetchMyParentalStatus,
  reportScreenTime,
  minutesToLabel,
  type MyParentalStatus,
} from "@/src/services/parental";
import { useViewOnly } from "@/src/services/viewOnlySession";

const TICK_MS = 60_000;

/**
 * Parental-control enforcement on a managed child's phone.
 *
 * - Reports foreground time once a minute, so the parent's daily limit is
 *   counted on the server (shared across the child's devices).
 * - Covers the app with a lock screen during quiet hours or once today's
 *   limit is used up. Messages and calls in quiet hours are also refused by
 *   the server, so this screen isn't the only safeguard.
 *
 * Does nothing for regular accounts, and never runs while a parent is
 * looking at the account in view-only mode (their time shouldn't count).
 */
export default function ChildGuard() {
  const userId = useSelector((s: RootState) => (s.user as any)?.user?._id) as string | undefined;
  const viewOnly = useViewOnly();
  const [status, setStatus] = useState<MyParentalStatus | null>(null);
  const activeSince = useRef<number | null>(null);
  const managed = !!status?.isManagedChild && !viewOnly;

  const refresh = useCallback(async () => {
    if (!userId) return setStatus(null);
    try {
      setStatus(await fetchMyParentalStatus());
    } catch {
      // Offline: keep whatever we knew last.
    }
  }, [userId]);

  /** Sends the time since the last report; the server caps each report at 5 minutes. */
  const flush = useCallback(async () => {
    if (!managed || activeSince.current === null) return;
    const now = Date.now();
    const seconds = Math.round((now - activeSince.current) / 1000);
    activeSince.current = now;
    if (seconds <= 0) return;
    try {
      const next = await reportScreenTime(seconds);
      setStatus((prev) => ({ ...(prev as MyParentalStatus), ...next }));
    } catch {}
  }, [managed]);

  useEffect(() => {
    refresh();
  }, [refresh, viewOnly]);

  useEffect(() => {
    if (!managed) return;
    activeSince.current = AppState.currentState === "active" ? Date.now() : null;
    const timer = setInterval(() => {
      if (AppState.currentState === "active") flush();
      else refresh();
    }, TICK_MS);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        activeSince.current = Date.now();
        refresh();
      } else {
        flush();
        activeSince.current = null;
      }
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [managed, flush, refresh]);

  if (!managed || !status?.locked) return null;
  return <LockScreen status={status} />;
}

function LockScreen({ status }: { status: MyParentalStatus }) {
  const tc = useTheme().colors;
  const quiet = status.locked === "quiet_hours";
  const parent = status.guardianName || "Your parent";
  const Icon = quiet ? Moon : Hourglass;
  const title = quiet ? "It's quiet hours" : "That's enough for today";
  const body = quiet
    ? `${parent} has set quiet hours from ${minutesToLabel(status.quietHours?.startMinute ?? 0)} to ${minutesToLabel(
        status.quietHours?.endMinute ?? 0
      )}. Kokohor will be back at ${minutesToLabel(status.quietHours?.endMinute ?? 0)}.`
    : `You've used your ${status.screenTime?.limitMinutes ?? 0} minutes on Kokohor today. ${parent} set this limit. You can come back tomorrow.`;

  return (
    <Modal visible animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
      <View style={[styles.wrap, { backgroundColor: tc.background }]}>
        <View style={[styles.iconCircle, { backgroundColor: tc.primarySoft }]}>
          <Icon size={34} color={tc.text} />
        </View>
        <AppText type="bold" style={[styles.title, { color: tc.text }]}>
          {title}
        </AppText>
        <AppText type="regular" style={[styles.body, { color: tc.textMuted }]}>
          {body}
        </AppText>
        <AppText type="regular" style={[styles.note, { color: tc.textMuted }]}>
          Need something? Ask {parent === "Your parent" ? "your parent" : parent} to change it in
          Parental controls.
        </AppText>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32 },
  iconCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 22,
  },
  title: { fontSize: 26, textAlign: "center", marginBottom: 10 },
  body: { fontSize: 15, lineHeight: 22, textAlign: "center", marginBottom: 18 },
  note: { fontSize: 13, lineHeight: 19, textAlign: "center" },
});
