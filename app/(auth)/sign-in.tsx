import React, { useState, useEffect, useRef } from "react";
import {
  View,
  TouchableOpacity,
  Pressable,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  ActivityIndicator,
  Linking,
  Text,
} from "react-native";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ThemedDateTimePicker } from "@/src/ui/ThemedDateTimePicker";
import { Eye, EyeOff, Calendar, ChevronLeft } from "lucide-react-native";
import { useDispatch } from "react-redux";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";
import { AppText } from "@/src/ui/AppText";
import {
  register,
  verifyOtp,
  resendOtp,
  forgotPassword,
  resetPassword,
} from "@/src/redux/slices/authSlice";
import { AppDispatch } from "@/src/redux/store";
import { saveAuthToken } from "@/src/redux/services/secureStore";
import { store, resetAllState } from "@/src/redux/store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image } from "expo-image";
import logoLight from "../../assets/home/logo-light.png";
import logoDark from "../../assets/home/logo-dark.png";
import Animated, {
  FadeIn,
  FadeInDown,
  SlideInLeft,
  SlideInRight,
  SlideOutLeft,
  SlideOutRight,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import axiosInstance from "@/src/redux/services/axiosInstance";

import { makeThemedStyles } from "@/src/theme/themed";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { appAlert } from "@/src/ui/Dialog";
async function getExpoPushTokenAsync(): Promise<string | null> {
  if (Platform.OS === "web") return null; // the server only sends Expo pushes to phones
  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "default",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: "#FF231F7C",
        sound: "default",
      });
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== "granted") {
      console.warn(`[PushToken] Permission not granted (status: ${finalStatus}).`);
      return null;
    }

    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ??
      (Constants as any)?.easConfig?.projectId ??
      "2fd816d8-3a52-468a-8214-feaafe2ed91c";

    if (!projectId) {
      console.warn("[PushToken] No projectId found — check app.json/eas.json.");
      return null;
    }

    const tokenData = await Notifications.getExpoPushTokenAsync({ projectId });
    return tokenData.data;
  } catch (error: any) {
    console.warn(
      "[PushToken] Error retrieving token:",
      error?.message ?? JSON.stringify(error)
    );
    return null;
  }
}

