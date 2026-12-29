import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Gift,
  ShieldCheck,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { appAlert } from "@/src/ui/Dialog";
import axiosInstance from "@/src/redux/services/axiosInstance";

/**
 * Referral wallet: what you've earned from referrals, withdrawals to your
 * bank, and the history. Rewards admins (set on the server) also get the
 * controls for the bonus amount, withdrawal limits and the payout queue.
 */

interface Settings {
  currency: string;
  referralBonus: number;
  withdrawalsEnabled: boolean;
  minWithdrawal: number;
  maxWithdrawal: number;
  dailyWithdrawalLimit: number;
}
interface Tx {
  _id: string;
  type: "referral_bonus" | "withdrawal" | "adjustment";
  amount: number;
  status: "completed" | "pending" | "paid" | "rejected";
  note: string;
  createdAt: string;
  referee: string | null;
  payout: { bankName: string; accountName: string; accountNumber: string } | null;
}
interface WalletData {
  isAdmin: boolean;
  settings: Settings;
  wallet: { balance: number; pending: number; totalEarned: number; totalWithdrawn: number };
  transactions: Tx[];
}
interface AdminRequest {
  _id: string;
  amount: number;
  currency: string;
  createdAt: string;
  payout: { bankName?: string; accountNumber?: string; accountName?: string };
  user: { name: string; email: string; phone: string } | null;
}
interface AdminData {
  settings: Settings & { updatedBy?: string };
  totals: { balance: number; pending: number; earned: number; withdrawn: number };
  withdrawals: AdminRequest[];
}

const errMessage = (e: any, fallback: string) =>
  e?.data?.message ||
  (e?.type === "NETWORK" ? "Can't reach the server. Check your connection." : "") ||
  e?.message ||
  fallback;

const fmtMoney = (n: number, currency = "NGN") =>
  `${currency === "NGN" ? "₦" : `${currency} `}${Math.abs(Number(n) || 0).toLocaleString("en-NG")}`;

const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
};

