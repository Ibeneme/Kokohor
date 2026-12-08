import React, { useCallback, useEffect, useState } from "react";
import { View, ScrollView, TouchableOpacity, Switch, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  ChevronLeft,
  Bot,
  Zap,
  Trash2,
  RefreshCw,
  User,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import { appAlert } from "@/src/ui/Dialog";
import { useSingleFlight, useTapGuard } from "@/src/utils/useSingleFlight";
import {
  fetchBotSettings,
  updateBotSettings,
  seedBots,
  runBotCycleNow,
  purgeBotsNow,
  deleteBotAccountsOnly,
  BotSettings,
  FrequencyMode,
  FREQUENCY_LABELS,
  BotProvider,
  PROVIDER_LABELS,
  PostSpacing,
  POST_SPACING_LABELS,
  setCallsEnabled,
} from "@/src/services/botsApi";

const MODES: FrequencyMode[] = ["x1", "x5", "x10", "x100"];
const PROVIDERS: BotProvider[] = ["grok", "openai"];
const SPACINGS: PostSpacing[] = ["x1_5", "x5_10", "x30_60"];

/**
 * Bot engine admin console.
 *
 * Visibility here is driven by the server's `canManage`, and every write is
 * re-checked server-side — so this screen being reachable doesn't grant
 * anything. A non-authorized account that navigates here sees a plain
 * "not available" state instead of the controls.
 */
export default function BotEngineScreen() {
  const styles = useStyles();
  const tc = useTheme().colors;
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [canManage, setCanManage] = useState(false);
  const [settings, setSettings] = useState<BotSettings | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetchBotSettings();
      setCanManage(res.canManage);
      setSettings(res.settings || null);
    } catch {
      setCanManage(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const patch = useCallback(
    async (next: Parameters<typeof updateBotSettings>[0]) => {
      // Optimistic, then reconciled from the server's response — so a
      // rejected change snaps back instead of lying about the state.
      setSettings((prev) => (prev ? { ...prev, ...next } : prev));
      try {
        const res = await updateBotSettings(next);
        if (res?.settings) {
          setSettings((prev) => (prev ? { ...prev, ...res.settings } : prev));
        }
      } catch (err: any) {
        await load();
        appAlert(
          "Couldn't update",
          err?.response?.data?.message || "Please try again."
        );
      }
    },
    [load]
  );

  const toggleBots = useSingleFlight((value: boolean) => patch({ useBots: value }));
  const setMode = useSingleFlight((mode: FrequencyMode) => patch({ frequencyMode: mode }));
  const setProvider = useSingleFlight((p: BotProvider) => patch({ botProvider: p }));
  const setSpacing = useSingleFlight((v: PostSpacing) => patch({ postSpacing: v }));

  // Calls kill-switch. Optimistic, then reconciled from the response.
  const toggleCalls = useSingleFlight(async (value: boolean) => {
    setSettings((prev) => (prev ? { ...prev, callsEnabled: value } : prev));
    try {
      const res = await setCallsEnabled(value);
      setSettings((prev) =>
        prev ? { ...prev, callsEnabled: res.callsEnabled } : prev
      );
    } catch (err: any) {
      await load();
      appAlert(
        "Couldn't update calls",
        err?.response?.data?.message || "Please try again."
      );
    }
  });

  const doSeed = useSingleFlight(async () => {
    try {
      const res = await seedBots();
      appAlert(
        "Bots ready",
        `${res.created || 0} created, ${res.updated || 0} updated.`
      );
      load();
    } catch (err: any) {
      appAlert("Seeding failed", err?.response?.data?.message || "Please try again.");
    }
  });

  const doRun = useSingleFlight(async () => {
    try {
      const res = await runBotCycleNow();
      if (res.skipped) {
        appAlert("Nothing to do", res.reason || "The engine had nothing to run.");
      } else {
        appAlert(
          "Run complete",
          `${res.created || 0} posts created (${res.openai || 0} from OpenAI, ${
            res.fallback || 0
          } fallback).`
        );
      }
      load();
    } catch (err: any) {
      appAlert("Run failed", err?.response?.data?.message || "Please try again.");
    }
  });

  // Removes the accounts but leaves every post, comment, reaction and
  // reshare in place — each item keeps the bot's name and avatar via the
  // snapshot the server writes before deleting.
  const confirmDeleteAccounts = useTapGuard(() => {
    appAlert(
      "Delete bot accounts?",
      "The 27 bot accounts are removed, but everything they posted stays on the feed with its author name and avatar intact. This can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete accounts",
          style: "destructive",
          onPress: async () => {
            try {
              const res = await deleteBotAccountsOnly();
              appAlert(
                "Accounts deleted",
                `${res.accountsDeleted || 0} accounts removed. ${
                  res.postsPreserved || 0
                } posts kept and still attributed.`
              );
              load();
            } catch (err: any) {
              appAlert(
                "Failed",
                err?.response?.data?.message || "Please try again."
              );
            }
          },
        },
      ]
    );
  });

  const confirmPurge = useTapGuard(() => {
    appAlert(
      "Delete all bots?",
      "This permanently deletes all 27 bot accounts and every post, comment and trend they created. It cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete everything",
          style: "destructive",
          onPress: async () => {
            try {
              const res = await purgeBotsNow();
              appAlert(
                "Purge complete",
                `${res.accountsDeleted || 0} accounts and ${
                  res.postsDeleted || 0
                } posts deleted.`
              );
              load();
            } catch (err: any) {
              appAlert(
                "Purge failed",
                err?.response?.data?.message || "Please try again."
              );
            }
          },
        },
      ]
    );
  });

  const goBack = useTapGuard(() => router.back());

  const header = (
    <View style={styles.header}>
      <TouchableOpacity onPress={goBack} style={styles.backBtn} hitSlop={10}>
        <ChevronLeft size={24} color={tc.text} />
      </TouchableOpacity>
      <AppText type="bold" style={styles.title}>
        Bot Engine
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

  if (!canManage || !settings) {
    return (
      <SafeAreaView style={styles.container}>
        {header}
        <View style={styles.centered}>
          <Bot size={34} color={tc.textMuted} />
          <AppText style={styles.emptyText}>
            This section isn't available on your account.
          </AppText>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {header}
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
        {/* Master switch */}
        <View style={styles.card}>
          <View style={styles.switchRow}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <AppText type="bold" style={styles.cardTitle}>
                Use bots
              </AppText>
              <AppText style={styles.cardDesc}>
                Generates public posts and trends from the 27 bot accounts.
              </AppText>
            </View>
            <Switch
              value={settings.useBots}
              onValueChange={(v) => toggleBots.run(v)}
              disabled={toggleBots.busy}
              trackColor={{ true: tc.primary, false: tc.border }}
            />
          </View>

          {!settings.useBots && settings.daysUntilPurge !== null && (
            <AppText style={styles.warn}>
              Bots are off. All bot accounts and their content will be deleted
              automatically in {settings.daysUntilPurge} day
              {settings.daysUntilPurge === 1 ? "" : "s"}.
            </AppText>
          )}
        </View>

        {/* AI provider */}
        <View style={styles.card}>
          <AppText type="bold" style={styles.cardTitle}>
            AI provider
          </AppText>
          <AppText style={styles.cardDesc}>
            Which model writes the posts, polls and comments. The topic and
            tone guardrails apply the same way to both.
          </AppText>
          <View style={styles.chipRow}>
            {PROVIDERS.map((p) => {
              const active = (settings.botProvider || "grok") === p;
              const configured =
                p === "grok"
                  ? settings.provider?.grokConfigured
                  : settings.provider?.openaiConfigured;
              return (
                <TouchableOpacity
                  key={p}
                  onPress={() => setProvider.run(p)}
                  disabled={setProvider.busy}
                  style={[
                    styles.chip,
                    active && {
                      backgroundColor: tc.primary,
                      borderColor: tc.primary,
                    },
                  ]}
                >
                  <AppText
                    type={active ? "bold" : "regular"}
                    style={[styles.chipText, active && { color: "#1A1A1A" }]}
                  >
                    {PROVIDER_LABELS[p]}
                    {configured ? "" : " · no key"}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* The stored preference and what will actually answer can
              differ when the selected provider has no key. */}
          {settings.provider && !settings.provider.anyConfigured ? (
            <AppText style={styles.warn}>
              Neither GROK_API_KEY nor OPENAI_API_KEY is set — bots will post
              from the built-in fallback content only.
            </AppText>
          ) : settings.provider &&
            settings.provider.active !== settings.provider.preferred ? (
            <AppText style={styles.warn}>
              {PROVIDER_LABELS[settings.provider.preferred]} has no API key
              configured, so{" "}
              {PROVIDER_LABELS[settings.provider.active as BotProvider]} is
              being used instead.
            </AppText>
          ) : settings.provider?.active ? (
            <AppText style={styles.warn}>
              Using{" "}
              {settings.provider.active === "grok"
                ? settings.provider.grokModel
                : settings.provider.openaiModel}
              .
            </AppText>
          ) : null}
        </View>

        {/* Frequency */}
        <View style={styles.card}>
          <AppText type="bold" style={styles.cardTitle}>
            Frequency
          </AppText>
          <AppText style={styles.cardDesc}>
            Bot actions per hour — posts, comments, reactions, votes,
            reshares. Spread evenly across the hour, so x100 is about two a
            minute rather than a hundred at once.
          </AppText>
          <View style={styles.chipRow}>
            {MODES.map((m) => {
              const active = settings.frequencyMode === m;
              return (
                <TouchableOpacity
                  key={m}
                  onPress={() => setMode.run(m)}
                  disabled={setMode.busy}
                  style={[
                    styles.chip,
                    active && { backgroundColor: tc.primary, borderColor: tc.primary },
                  ]}
                >
                  <AppText
                    type={active ? "bold" : "regular"}
                    style={[styles.chipText, active && { color: "#1A1A1A" }]}
                  >
                    {m} · {FREQUENCY_LABELS[m]}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Calls kill-switch */}
        <View style={styles.card}>
          <View style={styles.switchRow}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <AppText type="bold" style={styles.cardTitle}>
                Calling enabled
              </AppText>
              <AppText style={styles.cardDesc}>
                Turns voice, video and group calls on or off for everyone,
                immediately. Chat and the feed are unaffected.
              </AppText>
            </View>
            <Switch
              value={settings.callsEnabled !== false}
              onValueChange={(v) => toggleCalls.run(v)}
              disabled={toggleCalls.busy}
              trackColor={{ true: tc.primary, false: tc.border }}
            />
          </View>
          {settings.callsEnabled === false && (
            <AppText style={styles.warn}>
              Calls are OFF. Call buttons are hidden and the server is
              refusing new calls{settings.callsToggledBy ? ` (turned off by ${settings.callsToggledBy})` : ""}.
            </AppText>
          )}
        </View>

        {/* Post spacing */}
        <View style={styles.card}>
          <AppText type="bold" style={styles.cardTitle}>
            Post spacing
          </AppText>
          <AppText style={styles.cardDesc}>
            How far apart newly written posts appear. Comments are always
            1–5 minutes apart, reactions 2 seconds to 2 minutes, and votes
            1–5 minutes — those floors apply everywhere, including test
            runs.
          </AppText>
          <View style={styles.chipRow}>
            {SPACINGS.map((v) => {
              const active = (settings.postSpacing || "x1_5") === v;
              return (
                <TouchableOpacity
                  key={v}
                  onPress={() => setSpacing.run(v)}
                  disabled={setSpacing.busy}
                  style={[
                    styles.chip,
                    active && { backgroundColor: tc.primary, borderColor: tc.primary },
                  ]}
                >
                  <AppText
                    type={active ? "bold" : "regular"}
                    style={[styles.chipText, active && { color: "#1A1A1A" }]}
                  >
                    {POST_SPACING_LABELS[v]}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Stats */}
        <View style={styles.card}>
          <AppText type="bold" style={styles.cardTitle}>
            Activity
          </AppText>
          <Stat label="Posts created" value={String(settings.stats.postsCreated)} />
          <Stat
            label="Comments created"
            value={String(settings.stats.commentsCreated)}
          />
          <Stat label="Reactions" value={String(settings.stats.reactionsCreated ?? 0)} />
          <Stat label="Poll votes" value={String(settings.stats.votesCast ?? 0)} />
          <Stat label="Reshares" value={String(settings.stats.resharesCreated ?? 0)} />
          <Stat label="OpenAI runs" value={String(settings.stats.openaiCalls)} />
          <Stat label="OpenAI failures" value={String(settings.stats.openaiFailures)} />
          <Stat label="Fallbacks used" value={String(settings.stats.fallbacksUsed)} />
          <Stat
            label="Last run"
            value={
              settings.lastRunAt
                ? new Date(settings.lastRunAt).toLocaleString()
                : "Never"
            }
          />
          <Stat
            label="Seeded"
            value={
              settings.seededAt
                ? new Date(settings.seededAt).toLocaleDateString()
                : "Not yet"
            }
          />
        </View>

        {/* Manual actions */}
        <TouchableOpacity
          style={styles.actionBtn}
          onPress={doSeed.run}
          disabled={doSeed.busy}
        >
          <RefreshCw size={17} color={tc.primary} />
          <AppText type="bold" style={styles.actionText}>
            {doSeed.busy ? "Seeding…" : "Seed / refresh bot accounts"}
          </AppText>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.actionBtn}
          onPress={doRun.run}
          disabled={doRun.busy}
        >
          <Zap size={17} color={tc.primary} />
          <AppText type="bold" style={styles.actionText}>
            {doRun.busy ? "Running…" : "Run one cycle now"}
          </AppText>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.actionBtn}
          onPress={confirmDeleteAccounts}
        >
          <User size={17} color={tc.text} />
          <AppText type="bold" style={styles.actionText}>
            Delete bots only (keep their posts)
          </AppText>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionBtn, { borderColor: tc.danger }]}
          onPress={confirmPurge}
        >
          <Trash2 size={17} color={tc.danger} />
          <AppText type="bold" style={[styles.actionText, { color: tc.danger }]}>
            Delete all bots and their content
          </AppText>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.statRow}>
      <AppText style={styles.statLabel}>{label}</AppText>
      <AppText type="bold" style={styles.statValue}>
        {value}
      </AppText>
    </View>
  );
}

const useStyles = makeThemedStyles((c) => ({
  container: { flex: 1, backgroundColor: c.background },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 32 },
  emptyText: { fontSize: 14, color: c.textMuted, textAlign: "center" },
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
  card: {
    backgroundColor: c.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
  },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardTitle: { fontSize: 15.5, color: c.text },
  cardDesc: { fontSize: 12.8, color: c.textMuted, marginTop: 3, lineHeight: 18 },
  warn: {
    fontSize: 12.5,
    color: c.textSecondary,
    marginTop: 12,
    lineHeight: 18,
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: c.border,
  },
  chipText: { fontSize: 12.5, color: c.text },
  statRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 7,
  },
  statLabel: { fontSize: 13.5, color: c.textMuted },
  statValue: { fontSize: 13.5, color: c.text },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
    height: 50,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    marginBottom: 12,
  },
  actionText: { fontSize: 14.5, color: c.text },
}));
