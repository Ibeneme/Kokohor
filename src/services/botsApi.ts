import axiosInstance from "@/src/redux/services/axiosInstance";

/**
 * Bot engine + Trends API.
 *
 * `canManage` comes from the server, not from a client-side email check — the
 * app hides the admin controls when it's false, but the server enforces the
 * same restriction on every write, so hiding the UI is a convenience rather
 * than the security boundary.
 */

export type FrequencyMode = "x1" | "x5" | "x10" | "x100";

export type BotProvider = "grok" | "openai";

export type PostSpacing = "x1_5" | "x5_10" | "x30_60";

export const POST_SPACING_LABELS: Record<PostSpacing, string> = {
  x1_5: "1–5 min",
  x5_10: "5–10 min",
  x30_60: "30–60 min",
};

export const PROVIDER_LABELS: Record<BotProvider, string> = {
  grok: "Grok Bot",
  openai: "OpenAI Bot",
};

export interface ProviderStatus {
  /** The provider that will actually answer, after key fallback. */
  active: BotProvider | null;
  /** What the admin selected, which may differ if that key is missing. */
  preferred: BotProvider;
  grokConfigured: boolean;
  openaiConfigured: boolean;
  testRunner?: { batchSizes: number[]; actionTypes: BotActionType[] };
  grokModel: string;
  openaiModel: string;
  anyConfigured: boolean;
}

/**
 * Modes are ACTIONS PER HOUR, spread evenly across the hour by the
 * server's credit scheduler — x100 is ~1.67 actions a minute, never a
 * hundred at once.
 */
export const FREQUENCY_LABELS: Record<FrequencyMode, string> = {
  x1: "1 action per hour",
  x5: "5 per hour",
  x10: "10 per hour",
  x100: "100 per hour",
};

export interface Trend {
  _id: string;
  tag: string;
  label: string;
  hashtag: string;
  category: string;
  volume: number;
  rank: number;
  context: string | null;
  region: string;
}

export interface BotSettings {
  useBots: boolean;
  frequencyMode: FrequencyMode;
  postsPerRun: number;
  commentsPerRun: number;
  botProvider: BotProvider;
  postSpacing: PostSpacing;
  callsEnabled: boolean;
  callsDisabledMessage?: string;
  callsToggledBy?: string | null;
  postSpacingPresets?: { key: PostSpacing; label: string }[];
  /** Global floors per action type, with seconds until each is due. */
  pacing?: Record<string, { minSeconds: number; maxSeconds: number; dueInSeconds: number }>;
  provider: ProviderStatus;
  botsDisabledAt: string | null;
  lastActiveAt: string | null;
  lastRunAt: string | null;
  lastPurgeAt: string | null;
  seededAt: string | null;
  lastToggledBy: string | null;
  daysUntilPurge: number | null;
  purgeAfterDays: number;
  openaiConfigured: boolean;
  stats: {
    postsCreated: number;
    commentsCreated: number;
    reactionsCreated: number;
    votesCast: number;
    resharesCreated: number;
    openaiCalls: number;
    openaiFailures: number;
    fallbacksUsed: number;
  };
}

export async function fetchTrends(opts: { limit?: number; category?: string } = {}) {
  const params = new URLSearchParams();
  if (opts.limit) params.set("limit", String(opts.limit));
  if (opts.category) params.set("category", opts.category);
  const qs = params.toString();
  const res = await axiosInstance.get(`/bots/trends${qs ? `?${qs}` : ""}`);
  return (res.data?.trends || []) as Trend[];
}

export async function fetchBotSettings(): Promise<{
  canManage: boolean;
  settings?: BotSettings;
}> {
  const res = await axiosInstance.get("/bots/settings");
  return {
    canManage: Boolean(res.data?.canManage),
    settings: res.data?.settings,
  };
}

export async function updateBotSettings(patch: {
  useBots?: boolean;
  frequencyMode?: FrequencyMode;
  postsPerRun?: number;
  commentsPerRun?: number;
  botProvider?: BotProvider;
  postSpacing?: PostSpacing;
}) {
  const res = await axiosInstance.patch("/bots/settings", patch);
  return res.data;
}

export async function seedBots() {
  const res = await axiosInstance.post("/bots/seed", {});
  return res.data;
}

