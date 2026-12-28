import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, TouchableOpacity, ActivityIndicator } from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MessageSquare, X, Square } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import { appAlert } from "@/src/ui/Dialog";
import { useSingleFlight } from "@/src/utils/useSingleFlight";
import {
  TestRun,
  startCommentCampaign,
  getTestRun,
  cancelTestRun,
} from "@/src/services/botsApi";

const COUNTS = [10, 25, 50, 80, 100, 150];
const WINDOWS = [
  { label: "15 min", value: 15 },
  { label: "30 min", value: 30 },
  { label: "1 hour", value: 60 },
  { label: "3 hours", value: 180 },
  { label: "24 hours", value: 1440 },
];
const POLL_MS = 2000;

// Server rule (routes/kokohor/bots.js): comments on ONE post are kept at
// least 5 minutes apart, so a window of W minutes fits floor(W / 5) + 1.
const GAP_MINUTES = 5;
const maxForWindow = (w: number) => Math.floor(w / GAP_MINUTES) + 1;
const minutesFor = (n: number) => Math.max(1, (n - 1) * GAP_MINUTES);
const fmtMinutes = (m: number) => {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} hour${h === 1 ? "" : "s"}`;
};

type StartError = {
  title: string;
  message: string;
  maxUnderFloor?: number;
  minutesNeeded?: number;
};

/**
 * Admin sheet: drop N bot comments onto THIS post over a chosen window.
 *
 * Opened from the post's own menu, so the admin never has to copy an id
 * around. The server spreads the comments evenly across the window — 80
 * over an hour is one roughly every 45 seconds — and progress is polled
 * from the same endpoint the test runner uses.
 */
export function CommentCampaignSheet({
  visible,
  contentId,
  onClose,
}: {
  visible: boolean;
  contentId: string | null;
  onClose: () => void;
}) {
  const styles = useStyles();
  const tc = useTheme().colors;
  const insets = useSafeAreaInsets();

  const [count, setCount] = useState(25);
  const [windowMinutes, setWindowMinutes] = useState(60);
  const [run, setRun] = useState<TestRun | null>(null);
  const [estimate, setEstimate] = useState<string | null>(null);
  const [startError, setStartError] = useState<StartError | null>(null);

  // Any change to the choices clears the last error.
  useEffect(() => setStartError(null), [count, windowMinutes, contentId]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Poll while the campaign is running; stop the moment it finishes.
  useEffect(() => {
    if (!run || run.status !== "running") return;
    let alive = true;
    const tick = async () => {
      try {
        const next = await getTestRun(run._id);
        if (!alive) return;
        setRun(next);
        if (next.status === "running") timer.current = setTimeout(tick, POLL_MS);
      } catch {
        if (alive) timer.current = setTimeout(tick, POLL_MS * 2);
      }
    };
    timer.current = setTimeout(tick, POLL_MS);
    return () => {
      alive = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [run?._id, run?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = useCallback(() => {
    // Closing the sheet does not stop the campaign — it keeps running on
    // the server, and reopening shows its progress again.
    if (timer.current) clearTimeout(timer.current);
    setRun(null);
    onClose();
  }, [onClose]);

  const start = useSingleFlight(async () => {
    if (!contentId) return;
    try {
      const res = await startCommentCampaign({
        contentId,
        total: count,
        windowMinutes,
      });
      setRun(res.run);
      setEstimate(res.estimate || null);
    } catch (err: any) {
      // axiosInstance rejects with { status, message, data } for a server
      // reply and { type: "NETWORK", offline } when nothing came back —
      // not the raw axios error, so there is no `err.response` here.
      const status: number | undefined = err?.status ?? err?.response?.status;
      const data = err?.data ?? err?.response?.data ?? {};
      if (data.maxUnderFloor && data.minutesNeeded) {
        setStartError({
          title: "Too many comments for this time window",
          message:
            `Bot comments on one post are kept at least ${Math.round(
              (data.floorSeconds || 300) / 60
            )} minutes apart, so ${fmtMinutes(windowMinutes)} fits at most ` +
            `${data.maxUnderFloor} comments. Pick one of these to continue:`,
          maxUnderFloor: data.maxUnderFloor,
          minutesNeeded: data.minutesNeeded,
        });
        return;
      }
      // A campaign is already running on this post: show its progress
      // instead of an error.
      if (status === 409 && data.run) {
        setRun(data.run);
        return;
      }
      if (err?.type === "NETWORK" || !status) {
        setStartError({
          title: err?.offline ? "You're offline" : "Can't reach the server",
          message: err?.offline
            ? "Check your internet connection and try again."
            : "The server didn't answer. It may be restarting — try again in a minute.",
        });
        return;
      }
      setStartError({
        title: "Couldn't start the campaign",
        message: data.message || err?.message || `The server refused it (error ${status}).`,
      });
    }
  });

  const stop = useSingleFlight(async () => {
    if (!run) return;
    try {
      const res = await cancelTestRun(run._id);
      setRun(res.run);
    } catch (err: any) {
      appAlert("Couldn't stop", err?.data?.message || err?.message || "Please try again.");
    }
  });

  const running = run?.status === "running";
  const fits = maxForWindow(windowMinutes);
  const overFloor = count > fits;
  const everySeconds = Math.round((windowMinutes * 60) / Math.max(1, count));

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <View style={styles.overlay}>
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={close} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 20 }]}>
          <View style={styles.handle} />

          <View style={styles.headRow}>
            <View style={styles.titleRow}>
              <MessageSquare size={17} color={tc.primary} />
              <AppText type="bold" style={styles.title}>
                Bot comments on this post
              </AppText>
            </View>
            <TouchableOpacity onPress={close} hitSlop={10}>
              <X size={19} color={tc.text} />
            </TouchableOpacity>
          </View>

          {run ? (
            <View style={{ marginTop: 16 }}>
              <AppText type="bold" style={styles.progress}>
                {run.progressLabel}
              </AppText>
              <View style={styles.barTrack}>
                <View
                  style={[
                    styles.barFill,
                    {
                      width: `${Math.min(100, run.percent)}%`,
                      backgroundColor: tc.primary,
                    },
                  ]}
                />
              </View>
              <AppText style={styles.meta}>
                {run.succeeded} added · {run.skipped} skipped · {run.failed} failed
                {run.status !== "running" ? ` · ${run.status}` : ""}
              </AppText>
              {!!run.currentActivity && running && (
                <AppText style={styles.current} numberOfLines={1}>
                  {run.currentActivity}
                </AppText>
              )}
              {!!estimate && running && (
                <AppText style={styles.current}>
                  Expect {estimate} — comments stay at least {GAP_MINUTES} minutes apart.
                </AppText>
              )}

              {running ? (
                <>
                  <TouchableOpacity
                    style={[styles.secondary, { borderColor: tc.danger }]}
                    onPress={stop.run}
                    disabled={stop.busy || run.cancelRequested}
                  >
                    <Square size={14} color={tc.danger} />
                    <AppText type="bold" style={[styles.secondaryText, { color: tc.danger }]}>
                      {run.cancelRequested ? "Stopping…" : "Stop campaign"}
                    </AppText>
                  </TouchableOpacity>
                  <AppText style={styles.note}>
                    You can close this — it keeps running on the server.
                  </AppText>
                </>
              ) : (
                <TouchableOpacity style={styles.secondary} onPress={close}>
                  <AppText type="bold" style={styles.secondaryText}>
                    Done
                  </AppText>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <>
              <AppText style={styles.sub}>
                Comments are added gradually across the window, not all at
                once. Topic matching and duplicate checks stay active.
              </AppText>

              <AppText type="bold" style={styles.label}>
                How many
              </AppText>
              <View style={styles.chipRow}>
                {COUNTS.map((n) => {
                  const active = count === n;
                  return (
                    <TouchableOpacity
                      key={n}
                      onPress={() => setCount(n)}
                      style={[
                        styles.chip,
                        active && { backgroundColor: tc.primary, borderColor: tc.primary },
                      ]}
                    >
                      <AppText
                        type={active ? "bold" : "regular"}
                        style={[styles.chipText, active && { color: "#1A1A1A" }]}
                      >
                        {n}
                      </AppText>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <AppText type="bold" style={styles.label}>
                Over how long
                {WINDOWS.some((w) => w.value === windowMinutes)
                  ? ""
                  : ` · ${fmtMinutes(windowMinutes)}`}
              </AppText>
              <View style={styles.chipRow}>
                {WINDOWS.map((w) => {
                  const active = windowMinutes === w.value;
                  return (
                    <TouchableOpacity
                      key={w.value}
                      onPress={() => setWindowMinutes(w.value)}
                      style={[
                        styles.chip,
                        active && { backgroundColor: tc.primary, borderColor: tc.primary },
                      ]}
                    >
                      <AppText
                        type={active ? "bold" : "regular"}
                        style={[styles.chipText, active && { color: "#1A1A1A" }]}
                      >
                        {w.label}
                      </AppText>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {overFloor && !startError ? (
                <View style={[styles.errorBox, { borderColor: tc.warning ?? "#F59E0B" }]}>
                  <AppText type="bold" style={styles.errorTitle}>
                    {count} comments won't fit in {fmtMinutes(windowMinutes)}
                  </AppText>
                  <AppText style={styles.errorText}>
                    Comments on one post are kept at least {GAP_MINUTES} minutes
                    apart, so this window fits at most {fits}.
                  </AppText>
                  <View style={styles.fixRow}>
                    <TouchableOpacity style={styles.fixBtn} onPress={() => setCount(fits)}>
                      <AppText type="bold" style={styles.fixText}>Use {fits} comments</AppText>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.fixBtn}
                      onPress={() => setWindowMinutes(minutesFor(count))}
                    >
                      <AppText type="bold" style={styles.fixText}>
                        Stretch to {fmtMinutes(minutesFor(count))}
                      </AppText>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <AppText style={styles.rate}>
                  {`About one comment every ${Math.max(
                    GAP_MINUTES,
                    Math.round(everySeconds / 60)
                  )} minutes.`}
                </AppText>
              )}

              {startError && (
                <View style={[styles.errorBox, { borderColor: tc.danger }]}>
                  <AppText type="bold" style={[styles.errorTitle, { color: tc.danger }]}>
                    {startError.title}
                  </AppText>
                  <AppText style={styles.errorText}>{startError.message}</AppText>
                  {!!startError.maxUnderFloor && !!startError.minutesNeeded && (
                    <View style={styles.fixRow}>
                      <TouchableOpacity
                        style={styles.fixBtn}
                        onPress={() => setCount(startError.maxUnderFloor!)}
                      >
                        <AppText type="bold" style={styles.fixText}>
                          Use {startError.maxUnderFloor} comments
                        </AppText>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.fixBtn}
                        onPress={() => setWindowMinutes(startError.minutesNeeded!)}
                      >
                        <AppText type="bold" style={styles.fixText}>
                          Stretch to {fmtMinutes(startError.minutesNeeded)}
                        </AppText>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              )}

              <TouchableOpacity
                style={[styles.primary, start.busy && { opacity: 0.6 }]}
                onPress={start.run}
                disabled={start.busy || !contentId}
              >
                {start.busy ? (
                  <ActivityIndicator size="small" color="#1A1A1A" />
                ) : (
                  <AppText type="bold" style={styles.primaryText}>
                    Start campaign
                  </AppText>
                )}
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeThemedStyles((c) => ({
  overlay: { flex: 1, backgroundColor: c.overlay, justifyContent: "flex-end" },
  sheet: {
    backgroundColor: c.modalBackground,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.border,
    alignSelf: "center",
    marginBottom: 14,
  },
  headRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  title: { fontSize: 16.5, color: c.text },
  sub: { fontSize: 12.8, color: c.textMuted, marginTop: 8, lineHeight: 18 },
  label: { fontSize: 13.5, color: c.text, marginTop: 18 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: c.border,
  },
  chipText: { fontSize: 13, color: c.text },
  rate: { fontSize: 12.5, color: c.textSecondary, marginTop: 14 },
  errorBox: {
    marginTop: 14,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  errorTitle: { fontSize: 13.5, color: c.text },
  errorText: { fontSize: 12.5, color: c.textSecondary, lineHeight: 18 },
  fixRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  fixBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: c.primary,
  },
  fixText: { fontSize: 12.5, color: "#1A1A1A" },
  primary: {
    backgroundColor: c.primary,
    height: 50,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 18,
  },
  primaryText: { color: "#1A1A1A", fontSize: 15 },
  progress: { fontSize: 20, color: c.text },
  barTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: c.border,
    marginTop: 10,
    overflow: "hidden",
  },
  barFill: { height: 7, borderRadius: 4 },
  meta: { fontSize: 12.5, color: c.textMuted, marginTop: 10 },
  current: { fontSize: 12, color: c.textSecondary, marginTop: 6 },
  secondary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    height: 46,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: c.border,
    marginTop: 18,
  },
  secondaryText: { fontSize: 14, color: c.text },
  note: { fontSize: 11.5, color: c.textMuted, textAlign: "center", marginTop: 10 },
}));
