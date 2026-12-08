import React, { useState } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  KeyboardAvoidingView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ThemedDateTimePicker } from "@/src/ui/ThemedDateTimePicker";
import { ChevronLeft, Calendar, MailCheck } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { TextInput } from "@/src/ui/TextInput";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import { appAlert } from "@/src/ui/Dialog";
import { inviteChild } from "@/src/services/parental";

type AgeMode = "age" | "dob";

export default function AddChildScreen() {
  const styles = useStyles();
  const tc = useTheme().colors;
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [mode, setMode] = useState<AgeMode>("age");
  const [age, setAge] = useState("");
  const [dob, setDob] = useState<Date | null>(null);
  const [picking, setPicking] = useState(false);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const submit = async () => {
    const trimmed = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(trimmed)) {
      appAlert("Check the email", "Enter the child's email address.");
      return;
    }

    // Age is mandatory — it's what decides minor status and 18+ graduation.
    let payloadAge: number | undefined;
    let payloadDob: string | undefined;
    if (mode === "age") {
      const parsed = Number(age);
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 17) {
        appAlert(
          "Age required",
          "Enter the child's age in years (1–17). At 18 an account can't be managed."
        );
        return;
      }
      payloadAge = parsed;
    } else {
      if (!dob) {
        appAlert("Date of birth required", "Pick the child's date of birth.");
        return;
      }
      payloadDob = dob.toISOString();
    }

    setSending(true);
    try {
      const result = await inviteChild({
        email: trimmed,
        firstName: firstName.trim() || undefined,
        age: payloadAge,
        dateOfBirth: payloadDob,
      });
      setSentTo(result.email || trimmed);
    } catch (err: any) {
      appAlert(
        "Couldn't send the code",
        err?.response?.data?.message || "Please try again."
      );
    } finally {
      setSending(false);
    }
  };

  if (sentTo) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <ChevronLeft size={24} color={tc.text} />
          </TouchableOpacity>
          <AppText type="bold" style={styles.headerTitle}>
            Code sent
          </AppText>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.doneWrap}>
          <View style={styles.doneIcon}>
            <MailCheck size={28} color={tc.primary} />
          </View>
          <AppText type="bold" style={styles.doneTitle}>
            Check their email
          </AppText>
          <AppText style={styles.doneText}>
            We've sent a 6-digit code to {sentTo}. They'll enter it in Kokohor to verify
            their email, then finish setting up their name and picture.
          </AppText>
          <AppText style={styles.doneHint}>
            The code expires in 15 minutes. You can resend it from Parental Controls.
          </AppText>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => router.replace("/(routers)/profile/parental-controls" as any)}
          >
            <AppText type="bold" style={styles.primaryBtnText}>
              Back to Parental Controls
            </AppText>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft size={24} color={tc.text} />
        </TouchableOpacity>
        <AppText type="bold" style={styles.headerTitle}>
          Add a Child
        </AppText>
        <View style={{ width: 40 }} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={styles.form}
          keyboardShouldPersistTaps="handled"
        >
          <AppText style={styles.intro}>
            We'll email your child a verification code. Their age is required — it's
            what sets their safety limits and when their account becomes independent
            at 18.
          </AppText>

          <AppText style={styles.label}>CHILD'S EMAIL</AppText>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="child@example.com"
            placeholderTextColor={tc.placeholder}
            autoCapitalize="none"
            keyboardType="email-address"
            style={styles.input}
          />

          <AppText style={styles.label}>FIRST NAME (OPTIONAL)</AppText>
          <TextInput
            value={firstName}
            onChangeText={setFirstName}
            placeholder="They can change this later"
            placeholderTextColor={tc.placeholder}
            style={styles.input}
          />

          <AppText style={styles.label}>AGE</AppText>
          <View style={styles.modeRow}>
            <TouchableOpacity
              style={[styles.modeChip, mode === "age" && styles.modeChipActive]}
              onPress={() => setMode("age")}
            >
              <AppText
                style={[styles.modeText, mode === "age" && styles.modeTextActive]}
              >
                Enter age
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modeChip, mode === "dob" && styles.modeChipActive]}
              onPress={() => setMode("dob")}
            >
              <AppText
                style={[styles.modeText, mode === "dob" && styles.modeTextActive]}
              >
                Date of birth
              </AppText>
            </TouchableOpacity>
          </View>

          {mode === "age" ? (
            <TextInput
              value={age}
              onChangeText={setAge}
              placeholder="e.g. 12"
              placeholderTextColor={tc.placeholder}
              keyboardType="number-pad"
              maxLength={2}
              style={styles.input}
            />
          ) : (
            <>
              <TouchableOpacity style={styles.dateRow} onPress={() => setPicking(true)}>
                <Calendar size={17} color={tc.textMuted} />
                <AppText style={styles.dateValue}>
                  {dob ? dob.toLocaleDateString() : "Pick a date"}
                </AppText>
              </TouchableOpacity>
              {picking && (
                <ThemedDateTimePicker
                  value={dob || new Date(Date.now() - 10 * 365.25 * 24 * 3600 * 1000)}
                  mode="date"
                  maximumDate={new Date()}
                  display={Platform.OS === "ios" ? "spinner" : "default"}
                  onChange={(_e, date) => {
                    setPicking(Platform.OS === "ios");
                    if (date) setDob(date);
                    if (Platform.OS !== "ios") setPicking(false);
                  }}
                />
              )}
              {Platform.OS === "ios" && picking && (
                <TouchableOpacity
                  style={styles.doneBtn}
                  onPress={() => setPicking(false)}
                >
                  <AppText type="bold" style={{ color: tc.primary }}>
                    Done
                  </AppText>
                </TouchableOpacity>
              )}
            </>
          )}

          <AppText style={styles.note}>
            Date of birth is more accurate — with it, the account graduates on their
            actual 18th birthday.
          </AppText>

          <TouchableOpacity
            style={[styles.primaryBtn, sending && { opacity: 0.6 }]}
            onPress={submit}
            disabled={sending}
          >
            {sending ? (
              <ActivityIndicator color="#1A1A1A" />
            ) : (
              <AppText type="bold" style={styles.primaryBtnText}>
                Send verification code
              </AppText>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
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
  form: { padding: 16, paddingBottom: 48 },
  intro: { fontSize: 13.5, color: c.textMuted, lineHeight: 19 },
  label: {
    fontSize: 11,
    letterSpacing: 1,
    color: c.textMuted,
    marginTop: 20,
    marginBottom: 8,
  },
  input: {
    backgroundColor: c.inputBackground,
    color: c.text,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  modeRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
  modeChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  modeChipActive: { backgroundColor: c.primary, borderColor: c.primary },
  modeText: { fontSize: 13, color: c.text },
  modeTextActive: { color: "#1A1A1A" },
  dateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
  },
  dateValue: { fontSize: 14.5, color: c.text },
  doneBtn: { alignSelf: "flex-end", padding: 10 },
  note: { fontSize: 12, color: c.textMuted, marginTop: 10, lineHeight: 17 },
  primaryBtn: {
    backgroundColor: c.primary,
    height: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 26,
  },
  primaryBtnText: { color: "#1A1A1A", fontSize: 15 },
  doneWrap: { alignItems: "center", paddingHorizontal: 28, paddingTop: 40, gap: 10 },
  doneIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  doneTitle: { fontSize: 18, color: c.text },
  doneText: { fontSize: 14, color: c.textSecondary, textAlign: "center", lineHeight: 20 },
  doneHint: { fontSize: 12.5, color: c.textMuted, textAlign: "center", marginTop: 4 },
}));
