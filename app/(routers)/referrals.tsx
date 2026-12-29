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
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row items-center justify-between px-4 py-3 border-b-border" style={s.header}>
        <TouchableOpacity
          hitSlop={12}
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace("/(tabs)/home")
          }
        >
          <ArrowLeft size={22} color={colors.text} />
        </TouchableOpacity>
        <AppText type="bold" className="text-text text-[17px]">
          Invite & Referrals
        </AppText>
        <View className="w-5.5" />
      </View>

      <ScrollView
        contentContainerClassName="p-4 gap-3.5 pb-10"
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
            className={`border rounded-[12px] p-3 ${notice.ok ? "border-primary" : "border-danger"}`}
          >
            <AppText className="text-text text-[13px]">
              {notice.text}
            </AppText>
          </View>
        )}

        {loading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
        ) : error && !summary ? (
          <View className="border rounded-[16px] p-4" style={card}>
            <AppText className="text-danger">{error}</AppText>
            <TouchableOpacity onPress={load} className="mt-2.5">
              <AppText type="bold" className="text-primary">
                Try again
              </AppText>
            </TouchableOpacity>
          </View>
        ) : summary ? (
          <>
            <View className="border rounded-[16px] p-4" style={card}>
              <AppText className="text-text-muted text-[12px]">
                YOUR INVITE CODE
              </AppText>
              <TouchableOpacity onPress={() => copy("code")} className="flex-row items-center gap-2.5 my-1.5">
                <AppText
                  type="bold"
                  className="text-text text-[28px] tracking-[4px]"
                >
                  {summary.code}
                </AppText>
                <Copy size={18} color={colors.textMuted} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => copy("link")}>
                <AppText
                  className="text-text-muted text-[12px]"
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
                className="flex-row items-center justify-center gap-2 rounded-[12px] py-[13px] mt-3.5 bg-primary"
              >
                <Share2 size={18} color="#0f172a" />
                <AppText type="bold" className="text-[#0f172a]">
                  Share invite link
                </AppText>
              </TouchableOpacity>
            </View>

            <View className="flex-row gap-2.5">
              {(
                [
                  ["Link clicks", summary.stats.clicks],
                  ["Joined", summary.stats.signedUp],
                  ["Active", summary.stats.qualified],
                ] as const
              ).map(([label, value]) => (
                <View key={label} className="flex-1 border rounded-[14px] py-3.5 items-center" style={card}>
                  <AppText type="bold" className="text-text text-[22px]">
                    {value}
                  </AppText>
                  <AppText className="text-text-muted text-[11px]">
                    {label}
                  </AppText>
                </View>
              ))}
            </View>
            <AppText className="text-text-muted text-[11px]">
              "Joined" = created an account with your invite. "Active" = also
              joined or created a family. App opens: {summary.stats.opens} ·
              installs matched: {summary.stats.installs}.
            </AppText>

            {summary.referredBy ? (
              <View className="border rounded-[16px] p-4" style={card}>
                <AppText className="text-text">
                  You were invited by{" "}
                  <AppText type="bold" className="text-text">
                    {summary.referredBy.name || "a friend"}
                  </AppText>
                  .
                </AppText>
              </View>
            ) : summary.canEnterCode ? (
              <View className="border rounded-[16px] p-4" style={card}>
                <AppText type="bold" className="text-text">
                  Were you invited?
                </AppText>
                <AppText
                  className="text-text-muted text-[12px] mt-0.5"
                >
                  Enter your friend's code within {summary.claimWindowDays} days
                  of joining.
                </AppText>
                <View className="flex-row gap-2.5 mt-3">
                  <TextInput
                    value={input}
                    onChangeText={(t) => setInput(normalizeReferralCode(t))}
                    placeholder="CODE"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    maxLength={16}
                    className="flex-1 border rounded-[12px] px-3.5 py-[11px] text-[16px] tracking-[2px] text-text border-border"
                  />
                  <TouchableOpacity
                    disabled={!input || claiming}
                    onPress={submitCode}
                    className={`rounded-[12px] px-5 items-center justify-center min-w-21 bg-primary ${(!input || claiming) ? "opacity-50" : "opacity-100"}`}
                  >
                    {claiming ? (
                      <ActivityIndicator color="#0f172a" />
                    ) : (
                      <AppText type="bold" className="text-[#0f172a]">
                        Apply
                      </AppText>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            <AppText type="bold" className="text-text mt-1.5">
              History
            </AppText>
            {summary.history.length === 0 ? (
              <AppText className="text-text-muted text-[13px]">
                Nobody has joined with your invite yet. Share your link to get
                started.
              </AppText>
            ) : (
              summary.history.map((h) => (
                <View key={h._id} className="flex-row items-center border rounded-[14px] p-3.5" style={card}>
                  <View className="flex-1">
                    <AppText type="bold" className="text-text">
                      {h.user.name || "New member"}
                    </AppText>
                    <AppText className="text-text-muted text-[12px]">
                      Joined {new Date(h.joinedAt).toLocaleDateString()}
                      {h.source === "link" || h.source === "deferred"
                        ? " · via link"
                        : " · via code"}
                    </AppText>
                  </View>
                  <View className="flex-row items-center gap-[5px]">
                    {h.status === "qualified" ? (
                      <CheckCircle2 size={15} color={colors.primary} />
                    ) : (
                      <Clock size={15} color={colors.textMuted} />
                    )}
                    <AppText className="text-text text-[12px]">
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
  header: { borderBottomWidth: StyleSheet.hairlineWidth },
});
