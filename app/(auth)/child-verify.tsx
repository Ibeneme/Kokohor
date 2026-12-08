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
import { makeThemedStyles } from "@/src/theme/themed";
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
  const styles = useStyles();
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
    <SafeAreaView style={styles.container}>
      <View style={styles.headerRow}>
        {step === "code" ? (
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <ChevronLeft size={24} color={tc.text} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 40 }} />
        )}
        <AppText type="bold" style={styles.headerTitle}>
          {step === "code" ? "Verify your email" : "Set up your profile"}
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
          {step === "code" ? (
            <>
              <View style={styles.iconWrap}>
                <ShieldCheck size={28} color={tc.primary} />
              </View>
              <AppText style={styles.intro}>
                Your parent set up a Kokohor account for you. Enter the 6-digit code
                from your email.
              </AppText>

              <AppText style={styles.label}>YOUR EMAIL</AppText>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={tc.placeholder}
                autoCapitalize="none"
                keyboardType="email-address"
                style={styles.input}
              />

              <AppText style={styles.label}>6-DIGIT CODE</AppText>
              <TextInput
                value={otp}
                onChangeText={(t) => setOtp(t.replace(/[^\d]/g, ""))}
                placeholder="123456"
                placeholderTextColor={tc.placeholder}
                keyboardType="number-pad"
                maxLength={6}
                style={[styles.input, styles.codeInput]}
              />

              {needsPassword && (
                <>
                  <AppText style={styles.label}>CHOOSE A PASSWORD</AppText>
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    placeholder="At least 6 characters"
                    placeholderTextColor={tc.placeholder}
                    secureTextEntry
                    style={styles.input}
                  />
                </>
              )}

              <TouchableOpacity
                style={[styles.primaryBtn, busy && { opacity: 0.6 }]}
                onPress={verify}
                disabled={busy}
              >
                {busy ? (
                  <ActivityIndicator color="#1A1A1A" />
                ) : (
                  <AppText type="bold" style={styles.primaryBtnText}>
                    Verify
                  </AppText>
                )}
              </TouchableOpacity>
            </>
          ) : (
            <>
              <View style={styles.avatarPreview}>
                <CharacterAvatar config={avatarConfig} size={110} />
              </View>
              <AppText style={styles.intro}>
                This is your avatar. You can add a photo instead, or skip and keep the
                avatar — you can change it any time.
              </AppText>

              <AppText style={styles.label}>FIRST NAME</AppText>
              <TextInput
                value={firstName}
                onChangeText={setFirstName}
                placeholder="Your first name"
                placeholderTextColor={tc.placeholder}
                style={styles.input}
              />
              <AppText style={styles.label}>LAST NAME (OPTIONAL)</AppText>
              <TextInput
                value={lastName}
                onChangeText={setLastName}
                placeholder="Your last name"
                placeholderTextColor={tc.placeholder}
                style={styles.input}
              />

              <TouchableOpacity
                style={styles.photoBtn}
                onPress={pickPicture}
                disabled={uploading}
              >
                {uploading ? (
                  <ActivityIndicator color={tc.primary} />
                ) : (
                  <>
                    <Camera size={17} color={tc.primary} />
                    <AppText type="bold" style={styles.photoText}>
                      Add a photo
                    </AppText>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.primaryBtn, busy && { opacity: 0.6 }]}
                onPress={finish}
                disabled={busy}
              >
                {busy ? (
                  <ActivityIndicator color="#1A1A1A" />
                ) : (
                  <AppText type="bold" style={styles.primaryBtnText}>
                    Finish
                  </AppText>
                )}
              </TouchableOpacity>

              <TouchableOpacity style={styles.skipBtn} onPress={finish} disabled={busy}>
                <AppText style={styles.skipText}>Skip the photo — keep my avatar</AppText>
              </TouchableOpacity>
            </>
          )}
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
  form: { padding: 20, paddingBottom: 48 },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 14,
  },
  avatarPreview: { alignItems: "center", marginBottom: 16 },
  intro: {
    fontSize: 13.5,
    color: c.textMuted,
    lineHeight: 19,
    textAlign: "center",
  },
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
  codeInput: { fontSize: 22, letterSpacing: 8, textAlign: "center" },
  photoBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: c.border,
    marginTop: 18,
  },
  photoText: { fontSize: 14, color: c.text },
  primaryBtn: {
    backgroundColor: c.primary,
    height: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 22,
  },
  primaryBtnText: { color: "#1A1A1A", fontSize: 15 },
  skipBtn: { alignItems: "center", paddingVertical: 14 },
  skipText: { fontSize: 13, color: c.textMuted },
}));