export async function runBotCycleNow() {
  const res = await axiosInstance.post("/bots/run", {});
  return res.data;
}

/**
 * Deletes the bot accounts but KEEPS everything they posted, with author
 * name and avatar frozen onto each item. Irreversible — confirm first.
 */
export async function deleteBotAccountsOnly() {
  const res = await axiosInstance.post("/bots/delete-accounts", {
    confirm: "DELETE_BOT_ACCOUNTS",
  });
  return res.data;
}

/** Irreversible — the caller must have confirmed with the user first. */
export async function purgeBotsNow() {
  const res = await axiosInstance.post("/bots/purge", {
    confirm: "DELETE_ALL_BOTS",
  });
  return res.data;
}

/** "12.4K" style volume formatting, as used on trending boards. */
export function formatVolume(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(n);
}

/* ─────────────────────────── calls kill-switch ────────────────────────── */

/** Readable by any signed-in user — drives whether call UI is shown. */
export async function fetchCallSettings() {
  const res = await axiosInstance.get("/bots/call-settings");
  return {
    callsEnabled: res.data?.callsEnabled !== false,
    message: (res.data?.message as string) || "",
  };
}

/** Admin only. Turns calling on or off app-wide, effective immediately. */
export async function setCallsEnabled(enabled: boolean, message?: string) {
  const res = await axiosInstance.patch("/bots/call-settings", {
    callsEnabled: enabled,
    ...(message ? { message } : {}),
  });
  return res.data as {
    success: boolean;
    callsEnabled: boolean;
    message: string;
    toggledBy?: string;
  };
}

/* ───────────────────────── admin test runner ──────────────────────────── */

export type BotActionType =
  | "post" | "news" | "poll" | "comment"
  | "react" | "vote" | "reshare" | "familyShare";

export const ACTION_TYPE_LABELS: Record<BotActionType, string> = {
  post: "Posts",
  news: "News",
  poll: "Polls",
  comment: "Comments",
  react: "Reactions",
  vote: "Votes",
  reshare: "Reshares",
  familyShare: "Family shares",
};

export interface TestRun {
  _id: string;
  total: number;
  completed: number;
  succeeded: number;
  skipped: number;
  failed: number;
  status: "running" | "completed" | "cancelled" | "failed" | "interrupted";
  types: BotActionType[];
  pacingMs: number;
  currentActivity: string | null;
  cancelRequested: boolean;
  startedBy: string;
  startedAt: string;
  finishedAt: string | null;
  error: string | null;
  /** Ready-made "47 out of 100". */
  progressLabel: string;
  percent: number;
  /** Set when this run targets one post (a comment campaign). */
  targetContentId: string | null;
  windowMinutes: number | null;
  log: {
    at: string;
    index: number;
    action: string;
    outcome: "ok" | "skip" | "error";
    detail: string;
  }[];
}

/** Starts a run. Returns immediately — poll getTestRun for progress. */
export async function startTestRun(opts: {
  total: number;
  types?: BotActionType[] | "all";
  pacingMs?: number;
}) {
  const res = await axiosInstance.post("/bots/test-run", opts);
  return res.data as {
    success: boolean;
    run: TestRun;
    /** Honest duration, e.g. "about 5 hours" — pacing floors apply. */
    estimate?: string;
    message?: string;
  };
}

/**
 * Adds `total` bot comments to ONE post, spread evenly across
 * `windowMinutes`. Progress is polled from the same getTestRun endpoint
 * and stopped with the same cancelTestRun.
 */
export async function startCommentCampaign(opts: {
  contentId: string;
  total: number;
  windowMinutes?: number;
}) {
  const res = await axiosInstance.post("/bots/comment-campaign", opts);
  return res.data as {
    success: boolean;
    run: TestRun;
    target: { _id: string; title: string; type: string };
    estimate?: string;
    message?: string;
  };
}

export async function getTestRun(id: string) {
  const res = await axiosInstance.get(`/bots/test-run/${id}`);
  return res.data?.run as TestRun;
}

/** The run currently in progress, so reopening the screen reattaches. */
export async function getActiveTestRun() {
  const res = await axiosInstance.get("/bots/test-run");
  return (res.data?.run || null) as TestRun | null;
}

export async function cancelTestRun(id: string) {
  const res = await axiosInstance.post(`/bots/test-run/${id}/cancel`);
  return res.data;
}
