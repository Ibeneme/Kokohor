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
    if (Platform.OS !== "ios") {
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
    <View className="flex-row items-center bg-surface-alt border border-transparent rounded-[16px] px-4 min-h-13.5">
      <TextInput
        className="flex-1 text-[15px] text-text py-3.5"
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
      className={`bg-primary rounded-[999px] py-[17px] items-center justify-center mt-2 ${(disabled || isLoading) ? "opacity-50" : ""}`}
      onPress={onPress}
      disabled={disabled || isLoading}
      activeOpacity={0.85}
    >
      {isLoading ? (
        <ActivityIndicator color={tc.primaryText} />
      ) : (
        <AppText className="text-primary-text text-[16px]" type="bold">
          {label}
        </AppText>
      )}
    </TouchableOpacity>
  );

  const otpBoxes = () => (
    <View className="flex-row justify-between gap-2 mb-5">
      {otp.map((digit, index) => (
        <TextInput
          key={index}
          ref={(ref) => (otpRefs.current[index] = ref)}
          className={`flex-1 max-w-13.5 h-14.5 rounded-[16px] border-[1.5px] text-[22px] font-semibold text-text ${digit ? "border-primary bg-primary-soft" : "border-transparent bg-surface-alt"}`}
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
    <TouchableOpacity className="w-10 h-10 rounded-[20px] bg-card items-center justify-center mb-4" onPress={onPress} hitSlop={10} accessibilityLabel="Back">
      <ChevronLeft size={22} color={tc.text} />
    </TouchableOpacity>
  );

  return (
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        className="flex-1"
      >
        <ScrollView
          contentContainerClassName="px-5.5 pt-4 pb-12 grow"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* SIGN IN */}
          {view === "signin" && (
            <Animated.View key="signin" entering={FadeInDown.duration(320)}>
              <View className="items-center mt-6 mb-7">
                <Image source={isDark ? logoDark : logoLight} className="w-45 h-14.5" contentFit="contain" />
              </View>
              <AppText className="text-[30px] text-text text-center mb-1.5 tracking-[-0.6px]" type="bold">
                Welcome back
              </AppText>
              <AppText className="text-[15px] text-text-muted text-center mb-6" type="regular">
                Sign in to catch up with your family.
              </AppText>

              <View className="bg-card rounded-[28px] p-4.5 pt-5">
                <View className="mb-4">
                  <AppText className="text-[13px] text-text-secondary mb-2" type="medium">
                    Email
                  </AppText>
                  <View className="flex-row items-center bg-surface-alt border border-transparent rounded-[16px] px-4 min-h-13.5">
                    <TextInput
                      className="flex-1 text-[15px] text-text py-3.5"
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

                <View className="mb-4">
                  <View className="flex-row justify-between items-center">
                    <AppText className="text-[13px] text-text-secondary mb-2" type="medium">
                      Password
                    </AppText>
                    <TouchableOpacity onPress={() => setView("reset")} hitSlop={8}>
                      <AppText className="text-text-muted text-[13px] mb-2" type="medium">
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
                className="mt-3.5 rounded-[999px] border border-border bg-card py-[15px] items-center"
                onPress={() => router.push("/(auth)/child-verify" as any)}
                activeOpacity={0.8}
              >
                <AppText className="text-text text-[14px]" type="medium">
                  Invited by a parent? Use your invite code
                </AppText>
              </TouchableOpacity>

              <View className="flex-row justify-center mt-6.5">
                <AppText className="text-[14px] text-text-muted" type="regular">
                  New to Kokohor?{" "}
                </AppText>
                <TouchableOpacity onPress={switchToSignUp}>
                  <AppText className="text-[14px] text-text underline" type="bold">
                    Create an account
                  </AppText>
                </TouchableOpacity>
              </View>
            </Animated.View>
          )}

          {/* SIGN UP — one question per step */}
          {view === "signup" && (
            <Animated.View key="signup" entering={FadeIn.duration(250)}>
              <View className="flex-row items-center justify-between mb-3.5">
                {backButton({ onPress: prevStep })}
                <AppText className="text-text-muted text-[13px]" type="medium">
                  Step {step + 1} of {SIGNUP_STEPS.length}
                </AppText>
                <View className="w-10" />
              </View>
              <View className="h-1.5 rounded-[3px] bg-surface-alt overflow-hidden mb-7">
                <Animated.View className="h-1.5 rounded-[3px] bg-primary" style={progressStyle} />
              </View>

              <Animated.View key={`step-${step}`} entering={enter} exiting={exit}>
                <AppText className="text-[28px] text-text tracking-[-0.5px] mb-2" type="bold">
                  {SIGNUP_STEPS[step].title}
                </AppText>
                <AppText className="text-[15px] text-text-muted leading-[22px] mb-6" type="regular">
                  {SIGNUP_STEPS[step].hint}
                </AppText>

                {step === 0 && (
                  <>
                    <View className="mb-4">
                      <AppText className="text-[13px] text-text-secondary mb-2" type="medium">
                        First name
                      </AppText>
                      <View className="flex-row items-center bg-surface-alt border border-transparent rounded-[16px] px-4 min-h-13.5">
                        <TextInput
                          className="flex-1 text-[15px] text-text py-3.5"
                          placeholder="e.g. Ada"
                          placeholderTextColor={tc.placeholder}
                          value={firstName}
                          onChangeText={setFirstName}
                          autoCapitalize="words"
                          autoComplete="given-name"
                        />
                      </View>
                    </View>
                    <View className="mb-4">
                      <AppText className="text-[13px] text-text-secondary mb-2" type="medium">
                        Last name
                      </AppText>
                      <View className="flex-row items-center bg-surface-alt border border-transparent rounded-[16px] px-4 min-h-13.5">
                        <TextInput
                          className="flex-1 text-[15px] text-text py-3.5"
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
                  <View className="mb-4">
                    <AppText className="text-[13px] text-text-secondary mb-2" type="medium">
                      Date of birth
                    </AppText>
                    <TouchableOpacity
                      className="flex-row items-center bg-surface-alt border border-transparent rounded-[16px] px-4 min-h-13.5"
                      onPress={() => setShowDatePicker(true)}
                      activeOpacity={0.7}
                    >
                      <AppText className={`flex-1 text-[15px] ${!dob ? "text-placeholder" : "text-text"}`} type="regular">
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
                    <View className="mb-4">
                      <AppText className="text-[13px] text-text-secondary mb-2" type="medium">
                        Email
                      </AppText>
                      <View className="flex-row items-center bg-surface-alt border border-transparent rounded-[16px] px-4 min-h-13.5">
                        <TextInput
                          className="flex-1 text-[15px] text-text py-3.5"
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
                    <View className="mb-4">
                      <AppText className="text-[13px] text-text-secondary mb-2" type="medium">
                        Phone number
                      </AppText>
                      <View className="flex-row items-center bg-surface-alt border border-transparent rounded-[16px] px-4 min-h-13.5">
                        <TextInput
                          className="flex-1 text-[15px] text-text py-3.5"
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
                    <View className="mb-4">
                      <AppText className="text-[13px] text-text-secondary mb-2" type="medium">
                        Password
                      </AppText>
                      {passwordField({ value: password, onChange: setPassword, placeholder: "At least 6 characters", shown: showPassword, toggle: () => setShowPassword((p) => !p) })}
                      {!!password && (
                        <View className="flex-row items-center gap-1.5 mt-2.5">
                          {[0, 1, 2, 3].map((i) => (
                            <View
                              key={i}
                              className="flex-1 h-1 rounded-[2px]"
                              style={{ backgroundColor: i < strength ? strengthColor : tc.border }}
                            />
                          ))}
                          <AppText className="text-[12px] ml-1.5 min-w-16 text-right" style={{ color: strengthColor }} type="medium">
                            {strengthLabel}
                          </AppText>
                        </View>
                      )}
                    </View>
                    <View className="mb-4">
                      <AppText className="text-[13px] text-text-secondary mb-2" type="medium">
                        Confirm password
                      </AppText>
                      {passwordField({ value: confirmPassword, onChange: setConfirmPassword, placeholder: "Type it again", shown: showConfirmPassword, toggle: () => setShowConfirmPassword((p) => !p) })}
                    </View>
                    <Pressable className="flex-row items-start mb-4.5 gap-2.5" onPress={() => setAgreedToTerms((p) => !p)}>
                      <View className={`w-5.5 h-5.5 rounded-[7px] border-[1.5px] items-center justify-center mt-px ${agreedToTerms ? "border-primary bg-primary" : "border-border bg-card"}`}>
                        {agreedToTerms && <Text className="text-primary-text text-[13px] font-bold">✓</Text>}
                      </View>
                      <AppText className="flex-1 text-[13px] text-text-muted leading-[20px]" type="regular">
                        I agree to Kokohor's{" "}
                        <AppText
                          className="text-text underline"
                          type="medium"
                          onPress={() => openLink("https://www.kokohorcircle.com/terms")}
                        >
                          Terms
                        </AppText>{" "}
                        and{" "}
                        <AppText
                          className="text-text underline"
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
                  <Animated.View entering={FadeIn.duration(160)} className="bg-danger-soft rounded-[14px] p-3 mb-1.5">
                    <AppText className="text-danger text-[13px]" type="medium">
                      {stepError}
                    </AppText>
                  </Animated.View>
                )}

                {primaryButton({ label: step === SIGNUP_STEPS.length - 1 ? "Create account" : "Continue", onPress: nextStep })}
              </Animated.View>

              <View className="flex-row justify-center mt-6.5">
                <AppText className="text-[14px] text-text-muted" type="regular">
                  Already have an account?{" "}
                </AppText>
                <TouchableOpacity onPress={switchToSignIn}>
                  <AppText className="text-[14px] text-text underline" type="bold">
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
              <AppText className="text-[28px] text-text tracking-[-0.5px] mb-2" type="bold">
                Check your email
              </AppText>
              <AppText className="text-[15px] text-text-muted leading-[22px] mb-6" type="regular">
                We sent a 6-digit code to{" "}
                <AppText className="text-text" type="bold">
                  {email || "your email"}
                </AppText>
                . Can't find it? Look in your spam or junk folder.
              </AppText>

              {otpBoxes()}

              {primaryButton({ label: "Verify and continue", onPress: handleVerifyOtp })}

              <TouchableOpacity
                onPress={handleResendOtp}
                disabled={resendTimer > 0 || isLoading}
                className="items-center mt-4.5"
              >
                <AppText className={`text-[14px] ${resendTimer > 0 ? "text-placeholder" : "text-text"}`} type="medium">
                  {resendTimer > 0 ? `Send a new code in ${resendTimer}s` : "Didn't get it? Send a new code"}
                </AppText>
              </TouchableOpacity>
            </Animated.View>
          )}

          {/* FORGOT PASSWORD */}
          {view === "reset" && (
            <Animated.View key="reset" entering={SlideInRight.duration(280)}>
              {backButton({ onPress: switchToSignIn })}
              <AppText className="text-[28px] text-text tracking-[-0.5px] mb-2" type="bold">
                Forgot your password?
              </AppText>
              <AppText className="text-[15px] text-text-muted leading-[22px] mb-6" type="regular">
                Enter the email on your account and we'll send you a code to set a new one.
              </AppText>
              <View className="mb-4">
                <AppText className="text-[13px] text-text-secondary mb-2" type="medium">
                  Email
                </AppText>
                <View className="flex-row items-center bg-surface-alt border border-transparent rounded-[16px] px-4 min-h-13.5">
                  <TextInput
                    className="flex-1 text-[15px] text-text py-3.5"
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
              <AppText className="text-[28px] text-text tracking-[-0.5px] mb-2" type="bold">
                Set a new password
              </AppText>
              <AppText className="text-[15px] text-text-muted leading-[22px] mb-6" type="regular">
                Enter the code we emailed to {email || "you"}, then choose a new password. Check spam
                if it hasn't arrived.
              </AppText>
              <AppText className="text-[13px] text-text-secondary mb-2" type="medium">
                Code
              </AppText>
              {otpBoxes()}
              <View className="mb-4 mt-2">
                <AppText className="text-[13px] text-text-secondary mb-2" type="medium">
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

export default AuthPage;