import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Switch, TouchableOpacity, View } from "react-native";
import { useDispatch, useSelector } from "react-redux";
import { KeyRound, LockKeyhole, RotateCcw, ShieldCheck, X } from "lucide-react-native";
import { Modal } from "@/src/ui/AppModal";
import { TextInput } from "@/src/ui/TextInput";
import { AppText } from "@/src/ui/AppText";
import { appAlert } from "@/src/ui/Dialog";
import { useTheme } from "@/src/contexts/ThemeProvider";
import type { AppDispatch, RootState } from "@/src/redux/store";
import { editUserPasscode, fetchUserProfile } from "@/src/redux/slices/userSlice";
import axiosInstance from "@/src/redux/services/axiosInstance";
import SecurityPasscodeScreen from "@/app/(routers)/family/security-passcode";
import { markVaultUnlocked } from "@/src/services/vaultLock";

type Step =
  | { kind: "menu" }
  | { kind: "notesOff" }
  | { kind: "change"; stage: "current" | "new" | "confirm"; current: string; next: string };

/**
 * Passcode settings, shared by Personal Notes and Safety Net.
 *
 * - Set up a passcode, change it (needs the current one) or reset it with
 *   the security question (the existing "Forgot passcode" flow).
 * - From Notes only: turn the passcode off for Notes. Safety Net always
 *   keeps it. Turning it off needs the passcode; the server checks it too.
 */
