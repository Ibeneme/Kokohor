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
  const styles = useStyles();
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
    <View style={styles.header}>
      <TouchableOpacity onPress={goBack} style={styles.backBtn} hitSlop={10}>
        <ChevronLeft size={24} color={tc.text} />
      </TouchableOpacity>
      <AppText type="bold" style={styles.title}>
        Test Runner
      </AppText>
      <View style={{ width: 24 }} />
    </View>
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        {header}
        <View style={styles.centered}>
          <ActivityIndicator color={tc.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (!allowed) {
    return (
      <SafeAreaView style={styles.container}>
        {header}
        <View style={styles.centered}>
          <Ban size={30} color={tc.textMuted} />
          <AppText style={styles.muted}>
            This section isn't available on your account.
          </AppText>
        </View>
      </SafeAreaView>
    );
  }

  const running = run?.status === "running";

  return (
    <SafeAreaView style={styles.container}>
      {header}
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
        {/* Live progress */}
        {run && (
          <View style={styles.card}>
            <View style={styles.progressHead}>
              <AppText type="bold" style={styles.progressLabel}>
                {run.progressLabel}
              </AppText>
              <AppText style={[styles.statusPill, statusColor(run.status, tc)]}>
                {run.status}
              </AppText>
            </View>

            <View style={styles.barTrack}>
              <View
                style={[
                  styles.barFill,
                  { width: `${Math.min(100, run.percent)}%`, backgroundColor: tc.primary },
                ]}
              />
            </View>

            <View style={styles.counters}>
              <Counter label="Done" value={run.succeeded} />
              <Counter label="Skipped" value={run.skipped} />
              <Counter label="Errors" value={run.failed} />
            </View>

            {!!run.currentActivity && running && (
              <AppText style={styles.current} numberOfLines={1}>
                {run.currentActivity}
              </AppText>
            )}
            {!!estimate && running && (
              <AppText style={styles.current}>
                Paced run — expect this to take {estimate}.
              </AppText>
            )}
            {!!run.error && (
              <AppText style={[styles.current, { color: tc.danger }]}>
                {run.error}
              </AppText>
            )}

            {running ? (
              <TouchableOpacity
                style={[styles.actionBtn, { borderColor: tc.danger }]}
                onPress={stop.run}
                disabled={stop.busy || run.cancelRequested}
              >
                <Square size={15} color={tc.danger} />
                <AppText type="bold" style={[styles.actionText, { color: tc.danger }]}>
                  {run.cancelRequested ? "Stopping…" : "Stop run"}
                </AppText>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={styles.actionBtn} onPress={() => setRun(null)}>
                <Check size={15} color={tc.text} />
                <AppText type="bold" style={styles.actionText}>
                  Done
                </AppText>
              </TouchableOpacity>
            )}

            {/* Most recent items, newest first. */}
            {run.log.length > 0 && (
              <View style={styles.logBox}>
                {[...run.log].reverse().slice(0, 8).map((l, i) => (
                  <View key={`${l.index}-${i}`} style={styles.logRow}>
                    <AppText style={styles.logIndex}>{l.index}</AppText>
                    <AppText
                      style={[
                        styles.logText,
                        l.outcome === "error" && { color: tc.danger },
                        l.outcome === "skip" && { color: tc.textMuted },
                      ]}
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
            <View style={styles.card}>
              <AppText type="bold" style={styles.cardTitle}>
                How many
              </AppText>
              <AppText style={styles.cardDesc}>
                Items run one at a time and obey the global pacing floors:
                comments 1–5 min apart, reactions 2 s – 2 min, votes
                1–5 min. A large run therefore takes hours, by design.
              </AppText>
              <View style={styles.chipRow}>
                {BATCH_SIZES.map((n) => {
                  const active = size === n;
                  return (
                    <TouchableOpacity
                      key={n}
                      onPress={() => setSize(n)}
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
            </View>

            <View style={styles.card}>
              <AppText type="bold" style={styles.cardTitle}>
                What to run
              </AppText>
              <AppText style={styles.cardDesc}>
                Nothing selected runs a mix of everything.
              </AppText>
              <View style={styles.chipRow}>
                <TouchableOpacity
                  onPress={() => setSelected([])}
                  style={[
                    styles.chip,
                    selected.length === 0 && {
                      backgroundColor: tc.primary,
                      borderColor: tc.primary,
                    },
                  ]}
                >
                  <AppText
                    type={selected.length === 0 ? "bold" : "regular"}
                    style={[
                      styles.chipText,
                      selected.length === 0 && { color: "#1A1A1A" },
                    ]}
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
                      style={[
                        styles.chip,
                        active && { backgroundColor: tc.primary, borderColor: tc.primary },
                      ]}
                    >
                      <AppText
                        type={active ? "bold" : "regular"}
                        style={[styles.chipText, active && { color: "#1A1A1A" }]}
                      >
                        {ACTION_TYPE_LABELS[t]}
                      </AppText>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <TouchableOpacity
              style={[styles.primaryBtn, start.busy && { opacity: 0.6 }]}
              onPress={start.run}
              disabled={start.busy}
            >
              {start.busy ? (
                <ActivityIndicator size="small" color="#1A1A1A" />
              ) : (
                <>
                  <Play size={16} color="#1A1A1A" />
                  <AppText type="bold" style={styles.primaryText}>
                    Run {size} {selected.length ? "selected" : "mixed"} activities
                  </AppText>
                </>
              )}
            </TouchableOpacity>

            <View style={styles.noteRow}>
              <Zap size={13} color={tc.textMuted} />
              <AppText style={styles.note}>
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
      <AppText type="bold" style={styles.counterValue}>
        {value}
      </AppText>
      <AppText style={styles.counterLabel}>{label}</AppText>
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
  container: { flex: 1, backgroundColor: c.background },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 32 },
  muted: { fontSize: 14, color: c.textMuted, textAlign: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 0.5,
    borderBottomColor: c.border,
  },
  backBtn: { padding: 2 },
  title: { fontSize: 18, color: c.text },
  card: { backgroundColor: c.surface, borderRadius: 16, padding: 16, marginBottom: 14 },
  cardTitle: { fontSize: 15.5, color: c.text },
  cardDesc: { fontSize: 12.8, color: c.textMuted, marginTop: 3, lineHeight: 18 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: c.border,
  },
  chipText: { fontSize: 13, color: c.text },
  progressHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  progressLabel: { fontSize: 20, color: c.text },
  statusPill: { fontSize: 12, textTransform: "capitalize" },
  barTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: c.border,
    marginTop: 12,
    overflow: "hidden",
  },
  barFill: { height: 7, borderRadius: 4 },
  counters: { flexDirection: "row", gap: 22, marginTop: 14 },
  counter: {},
  counterValue: { fontSize: 17, color: c.text },
  counterLabel: { fontSize: 11.5, color: c.textMuted, marginTop: 1 },
  current: { fontSize: 12.5, color: c.textSecondary, marginTop: 12 },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    height: 46,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: c.border,
    marginTop: 16,
  },
  actionText: { fontSize: 14, color: c.text },
  logBox: {
    marginTop: 14,
    borderTopWidth: 0.5,
    borderTopColor: c.border,
    paddingTop: 10,
  },
  logRow: { flexDirection: "row", gap: 9, paddingVertical: 3 },
  logIndex: { fontSize: 11.5, color: c.textMuted, width: 34 },
  logText: { fontSize: 11.5, color: c.textSecondary, flex: 1 },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: c.primary,
    height: 52,
    borderRadius: 14,
  },
  primaryText: { color: "#1A1A1A", fontSize: 15 },
  noteRow: { flexDirection: "row", gap: 8, marginTop: 16, paddingHorizontal: 4 },
  note: { fontSize: 12, color: c.textMuted, lineHeight: 17, flex: 1 },
}));