const AuthPage = () => {
  const styles = useStyles();
  const { colors: tc, isDark } = useTheme();

  const [view, setView] = useState<
    "signin" | "signup" | "reset" | "otp" | "new_password"
  >("signin");
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();

  // Form states
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [dob, setDob] = useState<Date | null>(null);
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  // UI State
  const [isLoading, setIsLoading] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [resendTimer, setResendTimer] = useState(0);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const otpRefs = useRef<(TextInput | null)[]>([]);

  useEffect(() => {
    setShowPassword(false);
    setShowConfirmPassword(false);
  }, [view]);

  useEffect(() => {
    if (resendTimer > 0) {
      timerRef.current = setInterval(() => {
        setResendTimer((prev) => prev - 1);
      }, 1000);
    }
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [resendTimer]);

  const formatDate = (date: Date): string => {
    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const year = date.getFullYear();
    return `${year}-${month}-${day}`;
  };

  const openLink = (url: string) => {
    Linking.openURL(url).catch(() => {
      appAlert("Error", "Could not open the link.");
    });
  };

  const handleOtpChange = (value: string, index: number) => {
    const char = value.slice(-1);
    const newOtp = [...otp];
    newOtp[index] = char;
    setOtp(newOtp);
    if (char && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyPress = (e: any, index: number) => {
    if (e.nativeEvent.key === "Backspace" && !otp[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const getOtpString = () => otp.join("");

  const handleSignIn = async () => {
    if (isLoading) return;
    if (!email.trim() || !password.trim()) {
      appAlert("Almost there", "Enter your email and password to sign in.");
      return;
    }
    setIsLoading(true);
    try {
      const pushToken = await getExpoPushTokenAsync();
      const response = await axiosInstance.post("/auth/login", {
        email: email.trim(),
        password,
        expoPushToken: pushToken,
      });
      const { token, user } = response.data;
      await saveAuthToken(token);
      // Signing in (including "Add another account") must not inherit the
      // previous session's families, feed, chats or moderation lists.
      store.dispatch(resetAllState());
      const fullName = `${user.firstName} ${user.lastName}`;
      await AsyncStorage.setItem("userFullName", fullName);
      setIsLoading(false);
      router.push("/(tabs)/home");
    } catch (err: any) {
      setIsLoading(false);
      const statusCode = err?.status || err?.response?.status;
      const serverMessage =
        err?.message || err?.data?.message || err?.response?.data?.message;
      if (
        statusCode === 202 ||
        err?.data?.isVerified === false ||
        err?.response?.data?.isVerified === false
      ) {
        appAlert(
          "Confirm your email",
          "We've sent a code to your email. Enter it to finish setting up your account.",
          [{ text: "Enter code", onPress: () => setView("otp") }]
        );
        return;
      }
      if (statusCode === 400 || statusCode === 401) {
        appAlert(
          "Couldn't sign you in",
          serverMessage || "That email and password don't match. Try again or reset your password."
        );
      } else if (serverMessage?.toLowerCase().includes("verify")) {
        setView("otp");
      } else {
        appAlert("Couldn't sign you in", serverMessage || "Something went wrong. Please try again.");
      }
    }
  };

  const handleSignUp = async () => {
    if (isLoading) return;
    if (
      !email.trim() ||
      !password.trim() ||
      !firstName.trim() ||
      !lastName.trim() ||
      !phone.trim() ||
      !dob
    ) {
      appAlert("Missing fields", "Please fill all required fields");
      return;
    }
    if (password !== confirmPassword) {
      appAlert("Password Mismatch", "Passwords do not match");
      return;
    }
    if (!agreedToTerms) {
      appAlert(
        "Terms Required",
        "You must accept the Terms of Service and Privacy Policy to continue."
      );
      return;
    }
    setIsLoading(true);
    try {
      const result = await dispatch(
        register({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          dateOfBirth: formatDate(dob),
          password,
        })
      );
      setIsLoading(false);
      if (register.fulfilled.match(result)) {
        setView("otp");
      } else {
        appAlert(
          "Couldn't create your account",
          (result.payload as string) || "Please try again."
        );
      }
    } catch (err: any) {
      setIsLoading(false);
      appAlert("Error", err?.message || "Something went wrong.");
    }
  };

  const handleVerifyOtp = async () => {
    if (isLoading) return;
    const otpCode = getOtpString();
    if (otpCode.length !== 6) {
      appAlert("Almost there", "Enter all 6 digits of the code.");
      return;
    }
    setIsLoading(true);
    try {
      const result = await dispatch(
        verifyOtp({ email: email.trim(), otp: otpCode })
      );
      setIsLoading(false);
      if (verifyOtp.fulfilled.match(result)) {
        setOtp(["", "", "", "", "", ""]);
        setView("signin");
        // Signed up a moment ago: sign straight in with the same details.
        if (email.trim() && password) {
          await handleSignIn();
        } else {
          appAlert("You're verified", "Sign in to continue.");
        }
      } else {
        appAlert(
          "That code didn't work",
          (result.payload as string) || "It may be wrong or expired. Check it or send a new one."
        );
      }
    } catch (err: any) {
      setIsLoading(false);
      appAlert(
        "Verification Failed",
        err?.message || "Invalid or expired code."
      );
    }
  };

  const handleResendOtp = async () => {
    if (isLoading) return;
    setIsLoading(true);
    setResendTimer(30);
    try {
      const result = await dispatch(resendOtp({ email: email.trim() }));
      setIsLoading(false);
      if (resendOtp.fulfilled.match(result)) {
        appAlert("Code sent", "We've emailed you a new code.");
      } else {
        appAlert(
          "Error",
          (result.payload as string) || "Could not resend code."
        );
      }
    } catch (err: any) {
      setIsLoading(false);
      appAlert("Error", err?.message || "Could not resend code.");
    }
  };

  const handleForgotPassword = async () => {
    if (isLoading) return;
    if (!email.trim()) {
      return appAlert("Almost there", "Enter the email on your account.");
    }
    setIsLoading(true);
    try {
      const result = await dispatch(forgotPassword({ email: email.trim() }));
      setIsLoading(false);
      if (forgotPassword.fulfilled.match(result)) {
        setView("new_password");
      } else {
        appAlert("Couldn't send a code", (result.payload as string) || "We couldn't find an account with that email.");
      }
    } catch (err: any) {
      setIsLoading(false);
      appAlert(
        "Error",
        err?.message || err?.data?.message || "Could not process request."
      );
    }
  };

  const handleCompleteReset = async () => {
    if (isLoading) return;
    const otpCode = getOtpString();
    if (!otpCode || !password) {
      return appAlert("Almost there", "Enter the code and your new password.");
    }
    setIsLoading(true);
    try {
      const result = await dispatch(
        resetPassword({
          email: email.trim(),
          otp: otpCode,
          newPassword: password,
        })
      );
      setIsLoading(false);
      if (resetPassword.fulfilled.match(result)) {
        appAlert("Password updated", "You can sign in with your new password.");
        setView("signin");
        setOtp(["", "", "", "", "", ""]);
      } else {
        appAlert(
          "Error",
          (result.payload as string) || "Could not reset password."
        );
      }
    } catch (err: any) {
      setIsLoading(false);
      appAlert("Error", err?.message || "Could not reset password.");
    }
  };

  // Fixed Date Change Handler for Android
  const onDateChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
    if (Platform.OS === "android") {
      setShowDatePicker(false);
    }
    if (event.type === "set" && selectedDate) {
      setDob(selectedDate);
    }
  };

  const switchToSignIn = () => {
    setView("signin");
    setOtp(["", "", "", "", "", ""]);
  };

  const switchToSignUp = () => {
    setView("signup");
    setStep(0);
    setStepError("");
    setOtp(["", "", "", "", "", ""]);
  };

  // ---------- Sign-up steps ----------
  const SIGNUP_STEPS = [
    { title: "What's your name?", hint: "This is how your family will see you on Kokohor." },
    { title: "When's your birthday?", hint: "We use it to keep Kokohor safe for younger members. It isn't shown to anyone." },
    { title: "How can we reach you?", hint: "We'll send a code to your email to confirm it's you." },
    { title: "Create a password", hint: "Use at least 6 characters. Mix in numbers or symbols to make it stronger." },
  ];
  const [step, setStep] = useState(0);
  const [stepDir, setStepDir] = useState<1 | -1>(1);
  const [stepError, setStepError] = useState("");
  const progress = useSharedValue(1 / SIGNUP_STEPS.length);
  useEffect(() => {
    progress.value = withTiming((step + 1) / SIGNUP_STEPS.length, { duration: 320 });
  }, [step]);
  const progressStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  const validateStep = (i: number): string => {
    if (i === 0) {
      if (!firstName.trim() || !lastName.trim()) return "Enter your first and last name.";
    }
    if (i === 1) {
      if (!dob) return "Pick your date of birth.";
    }
    if (i === 2) {
      if (!/^\S+@\S+\.\S+$/.test(email.trim())) return "Enter a valid email address.";
      if (phone.replace(/\D/g, "").length < 7) return "Enter a valid phone number.";
    }
    if (i === 3) {
      if (password.length < 6) return "Your password needs at least 6 characters.";
      if (password !== confirmPassword) return "The two passwords don't match.";
      if (!agreedToTerms) return "Please agree to the Terms and Privacy Policy.";
    }
    return "";
  };

  const nextStep = () => {
    const problem = validateStep(step);
    setStepError(problem);
    if (problem) return;
    if (step < SIGNUP_STEPS.length - 1) {
      setStepDir(1);
      setStep(step + 1);
    } else {
      handleSignUp();
    }
  };

  const prevStep = () => {
    setStepError("");
    if (step === 0) return switchToSignIn();
    setStepDir(-1);
    setStep(step - 1);
  };

  const strength = (() => {
    let s = 0;
    if (password.length >= 6) s++;
    if (password.length >= 10) s++;
    if (/[0-9]/.test(password) && /[A-Za-z]/.test(password)) s++;
    if (/[^A-Za-z0-9]/.test(password)) s++;
    return s;
  })();
  const strengthLabel = ["Too short", "Weak", "Okay", "Good", "Strong"][strength];
  const strengthColor = [tc.danger, tc.danger, tc.warning, tc.success, tc.success][strength];

  const enter = stepDir === 1 ? SlideInRight.duration(280) : SlideInLeft.duration(280);
  const exit = stepDir === 1 ? SlideOutLeft.duration(220) : SlideOutRight.duration(220);

  const passwordField = ({
    value,
    onChange,
    placeholder,
    shown,
    toggle,
  }: {
    value: string;
    onChange: (v: string) => void;
    placeholder: string;
    shown: boolean;
    toggle: () => void;
  }) => (
    <View style={styles.inputBox}>
      <TextInput
        style={styles.input}
        placeholder={placeholder}
        placeholderTextColor={tc.placeholder}
        secureTextEntry={!shown}
        value={value}
        onChangeText={onChange}
        autoCapitalize="none"
      />
      <Pressable onPress={toggle} hitSlop={12}>
        {shown ? <EyeOff size={20} color={tc.placeholder} /> : <Eye size={20} color={tc.placeholder} />}
      </Pressable>
    </View>
  );

  const primaryButton = ({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) => (
    <TouchableOpacity
      style={[styles.primaryBtn, (disabled || isLoading) && styles.btnDisabled]}
      onPress={onPress}
      disabled={disabled || isLoading}
      activeOpacity={0.85}
    >
      {isLoading ? (
        <ActivityIndicator color={tc.primaryText} />
      ) : (
        <AppText style={styles.primaryBtnText} type="bold">
          {label}
        </AppText>
      )}
    </TouchableOpacity>
  );

  const otpBoxes = () => (
    <View style={styles.otpContainer}>
      {otp.map((digit, index) => (
        <TextInput
          key={index}
          ref={(ref) => (otpRefs.current[index] = ref)}
          style={[styles.otpBox, digit ? styles.otpBoxFilled : null, { color: tc.text }]}
          value={digit}
          onChangeText={(val) => handleOtpChange(val, index)}
          onKeyPress={(e) => handleOtpKeyPress(e, index)}
          keyboardType="number-pad"
          maxLength={1}
          selectTextOnFocus
          textAlign="center"
        />
      ))}
    </View>
  );

  const backButton = ({ onPress }: { onPress: () => void }) => (
    <TouchableOpacity style={styles.backBtn} onPress={onPress} hitSlop={10} accessibilityLabel="Back">
      <ChevronLeft size={22} color={tc.text} />
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.keyboardView}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* SIGN IN */}
          {view === "signin" && (
            <Animated.View key="signin" entering={FadeInDown.duration(320)}>
              <View style={styles.logoContainer}>
                <Image source={isDark ? logoDark : logoLight} style={styles.logo} contentFit="contain" />
              </View>
              <AppText style={styles.mainTitle} type="bold">
                Welcome back
              </AppText>
              <AppText style={styles.subtitle} type="regular">
                Sign in to catch up with your family.
              </AppText>

              <View style={styles.card}>
                <View style={styles.field}>
                  <AppText style={styles.label} type="medium">
                    Email
                  </AppText>
                  <View style={styles.inputBox}>
                    <TextInput
                      style={styles.input}
                      placeholder="you@example.com"
                      placeholderTextColor={tc.placeholder}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoComplete="email"
                      value={email}
                      onChangeText={setEmail}
                    />
                  </View>
                </View>

                <View style={styles.field}>
                  <View style={styles.labelRow}>
                    <AppText style={styles.label} type="medium">
                      Password
                    </AppText>
                    <TouchableOpacity onPress={() => setView("reset")} hitSlop={8}>
                      <AppText style={styles.forgotText} type="medium">
                        Forgot password?
                      </AppText>
                    </TouchableOpacity>
                  </View>
                  {passwordField({ value: password, onChange: setPassword, placeholder: "Your password", shown: showPassword, toggle: () => setShowPassword((p) => !p) })}
                </View>

                {primaryButton({ label: "Sign in", onPress: handleSignIn })}
              </View>

              {/* A child invited by a parent has a code, not a password yet. */}
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => router.push("/(auth)/child-verify" as any)}
                activeOpacity={0.8}
              >
                <AppText style={styles.secondaryBtnText} type="medium">
                  Invited by a parent? Use your invite code
                </AppText>
              </TouchableOpacity>

              <View style={styles.footerRow}>
                <AppText style={styles.footerText} type="regular">
                  New to Kokohor?{" "}
                </AppText>
                <TouchableOpacity onPress={switchToSignUp}>
                  <AppText style={styles.footerLink} type="bold">
                    Create an account
                  </AppText>
                </TouchableOpacity>
              </View>
            </Animated.View>
          )}

          {/* SIGN UP — one question per step */}
          {view === "signup" && (
            <Animated.View key="signup" entering={FadeIn.duration(250)}>
              <View style={styles.stepHeader}>
                {backButton({ onPress: prevStep })}
                <AppText style={styles.stepCount} type="medium">
                  Step {step + 1} of {SIGNUP_STEPS.length}
                </AppText>
                <View style={{ width: 40 }} />
              </View>
              <View style={styles.progressTrack}>
                <Animated.View style={[styles.progressFill, progressStyle]} />
              </View>

              <Animated.View key={`step-${step}`} entering={enter} exiting={exit}>
                <AppText style={styles.stepTitle} type="bold">
                  {SIGNUP_STEPS[step].title}
                </AppText>
                <AppText style={styles.stepHint} type="regular">
                  {SIGNUP_STEPS[step].hint}
                </AppText>

                {step === 0 && (
                  <>
                    <View style={styles.field}>
                      <AppText style={styles.label} type="medium">
                        First name
                      </AppText>
                      <View style={styles.inputBox}>
                        <TextInput
                          style={styles.input}
                          placeholder="e.g. Ada"
                          placeholderTextColor={tc.placeholder}
                          value={firstName}
                          onChangeText={setFirstName}
                          autoCapitalize="words"
                          autoComplete="given-name"
                        />
                      </View>
                    </View>
                    <View style={styles.field}>
                      <AppText style={styles.label} type="medium">
                        Last name
                      </AppText>
                      <View style={styles.inputBox}>
                        <TextInput
                          style={styles.input}
                          placeholder="e.g. Okafor"
                          placeholderTextColor={tc.placeholder}
                          value={lastName}
                          onChangeText={setLastName}
                          autoCapitalize="words"
                          autoComplete="family-name"
                        />
                      </View>
                    </View>
                  </>
                )}

                {step === 1 && (
                  <View style={styles.field}>
                    <AppText style={styles.label} type="medium">
                      Date of birth
                    </AppText>
                    <TouchableOpacity
                      style={styles.inputBox}
                      onPress={() => setShowDatePicker(true)}
                      activeOpacity={0.7}
                    >
                      <AppText style={[styles.dateText, !dob && { color: tc.placeholder }]} type="regular">
                        {dob
                          ? dob.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })
                          : "Choose a date"}
                      </AppText>
                      <Calendar size={20} color={tc.placeholder} />
                    </TouchableOpacity>
                    {showDatePicker && (
                      <ThemedDateTimePicker
                        value={dob || new Date(2000, 0, 1)}
                        mode="date"
                        display={Platform.OS === "ios" ? "spinner" : "default"}
                        onChange={onDateChange}
                        maximumDate={new Date()}
                      />
                    )}
                  </View>
                )}

                {step === 2 && (
                  <>
                    <View style={styles.field}>
                      <AppText style={styles.label} type="medium">
                        Email
                      </AppText>
                      <View style={styles.inputBox}>
                        <TextInput
                          style={styles.input}
                          placeholder="you@example.com"
                          placeholderTextColor={tc.placeholder}
                          keyboardType="email-address"
                          autoCapitalize="none"
                          autoComplete="email"
                          value={email}
                          onChangeText={setEmail}
                        />
                      </View>
                    </View>
                    <View style={styles.field}>
                      <AppText style={styles.label} type="medium">
                        Phone number
                      </AppText>
                      <View style={styles.inputBox}>
                        <TextInput
                          style={styles.input}
                          placeholder="0801 234 5678"
                          placeholderTextColor={tc.placeholder}
                          keyboardType="phone-pad"
                          autoComplete="tel"
                          value={phone}
                          onChangeText={setPhone}
                        />
                      </View>
                    </View>
                  </>
                )}

                {step === 3 && (
                  <>
                    <View style={styles.field}>
                      <AppText style={styles.label} type="medium">
                        Password
                      </AppText>
                      {passwordField({ value: password, onChange: setPassword, placeholder: "At least 6 characters", shown: showPassword, toggle: () => setShowPassword((p) => !p) })}
                      {!!password && (
                        <View style={styles.strengthRow}>
                          {[0, 1, 2, 3].map((i) => (
                            <View
                              key={i}
                              style={[
                                styles.strengthBar,
                                { backgroundColor: i < strength ? strengthColor : tc.border },
                              ]}
                            />
                          ))}
                          <AppText style={[styles.strengthText, { color: strengthColor }]} type="medium">
                            {strengthLabel}
                          </AppText>
                        </View>
                      )}
                    </View>
                    <View style={styles.field}>
                      <AppText style={styles.label} type="medium">
                        Confirm password
                      </AppText>
                      {passwordField({ value: confirmPassword, onChange: setConfirmPassword, placeholder: "Type it again", shown: showConfirmPassword, toggle: () => setShowConfirmPassword((p) => !p) })}
                    </View>
                    <Pressable style={styles.termsRow} onPress={() => setAgreedToTerms((p) => !p)}>
                      <View style={[styles.checkbox, agreedToTerms && styles.checkboxChecked]}>
                        {agreedToTerms && <Text style={styles.checkmark}>✓</Text>}
                      </View>
                      <AppText style={styles.termsText} type="regular">
                        I agree to Kokohor's{" "}
                        <AppText
                          style={styles.termsLink}
                          type="medium"
                          onPress={() => openLink("https://www.kokohorcircle.com/terms")}
                        >
                          Terms
                        </AppText>{" "}
                        and{" "}
                        <AppText
                          style={styles.termsLink}
                          type="medium"
                          onPress={() => openLink("https://www.kokohorcircle.com/privacy")}
                        >
                          Privacy Policy
                        </AppText>
                      </AppText>
                    </Pressable>
                  </>
                )}

                {!!stepError && (
                  <Animated.View entering={FadeIn.duration(160)} style={styles.errorBox}>
                    <AppText style={styles.errorText} type="medium">
                      {stepError}
                    </AppText>
                  </Animated.View>
                )}

                {primaryButton({ label: step === SIGNUP_STEPS.length - 1 ? "Create account" : "Continue", onPress: nextStep })}
              </Animated.View>

              <View style={styles.footerRow}>
                <AppText style={styles.footerText} type="regular">
                  Already have an account?{" "}
                </AppText>
                <TouchableOpacity onPress={switchToSignIn}>
                  <AppText style={styles.footerLink} type="bold">
                    Sign in
                  </AppText>
                </TouchableOpacity>
              </View>
            </Animated.View>
          )}

          {/* VERIFY EMAIL */}
          {view === "otp" && (
            <Animated.View key="otp" entering={SlideInRight.duration(280)}>
              {backButton({ onPress: switchToSignIn })}
              <AppText style={styles.stepTitle} type="bold">
                Check your email
              </AppText>
              <AppText style={styles.stepHint} type="regular">
                We sent a 6-digit code to{" "}
                <AppText style={styles.emailHighlight} type="bold">
                  {email || "your email"}
                </AppText>
                . Can't find it? Look in your spam or junk folder.
              </AppText>

              {otpBoxes()}

              {primaryButton({ label: "Verify and continue", onPress: handleVerifyOtp })}

              <TouchableOpacity
                onPress={handleResendOtp}
                disabled={resendTimer > 0 || isLoading}
                style={styles.resendBtn}
              >
                <AppText style={[styles.resendText, resendTimer > 0 && styles.resendDisabled]} type="medium">
                  {resendTimer > 0 ? `Send a new code in ${resendTimer}s` : "Didn't get it? Send a new code"}
                </AppText>
              </TouchableOpacity>
            </Animated.View>
          )}

          {/* FORGOT PASSWORD */}
          {view === "reset" && (
            <Animated.View key="reset" entering={SlideInRight.duration(280)}>
              {backButton({ onPress: switchToSignIn })}
              <AppText style={styles.stepTitle} type="bold">
                Forgot your password?
              </AppText>
              <AppText style={styles.stepHint} type="regular">
                Enter the email on your account and we'll send you a code to set a new one.
              </AppText>
              <View style={styles.field}>
                <AppText style={styles.label} type="medium">
                  Email
                </AppText>
                <View style={styles.inputBox}>
                  <TextInput
                    style={styles.input}
                    placeholder="you@example.com"
                    placeholderTextColor={tc.placeholder}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={email}
                    onChangeText={setEmail}
                  />
                </View>
              </View>
              {primaryButton({ label: "Send code", onPress: handleForgotPassword })}
            </Animated.View>
          )}

          {/* NEW PASSWORD */}
          {view === "new_password" && (
            <Animated.View key="new_password" entering={SlideInRight.duration(280)}>
              {backButton({ onPress: switchToSignIn })}
              <AppText style={styles.stepTitle} type="bold">
                Set a new password
              </AppText>
              <AppText style={styles.stepHint} type="regular">
                Enter the code we emailed to {email || "you"}, then choose a new password. Check spam
                if it hasn't arrived.
              </AppText>
              <AppText style={styles.label} type="medium">
                Code
              </AppText>
              {otpBoxes()}
              <View style={[styles.field, { marginTop: 8 }]}>
                <AppText style={styles.label} type="medium">
                  New password
                </AppText>
                {passwordField({ value: password, onChange: setPassword, placeholder: "At least 6 characters", shown: showPassword, toggle: () => setShowPassword((p) => !p) })}
              </View>
              {primaryButton({ label: "Save and sign in", onPress: handleCompleteReset })}
            </Animated.View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const useStyles = makeThemedStyles((c) => ({
  container: { flex: 1, backgroundColor: c.background },
  keyboardView: { flex: 1 },
  scrollContent: { paddingHorizontal: 22, paddingTop: 16, paddingBottom: 48, flexGrow: 1 },

  // ---- Sign in ----
  logoContainer: { alignItems: "center", marginTop: 24, marginBottom: 28 },
  logo: { width: 180, height: 58 },
  mainTitle: {
    fontSize: 30,
    color: c.text,
    textAlign: "center",
    marginBottom: 6,
    letterSpacing: -0.6,
  },
  subtitle: { fontSize: 15, color: c.textMuted, textAlign: "center", marginBottom: 24 },
  card: { backgroundColor: c.card, borderRadius: 28, padding: 18, paddingTop: 20 },
  labelRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  secondaryBtn: {
    marginTop: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.card,
    paddingVertical: 15,
    alignItems: "center",
  },
  secondaryBtnText: { color: c.text, fontSize: 14 },

  // ---- Fields ----
  field: { marginBottom: 16 },
  label: { fontSize: 13, color: c.textSecondary, marginBottom: 8 },
  inputBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: "transparent",
    borderRadius: 16,
    paddingHorizontal: 16,
    minHeight: 54,
  },
  input: { flex: 1, fontSize: 15, color: c.text, paddingVertical: 14 },
  dateText: { flex: 1, fontSize: 15, color: c.text },
  forgotText: { color: c.textMuted, fontSize: 13, marginBottom: 8 },

  primaryBtn: {
    backgroundColor: c.primary,
    borderRadius: 999,
    paddingVertical: 17,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  primaryBtnText: { color: c.primaryText, fontSize: 16 },
  btnDisabled: { opacity: 0.5 },

  footerRow: { flexDirection: "row", justifyContent: "center", marginTop: 26 },
  footerText: { fontSize: 14, color: c.textMuted },
  footerLink: { fontSize: 14, color: c.text, textDecorationLine: "underline" },

  // ---- Sign-up steps ----
  stepHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  stepCount: { color: c.textMuted, fontSize: 13 },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: c.surfaceAlt,
    overflow: "hidden",
    marginBottom: 28,
  },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: c.primary },
  stepTitle: { fontSize: 28, color: c.text, letterSpacing: -0.5, marginBottom: 8 },
  stepHint: { fontSize: 15, color: c.textMuted, lineHeight: 22, marginBottom: 24 },
  strengthRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10 },
  strengthBar: { flex: 1, height: 4, borderRadius: 2 },
  strengthText: { fontSize: 12, marginLeft: 6, minWidth: 64, textAlign: "right" },
  errorBox: {
    backgroundColor: c.dangerSoft,
    borderRadius: 14,
    padding: 12,
    marginBottom: 6,
  },
  errorText: { color: c.danger, fontSize: 13 },

  termsRow: { flexDirection: "row", alignItems: "flex-start", marginBottom: 18, gap: 10 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: c.border,
    backgroundColor: c.card,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  checkboxChecked: { backgroundColor: c.primary, borderColor: c.primary },
  checkmark: { color: c.primaryText, fontSize: 13, fontWeight: "700" },
  termsText: { flex: 1, fontSize: 13, color: c.textMuted, lineHeight: 20 },
  termsLink: { color: c.text, textDecorationLine: "underline" },

  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.card,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },

  // ---- Codes ----
  emailHighlight: { color: c.text },
  otpContainer: { flexDirection: "row", justifyContent: "space-between", gap: 8, marginBottom: 20 },
  otpBox: {
    flex: 1,
    maxWidth: 54,
    height: 58,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: "transparent",
    backgroundColor: c.surfaceAlt,
    fontSize: 22,
    fontWeight: "600",
  },
  otpBoxFilled: { backgroundColor: c.primarySoft, borderColor: c.primary },
  resendBtn: { alignItems: "center", marginTop: 18 },
  resendText: { color: c.text, fontSize: 14 },
  resendDisabled: { color: c.placeholder },
}));

export default AuthPage;