import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { ArrowLeft, CheckCircle2, Clock, Copy, Share2 } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import {
  ReferralSummary,
  claimPendingReferral,
  claimReferral,
  clearPendingReferral,
  fetchReferralSummary,
  getPendingReferral,
  normalizeReferralCode,
} from "@/src/services/referral";

/**
 * Invite & referrals: my code and link, how the invites are doing, who
 * joined, and a box to enter someone else's code.
 *
 * Opened from Profile, from https://www.kokohorcircle.com/referrals, and
 * from an invite link (/r/<code>), which passes the code in `code` and has
 * it applied automatically.
 */
export default function ReferralsScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { code: linkCode } = useLocalSearchParams<{ code?: string }>();

  const [summary, setSummary] = useState<ReferralSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [input, setInput] = useState("");
  const [claiming, setClaiming] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState<"code" | "link" | null>(null);

  const load = useCallback(async () => {
    try {
      setError("");
      setSummary(await fetchReferralSummary());
    } catch (e: any) {
      setError(
        e?.offline
          ? "You're offline. Pull down to try again."
          : e?.message || "Could not load your referrals."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Apply the code this screen was opened with (or one saved earlier),
  // then load — so the result is already reflected in what is shown.
  useEffect(() => {
    (async () => {
      const pending = await getPendingReferral();
      const fromLink = normalizeReferralCode(String(linkCode || ""));
      if (pending) {
        const res = await claimPendingReferral();
        if (res) setNotice({ ok: res.ok, text: res.message });
      } else if (fromLink) {
        const res = await claimReferral(fromLink, "link");
        setNotice({ ok: res.ok, text: res.message });
      }
      await load();
    })();
  }, [linkCode, load]);

  const submitCode = async () => {
    const code = normalizeReferralCode(input);
    if (!code || claiming) return;
    setClaiming(true);
    setNotice(null);
    const res = await claimReferral(code, "code");
    setNotice({ ok: res.ok, text: res.message });
    setClaiming(false);
    if (res.ok) {
      setInput("");
      await clearPendingReferral();
      load();
    }
  };

  const copy = async (what: "code" | "link") => {
    if (!summary) return;
    await Clipboard.setStringAsync(what === "code" ? summary.code : summary.link);
    setCopied(what);
    setTimeout(() => setCopied(null), 1800);
  };

  const share = () => {
    if (!summary) return;
    Share.share({
      message: `Join me on Kokohor — our family's private circle. Use my invite link: ${summary.link} (code ${summary.code})`,
    }).catch(() => {});
  };

  const card = { backgroundColor: colors.card, borderColor: colors.border };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={[s.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity
          hitSlop={12}
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace("/(tabs)/home")
          }
        >
          <ArrowLeft size={22} color={colors.text} />
        </TouchableOpacity>
        <AppText type="bold" style={{ color: colors.text, fontSize: 17 }}>
          Invite & Referrals
        </AppText>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
          />
        }
      >
        {notice && (
          <View
            style={[
              s.notice,
              { borderColor: notice.ok ? colors.primary : colors.danger },
            ]}
          >
            <AppText style={{ color: colors.text, fontSize: 13 }}>
              {notice.text}
            </AppText>
          </View>
        )}

        {loading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
        ) : error && !summary ? (
          <View style={[s.card, card]}>
            <AppText style={{ color: colors.danger }}>{error}</AppText>
            <TouchableOpacity onPress={load} style={{ marginTop: 10 }}>
              <AppText type="bold" style={{ color: colors.primary }}>
                Try again
              </AppText>
            </TouchableOpacity>
          </View>
        ) : summary ? (
          <>
            <View style={[s.card, card]}>
              <AppText style={{ color: colors.textMuted, fontSize: 12 }}>
                YOUR INVITE CODE
              </AppText>
              <TouchableOpacity onPress={() => copy("code")} style={s.codeRow}>
                <AppText
                  type="bold"
                  style={{ color: colors.text, fontSize: 28, letterSpacing: 4 }}
                >
                  {summary.code}
                </AppText>
                <Copy size={18} color={colors.textMuted} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => copy("link")}>
                <AppText
                  style={{ color: colors.textMuted, fontSize: 12 }}
                  numberOfLines={1}
                >
                  {copied
                    ? copied === "code"
                      ? "Code copied"
                      : "Link copied"
                    : summary.link}
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={share}
                style={[s.primaryBtn, { backgroundColor: colors.primary }]}
              >
                <Share2 size={18} color="#0f172a" />
                <AppText type="bold" style={{ color: "#0f172a" }}>
                  Share invite link
                </AppText>
              </TouchableOpacity>
            </View>

            <View style={s.statsRow}>
              {(
                [
                  ["Link clicks", summary.stats.clicks],
                  ["Joined", summary.stats.signedUp],
                  ["Active", summary.stats.qualified],
                ] as const
              ).map(([label, value]) => (
                <View key={label} style={[s.stat, card]}>
                  <AppText type="bold" style={{ color: colors.text, fontSize: 22 }}>
                    {value}
                  </AppText>
                  <AppText style={{ color: colors.textMuted, fontSize: 11 }}>
                    {label}
                  </AppText>
                </View>
              ))}
            </View>
            <AppText style={{ color: colors.textMuted, fontSize: 11 }}>
              "Joined" = created an account with your invite. "Active" = also
              joined or created a family. App opens: {summary.stats.opens} ·
              installs matched: {summary.stats.installs}.
            </AppText>

            {summary.referredBy ? (
              <View style={[s.card, card]}>
                <AppText style={{ color: colors.text }}>
                  You were invited by{" "}
                  <AppText type="bold" style={{ color: colors.text }}>
                    {summary.referredBy.name || "a friend"}
                  </AppText>
                  .
                </AppText>
              </View>
            ) : summary.canEnterCode ? (
              <View style={[s.card, card]}>
                <AppText type="bold" style={{ color: colors.text }}>
                  Were you invited?
                </AppText>
                <AppText
                  style={{ color: colors.textMuted, fontSize: 12, marginTop: 2 }}
                >
                  Enter your friend's code within {summary.claimWindowDays} days
                  of joining.
                </AppText>
                <View style={s.inputRow}>
                  <TextInput
                    value={input}
                    onChangeText={(t) => setInput(normalizeReferralCode(t))}
                    placeholder="CODE"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    maxLength={16}
                    style={[
                      s.input,
                      { color: colors.text, borderColor: colors.border },
                    ]}
                  />
                  <TouchableOpacity
                    disabled={!input || claiming}
                    onPress={submitCode}
                    style={[
                      s.applyBtn,
                      {
                        backgroundColor: colors.primary,
                        opacity: !input || claiming ? 0.5 : 1,
                      },
                    ]}
                  >
                    {claiming ? (
                      <ActivityIndicator color="#0f172a" />
                    ) : (
                      <AppText type="bold" style={{ color: "#0f172a" }}>
                        Apply
                      </AppText>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            <AppText type="bold" style={{ color: colors.text, marginTop: 6 }}>
              History
            </AppText>
            {summary.history.length === 0 ? (
              <AppText style={{ color: colors.textMuted, fontSize: 13 }}>
                Nobody has joined with your invite yet. Share your link to get
                started.
              </AppText>
            ) : (
              summary.history.map((h) => (
                <View key={h._id} style={[s.historyRow, card]}>
                  <View style={{ flex: 1 }}>
                    <AppText type="bold" style={{ color: colors.text }}>
                      {h.user.name || "New member"}
                    </AppText>
                    <AppText style={{ color: colors.textMuted, fontSize: 12 }}>
                      Joined {new Date(h.joinedAt).toLocaleDateString()}
                      {h.source === "link" || h.source === "deferred"
                        ? " · via link"
                        : " · via code"}
                    </AppText>
                  </View>
                  <View style={s.status}>
                    {h.status === "qualified" ? (
                      <CheckCircle2 size={15} color={colors.primary} />
                    ) : (
                      <Clock size={15} color={colors.textMuted} />
                    )}
                    <AppText style={{ color: colors.text, fontSize: 12 }}>
                      {h.status === "qualified" ? "Active" : "Joined"}
                    </AppText>
                  </View>
                </View>
              ))
            )}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  card: { borderWidth: 1, borderRadius: 16, padding: 16 },
  notice: { borderWidth: 1, borderRadius: 12, padding: 12 },
  codeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginVertical: 6,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    paddingVertical: 13,
    marginTop: 14,
  },
  statsRow: { flexDirection: "row", gap: 10 },
  stat: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  inputRow: { flexDirection: "row", gap: 10, marginTop: 12 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 16,
    letterSpacing: 2,
  },
  applyBtn: {
    borderRadius: 12,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 84,
  },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  status: { flexDirection: "row", alignItems: "center", gap: 5 },
});
