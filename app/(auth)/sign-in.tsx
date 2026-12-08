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
import kindredImage from "../../assets/home/new.png";
import axiosInstance from "@/src/redux/services/axiosInstance";

import { makeThemedStyles } from "@/src/theme/themed";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { appAlert } from "@/src/ui/Dialog";
async function getExpoPushTokenAsync(): Promise<string | null> {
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
  const tc = useTheme().colors;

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
      appAlert("Missing Fields", "Please enter both email and password.");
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
          "Verification Required",
          "Your account is not verified. We've sent a code to your email.",
          [{ text: "Enter Code", onPress: () => setView("otp") }]
        );
        return;
      }
      if (statusCode === 400 || statusCode === 401) {
        appAlert(
          "Invalid Credentials",
          serverMessage || "The email or password you entered is incorrect."
        );
      } else if (serverMessage?.toLowerCase().includes("verify")) {
        setView("otp");
      } else {
        appAlert("Login Failed", serverMessage || "Something went wrong.");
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
          "Registration Failed",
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
      appAlert("Required", "Please enter the full 6-digit code.");
      return;
    }
    setIsLoading(true);
    try {
      const result = await dispatch(
        verifyOtp({ email: email.trim(), otp: otpCode })
      );
      setIsLoading(false);
      if (verifyOtp.fulfilled.match(result)) {
        appAlert("Success", "Account verified! Please sign in.");
        setView("signin");
        setOtp(["", "", "", "", "", ""]);
      } else {
        appAlert(
          "Verification Failed",
          (result.payload as string) || "Invalid or expired code."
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
        appAlert("Sent", "A new code has been sent to your email.");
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
      return appAlert("Required", "Please enter your email");
    }
    setIsLoading(true);
    try {
      const result = await dispatch(forgotPassword({ email: email.trim() }));
      setIsLoading(false);
      if (forgotPassword.fulfilled.match(result)) {
        setView("new_password");
      } else {
        appAlert("Error", (result.payload as string) || "Email not found.");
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
      return appAlert("Required", "Fill in OTP and new password");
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
        appAlert("Success", "Password updated successfully");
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
    setOtp(["", "", "", "", "", ""]);
  };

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
          {/* LOGO */}
          <View style={styles.logoContainer}>
            <Image source={kindredImage} style={styles.logo} contentFit="contain" />
          </View>

          {/* SIGN IN / SIGN UP */}
          {(view === "signin" || view === "signup") && (
            <>
              <AppText style={styles.mainTitle} type="bold">
                {view === "signin"
                  ? "Get Started With Your Circle"
                  : "Create An Account"}
              </AppText>
              <AppText style={styles.subtitle} type="regular">
                {view === "signin"
                  ? "Sign in to your Account"
                  : "Join the family circle"}
              </AppText>

              {/* Segmented Control */}
              <View style={styles.segmentContainer}>
                <TouchableOpacity
                  style={[
                    styles.segmentBtn,
                    view === "signin" && styles.segmentBtnActive,
                  ]}
                  onPress={switchToSignIn}
                  activeOpacity={0.8}
                >
                  <AppText
                    style={[
                      styles.segmentText,
                      view === "signin" && styles.segmentTextActive,
                    ]}
                    type="bold"
                  >
                    Login
                  </AppText>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.segmentBtn,
                    view === "signup" && styles.segmentBtnActive,
                  ]}
                  onPress={switchToSignUp}
                  activeOpacity={0.8}
                >
                  <AppText
                    style={[
                      styles.segmentText,
                      view === "signup" && styles.segmentTextActive,
                    ]}
                    type="bold"
                  >
                    Sign Up
                  </AppText>
                </TouchableOpacity>
              </View>

              {/* SIGN IN FORM */}
              {view === "signin" && (
                <>
                  <View style={styles.field}>
                    <AppText style={styles.label} type="medium">
                      Email
                    </AppText>
                    <View style={styles.inputBox}>
                      <TextInput
                        style={styles.input}
                        placeholder="name@company.com"
                        placeholderTextColor={tc.placeholder}
                        keyboardType="email-address"
                        autoCapitalize="none"
                        value={email}
                        onChangeText={setEmail}
                      />
                    </View>
                  </View>

                  <View style={styles.field}>
                    <AppText style={styles.label} type="medium">
                      Password
                    </AppText>
                    <View style={styles.inputBox}>
                      <TextInput
                        style={styles.input}
                        placeholder="••••••••"
                        placeholderTextColor={tc.placeholder}
                        secureTextEntry={!showPassword}
                        value={password}
                        onChangeText={setPassword}
                      />
                      <Pressable
                        onPress={() => setShowPassword((p) => !p)}
                        hitSlop={12}
                      >
                        {showPassword ? (
                          <EyeOff size={20} color={tc.placeholder} />
                        ) : (
                          <Eye size={20} color={tc.placeholder} />
                        )}
                      </Pressable>
                    </View>
                  </View>

                  <TouchableOpacity
                    style={styles.forgotRow}
                    onPress={() => setView("reset")}
                  >
                    <AppText style={styles.forgotText} type="medium">
                      Forgot Password?
                    </AppText>
                  </TouchableOpacity>

                  {/* A child invited by a parent has a code, not a password
                      yet — this is their way in. */}
                  <TouchableOpacity
                    style={styles.forgotRow}
                    onPress={() => router.push("/(auth)/child-verify" as any)}
                  >
                    <AppText style={styles.forgotText} type="medium">
                      Invited by a parent? Enter your code
                    </AppText>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.primaryBtn, isLoading && styles.btnDisabled]}
                    onPress={handleSignIn}
                    disabled={isLoading}
                    activeOpacity={0.85}
                  >
                    {isLoading ? (
                      <ActivityIndicator color={tc.text} />
                    ) : (
                      <AppText style={styles.primaryBtnText} type="bold">
                        Login
                      </AppText>
                    )}
                  </TouchableOpacity>

                  <View style={styles.footerRow}>
                    <AppText style={styles.footerText} type="regular">
                      Don't have an account?{" "}
                    </AppText>
                    <TouchableOpacity onPress={switchToSignUp}>
                      <AppText style={styles.footerLink} type="bold">
                        Sign Up
                      </AppText>
                    </TouchableOpacity>
                  </View>
                </>
              )}

              {/* SIGN UP FORM */}
              {view === "signup" && (
                <>
                  <View style={styles.row}>
                    <View style={[styles.field, { flex: 1 }]}>
                      <AppText style={styles.label} type="medium">
                        First Name
                      </AppText>
                      <View style={styles.inputBox}>
                        <TextInput
                          style={styles.input}
                          placeholder="First"
                          placeholderTextColor={tc.placeholder}
                          value={firstName}
                          onChangeText={setFirstName}
                          autoCapitalize="words"
                        />
                      </View>
                    </View>
                    <View style={[styles.field, { flex: 1 }]}>
                      <AppText style={styles.label} type="medium">
                        Last Name
                      </AppText>
                      <View style={styles.inputBox}>
                        <TextInput
                          style={styles.input}
                          placeholder="Last"
                          placeholderTextColor={tc.placeholder}
                          value={lastName}
                          onChangeText={setLastName}
                          autoCapitalize="words"
                        />
                      </View>
                    </View>
                  </View>

                  <View style={styles.field}>
                    <AppText style={styles.label} type="medium">
                      Phone Number
                    </AppText>
                    <View style={styles.inputBox}>
                      <TextInput
                        style={styles.input}
                        placeholder="0801 234 5678"
                        placeholderTextColor={tc.placeholder}
                        keyboardType="phone-pad"
                        value={phone}
                        onChangeText={setPhone}
                      />
                    </View>
                  </View>

                  <View style={styles.field}>
                    <AppText style={styles.label} type="medium">
                      Date of Birth
                    </AppText>
                    <TouchableOpacity
                      style={styles.inputBox}
                      onPress={() => setShowDatePicker(true)}
                      activeOpacity={0.7}
                    >
                      <AppText
                        style={[styles.dateText, !dob && { color: tc.placeholder }]}
                        type="regular"
                      >
                        {dob ? dob.toLocaleDateString() : "Tap to pick date"}
                      </AppText>
                      <Calendar size={20} color={tc.placeholder} />
                    </TouchableOpacity>

                    {showDatePicker && (
                      <ThemedDateTimePicker
                        value={dob || new Date()}
                        mode="date"
                        display={Platform.OS === "ios" ? "spinner" : "default"}
                        onChange={onDateChange}
                        maximumDate={new Date()}
                      />
                    )}
                  </View>

                  <View style={styles.field}>
                    <AppText style={styles.label} type="medium">
                      Email
                    </AppText>
                    <View style={styles.inputBox}>
                      <TextInput
                        style={styles.input}
                        placeholder="name@company.com"
                        placeholderTextColor={tc.placeholder}
                        keyboardType="email-address"
                        autoCapitalize="none"
                        value={email}
                        onChangeText={setEmail}
                      />
                    </View>
                  </View>

                  <View style={styles.field}>
                    <AppText style={styles.label} type="medium">
                      Password
                    </AppText>
                    <View style={styles.inputBox}>
                      <TextInput
                        style={styles.input}
                        placeholder="At least 6 characters"
                        placeholderTextColor={tc.placeholder}
                        secureTextEntry={!showPassword}
                        value={password}
                        onChangeText={setPassword}
                      />
                      <Pressable
                        onPress={() => setShowPassword((p) => !p)}
                        hitSlop={12}
                      >
                        {showPassword ? (
                          <EyeOff size={20} color={tc.placeholder} />
                        ) : (
                          <Eye size={20} color={tc.placeholder} />
                        )}
                      </Pressable>
                    </View>
                  </View>

                  <View style={styles.field}>
                    <AppText style={styles.label} type="medium">
                      Confirm Password
                    </AppText>
                    <View style={styles.inputBox}>
                      <TextInput
                        style={styles.input}
                        placeholder="Confirm password"
                        placeholderTextColor={tc.placeholder}
                        secureTextEntry={!showConfirmPassword}
                        value={confirmPassword}
                        onChangeText={setConfirmPassword}
                      />
                      <Pressable
                        onPress={() => setShowConfirmPassword((p) => !p)}
                        hitSlop={12}
                      >
                        {showConfirmPassword ? (
                          <EyeOff size={20} color={tc.placeholder} />
                        ) : (
                          <Eye size={20} color={tc.placeholder} />
                        )}
                      </Pressable>
                    </View>
                  </View>

                  <Pressable
                    style={styles.termsRow}
                    onPress={() => setAgreedToTerms((p) => !p)}
                  >
                    <View
                      style={[
                        styles.checkbox,
                        agreedToTerms && styles.checkboxChecked,
                      ]}
                    >
                      {agreedToTerms && <Text style={styles.checkmark}>✓</Text>}
                    </View>
                    <AppText style={styles.termsText} type="regular">
                      I agree to the{" "}
                      <AppText
                        style={styles.termsLink}
                        type="medium"
                        onPress={() => openLink("https://www.kokohorcircle.com/terms")}
                      >
                        Terms
                      </AppText>{" "}
                      &{" "}
                      <AppText
                        style={styles.termsLink}
                        type="medium"
                        onPress={() => openLink("https://www.kokohorcircle.com/privacy")}
                      >
                        Privacy Policy
                      </AppText>
                    </AppText>
                  </Pressable>

                  <TouchableOpacity
                    style={[
                      styles.primaryBtn,
                      (!agreedToTerms || isLoading) && styles.btnDisabled,
                    ]}
                    onPress={handleSignUp}
                    disabled={isLoading || !agreedToTerms}
                    activeOpacity={0.85}
                  >
                    {isLoading ? (
                      <ActivityIndicator color={tc.text} />
                    ) : (
                      <AppText style={styles.primaryBtnText} type="bold">
                        Sign Up
                      </AppText>
                    )}
                  </TouchableOpacity>

                  <View style={styles.footerRow}>
                    <AppText style={styles.footerText} type="regular">
                      Already have an account?{" "}
                    </AppText>
                    <TouchableOpacity onPress={switchToSignIn}>
                      <AppText style={styles.footerLink} type="bold">
                        Log in
                      </AppText>
                    </TouchableOpacity>
                  </View>
                </>
              )}
            </>
          )}

          {/* OTP VIEW */}
          {view === "otp" && (
            <>
              <TouchableOpacity style={styles.backBtn} onPress={switchToSignIn}>
                <ChevronLeft size={22} color={tc.textSecondary} />
              </TouchableOpacity>

              <AppText style={styles.otpTitle} type="bold">
                Enter Code Here
              </AppText>
              <AppText style={styles.otpSubtitle} type="regular">
                Please enter the code we just sent to{"\n"}
                <AppText style={styles.emailHighlight} type="medium">
                  {email}
                </AppText>{" "}
                {"\n\n"} If you don't see the email, please check your spam or junk
                folder.
              </AppText>

              {/* OTP Boxes */}
              <View style={styles.otpContainer}>
                {otp.map((digit, index) => (
                  <TextInput
                    key={index}
                    ref={(ref) => (otpRefs.current[index] = ref)}
                    style={[
                      styles.otpBox,
                      digit ? styles.otpBoxFilled : null,
                      digit ? { color: tc.background } : { color: tc.text },
                    ]}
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

              <TouchableOpacity
                onPress={handleResendOtp}
                disabled={resendTimer > 0 || isLoading}
                style={styles.resendBtn}
              >
                <AppText
                  style={[
                    styles.resendText,
                    resendTimer > 0 && styles.resendDisabled,
                  ]}
                  type="medium"
                >
                  {resendTimer > 0
                    ? `Request Again in ${resendTimer}s`
                    : "Request Again"}
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.primaryBtn, isLoading && styles.btnDisabled]}
                onPress={handleVerifyOtp}
                disabled={isLoading}
                activeOpacity={0.85}
              >
                {isLoading ? (
                  <ActivityIndicator color={tc.text} />
                ) : (
                  <AppText style={styles.primaryBtnText} type="bold">
                    Confirm Code
                  </AppText>
                )}
              </TouchableOpacity>

              <View style={styles.footerRow}>
                <AppText style={styles.footerText} type="regular">
                  Already have an account?{" "}
                </AppText>
                <TouchableOpacity onPress={switchToSignIn}>
                  <AppText style={styles.footerLink} type="bold">
                    Log in
                  </AppText>
                </TouchableOpacity>
              </View>
            </>
          )}

          {/* RESET PASSWORD */}
          {view === "reset" && (
            <>
              <TouchableOpacity style={styles.backBtn} onPress={switchToSignIn}>
                <ChevronLeft size={22} color={tc.textSecondary} />
              </TouchableOpacity>

              <AppText style={styles.mainTitle} type="bold">
                Reset Password
              </AppText>
              <AppText style={styles.subtitle} type="regular">
                Enter your email and we'll send you a code
              </AppText>

              <View style={styles.field}>
                <AppText style={styles.label} type="medium">
                  Email Address
                </AppText>
                <View style={styles.inputBox}>
                  <TextInput
                    style={styles.input}
                    placeholder="name@company.com"
                    placeholderTextColor={tc.placeholder}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={email}
                    onChangeText={setEmail}
                  />
                </View>
              </View>

              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  { marginTop: 12 },
                  isLoading && styles.btnDisabled,
                ]}
                onPress={handleForgotPassword}
                disabled={isLoading}
                activeOpacity={0.85}
              >
                {isLoading ? (
                  <ActivityIndicator color={tc.text} />
                ) : (
                  <AppText style={styles.primaryBtnText} type="bold">
                    Send Instructions
                  </AppText>
                )}
              </TouchableOpacity>
            </>
          )}

          {/* NEW PASSWORD */}
          {view === "new_password" && (
            <>
              <TouchableOpacity style={styles.backBtn} onPress={switchToSignIn}>
                <ChevronLeft size={22} color={tc.textSecondary} />
              </TouchableOpacity>

              <AppText style={styles.mainTitle} type="bold">
                Set New Password
              </AppText>
              <AppText style={styles.subtitle} type="regular">
                Enter the code we sent to your email + your new password{" "}
                {"\n\n"} If you don't see the email, please check your spam or junk
                folder.
              </AppText>

              <AppText style={[styles.label, { marginBottom: 12 }]} type="medium">
                Code (OTP)
              </AppText>

              <View style={styles.otpContainer}>
                {otp.map((digit, index) => (
                  <TextInput
                    key={index}
                    ref={(ref) => (otpRefs.current[index] = ref)}
                    style={[
                      styles.otpBox,
                      digit ? styles.otpBoxFilled : null,
                      digit ? { color: tc.background } : { color: tc.text },
                    ]}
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

              <View style={[styles.field, { marginTop: 20 }]}>
                <AppText style={styles.label} type="medium">
                  New Password
                </AppText>
                <View style={styles.inputBox}>
                  <TextInput
                    style={styles.input}
                    placeholder="New password"
                    placeholderTextColor={tc.placeholder}
                    secureTextEntry={!showPassword}
                    value={password}
                    onChangeText={setPassword}
                  />
                  <Pressable
                    onPress={() => setShowPassword((p) => !p)}
                    hitSlop={12}
                  >
                    {showPassword ? (
                      <EyeOff size={20} color={tc.placeholder} />
                    ) : (
                      <Eye size={20} color={tc.placeholder} />
                    )}
                  </Pressable>
                </View>
              </View>

              <TouchableOpacity
                style={[styles.primaryBtn, isLoading && styles.btnDisabled]}
                onPress={handleCompleteReset}
                disabled={isLoading}
                activeOpacity={0.85}
              >
                {isLoading ? (
                  <ActivityIndicator color={tc.text} />
                ) : (
                  <AppText style={styles.primaryBtnText} type="bold">
                    Save & Sign In
                  </AppText>
                )}
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const useStyles = makeThemedStyles((c) => {
  return {
  container: {
    flex: 1,
    backgroundColor: c.background,
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 48,
  },
  logoContainer: {
    alignItems: "center",
    marginBottom: 28,
    marginTop: 8,
  },
  logo: {
    height: 48,
    width: 140,
  },
  mainTitle: {
    fontSize: 26,
    color: c.text,
    textAlign: "center",
    marginBottom: 6,
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 15,
    color: c.textMuted,
    textAlign: "center",
    marginBottom: 28,
  },
  segmentContainer: {
    flexDirection: "row",
    backgroundColor: c.surfaceAlt,
    borderRadius: 14,
    padding: 4,
    marginBottom: 28,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 11,
    alignItems: "center",
  },
  segmentBtnActive: {
    backgroundColor: c.primary,
  },
  segmentText: {
    fontSize: 15,
    color: c.textMuted,
  },
  segmentTextActive: {
    color: c.text,
  },
  field: {
    marginBottom: 16,
  },
  label: {
    fontSize: 13,
    color: c.textSecondary,
    marginBottom: 8,
  },
  inputBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 14,
    paddingHorizontal: 16,
    minHeight: 54,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: c.text,
    paddingVertical: 14,
  },
  dateText: {
    flex: 1,
    fontSize: 15,
    color: c.text,
  },
  row: {
    flexDirection: "row",
    gap: 12,
  },
  forgotRow: {
    alignSelf: "flex-end",
    marginBottom: 20,
    marginTop: -4,
  },
  forgotText: {
    color: c.warning,
    fontSize: 13,
  },
  primaryBtn: {
    backgroundColor: c.primary,
    borderRadius: 14,
    paddingVertical: 17,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  primaryBtnText: {
    color: c.text,
    fontSize: 16,
  },
  btnDisabled: {
    opacity: 0.5,
  },
  footerRow: {
    flexDirection: "row",
    justify: "center",
    marginTop: 28,
  },
  footerText: {
    fontSize: 14,
    color: c.textMuted,
  },
  footerLink: {
    fontSize: 14,
    color: c.warning,
  },
  termsRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 20,
    gap: 10,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: c.border,
    backgroundColor: c.card,
    alignItems: "center",
    justify: "center",
    marginTop: 1,
  },
  checkboxChecked: {
    backgroundColor: c.primary,
    borderColor: c.primary,
  },
  checkmark: {
    color: c.text,
    fontSize: 13,
    fontWeight: "700",
  },
  termsText: {
    flex: 1,
    fontSize: 13,
    color: c.textMuted,
    lineHeight: 20,
  },
  termsLink: {
    color: c.warning,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: c.surfaceAlt,
    alignItems: "center",
    justify: "center",
    marginBottom: 20,
  },
  otpTitle: {
    fontSize: 26,
    color: c.text,
    textAlign: "center",
    marginBottom: 10,
  },
  otpSubtitle: {
    fontSize: 15,
    color: c.textMuted,
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 36,
  },
  emailHighlight: {
    color: c.warning,
  },
  otpContainer: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 10,
    marginBottom: 24,
  },
  otpBox: {
    width: 48,
    height: 56,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: c.border,
    backgroundColor: c.card,
    fontSize: 22,
    fontWeight: "600",
  },
  otpBoxFilled: {
    backgroundColor: c.text,
    borderColor: c.text,
  },
  resendBtn: {
    alignItems: "center",
    marginBottom: 28,
  },
  resendText: {
    color: c.warning,
    fontSize: 14,
  },
  resendDisabled: {
    color: c.placeholder,
  },
};
});

export default AuthPage;