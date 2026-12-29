import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, TouchableOpacity, ActivityIndicator } from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MessageSquare, X, Square } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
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
      <View className="flex-1 bg-overlay justify-end">
        <TouchableOpacity className="flex-1" activeOpacity={1} onPress={close} />
        <View className="bg-modal-background rounded-tl-[24px] rounded-tr-[24px] px-5 pt-2.5" style={{ paddingBottom: insets.bottom + 20 }}>
          <View className="w-10.5 h-1 rounded-[2px] bg-border self-center mb-3.5" />

          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-2 flex-1">
              <MessageSquare size={17} color={tc.primary} />
              <AppText type="bold" className="text-[16.5px] text-text">
                Bot comments on this post
              </AppText>
            </View>
            <TouchableOpacity onPress={close} hitSlop={10}>
              <X size={19} color={tc.text} />
            </TouchableOpacity>
          </View>

          {run ? (
            <View className="mt-4">
              <AppText type="bold" className="text-[20px] text-text">
                {run.progressLabel}
              </AppText>
              <View className="h-[7px] rounded-[4px] bg-border mt-2.5 overflow-hidden">
                <View
                  className="h-[7px] rounded-[4px]"
                  style={{
                      width: `${Math.min(100, run.percent)}%`,
                      backgroundColor: tc.primary,
                    }}
                />
              </View>
              <AppText className="text-[12.5px] text-text-muted mt-2.5">
                {run.succeeded} added · {run.skipped} skipped · {run.failed} failed
                {run.status !== "running" ? ` · ${run.status}` : ""}
              </AppText>
              {!!run.currentActivity && running && (
                <AppText className="text-[12px] text-text-secondary mt-1.5" numberOfLines={1}>
                  {run.currentActivity}
                </AppText>
              )}
              {!!estimate && running && (
                <AppText className="text-[12px] text-text-secondary mt-1.5">
                  Expect {estimate} — comments stay at least {GAP_MINUTES} minutes apart.
                </AppText>
              )}

              {running ? (
                <>
                  <TouchableOpacity
                    className="flex-row items-center justify-center gap-[7px] h-11.5 rounded-[13px] border border-border mt-4.5"
                    style={{ borderColor: tc.danger }}
                    onPress={stop.run}
                    disabled={stop.busy || run.cancelRequested}
                  >
                    <Square size={14} color={tc.danger} />
                    <AppText type="bold" className="text-[14px] text-text" style={{ color: tc.danger }}>
                      {run.cancelRequested ? "Stopping…" : "Stop campaign"}
                    </AppText>
                  </TouchableOpacity>
                  <AppText className="text-[11.5px] text-text-muted text-center mt-2.5">
                    You can close this — it keeps running on the server.
                  </AppText>
                </>
              ) : (
                <TouchableOpacity className="flex-row items-center justify-center gap-[7px] h-11.5 rounded-[13px] border border-border mt-4.5" onPress={close}>
                  <AppText type="bold" className="text-[14px] text-text">
                    Done
                  </AppText>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <>
              <AppText className="text-[12.8px] text-text-muted mt-2 leading-[18px]">
                Comments are added gradually across the window, not all at
                once. Topic matching and duplicate checks stay active.
              </AppText>

              <AppText type="bold" className="text-[13.5px] text-text mt-4.5">
                How many
              </AppText>
              <View className="flex-row flex-wrap gap-2 mt-2.5">
                {COUNTS.map((n) => {
                  const active = count === n;
                  return (
                    <TouchableOpacity
                      key={n}
                      onPress={() => setCount(n)}
                      className="px-[13px] py-2 rounded-[11px] border border-border"
                      style={[active && { backgroundColor: tc.primary, borderColor: tc.primary }]}
                    >
                      <AppText
                        type={active ? "bold" : "regular"}
                        className={`text-[13px] ${active ? "text-[#1A1A1A]" : "text-text"}`}
                      >
                        {n}
                      </AppText>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <AppText type="bold" className="text-[13.5px] text-text mt-4.5">
                Over how long
                {WINDOWS.some((w) => w.value === windowMinutes)
                  ? ""
                  : ` · ${fmtMinutes(windowMinutes)}`}
              </AppText>
              <View className="flex-row flex-wrap gap-2 mt-2.5">
                {WINDOWS.map((w) => {
                  const active = windowMinutes === w.value;
                  return (
                    <TouchableOpacity
                      key={w.value}
                      onPress={() => setWindowMinutes(w.value)}
                      className="px-[13px] py-2 rounded-[11px] border border-border"
                      style={[active && { backgroundColor: tc.primary, borderColor: tc.primary }]}
                    >
                      <AppText
                        type={active ? "bold" : "regular"}
                        className={`text-[13px] ${active ? "text-[#1A1A1A]" : "text-text"}`}
                      >
                        {w.label}
                      </AppText>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {overFloor && !startError ? (
                <View className="mt-3.5 border rounded-[12px] p-3 gap-1.5" style={{ borderColor: tc.warning ?? "#F59E0B" }}>
                  <AppText type="bold" className="text-[13.5px] text-text">
                    {count} comments won't fit in {fmtMinutes(windowMinutes)}
                  </AppText>
                  <AppText className="text-[12.5px] text-text-secondary leading-[18px]">
                    Comments on one post are kept at least {GAP_MINUTES} minutes
                    apart, so this window fits at most {fits}.
                  </AppText>
                  <View className="flex-row flex-wrap gap-2 mt-1">
                    <TouchableOpacity className="px-3 py-2 rounded-[999px] bg-primary" onPress={() => setCount(fits)}>
                      <AppText type="bold" className="text-[12.5px] text-[#1A1A1A]">Use {fits} comments</AppText>
                    </TouchableOpacity>
                    <TouchableOpacity
                      className="px-3 py-2 rounded-[999px] bg-primary"
                      onPress={() => setWindowMinutes(minutesFor(count))}
                    >
                      <AppText type="bold" className="text-[12.5px] text-[#1A1A1A]">
                        Stretch to {fmtMinutes(minutesFor(count))}
                      </AppText>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <AppText className="text-[12.5px] text-text-secondary mt-3.5">
                  {`About one comment every ${Math.max(
                    GAP_MINUTES,
                    Math.round(everySeconds / 60)
                  )} minutes.`}
                </AppText>
              )}

              {startError && (
                <View className="mt-3.5 border rounded-[12px] p-3 gap-1.5" style={{ borderColor: tc.danger }}>
                  <AppText type="bold" className="text-[13.5px] text-text" style={{ color: tc.danger }}>
                    {startError.title}
                  </AppText>
                  <AppText className="text-[12.5px] text-text-secondary leading-[18px]">{startError.message}</AppText>
                  {!!startError.maxUnderFloor && !!startError.minutesNeeded && (
                    <View className="flex-row flex-wrap gap-2 mt-1">
                      <TouchableOpacity
                        className="px-3 py-2 rounded-[999px] bg-primary"
                        onPress={() => setCount(startError.maxUnderFloor!)}
                      >
                        <AppText type="bold" className="text-[12.5px] text-[#1A1A1A]">
                          Use {startError.maxUnderFloor} comments
                        </AppText>
                      </TouchableOpacity>
                      <TouchableOpacity
                        className="px-3 py-2 rounded-[999px] bg-primary"
                        onPress={() => setWindowMinutes(startError.minutesNeeded!)}
                      >
                        <AppText type="bold" className="text-[12.5px] text-[#1A1A1A]">
                          Stretch to {fmtMinutes(startError.minutesNeeded)}
                        </AppText>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              )}

              <TouchableOpacity
                className={`bg-primary h-12.5 rounded-[14px] items-center justify-center mt-4.5 ${start.busy ? "opacity-60" : ""}`}
                onPress={start.run}
                disabled={start.busy || !contentId}
              >
                {start.busy ? (
                  <ActivityIndicator size="small" color="#1A1A1A" />
                ) : (
                  <AppText type="bold" className="text-[#1A1A1A] text-[15px]">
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
