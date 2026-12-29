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
import { useRouter, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { ShieldCheck, Camera, ChevronLeft } from "lucide-react-native";
import { useDispatch } from "react-redux";
import { AppDispatch, store, resetAllState } from "@/src/redux/store";
import { updateProfilePicture, fetchUserProfile } from "@/src/redux/slices/userSlice";
import { AppText } from "@/src/ui/AppText";
import { TextInput } from "@/src/ui/TextInput";
import { CharacterAvatar } from "@/src/components/Avatar";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { appAlert } from "@/src/ui/Dialog";
import { saveAuthToken } from "@/src/redux/services/secureStore";
import { verifyChildOtp, completeChildProfile } from "@/src/services/parental";

type Step = "code" | "profile";

/**
 * Child onboarding: verify the emailed code, then set a name and (optionally)
 * a profile picture. Skipping the picture is fine — a character avatar was
 * assigned on account creation, so they're never left with a blank one.
 */
export default function ChildVerifyScreen() {
  const tc = useTheme().colors;
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const params = useLocalSearchParams<{ email?: string }>();

  const [step, setStep] = useState<Step>("code");
  const [email, setEmail] = useState(params.email || "");
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [needsPassword, setNeedsPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [avatarConfig, setAvatarConfig] = useState<any>(null);
  const [uploading, setUploading] = useState(false);

  const verify = async () => {
    const trimmed = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(trimmed) || otp.trim().length !== 6) {
      appAlert("Check your details", "Enter your email and the 6-digit code.");
      return;
    }
    setBusy(true);
    try {
      const { token, user } = await verifyChildOtp({
        email: trimmed,
        otp: otp.trim(),
        password: needsPassword ? password : undefined,
      });
      await saveAuthToken(token);
      store.dispatch(resetAllState());
      setAvatarConfig(user?.avatarConfig || null);
      setFirstName(user?.firstName || "");
      setStep("profile");
    } catch (err: any) {
      const data = err?.response?.data;
      if (data?.needsPassword) {
        setNeedsPassword(true);
        appAlert("Choose a password", "Pick a password so you can sign in next time.");
      } else {
        appAlert("Couldn't verify", data?.message || "Please try again.");
      }
    } finally {
      setBusy(false);
    }
  };

  const pickPicture = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      appAlert("Permission needed", "Allow photo access to choose a picture.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (result.canceled) return;

    setUploading(true);
    try {
      await (dispatch as any)(
        updateProfilePicture({
          uri: result.assets[0].uri,
          name: result.assets[0].fileName || "profile.jpg",
          type: result.assets[0].mimeType || "image/jpeg",
        })
      ).unwrap();
    } catch {
      appAlert("Upload failed", "You can add a picture later from your profile.");
    } finally {
      setUploading(false);
    }
  };

  const finish = async () => {
    if (!firstName.trim()) {
      appAlert("Name needed", "Enter your first name.");
      return;
    }
    setBusy(true);
    try {
      await completeChildProfile({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
      });
      await (dispatch as any)(fetchUserProfile());
      router.replace("/(tabs)/home");
    } catch (err: any) {
      appAlert("Couldn't save", err?.response?.data?.message || "Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row items-center justify-between px-3 py-2.5">
        {step === "code" ? (
          <TouchableOpacity onPress={() => router.back()} className="p-2 w-10">
            <ChevronLeft size={24} color={tc.text} />
          </TouchableOpacity>
        ) : (
          <View className="w-10" />
        )}
        <AppText type="bold" className="text-[17px] text-text">
          {step === "code" ? "Verify your email" : "Set up your profile"}
        </AppText>
        <View className="w-10" />
      </View>

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerClassName="p-5 pb-12"
          keyboardShouldPersistTaps="handled"
        >
          {step === "code" ? (
            <>
              <View className="w-16 h-16 rounded-[32px] bg-surface border border-border items-center justify-center self-center mb-3.5">
                <ShieldCheck size={28} color={tc.primary} />
              </View>
              <AppText className="text-[13.5px] text-text-muted leading-[19px] text-center">
                Your parent set up a Kokohor account for you. Enter the 6-digit code
                from your email.
              </AppText>

              <AppText className="text-[11px] tracking-[1px] text-text-muted mt-5 mb-2">YOUR EMAIL</AppText>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={tc.placeholder}
                autoCapitalize="none"
                keyboardType="email-address"
                className="bg-input-background text-text rounded-[12px] px-3.5 py-3 text-[15px]"
              />

              <AppText className="text-[11px] tracking-[1px] text-text-muted mt-5 mb-2">6-DIGIT CODE</AppText>
              <TextInput
                value={otp}
                onChangeText={(t) => setOtp(t.replace(/[^\d]/g, ""))}
                placeholder="123456"
                placeholderTextColor={tc.placeholder}
                keyboardType="number-pad"
                maxLength={6}
                className="bg-input-background text-text rounded-[12px] px-3.5 py-3 text-[22px] tracking-[8px] text-center"
              />

              {needsPassword && (
                <>
                  <AppText className="text-[11px] tracking-[1px] text-text-muted mt-5 mb-2">CHOOSE A PASSWORD</AppText>
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    placeholder="At least 6 characters"
                    placeholderTextColor={tc.placeholder}
                    secureTextEntry
                    className="bg-input-background text-text rounded-[12px] px-3.5 py-3 text-[15px]"
                  />
                </>
              )}

              <TouchableOpacity
                className={`bg-primary h-13 rounded-[14px] items-center justify-center mt-5.5 ${busy ? "opacity-60" : ""}`}
                onPress={verify}
                disabled={busy}
              >
                {busy ? (
                  <ActivityIndicator color="#1A1A1A" />
                ) : (
                  <AppText type="bold" className="text-[#1A1A1A] text-[15px]">
                    Verify
                  </AppText>
                )}
              </TouchableOpacity>
            </>
          ) : (
            <>
              <View className="items-center mb-4">
                <CharacterAvatar config={avatarConfig} size={110} />
              </View>
              <AppText className="text-[13.5px] text-text-muted leading-[19px] text-center">
                This is your avatar. You can add a photo instead, or skip and keep the
                avatar — you can change it any time.
              </AppText>

              <AppText className="text-[11px] tracking-[1px] text-text-muted mt-5 mb-2">FIRST NAME</AppText>
              <TextInput
                value={firstName}
                onChangeText={setFirstName}
                placeholder="Your first name"
                placeholderTextColor={tc.placeholder}
                className="bg-input-background text-text rounded-[12px] px-3.5 py-3 text-[15px]"
              />
              <AppText className="text-[11px] tracking-[1px] text-text-muted mt-5 mb-2">LAST NAME (OPTIONAL)</AppText>
              <TextInput
                value={lastName}
                onChangeText={setLastName}
                placeholder="Your last name"
                placeholderTextColor={tc.placeholder}
                className="bg-input-background text-text rounded-[12px] px-3.5 py-3 text-[15px]"
              />

              <TouchableOpacity
                className="flex-row items-center justify-center gap-2 py-[13px] rounded-[12px] border border-dashed border-border mt-4.5"
                onPress={pickPicture}
                disabled={uploading}
              >
                {uploading ? (
                  <ActivityIndicator color={tc.primary} />
                ) : (
                  <>
                    <Camera size={17} color={tc.primary} />
                    <AppText type="bold" className="text-[14px] text-text">
                      Add a photo
                    </AppText>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                className={`bg-primary h-13 rounded-[14px] items-center justify-center mt-5.5 ${busy ? "opacity-60" : ""}`}
                onPress={finish}
                disabled={busy}
              >
                {busy ? (
                  <ActivityIndicator color="#1A1A1A" />
                ) : (
                  <AppText type="bold" className="text-[#1A1A1A] text-[15px]">
                    Finish
                  </AppText>
                )}
              </TouchableOpacity>

              <TouchableOpacity className="items-center py-3.5" onPress={finish} disabled={busy}>
                <AppText className="text-[13px] text-text-muted">Skip the photo — keep my avatar</AppText>
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
