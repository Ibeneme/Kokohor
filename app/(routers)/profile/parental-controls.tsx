import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  Switch,
  ActivityIndicator,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ThemedDateTimePicker } from "@/src/ui/ThemedDateTimePicker";
import {
  ChevronLeft,
  UserPlus,
  Eye,
  ShieldCheck,
  Clock,
  ScrollText,
  KeyRound,
  MailCheck,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { TextInput } from "@/src/ui/TextInput";
import { Avatar } from "@/src/components/Avatar";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import { appAlert } from "@/src/ui/Dialog";
import {
  ManagedChild,
  PendingInvite,
  AuditEvent,
  fetchChildren,
  fetchActivity,
  updateRestrictions,
  setParentalPin,
  startViewOnly,
  minutesToLabel,
  resendChildInvite,
  cancelChildInvite,
  releaseChild,
} from "@/src/services/parental";
import { enterViewOnlySession } from "@/src/services/viewOnlySession";

export default function ParentalControlsScreen() {
  const styles = useStyles();
  const tc = useTheme().colors;
  const router = useRouter();

  const [children, setChildren] = useState<ManagedChild[]>([]);
  const [pending, setPending] = useState<PendingInvite[]>([]);
  const [hasPin, setHasPin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyChild, setBusyChild] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [activity, setActivity] = useState<Record<string, AuditEvent[]>>({});
  const [pinDraft, setPinDraft] = useState("");
  const [pinPrompt, setPinPrompt] = useState("");
  const [picking, setPicking] = useState<{ childId: string; which: "start" | "end" } | null>(
    null
  );

  const load = useCallback(() => {
    setLoading(true);
    fetchChildren()
      .then(({ children, pendingInvites, hasPin }) => {
        setChildren(children);
        setPending(pendingInvites);
        setHasPin(hasPin);
      })
      .catch(() => appAlert("Couldn't load", "Please try again."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  /** Any control change re-sends the PIN, because the server demands it. */
  const patch = async (child: ManagedChild, changes: any) => {
    setBusyChild(child._id);
    try {
      const updated = await updateRestrictions(child._id, {
        ...changes,
        pin: hasPin ? pinPrompt : undefined,
      });
      setChildren((prev) => prev.map((c) => (c._id === child._id ? updated : c)));
    } catch (err: any) {
      if (err?.response?.data?.needsPin) {
        appAlert(
          "PIN required",
          "Enter your parental PIN at the top of this screen, then try again."
        );
      } else {
        appAlert("Couldn't update", err?.response?.data?.message || "Please try again.");
      }
    } finally {
      setBusyChild(null);
    }
  };

  const savePin = async () => {
    if (!/^\d{4,6}$/.test(pinDraft)) {
      appAlert("Invalid PIN", "Choose a 4–6 digit PIN.");
      return;
    }
    try {
      await setParentalPin(pinDraft);
      setHasPin(true);
      setPinPrompt(pinDraft);
      setPinDraft("");
      appAlert("PIN saved", "You'll need this PIN to change controls or leave view-only mode.");
    } catch {
      appAlert("Couldn't save", "Please try again.");
    }
  };

  const openViewOnly = async (child: ManagedChild) => {
    appAlert(
      `View ${child.firstName || "this account"} in view-only mode?`,
      "You'll see their account exactly as they do, but you can't send, post or change anything. Your own account stays signed in.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Start",
          onPress: async () => {
            setBusyChild(child._id);
            try {
              const { token } = await startViewOnly(
                child._id,
                hasPin ? pinPrompt : undefined
              );
              const ok = await enterViewOnlySession(token, child);
              if (!ok) {
                appAlert("Couldn't start", "Please try again.");
                return;
              }
              router.replace("/(tabs)/home");
            } catch (err: any) {
              if (err?.response?.data?.needsPin) {
                appAlert("PIN required", "Enter your parental PIN above, then try again.");
              } else {
                appAlert(
                  "Couldn't start",
                  err?.response?.data?.message || "Please try again."
                );
              }
            } finally {
              setBusyChild(null);
            }
          },
        },
      ]
    );
  };

  const resendInvite = async (p: PendingInvite) => {
    try {
      appAlert("Code sent", await resendChildInvite(p._id));
    } catch (err: any) {
      appAlert("Couldn't resend", err?.response?.data?.message || "Please try again.");
      load();
    }
  };

  const cancelInvite = (p: PendingInvite) =>
    appAlert("Cancel this invite?", `The code sent to ${p.email} will stop working.`, [
      { text: "Keep", style: "cancel" },
      {
        text: "Cancel invite",
        style: "destructive",
        onPress: async () => {
          try {
            await cancelChildInvite(p._id);
          } catch {}
          setPending((prev) => prev.filter((x) => x._id !== p._id));
        },
      },
    ]);

  const release = (child: ManagedChild) =>
    appAlert(
      `Turn off parental controls for ${child.firstName || "this account"}?`,
      "Every limit is removed and the account becomes independent, as if they'd turned 18. To manage it again you'd have to add them again.",
      [
        { text: "Keep controls", style: "cancel" },
        {
          text: "Turn off",
          style: "destructive",
          onPress: async () => {
            setBusyChild(child._id);
            try {
              await releaseChild(child._id, hasPin ? pinPrompt : undefined);
              setChildren((prev) => prev.filter((c) => c._id !== child._id));
            } catch (err: any) {
              appAlert(
                err?.response?.data?.needsPin ? "PIN required" : "Couldn't turn off",
                err?.response?.data?.needsPin
                  ? "Enter your parental PIN at the top of this screen, then try again."
                  : err?.response?.data?.message || "Please try again."
              );
            } finally {
              setBusyChild(null);
            }
          },
        },
      ]
    );

  const toggleActivity = async (child: ManagedChild) => {
    const next = expanded === child._id ? null : child._id;
    setExpanded(next);
    if (next && !activity[child._id]) {
      try {
        const events = await fetchActivity(child._id);
        setActivity((prev) => ({ ...prev, [child._id]: events }));
      } catch {
        /* the list just stays empty */
      }
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft size={24} color={tc.text} />
        </TouchableOpacity>
        <AppText type="bold" style={styles.headerTitle}>
          Parental Controls
        </AppText>
        <TouchableOpacity
          onPress={() => router.push("/(routers)/profile/add-child" as any)}
          style={styles.addBtn}
          accessibilityLabel="Add a child"
        >
          <UserPlus size={18} color="#1A1A1A" />
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator color={tc.primary} style={{ marginTop: 40 }} />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: 48 }}
          keyboardShouldPersistTaps="handled"
        >
          {/* PIN */}
          <View style={styles.card}>
            <View style={styles.cardHead}>
              <KeyRound size={17} color={tc.primary} />
              <AppText type="bold" style={styles.cardTitle}>
                Parental PIN
              </AppText>
            </View>
            <AppText style={styles.cardDesc}>
              {hasPin
                ? "Enter your PIN here to unlock changes on this screen."
                : "Set a PIN so only you can change controls or leave view-only mode."}
            </AppText>
            {hasPin ? (
              <TextInput
                value={pinPrompt}
                onChangeText={setPinPrompt}
                placeholder="Enter PIN"
                placeholderTextColor={tc.placeholder}
                keyboardType="number-pad"
                secureTextEntry
                maxLength={6}
                style={styles.input}
              />
            ) : (
              <View style={styles.pinRow}>
                <TextInput
                  value={pinDraft}
                  onChangeText={setPinDraft}
                  placeholder="4–6 digits"
                  placeholderTextColor={tc.placeholder}
                  keyboardType="number-pad"
                  secureTextEntry
                  maxLength={6}
                  style={[styles.input, { flex: 1 }]}
                />
                <TouchableOpacity style={styles.smallBtn} onPress={savePin}>
                  <AppText type="bold" style={styles.smallBtnText}>
                    Save
                  </AppText>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {/* Pending invites */}
          {pending.length > 0 && (
            <View style={styles.card}>
              <View style={styles.cardHead}>
                <MailCheck size={17} color={tc.warning} />
                <AppText type="bold" style={styles.cardTitle}>
                  Waiting for verification
                </AppText>
              </View>
              {pending.map((p) => (
                <View key={p._id} style={{ marginTop: 8 }}>
                  <AppText style={styles.pendingLine}>
                    {p.email}
                    {p.childAgeAtSetup ? ` · age ${p.childAgeAtSetup}` : ""} — code sent
                  </AppText>
                  <View style={{ flexDirection: "row", gap: 18, marginTop: 4 }}>
                    <TouchableOpacity onPress={() => resendInvite(p)} hitSlop={8}>
                      <AppText type="bold" style={styles.actionText}>
                        Resend code
                      </AppText>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => cancelInvite(p)} hitSlop={8}>
                      <AppText type="bold" style={[styles.actionText, { color: tc.danger }]}>
                        Cancel
                      </AppText>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>
          )}

          {children.length === 0 && pending.length === 0 && (
            <View style={styles.empty}>
              <ShieldCheck size={26} color={tc.textMuted} />
              <AppText type="bold" style={styles.emptyTitle}>
                No children added
              </AppText>
              <AppText style={styles.emptyText}>
                Add a child with their email and age. They'll get a code to verify, then
                you can manage what they can do.
              </AppText>
            </View>
          )}

          {children.map((child) => {
            const r = child.restrictions || ({} as any);
            const quiet = r.quietHours || { enabled: false, startMinute: 1260, endMinute: 420 };
            const busy = busyChild === child._id;
            return (
              <View key={child._id} style={styles.childCard}>
                <View style={styles.childHead}>
                  <Avatar
                    profilePicture={child.profilePicture}
                    avatarConfig={child.avatarConfig}
                    size={44}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AppText type="bold" style={styles.childName} numberOfLines={1}>
                      {[child.firstName, child.lastName].filter(Boolean).join(" ") ||
                        child.email}
                    </AppText>
                    <AppText style={styles.childMeta} numberOfLines={1}>
                      {child.age !== null ? `${child.age} years old` : "Age unknown"}
                      {child.onboardingComplete ? "" : " · setup not finished"}
                    </AppText>
                    {!!child.screenTime && (
                      <AppText style={styles.childMeta} numberOfLines={1}>
                        {child.quietHoursActive
                          ? "Quiet hours now · "
                          : child.screenTime.limitReached
                            ? "Limit reached · "
                            : ""}
                        {child.screenTime.usedMinutes} min today
                        {child.screenTime.limitMinutes
                          ? ` of ${child.screenTime.limitMinutes}`
                          : ""}
                      </AppText>
                    )}
                  </View>
                  {busy && <ActivityIndicator color={tc.primary} />}
                </View>

                {/* Safety toggles */}
                <ToggleLine
                  label="Block messages from strangers"
                  hint="Only family circle and trusted contacts can message them."
                  value={!!r.blockStrangerMessages}
                  disabled={busy}
                  onChange={(v) => patch(child, { blockStrangerMessages: v })}
                />
                <ToggleLine
                  label="Block calls from strangers"
                  hint="They can't receive or pick up calls from outside the circle."
                  value={!!r.blockStrangerCalls}
                  disabled={busy}
                  onChange={(v) => patch(child, { blockStrangerCalls: v })}
                />
                <ToggleLine
                  label="Invite-only groups"
                  hint="They can't join a group unless they're invited."
                  value={!!r.inviteOnlyGroups}
                  disabled={busy}
                  onChange={(v) => patch(child, { inviteOnlyGroups: v })}
                />
                <ToggleLine
                  label="Quiet hours"
                  hint={
                    quiet.enabled
                      ? `Messages and calls pause ${minutesToLabel(quiet.startMinute)} – ${minutesToLabel(quiet.endMinute)}.`
                      : "Pause messages and calls overnight."
                  }
                  value={!!quiet.enabled}
                  disabled={busy}
                  onChange={(v) =>
                    patch(child, { quietHours: { ...quiet, enabled: v } })
                  }
                />

                {quiet.enabled && (
                  <View style={styles.quietRow}>
                    <TouchableOpacity
                      style={styles.timeChip}
                      onPress={() => setPicking({ childId: child._id, which: "start" })}
                    >
                      <Clock size={14} color={tc.textMuted} />
                      <AppText style={styles.timeText}>
                        From {minutesToLabel(quiet.startMinute)}
                      </AppText>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.timeChip}
                      onPress={() => setPicking({ childId: child._id, which: "end" })}
                    >
                      <Clock size={14} color={tc.textMuted} />
                      <AppText style={styles.timeText}>
                        To {minutesToLabel(quiet.endMinute)}
                      </AppText>
                    </TouchableOpacity>
                  </View>
                )}

                {picking?.childId === child._id && (
                  <ThemedDateTimePicker
                    value={(() => {
                      const base = new Date();
                      const mins =
                        picking.which === "start" ? quiet.startMinute : quiet.endMinute;
                      base.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
                      return base;
                    })()}
                    mode="time"
                    display={Platform.OS === "ios" ? "spinner" : "default"}
                    onChange={(_e, date) => {
                      const which = picking.which;
                      setPicking(null);
                      if (!date) return;
                      const minutes = date.getHours() * 60 + date.getMinutes();
                      patch(child, {
                        quietHours: {
                          ...quiet,
                          [which === "start" ? "startMinute" : "endMinute"]: minutes,
                        },
                      });
                    }}
                  />
                )}

                {/* Screen time */}
                <View style={styles.screenTimeRow}>
                  <AppText style={styles.toggleLabel}>Daily screen time</AppText>
                  <View style={styles.screenChips}>
                    {[0, 30, 60, 120, 180].map((m) => {
                      const active = (r.dailyScreenMinutes || 0) === m;
                      return (
                        <TouchableOpacity
                          key={m}
                          style={[styles.chip, active && styles.chipActive]}
                          disabled={busy}
                          onPress={() => patch(child, { dailyScreenMinutes: m })}
                        >
                          <AppText
                            style={[styles.chipText, active && styles.chipTextActive]}
                          >
                            {m === 0 ? "Off" : `${m}m`}
                          </AppText>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {/* Actions */}
                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={styles.actionBtn}
                    onPress={() => openViewOnly(child)}
                    disabled={busy}
                  >
                    <Eye size={16} color={tc.primary} />
                    <AppText type="bold" style={styles.actionText}>
                      View only
                    </AppText>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.actionBtn}
                    onPress={() => toggleActivity(child)}
                  >
                    <ScrollText size={16} color={tc.primary} />
                    <AppText type="bold" style={styles.actionText}>
                      {expanded === child._id ? "Hide activity" : "Activity"}
                    </AppText>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  onPress={() => release(child)}
                  disabled={busy}
                  style={{ alignSelf: "center", paddingVertical: 10 }}
                >
                  <AppText style={[styles.childMeta, { color: tc.danger }]}>
                    Turn off parental controls
                  </AppText>
                </TouchableOpacity>

                {expanded === child._id && (
                  <View style={styles.activityWrap}>
                    {(activity[child._id] || []).length === 0 ? (
                      <AppText style={styles.activityEmpty}>Nothing logged yet.</AppText>
                    ) : (
                      (activity[child._id] || []).map((e) => (
                        <View key={e._id} style={styles.activityRow}>
                          <View style={styles.activityDot} />
                          <View style={{ flex: 1 }}>
                            <AppText style={styles.activityText}>{e.summary}</AppText>
                            <AppText style={styles.activityTime}>
                              {new Date(e.createdAt).toLocaleString()}
                            </AppText>
                          </View>
                        </View>
                      ))
                    )}
                  </View>
                )}
              </View>
            );
          })}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function ToggleLine({
  label,
  hint,
  value,
  onChange,
  disabled,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const styles = useStyles();
  const tc = useTheme().colors;
  return (
    <View style={styles.toggleRow}>
      <View style={{ flex: 1 }}>
        <AppText style={styles.toggleLabel}>{label}</AppText>
        <AppText style={styles.toggleHint}>{hint}</AppText>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: tc.primary, false: tc.border }}
      />
    </View>
  );
}

const useStyles = makeThemedStyles((c) => ({
  container: { flex: 1, backgroundColor: c.background },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  backBtn: { padding: 8, width: 40 },
  headerTitle: { fontSize: 17, color: c.text },
  addBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: c.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  card: {
    backgroundColor: c.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    padding: 14,
    marginBottom: 12,
  },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardTitle: { fontSize: 14.5, color: c.text },
  cardDesc: { fontSize: 12.5, color: c.textMuted, marginTop: 4, lineHeight: 18 },
  input: {
    backgroundColor: c.inputBackground,
    color: c.text,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14.5,
    marginTop: 10,
  },
  pinRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  smallBtn: {
    backgroundColor: c.primary,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
    marginTop: 10,
  },
  smallBtnText: { color: "#1A1A1A", fontSize: 13.5 },
  pendingLine: { fontSize: 13, color: c.textSecondary, marginTop: 6 },
  empty: { alignItems: "center", paddingHorizontal: 24, paddingVertical: 40, gap: 8 },
  emptyTitle: { fontSize: 16, color: c.text },
  emptyText: { fontSize: 13.5, color: c.textMuted, textAlign: "center", lineHeight: 19 },
  childCard: {
    backgroundColor: c.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.border,
    padding: 14,
    marginBottom: 14,
  },
  childHead: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 6 },
  childName: { fontSize: 15.5, color: c.text },
  childMeta: { fontSize: 12.5, color: c.textMuted, marginTop: 2 },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: c.border,
  },
  toggleLabel: { fontSize: 14, color: c.text },
  toggleHint: { fontSize: 11.5, color: c.textMuted, marginTop: 2, lineHeight: 16 },
  quietRow: { flexDirection: "row", gap: 8, paddingBottom: 6 },
  timeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
  },
  timeText: { fontSize: 12.5, color: c.text },
  screenTimeRow: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: c.border,
    gap: 8,
  },
  screenChips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  chipActive: { backgroundColor: c.primary, borderColor: c.primary },
  chipText: { fontSize: 12.5, color: c.text },
  chipTextActive: { color: "#1A1A1A" },
  actionRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },
  actionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  actionText: { fontSize: 13, color: c.text },
  activityWrap: { marginTop: 12, gap: 10 },
  activityEmpty: { fontSize: 12.5, color: c.textMuted },
  activityRow: { flexDirection: "row", gap: 10 },
  activityDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: c.primary,
    marginTop: 5,
  },
  activityText: { fontSize: 13, color: c.text, lineHeight: 18 },
  activityTime: { fontSize: 11, color: c.textMuted, marginTop: 2 },
}));
