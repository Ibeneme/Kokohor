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
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row items-center justify-between px-3 py-2.5">
        <TouchableOpacity onPress={() => router.back()} className="p-2 w-10">
          <ChevronLeft size={24} color={tc.text} />
        </TouchableOpacity>
        <AppText type="bold" className="text-[17px] text-text">
          Parental Controls
        </AppText>
        <TouchableOpacity
          onPress={() => router.push("/(routers)/profile/add-child" as any)}
          className="w-9 h-9 rounded-[18px] bg-primary items-center justify-center"
          accessibilityLabel="Add a child"
        >
          <UserPlus size={18} color="#1A1A1A" />
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator color={tc.primary} style={{ marginTop: 40 }} />
      ) : (
        <ScrollView
          contentContainerClassName="p-4 pb-12"
          keyboardShouldPersistTaps="handled"
        >
          {/* PIN */}
          <View className="bg-card rounded-[16px] border border-border p-3.5 mb-3">
            <View className="flex-row items-center gap-2">
              <KeyRound size={17} color={tc.primary} />
              <AppText type="bold" className="text-[14.5px] text-text">
                Parental PIN
              </AppText>
            </View>
            <AppText className="text-[12.5px] text-text-muted mt-1 leading-[18px]">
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
                className="bg-input-background text-text rounded-[12px] px-3.5 py-2.5 text-[14.5px] mt-2.5"
              />
            ) : (
              <View className="flex-row items-center gap-2">
                <TextInput
                  value={pinDraft}
                  onChangeText={setPinDraft}
                  placeholder="4–6 digits"
                  placeholderTextColor={tc.placeholder}
                  keyboardType="number-pad"
                  secureTextEntry
                  maxLength={6}
                  className="bg-input-background text-text rounded-[12px] px-3.5 py-2.5 text-[14.5px] mt-2.5 flex-1"
                />
                <TouchableOpacity className="bg-primary px-4 py-[11px] rounded-[12px] mt-2.5" onPress={savePin}>
                  <AppText type="bold" className="text-[#1A1A1A] text-[13.5px]">
                    Save
                  </AppText>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {/* Pending invites */}
          {pending.length > 0 && (
            <View className="bg-card rounded-[16px] border border-border p-3.5 mb-3">
              <View className="flex-row items-center gap-2">
                <MailCheck size={17} color={tc.warning} />
                <AppText type="bold" className="text-[14.5px] text-text">
                  Waiting for verification
                </AppText>
              </View>
              {pending.map((p) => (
                <View key={p._id} className="mt-2">
                  <AppText className="text-[13px] text-text-secondary mt-1.5">
                    {p.email}
                    {p.childAgeAtSetup ? ` · age ${p.childAgeAtSetup}` : ""} — code sent
                  </AppText>
                  <View className="flex-row gap-4.5 mt-1">
                    <TouchableOpacity onPress={() => resendInvite(p)} hitSlop={8}>
                      <AppText type="bold" className="text-[13px] text-text">
                        Resend code
                      </AppText>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => cancelInvite(p)} hitSlop={8}>
                      <AppText type="bold" className="text-[13px] text-text" style={{ color: tc.danger }}>
                        Cancel
                      </AppText>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>
          )}

          {children.length === 0 && pending.length === 0 && (
            <View className="items-center px-6 py-10 gap-2">
              <ShieldCheck size={26} color={tc.textMuted} />
              <AppText type="bold" className="text-[16px] text-text">
                No children added
              </AppText>
              <AppText className="text-[13.5px] text-text-muted text-center leading-[19px]">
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
              <View key={child._id} className="bg-card rounded-[18px] border border-border p-3.5 mb-3.5">
                <View className="flex-row items-center gap-3 mb-1.5">
                  <Avatar
                    profilePicture={child.profilePicture}
                    avatarConfig={child.avatarConfig}
                    size={44}
                  />
                  <View className="flex-1 min-w-0">
                    <AppText type="bold" className="text-[15.5px] text-text" numberOfLines={1}>
                      {[child.firstName, child.lastName].filter(Boolean).join(" ") ||
                        child.email}
                    </AppText>
                    <AppText className="text-[12.5px] text-text-muted mt-0.5" numberOfLines={1}>
                      {child.age !== null ? `${child.age} years old` : "Age unknown"}
                      {child.onboardingComplete ? "" : " · setup not finished"}
                    </AppText>
                    {!!child.screenTime && (
                      <AppText className="text-[12.5px] text-text-muted mt-0.5" numberOfLines={1}>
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
                  <View className="flex-row gap-2 pb-1.5">
                    <TouchableOpacity
                      className="flex-row items-center gap-1.5 px-3 py-2 rounded-[12px] bg-surface border border-border"
                      onPress={() => setPicking({ childId: child._id, which: "start" })}
                    >
                      <Clock size={14} color={tc.textMuted} />
                      <AppText className="text-[12.5px] text-text">
                        From {minutesToLabel(quiet.startMinute)}
                      </AppText>
                    </TouchableOpacity>
                    <TouchableOpacity
                      className="flex-row items-center gap-1.5 px-3 py-2 rounded-[12px] bg-surface border border-border"
                      onPress={() => setPicking({ childId: child._id, which: "end" })}
                    >
                      <Clock size={14} color={tc.textMuted} />
                      <AppText className="text-[12.5px] text-text">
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
                <View className="pt-2.5 border-t border-t-border gap-2">
                  <AppText className="text-[14px] text-text">Daily screen time</AppText>
                  <View className="flex-row flex-wrap gap-2">
                    {[0, 30, 60, 120, 180].map((m) => {
                      const active = (r.dailyScreenMinutes || 0) === m;
                      return (
                        <TouchableOpacity
                          key={m}
                          className={`px-[13px] py-[7px] rounded-[11px] border ${active ? "border-primary bg-primary" : "border-border bg-surface"}`}
                          disabled={busy}
                          onPress={() => patch(child, { dailyScreenMinutes: m })}
                        >
                          <AppText
                            className={`text-[12.5px] ${active ? "text-[#1A1A1A]" : "text-text"}`}
                          >
                            {m === 0 ? "Off" : `${m}m`}
                          </AppText>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {/* Actions */}
                <View className="flex-row gap-2.5 mt-3.5">
                  <TouchableOpacity
                    className="flex-1 flex-row items-center justify-center gap-[7px] py-[11px] rounded-[12px] border border-border bg-surface"
                    onPress={() => openViewOnly(child)}
                    disabled={busy}
                  >
                    <Eye size={16} color={tc.primary} />
                    <AppText type="bold" className="text-[13px] text-text">
                      View only
                    </AppText>
                  </TouchableOpacity>
                  <TouchableOpacity
                    className="flex-1 flex-row items-center justify-center gap-[7px] py-[11px] rounded-[12px] border border-border bg-surface"
                    onPress={() => toggleActivity(child)}
                  >
                    <ScrollText size={16} color={tc.primary} />
                    <AppText type="bold" className="text-[13px] text-text">
                      {expanded === child._id ? "Hide activity" : "Activity"}
                    </AppText>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  onPress={() => release(child)}
                  disabled={busy}
                  className="self-center py-2.5"
                >
                  <AppText className="text-[12.5px] text-text-muted mt-0.5" style={{ color: tc.danger }}>
                    Turn off parental controls
                  </AppText>
                </TouchableOpacity>

                {expanded === child._id && (
                  <View className="mt-3 gap-2.5">
                    {(activity[child._id] || []).length === 0 ? (
                      <AppText className="text-[12.5px] text-text-muted">Nothing logged yet.</AppText>
                    ) : (
                      (activity[child._id] || []).map((e) => (
                        <View key={e._id} className="flex-row gap-2.5">
                          <View className="w-[7px] h-[7px] rounded-[4px] bg-primary mt-[5px]" />
                          <View className="flex-1">
                            <AppText className="text-[13px] text-text leading-[18px]">{e.summary}</AppText>
                            <AppText className="text-[11px] text-text-muted mt-0.5">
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
  const tc = useTheme().colors;
  return (
    <View className="flex-row items-center gap-3 py-2.5 border-t border-t-border">
      <View className="flex-1">
        <AppText className="text-[14px] text-text">{label}</AppText>
        <AppText className="text-[11.5px] text-text-muted mt-0.5 leading-[16px]">{hint}</AppText>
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