export default function WalletScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const [data, setData] = useState<WalletData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  // Withdraw form
  const [amount, setAmount] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountName, setAccountName] = useState("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Admin
  const [admin, setAdmin] = useState<AdminData | null>(null);
  const [form, setForm] = useState({
    referralBonus: "",
    minWithdrawal: "",
    maxWithdrawal: "",
    dailyWithdrawalLimit: "",
    withdrawalsEnabled: false,
  });
  const [saving, setSaving] = useState(false);
  const [adminNotice, setAdminNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAdmin = useCallback(async () => {
    try {
      const res = await axiosInstance.get("/wallet/admin");
      const d = res.data as AdminData;
      setAdmin(d);
      setForm({
        referralBonus: String(d.settings.referralBonus ?? 0),
        minWithdrawal: String(d.settings.minWithdrawal ?? 0),
        maxWithdrawal: String(d.settings.maxWithdrawal ?? 0),
        dailyWithdrawalLimit: String(d.settings.dailyWithdrawalLimit ?? 0),
        withdrawalsEnabled: !!d.settings.withdrawalsEnabled,
      });
    } catch (e: any) {
      setAdminNotice({ ok: false, text: errMessage(e, "Could not load the admin view.") });
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await axiosInstance.get("/wallet/me");
      const d = res.data as WalletData;
      setData(d);
      setError("");
      if (d.isAdmin) await loadAdmin();
    } catch (e: any) {
      setError(errMessage(e, "Could not load your wallet."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [loadAdmin]);

  useEffect(() => {
    load();
  }, [load]);

  const cur = data?.settings.currency || "NGN";
  const money = (n: number) => fmtMoney(n, cur);

  const withdraw = async () => {
    setNotice(null);
    const value = Math.floor(Number(amount.replace(/[^\d.]/g, "")));
    if (!value) return setNotice({ ok: false, text: "Enter the amount you want to withdraw." });
    setSending(true);
    try {
      const res = await axiosInstance.post("/wallet/withdraw", {
        amount: value,
        payout: { bankName, accountNumber, accountName },
      });
      setNotice({ ok: true, text: res.data?.message || "Withdrawal requested." });
      setAmount("");
      await load();
    } catch (e: any) {
      setNotice({ ok: false, text: errMessage(e, "Could not request the withdrawal.") });
    } finally {
      setSending(false);
    }
  };

  const saveSettings = async () => {
    setAdminNotice(null);
    setSaving(true);
    try {
      await axiosInstance.put("/wallet/admin/settings", {
        referralBonus: Number(form.referralBonus || 0),
        minWithdrawal: Number(form.minWithdrawal || 0),
        maxWithdrawal: Number(form.maxWithdrawal || 0),
        dailyWithdrawalLimit: Number(form.dailyWithdrawalLimit || 0),
        withdrawalsEnabled: form.withdrawalsEnabled,
      });
      setAdminNotice({ ok: true, text: "Saved. New bonuses use the new amount." });
      await load();
    } catch (e: any) {
      setAdminNotice({ ok: false, text: errMessage(e, "Could not save the settings.") });
    } finally {
      setSaving(false);
    }
  };

  const resolve = (req: AdminRequest, action: "paid" | "rejected") => {
    const who = req.user?.name || "this user";
    appAlert(
      action === "paid" ? "Mark as paid?" : "Reject request?",
      action === "paid"
        ? `Only do this after you've sent ${fmtMoney(req.amount, req.currency)} to ${who}'s bank account. This can't be undone.`
        : `${fmtMoney(req.amount, req.currency)} goes back to ${who}'s wallet balance.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: action === "paid" ? "Mark paid" : "Reject",
          style: action === "paid" ? "default" : "destructive",
          onPress: async () => {
            setBusyId(req._id);
            try {
              await axiosInstance.post(`/wallet/admin/withdrawals/${req._id}/${action}`);
              await loadAdmin();
            } catch (e: any) {
              setAdminNotice({ ok: false, text: errMessage(e, "Could not update the request.") });
            } finally {
              setBusyId(null);
            }
          },
        },
      ]
    );
  };

  const card = { backgroundColor: colors.card, borderColor: colors.border };
  const inputStyle = [
    s.input,
    { color: colors.text, borderColor: colors.border, backgroundColor: colors.inputBackground },
  ];
  const label = (t: string) => (
    <AppText className="text-text-muted text-[12px] mt-2.5 mb-1">
      {t}
    </AppText>
  );
  const Notice = ({ n }: { n: { ok: boolean; text: string } | null }) =>
    n ? (
      <View className={`border rounded-[12px] p-3 mt-3 ${n.ok ? "border-success" : "border-danger"}`}>
        <AppText className={`text-[13px] ${n.ok ? "text-success" : "text-danger"}`}>
          {n.text}
        </AppText>
      </View>
    ) : null;

  const st = data?.settings;
  const limits = st
    ? [
        `Min ${money(st.minWithdrawal)}`,
        st.maxWithdrawal > 0 ? `max ${money(st.maxWithdrawal)} per request` : "",
        st.dailyWithdrawalLimit > 0 ? `${money(st.dailyWithdrawalLimit)} per 24 hours` : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row items-center justify-between px-4 py-3 border-b-border" style={s.header}>
        <TouchableOpacity
          hitSlop={12}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/home"))}
        >
          <ArrowLeft size={22} color={colors.text} />
        </TouchableOpacity>
        <AppText type="bold" className="text-text text-[17px]">
          Wallet
        </AppText>
        <View className="w-5.5" />
      </View>

      <ScrollView
        contentContainerClassName="p-4 gap-3.5 pb-12"
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.primary}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
          />
        }
      >
        {loading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
        ) : !data ? (
          <View className="rounded-[24px] p-4.5" style={[s.card, card]}>
            <AppText className="text-danger">{error}</AppText>
            <TouchableOpacity onPress={load} className="mt-2.5">
              <AppText type="bold" className="text-primary">
                Try again
              </AppText>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {/* Balance */}
            <View className="rounded-[24px] p-4.5" style={[s.card, card]}>
              <AppText className="text-text-muted text-[12px]">AVAILABLE BALANCE</AppText>
              <AppText type="bold" className="text-text text-[34px] mt-1">
                {money(data.wallet.balance)}
              </AppText>
              <View className="flex-row gap-2 mt-3.5">
                {[
                  ["Pending", data.wallet.pending],
                  ["Earned", data.wallet.totalEarned],
                  ["Withdrawn", data.wallet.totalWithdrawn],
                ].map(([k, v]) => (
                  <View key={String(k)} className="flex-1 rounded-[16px] py-3 items-center gap-0.5 bg-surface-alt">
                    <AppText type="bold" className="text-text text-[15px]">
                      {money(Number(v))}
                    </AppText>
                    <AppText className="text-text-muted text-[11px]">{k}</AppText>
                  </View>
                ))}
              </View>
              <View className="flex-row items-center gap-2.5 rounded-[16px] p-3 mt-3.5 bg-primary-soft">
                <Gift size={18} color={colors.primaryDark} />
                <AppText className="text-primary-dark text-[13px] flex-1">
                  {data.settings.referralBonus > 0
                    ? `Earn ${money(data.settings.referralBonus)} for every friend who joins a family with your invite link.`
                    : "Referral bonuses aren't switched on yet. Invites you send now still count."}
                </AppText>
              </View>
              <TouchableOpacity
                onPress={() => router.push("/referrals" as any)}
                className="items-center justify-center rounded-[999px] py-3.5 mt-3.5 bg-primary"
              >
                <AppText type="bold" className="text-primary-text">
                  Invite friends
                </AppText>
              </TouchableOpacity>
            </View>

            {/* Withdraw */}
            <View className="rounded-[24px] p-4.5" style={[s.card, card]}>
              <AppText type="bold" className="text-text text-[16px]">
                Withdraw to your bank
              </AppText>
              {!data.settings.withdrawalsEnabled ? (
                <AppText className="text-text-muted mt-1.5">
                  Withdrawals aren't open right now. Your balance stays safe here until they are.
                </AppText>
              ) : (
                <>
                  <AppText className="text-text-muted text-[12px] mt-1">
                    {limits}
                  </AppText>
                  <AppText className="text-text-muted text-[12px] mt-1">
                    Requests are reviewed by an admin. Once approved, the money is sent to
                    your bank account within 24–72 hours.
                  </AppText>
                  {label("Amount")}
                  <TextInput
                    value={amount}
                    onChangeText={setAmount}
                    keyboardType="number-pad"
                    placeholder={String(data.settings.minWithdrawal)}
                    placeholderTextColor={colors.placeholder}
                    style={inputStyle}
                  />
                  {label("Bank name")}
                  <TextInput
                    value={bankName}
                    onChangeText={setBankName}
                    placeholder="e.g. GTBank"
                    placeholderTextColor={colors.placeholder}
                    style={inputStyle}
                  />
                  {label("Account number")}
                  <TextInput
                    value={accountNumber}
                    onChangeText={(t) => setAccountNumber(t.replace(/\D/g, ""))}
                    keyboardType="number-pad"
                    maxLength={20}
                    placeholder="10-digit account number"
                    placeholderTextColor={colors.placeholder}
                    style={inputStyle}
                  />
                  {label("Account name")}
                  <TextInput
                    value={accountName}
                    onChangeText={setAccountName}
                    placeholder="Name on the account"
                    placeholderTextColor={colors.placeholder}
                    style={inputStyle}
                  />
                  <Notice n={notice} />
                  <TouchableOpacity
                    disabled={sending}
                    onPress={withdraw}
                    className={`items-center justify-center rounded-[999px] py-3.5 mt-3.5 bg-text ${sending ? "opacity-60" : "opacity-100"}`}
                  >
                    {sending ? (
                      <ActivityIndicator color={colors.background} />
                    ) : (
                      <AppText type="bold" className="text-background">
                        Request withdrawal
                      </AppText>
                    )}
                  </TouchableOpacity>
                </>
              )}
            </View>

            {/* History */}
            <AppText type="bold" className="text-text text-[16px] mt-1">
              History
            </AppText>
            {data.transactions.length === 0 ? (
              <AppText className="text-text-muted">
                Nothing yet. Bonuses appear here when friends you invite join a family.
              </AppText>
            ) : (
              data.transactions.map((t) => {
                const credit = t.amount > 0;
                const statusText =
                  t.type === "withdrawal"
                    ? t.status === "pending"
                      ? "Awaiting approval · paid within 24–72 hrs"
                      : t.status === "paid"
                      ? "Paid"
                      : "Rejected · refunded"
                    : "";
                return (
                  <View key={t._id} className="flex-row items-center gap-3 rounded-[20px] p-3.5" style={[s.txRow, card]}>
                    <View
                      className={`w-9.5 h-9.5 rounded-[19px] items-center justify-center ${credit ? "bg-success-soft" : "bg-surface-alt"}`}
                    >
                      {credit ? (
                        <ArrowDownLeft size={18} color={colors.success} />
                      ) : (
                        <ArrowUpRight size={18} color={colors.text} />
                      )}
                    </View>
                    <View className="flex-1">
                      <AppText type="bold" className="text-text">
                        {t.type === "referral_bonus"
                          ? `Referral bonus${t.referee ? ` · ${t.referee}` : ""}`
                          : t.type === "withdrawal"
                          ? `Withdrawal${t.payout ? ` · ${t.payout.bankName} ${t.payout.accountNumber}` : ""}`
                          : t.note || "Adjustment"}
                      </AppText>
                      <AppText className="text-text-muted text-[12px]">
                        {fmtDate(t.createdAt)}
                        {statusText ? ` · ${statusText}` : ""}
                      </AppText>
                    </View>
                    <AppText
                      type="bold"
                      className={`${t.status === "rejected" ? "line-through" : "no-underline"}`}
                      style={{ color: credit ? colors.success : t.status === "rejected" ? colors.textMuted : colors.text }}
                    >
                      {credit ? "+" : "−"}
                      {money(t.amount)}
                    </AppText>
                  </View>
                );
              })
            )}

            {/* Rewards admin */}
            {data.isAdmin && (
              <>
                <View className="flex-row items-center gap-2 mt-2.5">
                  <ShieldCheck size={18} color={colors.primary} />
                  <AppText type="bold" className="text-text text-[16px]">
                    Rewards admin
                  </AppText>
                </View>

                {admin && (
                  <View className="rounded-[24px] p-4.5" style={[s.card, card]}>
                    <AppText className="text-text-muted text-[12px]">ALL USERS</AppText>
                    <View className="flex-row gap-2 mt-3.5">
                      {[
                        ["Balances", admin.totals.balance],
                        ["Awaiting payout", admin.totals.pending],
                        ["Paid out", admin.totals.withdrawn],
                      ].map(([k, v]) => (
                        <View key={String(k)} className="flex-1 rounded-[16px] py-3 items-center gap-0.5 bg-surface-alt">
                          <AppText type="bold" className="text-text text-[14px]">
                            {money(Number(v))}
                          </AppText>
                          <AppText className="text-text-muted text-[11px]">{k}</AppText>
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                <View className="rounded-[24px] p-4.5" style={[s.card, card]}>
                  <AppText type="bold" className="text-text">
                    Bonus & limits
                  </AppText>
                  {label(`Referral bonus (${cur}) — paid when the friend joins a family`)}
                  <TextInput
                    value={form.referralBonus}
                    onChangeText={(t) => setForm((f) => ({ ...f, referralBonus: t.replace(/\D/g, "") }))}
                    keyboardType="number-pad"
                    style={inputStyle}
                  />
                  {label(`Minimum withdrawal (${cur})`)}
                  <TextInput
                    value={form.minWithdrawal}
                    onChangeText={(t) => setForm((f) => ({ ...f, minWithdrawal: t.replace(/\D/g, "") }))}
                    keyboardType="number-pad"
                    style={inputStyle}
                  />
                  {label(`Maximum per request (${cur}, 0 = no maximum)`)}
                  <TextInput
                    value={form.maxWithdrawal}
                    onChangeText={(t) => setForm((f) => ({ ...f, maxWithdrawal: t.replace(/\D/g, "") }))}
                    keyboardType="number-pad"
                    style={inputStyle}
                  />
                  {label(`Limit per user per 24 hours (${cur}, 0 = no limit)`)}
                  <TextInput
                    value={form.dailyWithdrawalLimit}
                    onChangeText={(t) =>
                      setForm((f) => ({ ...f, dailyWithdrawalLimit: t.replace(/\D/g, "") }))
                    }
                    keyboardType="number-pad"
                    style={inputStyle}
                  />
                  <View className="flex-row items-center mt-3.5 mb-1.5">
                    <AppText className="text-text flex-1">Allow withdrawals</AppText>
                    <Switch
                      value={form.withdrawalsEnabled}
                      onValueChange={(v) => setForm((f) => ({ ...f, withdrawalsEnabled: v }))}
                      trackColor={{ true: colors.primary, false: colors.border }}
                    />
                  </View>
                  {admin?.settings.updatedBy ? (
                    <AppText className="text-text-muted text-[11px]">
                      Last changed by {admin.settings.updatedBy}
                    </AppText>
                  ) : null}
                  <Notice n={adminNotice} />
                  <TouchableOpacity
                    disabled={saving}
                    onPress={saveSettings}
                    className={`items-center justify-center rounded-[999px] py-3.5 mt-3.5 bg-primary ${saving ? "opacity-60" : "opacity-100"}`}
                  >
                    {saving ? (
                      <ActivityIndicator color={colors.primaryText} />
                    ) : (
                      <AppText type="bold" className="text-primary-text">
                        Save
                      </AppText>
                    )}
                  </TouchableOpacity>
                </View>

                <AppText type="bold" className="text-text">
                  Withdrawal requests ({admin?.withdrawals.length ?? 0})
                </AppText>
                <AppText className="text-text-muted text-[12px] -mt-2">
                  Users are told they'll be paid within 24–72 hours. Send the money from
                  your bank first, then mark the request paid.
                </AppText>
                {(admin?.withdrawals || []).length === 0 ? (
                  <AppText className="text-text-muted">No requests waiting.</AppText>
                ) : (
                  admin!.withdrawals.map((w) => (
                    <View key={w._id} className="rounded-[24px] p-4.5" style={[s.card, card]}>
                      <View className="flex-row justify-between">
                        <AppText type="bold" className="text-text">
                          {w.user?.name || "Unknown user"}
                        </AppText>
                        <AppText type="bold" className="text-text">
                          {fmtMoney(w.amount, w.currency)}
                        </AppText>
                      </View>
                      <AppText className="text-text-muted text-[12px]">
                        {[w.user?.email, w.user?.phone].filter(Boolean).join(" · ")}
                      </AppText>
                      <AppText selectable className="text-text mt-2">
                        {w.payout.bankName} · {w.payout.accountNumber}
                        {"\n"}
                        {w.payout.accountName}
                      </AppText>
                      <AppText className="text-text-muted text-[12px] mt-1">
                        Requested {fmtDate(w.createdAt)}
                      </AppText>
                      <View className="flex-row gap-2.5 mt-3">
                        <TouchableOpacity
                          disabled={busyId === w._id}
                          onPress={() => resolve(w, "rejected")}
                          className="flex-1 border rounded-[999px] py-[11px] items-center justify-center border-border"
                        >
                          <AppText type="bold" className="text-danger">
                            Reject
                          </AppText>
                        </TouchableOpacity>
                        <TouchableOpacity
                          disabled={busyId === w._id}
                          onPress={() => resolve(w, "paid")}
                          className="flex-1 border rounded-[999px] py-[11px] items-center justify-center bg-text border-text"
                        >
                          {busyId === w._id ? (
                            <ActivityIndicator color={colors.background} />
                          ) : (
                            <AppText type="bold" className="text-background">
                              Mark paid
                            </AppText>
                          )}
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))
                )}
              </>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  header: { borderBottomWidth: StyleSheet.hairlineWidth },
  card: { borderWidth: StyleSheet.hairlineWidth },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  txRow: { borderWidth: StyleSheet.hairlineWidth },
});
