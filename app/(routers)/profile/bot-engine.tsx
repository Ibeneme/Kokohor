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
    <View className="flex-row items-center justify-between px-3.5 py-3 border-b-[0.5px] border-b-border">
      <TouchableOpacity onPress={goBack} className="p-0.5" hitSlop={10}>
        <ChevronLeft size={24} color={tc.text} />
      </TouchableOpacity>
      <AppText type="bold" className="text-[18px] text-text">
        Bot Engine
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

  if (!canManage || !settings) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        {header}
        <View className="flex-1 items-center justify-center gap-3 p-8">
          <Bot size={34} color={tc.textMuted} />
          <AppText className="text-[14px] text-text-muted text-center">
            This section isn't available on your account.
          </AppText>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      {header}
      <ScrollView contentContainerClassName="p-4 pb-12">
        {/* Master switch */}
        <View className="bg-surface rounded-[16px] p-4 mb-3.5">
          <View className="flex-row items-center justify-between">
            <View className="flex-1 pr-3">
              <AppText type="bold" className="text-[15.5px] text-text">
                Use bots
              </AppText>
              <AppText className="text-[12.8px] text-text-muted mt-[3px] leading-[18px]">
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
            <AppText className="text-[12.5px] text-text-secondary mt-3 leading-[18px]">
              Bots are off. All bot accounts and their content will be deleted
              automatically in {settings.daysUntilPurge} day
              {settings.daysUntilPurge === 1 ? "" : "s"}.
            </AppText>
          )}
        </View>

        {/* AI provider */}
        <View className="bg-surface rounded-[16px] p-4 mb-3.5">
          <AppText type="bold" className="text-[15.5px] text-text">
            AI provider
          </AppText>
          <AppText className="text-[12.8px] text-text-muted mt-[3px] leading-[18px]">
            Which model writes the posts, polls and comments. The topic and
            tone guardrails apply the same way to both.
          </AppText>
          <View className="flex-row flex-wrap gap-2 mt-3.5">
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
                  className="px-3 py-2 rounded-[11px] border border-border"
                  style={[active && {
                      backgroundColor: tc.primary,
                      borderColor: tc.primary,
                    }]}
                >
                  <AppText
                    type={active ? "bold" : "regular"}
                    className={`text-[12.5px] ${active ? "text-[#1A1A1A]" : "text-text"}`}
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
            <AppText className="text-[12.5px] text-text-secondary mt-3 leading-[18px]">
              Neither GROK_API_KEY nor OPENAI_API_KEY is set — bots will post
              from the built-in fallback content only.
            </AppText>
          ) : settings.provider &&
            settings.provider.active !== settings.provider.preferred ? (
            <AppText className="text-[12.5px] text-text-secondary mt-3 leading-[18px]">
              {PROVIDER_LABELS[settings.provider.preferred]} has no API key
              configured, so{" "}
              {PROVIDER_LABELS[settings.provider.active as BotProvider]} is
              being used instead.
            </AppText>
          ) : settings.provider?.active ? (
            <AppText className="text-[12.5px] text-text-secondary mt-3 leading-[18px]">
              Using{" "}
              {settings.provider.active === "grok"
                ? settings.provider.grokModel
                : settings.provider.openaiModel}
              .
            </AppText>
          ) : null}
        </View>

        {/* Frequency */}
        <View className="bg-surface rounded-[16px] p-4 mb-3.5">
          <AppText type="bold" className="text-[15.5px] text-text">
            Frequency
          </AppText>
          <AppText className="text-[12.8px] text-text-muted mt-[3px] leading-[18px]">
            Bot actions per hour — posts, comments, reactions, votes,
            reshares. Spread evenly across the hour, so x100 is about two a
            minute rather than a hundred at once.
          </AppText>
          <View className="flex-row flex-wrap gap-2 mt-3.5">
            {MODES.map((m) => {
              const active = settings.frequencyMode === m;
              return (
                <TouchableOpacity
                  key={m}
                  onPress={() => setMode.run(m)}
                  disabled={setMode.busy}
                  className="px-3 py-2 rounded-[11px] border border-border"
                  style={[active && { backgroundColor: tc.primary, borderColor: tc.primary }]}
                >
                  <AppText
                    type={active ? "bold" : "regular"}
                    className={`text-[12.5px] ${active ? "text-[#1A1A1A]" : "text-text"}`}
                  >
                    {m} · {FREQUENCY_LABELS[m]}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Calls kill-switch */}
        <View className="bg-surface rounded-[16px] p-4 mb-3.5">
          <View className="flex-row items-center justify-between">
            <View className="flex-1 pr-3">
              <AppText type="bold" className="text-[15.5px] text-text">
                Calling enabled
              </AppText>
              <AppText className="text-[12.8px] text-text-muted mt-[3px] leading-[18px]">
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
            <AppText className="text-[12.5px] text-text-secondary mt-3 leading-[18px]">
              Calls are OFF. Call buttons are hidden and the server is
              refusing new calls{settings.callsToggledBy ? ` (turned off by ${settings.callsToggledBy})` : ""}.
            </AppText>
          )}
        </View>

        {/* Post spacing */}
        <View className="bg-surface rounded-[16px] p-4 mb-3.5">
          <AppText type="bold" className="text-[15.5px] text-text">
            Post spacing
          </AppText>
          <AppText className="text-[12.8px] text-text-muted mt-[3px] leading-[18px]">
            How far apart newly written posts appear. Comments are always
            1–5 minutes apart, reactions 2 seconds to 2 minutes, and votes
            1–5 minutes — those floors apply everywhere, including test
            runs.
          </AppText>
          <View className="flex-row flex-wrap gap-2 mt-3.5">
            {SPACINGS.map((v) => {
              const active = (settings.postSpacing || "x1_5") === v;
              return (
                <TouchableOpacity
                  key={v}
                  onPress={() => setSpacing.run(v)}
                  disabled={setSpacing.busy}
                  className="px-3 py-2 rounded-[11px] border border-border"
                  style={[active && { backgroundColor: tc.primary, borderColor: tc.primary }]}
                >
                  <AppText
                    type={active ? "bold" : "regular"}
                    className={`text-[12.5px] ${active ? "text-[#1A1A1A]" : "text-text"}`}
                  >
                    {POST_SPACING_LABELS[v]}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Stats */}
        <View className="bg-surface rounded-[16px] p-4 mb-3.5">
          <AppText type="bold" className="text-[15.5px] text-text">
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
          className="flex-row items-center justify-center gap-[9px] h-12.5 rounded-[14px] border border-border mb-3"
          onPress={doSeed.run}
          disabled={doSeed.busy}
        >
          <RefreshCw size={17} color={tc.primary} />
          <AppText type="bold" className="text-[14.5px] text-text">
            {doSeed.busy ? "Seeding…" : "Seed / refresh bot accounts"}
          </AppText>
        </TouchableOpacity>

        <TouchableOpacity
          className="flex-row items-center justify-center gap-[9px] h-12.5 rounded-[14px] border border-border mb-3"
          onPress={doRun.run}
          disabled={doRun.busy}
        >
          <Zap size={17} color={tc.primary} />
          <AppText type="bold" className="text-[14.5px] text-text">
            {doRun.busy ? "Running…" : "Run one cycle now"}
          </AppText>
        </TouchableOpacity>

        <TouchableOpacity
          className="flex-row items-center justify-center gap-[9px] h-12.5 rounded-[14px] border border-border mb-3"
          onPress={confirmDeleteAccounts}
        >
          <User size={17} color={tc.text} />
          <AppText type="bold" className="text-[14.5px] text-text">
            Delete bots only (keep their posts)
          </AppText>
        </TouchableOpacity>

        <TouchableOpacity
          className="flex-row items-center justify-center gap-[9px] h-12.5 rounded-[14px] border border-border mb-3"
          style={{ borderColor: tc.danger }}
          onPress={confirmPurge}
        >
          <Trash2 size={17} color={tc.danger} />
          <AppText type="bold" className="text-[14.5px] text-text" style={{ color: tc.danger }}>
            Delete all bots and their content
          </AppText>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row items-center justify-between py-[7px]">
      <AppText className="text-[13.5px] text-text-muted">{label}</AppText>
      <AppText type="bold" className="text-[13.5px] text-text">
        {value}
      </AppText>
    </View>
  );
}