export default function PasscodeSettingsSheet({
  visible,
  onClose,
  showNotesToggle = false,
}: {
  visible: boolean;
  onClose: () => void;
  showNotesToggle?: boolean;
}) {
  const tc = useTheme().colors;
  const dispatch = useDispatch<AppDispatch>();
  const user = useSelector((s: RootState) => s.user.user);
  const hasPasscode = Boolean(user?.passcode != null && user.passcode !== "");
  const notesLocked = user?.notesLockEnabled !== false;

  const [step, setStep] = useState<Step>({ kind: "menu" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [flow, setFlow] = useState<null | "setup" | "forgot">(null);

  useEffect(() => {
    if (visible) reset();
  }, [visible]);

  function reset() {
    setStep({ kind: "menu" });
    setCode("");
    setError("");
    setBusy(false);
  }

  const setNotesLock = async (enabled: boolean, passcode?: string) => {
    setBusy(true);
    setError("");
    try {
      const res = await axiosInstance.patch("/users/notes-lock", { enabled, passcode });
      await dispatch(fetchUserProfile() as any);
      reset();
      appAlert(enabled ? "Notes locked" : "Notes unlocked", res.data?.message || "Saved.");
    } catch (err: any) {
      setError(err?.response?.data?.message || "Couldn't save. Please try again.");
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  const onNotesToggle = (value: boolean) => {
    if (value) return setNotesLock(true);
    if (!hasPasscode) return setNotesLock(false);
    setCode("");
    setError("");
    setStep({ kind: "notesOff" });
  };

  const submitChange = async (s: Extract<Step, { kind: "change" }>) => {
    if (code.length !== 6) return setError("Enter all 6 digits.");
    setError("");
    if (s.stage === "current") return (setStep({ ...s, stage: "new", current: code }), setCode(""));
    if (s.stage === "new") {
      if (code === s.current) return setError("Pick a passcode different from your current one.");
      return (setStep({ ...s, stage: "confirm", next: code }), setCode(""));
    }
    if (code !== s.next) {
      setCode("");
      return setError("Those don't match. Enter the new passcode again.");
    }
    setBusy(true);
    try {
      await dispatch(editUserPasscode({ currentPasscode: s.current, newPasscode: s.next })).unwrap();
      await dispatch(fetchUserProfile() as any);
      markVaultUnlocked();
      reset();
      appAlert("Passcode changed", "Use your new passcode for Safety Net and Notes.");
    } catch (msg: any) {
      // Wrong current passcode: start again from the top.
      setStep({ kind: "change", stage: "current", current: "", next: "" });
      setCode("");
      setError(typeof msg === "string" ? msg : "Couldn't change the passcode.");
    } finally {
      setBusy(false);
    }
  };

  const codeEntry = (title: string, hint: string, cta: string, onSubmit: () => void) => (
    <View>
      <AppText type="bold" className="text-[20px] mb-1.5 pr-7.5" style={{ color: tc.text }}>
        {title}
      </AppText>
      <AppText className="text-[14px] leading-[20px] mb-3.5" style={{ color: tc.textMuted }}>{hint}</AppText>
      <TextInput
        value={code}
        onChangeText={(v: string) => setCode(v.replace(/\D/g, "").slice(0, 6))}
        keyboardType="number-pad"
        secureTextEntry
        autoFocus
        maxLength={6}
        placeholder="••••••"
        placeholderTextColor={tc.placeholder}
        className="rounded-[16px] text-[24px] tracking-[10px] text-center py-3.5 mb-2.5"
        style={{ backgroundColor: tc.surfaceAlt, color: tc.text }}
        onSubmitEditing={onSubmit}
      />
      {!!error && <AppText className="text-[13px] mb-2.5" style={{ color: tc.danger }}>{error}</AppText>}
      <TouchableOpacity
        className={`rounded-[999px] py-[15px] items-center mt-1 ${(busy || code.length !== 6) ? "opacity-50" : ""}`}
        style={{ backgroundColor: tc.primary }}
        disabled={busy || code.length !== 6}
        onPress={onSubmit}
      >
        {busy ? (
          <ActivityIndicator color={tc.primaryText} />
        ) : (
          <AppText type="bold" className="text-[15px]" style={{ color: tc.primaryText }}>
            {cta}
          </AppText>
        )}
      </TouchableOpacity>
      <TouchableOpacity onPress={reset} className="items-center py-3.5">
        <AppText style={{ color: tc.textMuted }}>Back</AppText>
      </TouchableOpacity>
    </View>
  );

  const row = (icon: React.ReactNode, title: string, desc: string, onPress?: () => void, right?: React.ReactNode) => (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.row, { borderBottomColor: tc.divider }, pressed && onPress ? { opacity: 0.6 } : null]}
    >
      <View className="w-9.5 h-9.5 rounded-[19px] items-center justify-center" style={{ backgroundColor: tc.surfaceAlt }}>{icon}</View>
      <View className="flex-1">
        <AppText type="bold" className="text-[15px]" style={{ color: tc.text }}>
          {title}
        </AppText>
        <AppText className="text-[13px] mt-0.5" style={{ color: tc.textMuted }}>{desc}</AppText>
      </View>
      {right}
    </Pressable>
  );

  let body: React.ReactNode;
  if (step.kind === "notesOff") {
    body = codeEntry(
      "Turn off the Notes lock",
      "Enter your passcode. Notes will open without it; Safety Net will still ask.",
      "Turn off",
      () => (code.length === 6 ? setNotesLock(false, code) : setError("Enter all 6 digits."))
    );
  } else if (step.kind === "change") {
    const copy = {
      current: ["Change passcode", "Enter your current passcode.", "Continue"],
      new: ["New passcode", "Choose a new 6-digit passcode.", "Continue"],
      confirm: ["Confirm new passcode", "Enter the new passcode again.", "Save passcode"],
    }[step.stage];
    body = codeEntry(copy[0], copy[1], copy[2], () => submitChange(step));
  } else {
    const iconColor = tc.text;
    body = (
      <View>
        <AppText type="bold" className="text-[20px] mb-1.5 pr-7.5" style={{ color: tc.text }}>
          Passcode settings
        </AppText>
        <AppText className="text-[14px] leading-[20px] mb-3.5" style={{ color: tc.textMuted }}>
          One passcode protects Safety Net and Personal Notes.
        </AppText>
        {!hasPasscode ? (
          row(<KeyRound size={18} color={iconColor} />, "Set up a passcode", "Create a 6-digit passcode and a backup question.", () => setFlow("setup"))
        ) : (
          <>
            {row(<KeyRound size={18} color={iconColor} />, "Change passcode", "You'll need your current passcode.", () => {
              setCode("");
              setError("");
              setStep({ kind: "change", stage: "current", current: "", next: "" });
            })}
            {row(<RotateCcw size={18} color={iconColor} />, "Forgot passcode?", "Reset it by answering your security question.", () => setFlow("forgot"))}
          </>
        )}
        {showNotesToggle &&
          row(
            <LockKeyhole size={18} color={iconColor} />,
            "Lock Notes with passcode",
            notesLocked ? "Notes ask for your passcode." : "Notes open without a passcode.",
            undefined,
            busy ? (
              <ActivityIndicator color={tc.primary} />
            ) : (
              <Switch
                value={notesLocked}
                onValueChange={onNotesToggle}
                trackColor={{ true: tc.primary, false: tc.border }}
                thumbColor="#FFFFFF"
              />
            )
          )}
        {row(<ShieldCheck size={18} color={iconColor} />, "Safety Net is always locked", "It asks for your passcode every time, whatever the Notes setting.")}
        {!!error && <AppText className="text-[13px] mb-2.5" style={{ color: tc.danger }}>{error}</AppText>}
      </View>
    );
  }

  return (
    <>
      <Modal visible={visible && !flow} transparent animationType="slide" onRequestClose={onClose}>
        <Pressable className="flex-1 bg-[rgba(0,0,0,0.4)]" onPress={onClose} />
        <View className="rounded-tl-[28px] rounded-tr-[28px] p-5.5 pb-9" style={{ backgroundColor: tc.card }}>
          <TouchableOpacity onPress={onClose} className="absolute right-4.5 top-4.5 z-2" hitSlop={10} accessibilityLabel="Close">
            <X size={20} color={tc.textMuted} />
          </TouchableOpacity>
          {body}
        </View>
      </Modal>

      {/* Setup and reset reuse the full passcode screen. */}
      <Modal visible={visible && !!flow} animationType="slide" onRequestClose={() => setFlow(null)}>
        {!!flow && (
          <SecurityPasscodeScreen
            startInForgot={flow === "forgot"}
            onSuccessUnlock={() => {
              markVaultUnlocked();
              setFlow(null);
              dispatch(fetchUserProfile() as any);
              appAlert(
                flow === "setup" ? "Passcode set" : "Passcode reset",
                "It now protects Safety Net and Notes."
              );
            }}
            onCancel={() => setFlow(null)}
          />
        )}
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
});
