import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronLeft, Play, Square, Check, Ban, Zap } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import { appAlert } from "@/src/ui/Dialog";
import { useSingleFlight, useTapGuard } from "@/src/utils/useSingleFlight";
import {
  BotActionType,
  ACTION_TYPE_LABELS,
  TestRun,
  startTestRun,
  getTestRun,
  getActiveTestRun,
  cancelTestRun,
  fetchBotSettings,
} from "@/src/services/botsApi";

const BATCH_SIZES = [25, 50, 100, 200, 500, 1000];
const TYPES: BotActionType[] = [
  "comment",
  "react",
  "vote",
  "reshare",
  "post",
  "poll",
  "news",
  "familyShare",
];

const POLL_MS = 1000;

/**
 * Admin test runner.
 *
 * Starts a batch of bot activity that the server performs one item at a
 * time, and polls for progress while it runs. Reopening the screen
 * reattaches to a run already under way rather than losing track of it.
 *
 * Access is decided by the server (`canManage`), and every endpoint
 * re-checks the same two-account list — this screen being reachable grants
 * nothing on its own.
 */
export default function BotTestRunScreen() {
  const tc = useTheme().colors;
  const router = useRouter();

  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [size, setSize] = useState<number>(100);
  const [selected, setSelected] = useState<BotActionType[]>([]); // empty = All
  const [run, setRun] = useState<TestRun | null>(null);
  const [estimate, setEstimate] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Permission + reattach to any run already in progress.
  useEffect(() => {
    let alive = true;
    (async () => {
      // Asks the settings endpoint directly rather than going through a
      // wrapper: fewer exports to depend on, and `canManage` is the same
      // server-side answer every bot endpoint re-checks anyway.
      let ok = false;
      try {
        ok = (await fetchBotSettings()).canManage;
      } catch {
        ok = false;
      }
      if (!alive) return;
      setAllowed(ok);
      if (ok) {
        try {
          setRun(await getActiveTestRun());
        } catch {
          /* no active run */
        }
      }
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Poll while running. Stops as soon as the run reaches a terminal state,
  // so a finished run doesn't keep hitting the server.
  useEffect(() => {
    if (!run || run.status !== "running") return;
    let alive = true;
    const tick = async () => {
      try {
        const next = await getTestRun(run._id);
        if (!alive) return;
        setRun(next);
        if (next.status === "running") {
          timer.current = setTimeout(tick, POLL_MS);
        }
      } catch {
        if (alive) timer.current = setTimeout(tick, POLL_MS * 3);
      }
    };
    timer.current = setTimeout(tick, POLL_MS);
    return () => {
      alive = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [run?._id, run?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleType = (t: BotActionType) =>
    setSelected((prev) =>
      prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]
    );

  const start = useSingleFlight(async () => {
    try {
      const res = await startTestRun({
        total: size,
        types: selected.length ? selected : "all",
      });
      setRun(res.run);
      setEstimate(res.estimate || null);
    } catch (err: any) {
      appAlert(
        "Couldn't start",
        err?.response?.data?.message || "Please try again."
      );
    }
  });

  const stop = useSingleFlight(async () => {
    if (!run) return;
    try {
      const res = await cancelTestRun(run._id);
      setRun(res.run);
    } catch (err: any) {
      appAlert("Couldn't stop", err?.response?.data?.message || "Please try again.");
    }
  });

  const goBack = useTapGuard(() => router.back());

  const header = (
    <View className="flex-row items-center justify-between px-3.5 py-3 border-b-[0.5px] border-b-border">
      <TouchableOpacity onPress={goBack} className="p-0.5" hitSlop={10}>
        <ChevronLeft size={24} color={tc.text} />
      </TouchableOpacity>
      <AppText type="bold" className="text-[18px] text-text">
        Test Runner
      </AppText>
      <View className="w-6" />
    </View>
  );

  if (loading) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        {header}
        <View className="flex-1 items-center justify-center gap-3 p-8">
          <ActivityIndicator color={tc.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (!allowed) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        {header}
        <View className="flex-1 items-center justify-center gap-3 p-8">
          <Ban size={30} color={tc.textMuted} />
          <AppText className="text-[14px] text-text-muted text-center">
            This section isn't available on your account.
          </AppText>
        </View>
      </SafeAreaView>
    );
  }

  const running = run?.status === "running";

  return (
    <SafeAreaView className="flex-1 bg-background">
      {header}
      <ScrollView contentContainerClassName="p-4 pb-12">
        {/* Live progress */}
        {run && (
          <View className="bg-surface rounded-[16px] p-4 mb-3.5">
            <View className="flex-row items-center justify-between">
              <AppText type="bold" className="text-[20px] text-text">
                {run.progressLabel}
              </AppText>
              <AppText className="text-[12px] capitalize" style={statusColor(run.status, tc)}>
                {run.status}
              </AppText>
            </View>

            <View className="h-[7px] rounded-[4px] bg-border mt-3 overflow-hidden">
              <View
                className="h-[7px] rounded-[4px]"
                style={{ width: `${Math.min(100, run.percent)}%`, backgroundColor: tc.primary }}
              />
            </View>

            <View className="flex-row gap-5.5 mt-3.5">
              <Counter label="Done" value={run.succeeded} />
              <Counter label="Skipped" value={run.skipped} />
              <Counter label="Errors" value={run.failed} />
            </View>

            {!!run.currentActivity && running && (
              <AppText className="text-[12.5px] text-text-secondary mt-3" numberOfLines={1}>
                {run.currentActivity}
              </AppText>
            )}
            {!!estimate && running && (
              <AppText className="text-[12.5px] text-text-secondary mt-3">
                Paced run — expect this to take {estimate}.
              </AppText>
            )}
            {!!run.error && (
              <AppText className="text-[12.5px] text-text-secondary mt-3" style={{ color: tc.danger }}>
                {run.error}
              </AppText>
            )}

            {running ? (
              <TouchableOpacity
                className="flex-row items-center justify-center gap-[7px] h-11.5 rounded-[13px] border border-border mt-4"
                style={{ borderColor: tc.danger }}
                onPress={stop.run}
                disabled={stop.busy || run.cancelRequested}
              >
                <Square size={15} color={tc.danger} />
                <AppText type="bold" className="text-[14px] text-text" style={{ color: tc.danger }}>
                  {run.cancelRequested ? "Stopping…" : "Stop run"}
                </AppText>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity className="flex-row items-center justify-center gap-[7px] h-11.5 rounded-[13px] border border-border mt-4" onPress={() => setRun(null)}>
                <Check size={15} color={tc.text} />
                <AppText type="bold" className="text-[14px] text-text">
                  Done
                </AppText>
              </TouchableOpacity>
            )}

            {/* Most recent items, newest first. */}
            {run.log.length > 0 && (
              <View className="mt-3.5 border-t-[0.5px] border-t-border pt-2.5">
                {[...run.log].reverse().slice(0, 8).map((l, i) => (
                  <View key={`${l.index}-${i}`} className="flex-row gap-[9px] py-[3px]">
                    <AppText className="text-[11.5px] text-text-muted w-8.5">{l.index}</AppText>
                    <AppText
                      className="text-[11.5px] text-text-secondary flex-1"
                      style={[l.outcome === "error" && { color: tc.danger }, l.outcome === "skip" && { color: tc.textMuted }]}
                      numberOfLines={1}
                    >
                      {l.action} · {l.detail}
                    </AppText>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        {/* Setup — hidden while a run is in flight. */}
        {!running && (
          <>
            <View className="bg-surface rounded-[16px] p-4 mb-3.5">
              <AppText type="bold" className="text-[15.5px] text-text">
                How many
              </AppText>
              <AppText className="text-[12.8px] text-text-muted mt-[3px] leading-[18px]">
                Items run one at a time and obey the global pacing floors:
                comments 1–5 min apart, reactions 2 s – 2 min, votes
                1–5 min. A large run therefore takes hours, by design.
              </AppText>
              <View className="flex-row flex-wrap gap-2 mt-3.5">
                {BATCH_SIZES.map((n) => {
                  const active = size === n;
                  return (
                    <TouchableOpacity
                      key={n}
                      onPress={() => setSize(n)}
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
            </View>

            <View className="bg-surface rounded-[16px] p-4 mb-3.5">
              <AppText type="bold" className="text-[15.5px] text-text">
                What to run
              </AppText>
              <AppText className="text-[12.8px] text-text-muted mt-[3px] leading-[18px]">
                Nothing selected runs a mix of everything.
              </AppText>
              <View className="flex-row flex-wrap gap-2 mt-3.5">
                <TouchableOpacity
                  onPress={() => setSelected([])}
                  className="px-[13px] py-2 rounded-[11px] border border-border"
                  style={[selected.length === 0 && {
                      backgroundColor: tc.primary,
                      borderColor: tc.primary,
                    }]}
                >
                  <AppText
                    type={selected.length === 0 ? "bold" : "regular"}
                    className={`text-[13px] ${selected.length === 0 ? "text-[#1A1A1A]" : "text-text"}`}
                  >
                    All
                  </AppText>
                </TouchableOpacity>
                {TYPES.map((t) => {
                  const active = selected.includes(t);
                  return (
                    <TouchableOpacity
                      key={t}
                      onPress={() => toggleType(t)}
                      className="px-[13px] py-2 rounded-[11px] border border-border"
                      style={[active && { backgroundColor: tc.primary, borderColor: tc.primary }]}
                    >
                      <AppText
                        type={active ? "bold" : "regular"}
                        className={`text-[13px] ${active ? "text-[#1A1A1A]" : "text-text"}`}
                      >
                        {ACTION_TYPE_LABELS[t]}
                      </AppText>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <TouchableOpacity
              className={`flex-row items-center justify-center gap-2 bg-primary h-13 rounded-[14px] ${start.busy ? "opacity-60" : ""}`}
              onPress={start.run}
              disabled={start.busy}
            >
              {start.busy ? (
                <ActivityIndicator size="small" color="#1A1A1A" />
              ) : (
                <>
                  <Play size={16} color="#1A1A1A" />
                  <AppText type="bold" className="text-[#1A1A1A] text-[15px]">
                    Run {size} {selected.length ? "selected" : "mixed"} activities
                  </AppText>
                </>
              )}
            </TouchableOpacity>

            <View className="flex-row gap-2 mt-4 px-1">
              <Zap size={13} color={tc.textMuted} />
              <AppText className="text-[12px] text-text-muted leading-[17px] flex-1">
                Topic matching, duplicate guards, per-item limits and the 5%
                typo rate all stay active — skips are normal when nothing
                suitable is available to act on.
              </AppText>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Counter({ label, value }: { label: string; value: number }) {
  const styles = useStyles();
  return (
    <View style={styles.counter}>
      <AppText type="bold" className="text-[17px] text-text">
        {value}
      </AppText>
      <AppText className="text-[11.5px] text-text-muted mt-px">{label}</AppText>
    </View>
  );
}

function statusColor(status: string, tc: any) {
  if (status === "running") return { color: tc.primary };
  if (status === "completed") return { color: tc.primary };
  if (status === "failed" || status === "interrupted") return { color: tc.danger };
  return { color: tc.textMuted };
}

const useStyles = makeThemedStyles((c) => ({
  counter: {},
}));
