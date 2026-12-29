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
import { appAlert } from "@/src/ui/Dialog";
import { inviteChild } from "@/src/services/parental";

type AgeMode = "age" | "dob";

export default function AddChildScreen() {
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
      <SafeAreaView className="flex-1 bg-background">
        <View className="flex-row items-center justify-between px-3 py-2.5">
          <TouchableOpacity onPress={() => router.back()} className="p-2 w-10">
            <ChevronLeft size={24} color={tc.text} />
          </TouchableOpacity>
          <AppText type="bold" className="text-[17px] text-text">
            Code sent
          </AppText>
          <View className="w-10" />
        </View>
        <View className="items-center px-7 pt-10 gap-2.5">
          <View className="w-16 h-16 rounded-[32px] bg-surface border border-border items-center justify-center mb-1.5">
            <MailCheck size={28} color={tc.primary} />
          </View>
          <AppText type="bold" className="text-[18px] text-text">
            Check their email
          </AppText>
          <AppText className="text-[14px] text-text-secondary text-center leading-[20px]">
            We've sent a 6-digit code to {sentTo}. They'll enter it in Kokohor to verify
            their email, then finish setting up their name and picture.
          </AppText>
          <AppText className="text-[12.5px] text-text-muted text-center mt-1">
            The code expires in 15 minutes. You can resend it from Parental Controls.
          </AppText>
          <TouchableOpacity
            className="bg-primary h-13 rounded-[14px] items-center justify-center mt-6.5"
            onPress={() => router.replace("/(routers)/profile/parental-controls" as any)}
          >
            <AppText type="bold" className="text-[#1A1A1A] text-[15px]">
              Back to Parental Controls
            </AppText>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row items-center justify-between px-3 py-2.5">
        <TouchableOpacity onPress={() => router.back()} className="p-2 w-10">
          <ChevronLeft size={24} color={tc.text} />
        </TouchableOpacity>
        <AppText type="bold" className="text-[17px] text-text">
          Add a Child
        </AppText>
        <View className="w-10" />
      </View>

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerClassName="p-4 pb-12"
          keyboardShouldPersistTaps="handled"
        >
          <AppText className="text-[13.5px] text-text-muted leading-[19px]">
            We'll email your child a verification code. Their age is required — it's
            what sets their safety limits and when their account becomes independent
            at 18.
          </AppText>

          <AppText className="text-[11px] tracking-[1px] text-text-muted mt-5 mb-2">CHILD'S EMAIL</AppText>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="child@example.com"
            placeholderTextColor={tc.placeholder}
            autoCapitalize="none"
            keyboardType="email-address"
            className="bg-input-background text-text rounded-[12px] px-3.5 py-3 text-[15px]"
          />

          <AppText className="text-[11px] tracking-[1px] text-text-muted mt-5 mb-2">FIRST NAME (OPTIONAL)</AppText>
          <TextInput
            value={firstName}
            onChangeText={setFirstName}
            placeholder="They can change this later"
            placeholderTextColor={tc.placeholder}
            className="bg-input-background text-text rounded-[12px] px-3.5 py-3 text-[15px]"
          />

          <AppText className="text-[11px] tracking-[1px] text-text-muted mt-5 mb-2">AGE</AppText>
          <View className="flex-row gap-2 mb-2.5">
            <TouchableOpacity
              className={`px-3.5 py-[9px] rounded-[12px] border ${mode === "age" ? "border-primary bg-primary" : "border-border bg-surface"}`}
              onPress={() => setMode("age")}
            >
              <AppText
                className={`text-[13px] ${mode === "age" ? "text-[#1A1A1A]" : "text-text"}`}
              >
                Enter age
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity
              className={`px-3.5 py-[9px] rounded-[12px] border ${mode === "dob" ? "border-primary bg-primary" : "border-border bg-surface"}`}
              onPress={() => setMode("dob")}
            >
              <AppText
                className={`text-[13px] ${mode === "dob" ? "text-[#1A1A1A]" : "text-text"}`}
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
              className="bg-input-background text-text rounded-[12px] px-3.5 py-3 text-[15px]"
            />
          ) : (
            <>
              <TouchableOpacity className="flex-row items-center gap-2.5 px-3.5 py-3.5 rounded-[12px] bg-surface border border-border" onPress={() => setPicking(true)}>
                <Calendar size={17} color={tc.textMuted} />
                <AppText className="text-[14.5px] text-text">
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
                  className="self-end p-2.5"
                  onPress={() => setPicking(false)}
                >
                  <AppText type="bold" style={{ color: tc.primary }}>
                    Done
                  </AppText>
                </TouchableOpacity>
              )}
            </>
          )}

          <AppText className="text-[12px] text-text-muted mt-2.5 leading-[17px]">
            Date of birth is more accurate — with it, the account graduates on their
            actual 18th birthday.
          </AppText>

          <TouchableOpacity
            className={`bg-primary h-13 rounded-[14px] items-center justify-center mt-6.5 ${sending ? "opacity-60" : ""}`}
            onPress={submit}
            disabled={sending}
          >
            {sending ? (
              <ActivityIndicator color="#1A1A1A" />
            ) : (
              <AppText type="bold" className="text-[#1A1A1A] text-[15px]">
                Send verification code
              </AppText>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
