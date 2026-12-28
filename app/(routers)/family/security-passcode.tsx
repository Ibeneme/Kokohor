import React, { useState, useEffect, useRef } from "react";
import {
  View,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Animated,
  Dimensions,
  Linking,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  Lock,
  Delete,
  ChevronLeft,
  CheckCircle,
  AlertCircle,
  Mail,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import {
  setUserPasscode,
  verifyUserPasscode,
  logoutUser,
} from "@/src/redux/slices/userSlice";

import { makeThemedStyles } from "@/src/theme/themed";
import { useTheme } from "@/src/contexts/ThemeProvider";

const { height: SCREEN_HEIGHT } = Dimensions.get("window");

const ALWAYS_YELLOW_BG = "#FACC15";
const ALWAYS_BLACK_TEXT = "#000000";

const STATIC_QUESTIONS = [
  "What city were you born in?",
  "What is your mother's maiden name?",
  "What was the name of your first pet?",
  "What was your childhood nickname?",
];

const MAX_DIGITS = 6;
const MIN_DIGITS = 6;

// ---------- RECOVERY RULES ----------
const SUPPORT_EMAIL = "kokohorcircle@gmail.com";
const MAX_ATTEMPTS = 3; // wrong security answers per round
const LOCK_DURATION_MS = 3 * 60 * 60 * 1000; // 3 hours

type Guard = {
  attempts: number;
  round: number;
  lockedUntil: number | null;
  supportRequired: boolean;
};

const DEFAULT_GUARD: Guard = {
  attempts: 0,
  round: 0,
  lockedUntil: null,
  supportRequired: false,
};

const formatRemaining = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
};

const isNetworkError = (error: any) => {
  const msg = (typeof error === "string" ? error : error?.message) || "";
  return /network|timeout|timed out|offline|failed to fetch/i.test(msg);
};

// ---------- BOTTOM MODAL ----------
type ModalType = "error" | "info";

interface BottomModalProps {
  visible: boolean;
  type?: ModalType;
  title: string;
  message: string;
  primaryLabel?: string;
  onPrimary?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  onClose: () => void;
}

const BottomModal: React.FC<BottomModalProps> = ({
  visible,
  type = "info",
  title,
  message,
  primaryLabel = "OK",
  onPrimary,
  secondaryLabel,
  onSecondary,
  onClose,
}) => {
  const styles = useStyles();
  const tc = useTheme().colors;

  const slideAnim = useRef(new Animated.Value(SCREEN_HEIGHT)).current;

  useEffect(() => {
    if (visible) {
      Animated.spring(slideAnim, {
        toValue: 0,
        useNativeDriver: true,
        tension: 65,
        friction: 11,
      }).start();
    } else {
      Animated.timing(slideAnim, {
        toValue: SCREEN_HEIGHT,
        duration: 220,
        useNativeDriver: true,
      }).start();
    }
  }, [visible, slideAnim]);

  const iconColor = type === "error" ? tc.danger : tc.textMuted;
  const Icon = type === "error" ? AlertCircle : CheckCircle;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <Pressable style={styles.modalBackdrop} onPress={onClose}>
        <Animated.View
          style={[
            styles.modalSheet,
            { transform: [{ translateY: slideAnim }] },
          ]}
        >
          <Pressable>
            <View style={styles.modalHandle} />
            <View style={styles.modalIconWrap}>
              <Icon size={36} color={iconColor} />
            </View>
            <AppText type="bold" style={styles.modalTitle}>
              {title}
            </AppText>
            <AppText style={styles.modalMessage}>{message}</AppText>

            <TouchableOpacity
              style={[
                styles.modalPrimaryBtn,
                type === "error" && styles.modalPrimaryBtnError,
              ]}
              onPress={() => {
                onPrimary?.();
                onClose();
              }}
            >
              <AppText type="bold" style={styles.modalPrimaryBtnText}>
                {primaryLabel}
              </AppText>
            </TouchableOpacity>

            {secondaryLabel && (
              <TouchableOpacity
                style={styles.modalSecondaryBtn}
                onPress={() => {
                  onSecondary?.();
                  onClose();
                }}
              >
                <AppText style={styles.modalSecondaryBtnText}>
                  {secondaryLabel}
                </AppText>
              </TouchableOpacity>
            )}
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
};

// ---------- MAIN SCREEN ----------
interface SecurityPasscodeScreenProps {
  onSuccessUnlock?: () => void;
  onCancel?: () => void;
  /** Open straight on "Forgot passcode" (from Passcode settings). */
  startInForgot?: boolean;
}

const SecurityPasscodeScreen: React.FC<SecurityPasscodeScreenProps> = ({
  onSuccessUnlock,
  onCancel,
  startInForgot = false,
}) => {
  const styles = useStyles();
  const tc = useTheme().colors;

  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { user, requiresSecurityQuestion, securityQuestionPrompt } =
    useSelector((state: RootState) => state.user);

  const hasPasscode = Boolean(user?.passcode != null && user.passcode !== "");

  const [loading, setLoading] = useState(false);
  const [finished, setFinished] = useState(false);

  // --- VERIFY STATE ---
  const [enteredPasscode, setEnteredPasscode] = useState("");
  const [recoveryAnswer, setRecoveryAnswer] = useState("");
  const [verifyMode, setVerifyMode] = useState<"passcode" | "forgot">(
    startInForgot ? "forgot" : "passcode",
  );
  const inForgotMode = requiresSecurityQuestion || verifyMode === "forgot";

  // --- RESET PASSCODE AFTER SUCCESSFUL SECURITY QUESTION STATE ---
  const [isResettingPasscode, setIsResettingPasscode] = useState(false);
  const [resetStep, setResetStep] = useState<1 | 2>(1);
  const [newResetPasscode, setNewResetPasscode] = useState("");
  const [confirmResetPasscode, setConfirmResetPasscode] = useState("");

  // --- SETUP STATE ---
  const [setupStep, setSetupStep] = useState<1 | 2 | 3>(1);
  const [newPasscode, setNewPasscode] = useState("");
  const [confirmPasscode, setConfirmPasscode] = useState("");
  const [selectedQuestion, setSelectedQuestion] = useState(STATIC_QUESTIONS[0]);
  const [backupAnswer, setBackupAnswer] = useState("");

  // --- RECOVERY GUARD ---
  const guardKey = `passcode_guard_${user?._id ?? "anon"}`;
  const [guard, setGuard] = useState<Guard>(DEFAULT_GUARD);
  const guardRef = useRef<Guard>(DEFAULT_GUARD);
  const [guardLoaded, setGuardLoaded] = useState(false);
  const [now, setNow] = useState(Date.now());

  const lockedActive = guard.lockedUntil !== null && guard.lockedUntil > now;
  const remainingMs = lockedActive ? (guard.lockedUntil as number) - now : 0;

  // --- BOTTOM MODAL ---
  const [modalVisible, setModalVisible] = useState(false);
  const [modalConfig, setModalConfig] = useState<{
    type: ModalType;
    title: string;
    message: string;
    primaryLabel?: string;
    onPrimary?: () => void;
    secondaryLabel?: string;
    onSecondary?: () => void;
  }>({
    type: "info",
    title: "",
    message: "",
  });

  const showModal = (config: typeof modalConfig) => {
    setModalConfig(config);
    setModalVisible(true);
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(guardKey);
        if (raw && active) {
          const parsed: Guard = { ...DEFAULT_GUARD, ...JSON.parse(raw) };
          guardRef.current = parsed;
          setGuard(parsed);
          setNow(Date.now());
        }
      } catch (e) {
        // ignore
      } finally {
        if (active) setGuardLoaded(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [guardKey]);

  useEffect(() => {
    if (guard.lockedUntil === null || guard.lockedUntil <= Date.now()) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [guard.lockedUntil]);

  const persistGuard = async (next: Guard) => {
    guardRef.current = next;
    setGuard(next);
    try {
      await AsyncStorage.setItem(guardKey, JSON.stringify(next));
    } catch (e) {}
  };

  const clearGuard = async () => {
    guardRef.current = DEFAULT_GUARD;
    setGuard(DEFAULT_GUARD);
    try {
      await AsyncStorage.removeItem(guardKey);
    } catch (e) {}
  };

  const recordFailure = async (): Promise<{
    outcome: "retry" | "locked" | "support";
    remaining?: number;
  }> => {
    const g = guardRef.current;
    const attempts = g.attempts + 1;

    if (attempts < MAX_ATTEMPTS) {
      await persistGuard({ ...g, attempts });
      return { outcome: "retry", remaining: MAX_ATTEMPTS - attempts };
    }

    if (g.round >= 1) {
      await persistGuard({ ...g, attempts: 0, supportRequired: true });
      return { outcome: "support" };
    }

    await persistGuard({
      attempts: 0,
      round: 1,
      lockedUntil: Date.now() + LOCK_DURATION_MS,
      supportRequired: false,
    });
    setNow(Date.now());
    return { outcome: "locked" };
  };

  const handleBackPress = () => {
    if (isResettingPasscode) {
      setIsResettingPasscode(false);
      setResetStep(1);
      setNewResetPasscode("");
      setConfirmResetPasscode("");
      return;
    }
    if (onCancel) {
      onCancel();
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/families");
    }
  };

  const completeSuccess = async () => {
    await clearGuard();
    setFinished(true);
    if (onSuccessUnlock) {
      onSuccessUnlock();
    } else {
      router.replace("/(routers)/family/SafetyNetPage");
    }
  };

  const openSupportEmail = async () => {
    const subject = "Passcode Recovery - KYC Due Diligence Request";
    const body =
      "Hello Support,\n\nI am unable to access my Safety Net vault because I could not verify my security question. " +
      "Please assist me with the KYC due diligence process.\n\n" +
      `Name: ${user?.firstName ?? ""} ${user?.lastName ?? ""}\n` +
      `Email: ${user?.email ?? ""}\n` +
      `User ID: ${user?._id ?? ""}\n`;
    const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
      subject,
    )}&body=${encodeURIComponent(body)}`;
    try {
      const supported = await Linking.canOpenURL(url);
      if (!supported) throw new Error("no mail app");
      await Linking.openURL(url);
    } catch (e) {
      showModal({
        type: "info",
        title: "Email Support",
        message: `Please send an email to ${SUPPORT_EMAIL} to start your KYC due diligence review.`,
      });
    }
  };

  // ---------- VERIFY / UNLOCK ----------
  const handleVerifyPasscode = async () => {
    if (loading || finished || lockedActive) return;
    const forgot = inForgotMode;
    if (forgot && guardRef.current.supportRequired) return;

    setLoading(true);
    try {
      const payload: { passcode?: string; securityAnswer?: string } = {};

      if (forgot) {
        if (!recoveryAnswer.trim()) {
          showModal({
            type: "error",
            title: "Missing Answer",
            message: "Please provide your security answer.",
          });
          setLoading(false);
          return;
        }
        payload.securityAnswer = recoveryAnswer.trim();
      } else {
        if (!enteredPasscode || enteredPasscode.length < MIN_DIGITS) {
          showModal({
            type: "error",
            title: "Missing Passcode",
            message: "Please enter your 6-digit passcode.",
          });
          setLoading(false);
          return;
        }
        payload.passcode = enteredPasscode;
      }

      const resultAction: any = await dispatch(
        verifyUserPasscode(payload),
      ).unwrap();

      if (resultAction?.success === false) {
        throw new Error(resultAction?.message || "Verification failed");
      }

      if (forgot) {
        setLoading(false);
        setIsResettingPasscode(true);
        return;
      }

      await completeSuccess();
    } catch (error: any) {
      if (error?.locked || error?.message?.toLowerCase?.().includes("locked")) {
        showModal({
          type: "error",
          title: "Account Locked",
          message:
            error.message ||
            "Too many failed attempts. You are locked out for 3 hours and have been logged out.",
          primaryLabel: "OK",
          onPrimary: () => {
            dispatch(logoutUser());
            router.replace("/auth/login");
          },
        });
      } else if (isNetworkError(error)) {
        showModal({
          type: "error",
          title: "Connection Problem",
          message: "Please check your internet connection and try again.",
        });
      } else if (forgot) {
        const result = await recordFailure();
        setRecoveryAnswer("");

        if (result.outcome === "retry") {
          showModal({
            type: "error",
            title: "Incorrect Answer",
            message: `That answer is not correct. You have ${
              result.remaining
            } attempt${
              result.remaining === 1 ? "" : "s"
            } left before your account is locked for 3 hours.`,
          });
        } else if (result.outcome === "locked") {
          showModal({
            type: "error",
            title: "Too Many Attempts",
            message:
              "You entered the wrong answer 3 times. For your security, access is locked for 3 hours.",
          });
        } else {
          showModal({
            type: "error",
            title: "Verification Failed",
            message: `We could not verify your identity. Please contact support at ${SUPPORT_EMAIL} for a KYC due diligence review.`,
          });
        }
      } else {
        showModal({
          type: "error",
          title: "Verification Failed",
          message:
            (typeof error === "string" ? error : error?.message) ||
            "Incorrect passcode. Please try again.",
        });
        setEnteredPasscode("");
      }
    } finally {
      if (!isResettingPasscode) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (
      hasPasscode &&
      !finished &&
      !lockedActive &&
      !inForgotMode &&
      !isResettingPasscode &&
      enteredPasscode.length === MAX_DIGITS
    ) {
      const t = setTimeout(handleVerifyPasscode, 280);
      return () => clearTimeout(t);
    }
  }, [enteredPasscode]);

  // ---------- NUMBER PAD ----------
  const handleDigitPress = (digit: string) => {
    if (lockedActive) return;

    if (isResettingPasscode) {
      if (resetStep === 1) {
        if (newResetPasscode.length < MAX_DIGITS) {
          setNewResetPasscode((prev) => prev + digit);
        }
      } else {
        if (confirmResetPasscode.length < MAX_DIGITS) {
          setConfirmResetPasscode((prev) => prev + digit);
        }
      }
      return;
    }

    if (!hasPasscode) {
      if (setupStep === 1) {
        if (newPasscode.length < MAX_DIGITS) {
          setNewPasscode((prev) => prev + digit);
        }
      } else if (setupStep === 2) {
        if (confirmPasscode.length < MAX_DIGITS) {
          setConfirmPasscode((prev) => prev + digit);
        }
      }
    } else if (!inForgotMode) {
      if (enteredPasscode.length < MAX_DIGITS) {
        setEnteredPasscode((prev) => prev + digit);
      }
    }
  };

  const handleDelete = () => {
    if (isResettingPasscode) {
      if (resetStep === 1) {
        setNewResetPasscode((prev) => prev.slice(0, -1));
      } else {
        setConfirmResetPasscode((prev) => prev.slice(0, -1));
      }
      return;
    }

    if (!hasPasscode) {
      if (setupStep === 1) {
        setNewPasscode((prev) => prev.slice(0, -1));
      } else if (setupStep === 2) {
        setConfirmPasscode((prev) => prev.slice(0, -1));
      }
    } else if (!inForgotMode) {
      setEnteredPasscode((prev) => prev.slice(0, -1));
    }
  };

  const goToConfirm = () => {
    if (newPasscode.length < MIN_DIGITS) {
      showModal({
        type: "error",
        title: "Too Short",
        message: `Passcode must be exactly ${MIN_DIGITS} digits.`,
      });
      return;
    }
    setSetupStep(2);
  };

  const goToSecurityQuestion = () => {
    if (confirmPasscode.length < MIN_DIGITS) {
      showModal({
        type: "error",
        title: "Too Short",
        message: `Passcode must be exactly ${MIN_DIGITS} digits.`,
      });
      return;
    }
    if (newPasscode !== confirmPasscode) {
      showModal({
        type: "error",
        title: "Passcodes Don't Match",
        message: "The passcodes you entered do not match. Please try again.",
      });
      setConfirmPasscode("");
      return;
    }
    setSetupStep(3);
  };

  const handleSetupPasscode = async () => {
    if (loading || finished) return;
    if (!backupAnswer.trim()) {
      showModal({
        type: "error",
        title: "Missing Answer",
        message: "Please enter a security answer.",
      });
      return;
    }

    setLoading(true);
    try {
      const payload = {
        passcode: newPasscode,
        backupQuestion: selectedQuestion,
        backupAnswer: backupAnswer.trim(),
      };

      await dispatch(setUserPasscode(payload)).unwrap();
      await completeSuccess();
    } catch (error: any) {
      showModal({
        type: "error",
        title: "Setup Failed",
        message:
          typeof error === "string"
            ? error
            : error?.message || "Failed to set passcode.",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateNewPasscode = async () => {
    if (loading || finished) return;
    if (newResetPasscode.length < MIN_DIGITS) {
      showModal({
        type: "error",
        title: "Too Short",
        message: `Passcode must be exactly ${MIN_DIGITS} digits.`,
      });
      return;
    }

    if (resetStep === 1) {
      setResetStep(2);
      return;
    }

    if (newResetPasscode !== confirmResetPasscode) {
      showModal({
        type: "error",
        title: "Passcodes Don't Match",
        message: "The new passcodes do not match. Please try again.",
      });
      setConfirmResetPasscode("");
      return;
    }

    setLoading(true);
    try {
      const payload = {
        passcode: newResetPasscode,
        backupQuestion: user?.securityQuestion || STATIC_QUESTIONS[0],
        backupAnswer: recoveryAnswer.trim(),
      };

      await dispatch(setUserPasscode(payload)).unwrap();
      await completeSuccess();
    } catch (error: any) {
      showModal({
        type: "error",
        title: "Update Failed",
        message:
          typeof error === "string"
            ? error
            : error?.message || "Failed to update passcode.",
      });
    } finally {
      setLoading(false);
    }
  };

  const NumberPad = ({ dark = false }: { dark?: boolean }) => {
    const keys = [
      ["1", "2", "3"],
      ["4", "5", "6"],
      ["7", "8", "9"],
      ["", "0", "del"],
    ];

    return (
      <View style={styles.padContainer}>
        {keys.map((row, rowIdx) => (
          <View key={rowIdx} style={styles.padRow}>
            {row.map((key) => {
              if (key === "") {
                return <View key="empty" style={styles.padKeyEmpty} />;
              }
              if (key === "del") {
                return (
                  <TouchableOpacity
                    key="del"
                    style={styles.padKey}
                    onPress={handleDelete}
                    activeOpacity={0.6}
                  >
                    <Delete size={26} color={ALWAYS_BLACK_TEXT} />
                  </TouchableOpacity>
                );
              }
              return (
                <TouchableOpacity
                  key={key}
                  style={[styles.padKey, dark && styles.padKeyDark]}
                  onPress={() => handleDigitPress(key)}
                  activeOpacity={0.6}
                >
                  <AppText
                    type="bold"
                    style={[styles.padKeyText, dark && styles.padKeyTextDark]}
                  >
                    {key}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>
        ))}
      </View>
    );
  };

  const PasscodeDots = ({
    length,
    max = MAX_DIGITS,
    dark = false,
  }: {
    length: number;
    max?: number;
    dark?: boolean;
  }) => (
    <View style={styles.dotsRow}>
      {Array.from({ length: max }).map((_, i) => (
        <View
          key={i}
          style={[
            styles.dot,
            dark && styles.dotDark,
            i < length && (dark ? styles.dotFilledDark : styles.dotFilled),
          ]}
        />
      ))}
    </View>
  );

  const modalNode = (
    <BottomModal
      visible={modalVisible}
      type={modalConfig.type}
      title={modalConfig.title}
      message={modalConfig.message}
      primaryLabel={modalConfig.primaryLabel}
      onPrimary={modalConfig.onPrimary}
      secondaryLabel={modalConfig.secondaryLabel}
      onSecondary={modalConfig.onSecondary}
      onClose={() => setModalVisible(false)}
    />
  );

  if (finished || !guardLoaded) {
    return (
      <SafeAreaView style={[styles.yellowScreen, { justifyContent: "center" }]}>
        <ActivityIndicator size="large" color={ALWAYS_BLACK_TEXT} />
      </SafeAreaView>
    );
  }

  // ============================================================
  // RESET PASSCODE FLOW
  // ============================================================
  if (isResettingPasscode) {
    const isConfirmReset = resetStep === 2;
    const currentResetVal = isConfirmReset
      ? confirmResetPasscode
      : newResetPasscode;

    return (
      <>
        <SafeAreaView style={styles.yellowScreen}>
          <View style={styles.yellowContent}>
            <TouchableOpacity
              style={styles.backBtn}
              onPress={() => {
                if (isConfirmReset) {
                  setConfirmResetPasscode("");
                  setResetStep(1);
                } else {
                  handleBackPress();
                }
              }}
            >
              <ChevronLeft size={28} color={ALWAYS_BLACK_TEXT} />
            </TouchableOpacity>

            <AppText type="bold" style={styles.yellowTitle}>
              {isConfirmReset ? "Confirm New Passcode" : "Set New Passcode"}
            </AppText>
            <AppText style={styles.yellowSubtitle}>
              {isConfirmReset
                ? "Re-enter your new 6-digit passcode"
                : "Enter a new 6-digit passcode for your account"}
            </AppText>

            <PasscodeDots length={currentResetVal.length} dark />
            <NumberPad dark />

            {loading && (
              <ActivityIndicator
                color={ALWAYS_BLACK_TEXT}
                style={{ marginTop: 20 }}
              />
            )}

            {currentResetVal.length === MAX_DIGITS && !loading && (
              <TouchableOpacity
                style={styles.yellowPrimaryBtn}
                onPress={handleUpdateNewPasscode}
              >
                <AppText type="bold" style={styles.yellowPrimaryBtnText}>
                  {isConfirmReset ? "Update Passcode" : "Continue"}
                </AppText>
              </TouchableOpacity>
            )}
          </View>
        </SafeAreaView>
        {modalNode}
      </>
    );
  }

  // ============================================================
  // SETUP – STEP 1 & 2
  // ============================================================
  if (!hasPasscode && (setupStep === 1 || setupStep === 2)) {
    const isConfirm = setupStep === 2;
    const currentValue = isConfirm ? confirmPasscode : newPasscode;

    return (
      <>
        <SafeAreaView style={styles.yellowScreen}>
          <View style={styles.yellowContent}>
            <TouchableOpacity
              style={styles.backBtn}
              onPress={() => {
                if (isConfirm) {
                  setConfirmPasscode("");
                  setSetupStep(1);
                } else {
                  handleBackPress();
                }
              }}
            >
              <ChevronLeft size={28} color={ALWAYS_BLACK_TEXT} />
            </TouchableOpacity>

            <AppText type="bold" style={styles.yellowTitle}>
              {isConfirm ? "Confirm Passcode" : "Enter Passcode"}
            </AppText>
            <AppText style={styles.yellowSubtitle}>
              {isConfirm
                ? "Re-enter your 6-digit passcode"
                : "Create a 6-digit passcode"}
            </AppText>

            <PasscodeDots length={currentValue.length} dark />
            <NumberPad dark />

            {currentValue.length === MAX_DIGITS && (
              <TouchableOpacity
                style={styles.yellowPrimaryBtn}
                onPress={isConfirm ? goToSecurityQuestion : goToConfirm}
              >
                <AppText type="bold" style={styles.yellowPrimaryBtnText}>
                  {isConfirm ? "Continue" : "Next"}
                </AppText>
              </TouchableOpacity>
            )}
          </View>
        </SafeAreaView>
        {modalNode}
      </>
    );
  }

  // ============================================================
  // SETUP – STEP 3 (SECURITY QUESTION)
  // ============================================================
  if (!hasPasscode && setupStep === 3) {
    return (
      <>
        <SafeAreaView style={styles.yellowScreen}>
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            keyboardVerticalOffset={Platform.OS === "ios" ? 12 : 0}
          >
            <ScrollView
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.headerTopRow}>
                <TouchableOpacity
                  style={styles.whiteBackBtn}
                  onPress={() => setSetupStep(2)}
                >
                  <ChevronLeft size={24} color={ALWAYS_BLACK_TEXT} />
                </TouchableOpacity>
              </View>

              <View style={styles.iconContainer}>
                <Lock size={28} color={ALWAYS_BLACK_TEXT} />
              </View>

              <View style={styles.formContainer}>
                <AppText type="bold" style={styles.title}>
                  Security Question
                </AppText>
                <AppText style={styles.subtitle}>
                  Choose a question and answer in case you forget your passcode.
                </AppText>

                <View style={styles.card}>
                  <AppText style={styles.label}>Security Question</AppText>
                  <View style={styles.questionSelectorBox}>
                    {STATIC_QUESTIONS.map((q, idx) => (
                      <TouchableOpacity
                        key={idx}
                        style={[
                          styles.questionOption,
                          selectedQuestion === q &&
                            styles.selectedQuestionOption,
                        ]}
                        onPress={() => setSelectedQuestion(q)}
                      >
                        <AppText
                          style={[
                            styles.questionText,
                            selectedQuestion === q &&
                              styles.selectedQuestionText,
                          ]}
                        >
                          {q}
                        </AppText>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <AppText style={styles.label}>Your Answer</AppText>
                  <TextInput
                    style={styles.input}
                    value={backupAnswer}
                    onChangeText={setBackupAnswer}
                    placeholder="e.g. New York"
                    placeholderTextColor="rgba(0,0,0,0.45)"
                    autoCapitalize="words"
                  />

                  <View style={styles.buttonRow}>
                    <TouchableOpacity
                      style={styles.secondaryButton}
                      onPress={() => setSetupStep(2)}
                    >
                      <ChevronLeft size={18} color={ALWAYS_BLACK_TEXT} />
                      <AppText type="bold" style={styles.secondaryButtonText}>
                        Back
                      </AppText>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.primaryButton,
                        styles.flexButton,
                        !backupAnswer.trim() && styles.buttonDisabled,
                      ]}
                      onPress={handleSetupPasscode}
                      disabled={loading || !backupAnswer.trim()}
                    >
                      {loading ? (
                        <ActivityIndicator color={ALWAYS_YELLOW_BG} />
                      ) : (
                        <AppText type="bold" style={styles.buttonText}>
                          Save & Secure
                        </AppText>
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
        {modalNode}
      </>
    );
  }

  // ============================================================
  // VERIFY FLOW – LOCKED (3 hours)
  // ============================================================
  if (lockedActive) {
    return (
      <>
        <SafeAreaView style={styles.yellowScreen}>
          <View style={styles.yellowContent}>
            <TouchableOpacity style={styles.backBtn} onPress={handleBackPress}>
              <ChevronLeft size={28} color={ALWAYS_BLACK_TEXT} />
            </TouchableOpacity>

            <View style={styles.lockIconWrap}>
              <Lock size={34} color={ALWAYS_BLACK_TEXT} />
            </View>
            <AppText type="bold" style={styles.yellowTitle}>
              Access Locked
            </AppText>
            <AppText style={styles.yellowSubtitle}>
              Too many incorrect security answers. For your protection, access
              is locked. You can try again in:
            </AppText>
            <AppText type="bold" style={styles.countdownText}>
              {formatRemaining(remainingMs)}
            </AppText>
            <AppText style={styles.helperText}>
              After the lock ends you will get one more round of attempts. If
              those also fail, you will need to contact support for a KYC due
              diligence review.
            </AppText>
          </View>
        </SafeAreaView>
        {modalNode}
      </>
    );
  }

  // ============================================================
  // VERIFY FLOW – SUPPORT REQUIRED
  // ============================================================
  if (inForgotMode && guard.supportRequired) {
    return (
      <>
        <SafeAreaView style={styles.yellowScreen}>
          <View style={styles.yellowContent}>
            <TouchableOpacity
              style={styles.backBtn}
              onPress={() => {
                if (!requiresSecurityQuestion && verifyMode === "forgot") {
                  setVerifyMode("passcode");
                } else {
                  handleBackPress();
                }
              }}
            >
              <ChevronLeft size={28} color={ALWAYS_BLACK_TEXT} />
            </TouchableOpacity>

            <View style={styles.lockIconWrap}>
              <Mail size={34} color={ALWAYS_BLACK_TEXT} />
            </View>
            <AppText type="bold" style={styles.yellowTitle}>
              Contact Support
            </AppText>
            <AppText style={styles.yellowSubtitle}>
              We could not verify your identity. To restore access, please email
              our support team for a KYC due diligence review.
            </AppText>
            <AppText type="bold" style={styles.supportEmailText}>
              {SUPPORT_EMAIL}
            </AppText>

            <TouchableOpacity
              style={styles.yellowPrimaryBtn}
              onPress={openSupportEmail}
            >
              <AppText type="bold" style={styles.yellowPrimaryBtnText}>
                Email Support
              </AppText>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
        {modalNode}
      </>
    );
  }

  // ============================================================
  // VERIFY FLOW – PASSCODE / FORGOT PASSCODE
  // ============================================================
  const attemptsLeft = MAX_ATTEMPTS - guard.attempts;
  const questionText =
    securityQuestionPrompt ||
    user?.securityQuestion ||
    "Answer the security question you chose during setup";

  return (
    <>
      <SafeAreaView style={styles.yellowScreen}>
        <View style={styles.yellowContent}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => {
              if (!requiresSecurityQuestion && verifyMode === "forgot") {
                setRecoveryAnswer("");
                setVerifyMode("passcode");
              } else {
                handleBackPress();
              }
            }}
          >
            <ChevronLeft size={28} color={ALWAYS_BLACK_TEXT} />
          </TouchableOpacity>

          <AppText type="bold" style={styles.yellowTitle}>
            {inForgotMode ? "Forgot Passcode" : "Enter Passcode"}
          </AppText>
          <AppText style={styles.yellowSubtitle}>
            {inForgotMode
              ? "Answer your security question to verify it's you."
              : "Enter your 6-digit security passcode to access protected data."}
          </AppText>

          {!inForgotMode ? (
            <>
              <PasscodeDots length={enteredPasscode.length} dark />
              <NumberPad dark />
              {loading && (
                <ActivityIndicator
                  color={ALWAYS_BLACK_TEXT}
                  style={{ marginTop: 20 }}
                />
              )}

              <TouchableOpacity
                style={styles.linkBtn}
                onPress={() => {
                  setEnteredPasscode("");
                  setVerifyMode("forgot");
                }}
              >
                <AppText type="bold" style={styles.linkText}>
                  Forgot passcode?
                </AppText>
              </TouchableOpacity>
            </>
          ) : (
            <View style={{ width: "100%", maxWidth: 360 }}>
              <AppText
                style={[
                  styles.yellowSubtitle,
                  { fontWeight: "600", marginBottom: 8 },
                ]}
              >
                {questionText}
              </AppText>

              <TextInput
                style={styles.input}
                value={recoveryAnswer}
                onChangeText={setRecoveryAnswer}
                placeholder="Enter your security answer"
                placeholderTextColor="rgba(0,0,0,0.45)"
                autoCapitalize="words"
                autoCorrect={false}
              />

              <AppText style={styles.attemptsText}>
                {attemptsLeft} attempt{attemptsLeft === 1 ? "" : "s"} remaining
              </AppText>

              <TouchableOpacity
                style={[
                  styles.yellowPrimaryBtn,
                  !recoveryAnswer.trim() && { opacity: 0.5 },
                ]}
                onPress={handleVerifyPasscode}
                disabled={loading || !recoveryAnswer.trim()}
              >
                {loading ? (
                  <ActivityIndicator color={ALWAYS_YELLOW_BG} />
                ) : (
                  <AppText type="bold" style={styles.yellowPrimaryBtnText}>
                    Verify Answer
                  </AppText>
                )}
              </TouchableOpacity>

              {!requiresSecurityQuestion && (
                <TouchableOpacity
                  style={styles.linkBtn}
                  onPress={() => {
                    setRecoveryAnswer("");
                    setVerifyMode("passcode");
                  }}
                >
                  <AppText type="bold" style={styles.linkText}>
                    Back to passcode
                  </AppText>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      </SafeAreaView>
      {modalNode}
    </>
  );
};

const useStyles = makeThemedStyles((c) => {
  return {
    modalBackdrop: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.45)",
      justifyContent: "flex-end",
    },
    modalSheet: {
      backgroundColor: c.modalBackground,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingHorizontal: 24,
      paddingTop: 12,
      paddingBottom: Platform.OS === "ios" ? 40 : 28,
    },
    modalHandle: {
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: c.skeleton,
      alignSelf: "center",
      marginBottom: 20,
    },
    modalIconWrap: {
      alignItems: "center",
      marginBottom: 12,
    },
    modalTitle: {
      fontSize: 20,
      color: c.text,
      textAlign: "center",
      marginBottom: 8,
    },
    modalMessage: {
      fontSize: 15,
      color: c.textMuted,
      textAlign: "center",
      lineHeight: 22,
      marginBottom: 24,
    },
    modalPrimaryBtn: {
      backgroundColor: c.danger,
      height: 50,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
    },
    modalPrimaryBtnError: {
      backgroundColor: c.danger,
    },
    modalPrimaryBtnText: {
      color: "#FFF",
      fontSize: 16,
    },
    modalSecondaryBtn: {
      marginTop: 12,
      height: 50,
      alignItems: "center",
      justifyContent: "center",
    },
    modalSecondaryBtnText: {
      color: c.textMuted,
      fontSize: 15,
    },
    yellowScreen: {
      flex: 1,
      backgroundColor: ALWAYS_YELLOW_BG,
    },
    yellowContent: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 24,
    },
    backBtn: {
      position: "absolute",
      top: 12,
      left: 16,
      zIndex: 10,
      padding: 8,
    },
    yellowTitle: {
      fontSize: 22,
      color: ALWAYS_BLACK_TEXT,
      textAlign: "center",
      marginBottom: 8,
    },
    yellowSubtitle: {
      fontSize: 14,
      color: ALWAYS_BLACK_TEXT,
      textAlign: "center",
      marginBottom: 32,
    },
    yellowPrimaryBtn: {
      marginTop: 28,
      backgroundColor: ALWAYS_BLACK_TEXT,
      width: "100%",
      height: 50,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
    },
    yellowPrimaryBtnText: {
      color: ALWAYS_YELLOW_BG,
      fontSize: 16,
    },
    linkBtn: {
      marginTop: 8,
      paddingVertical: 12,
      paddingHorizontal: 16,
      alignItems: "center",
    },
    linkText: {
      fontSize: 14,
      color: ALWAYS_BLACK_TEXT,
      textDecorationLine: "underline",
    },
    lockIconWrap: {
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: "rgba(0,0,0,0.08)",
      justifyContent: "center",
      alignItems: "center",
      marginBottom: 20,
    },
    countdownText: {
      fontSize: 38,
      color: ALWAYS_BLACK_TEXT,
      textAlign: "center",
      marginBottom: 20,
      letterSpacing: 1,
    },
    helperText: {
      fontSize: 12,
      color: ALWAYS_BLACK_TEXT,
      textAlign: "center",
      lineHeight: 18,
      maxWidth: 320,
    },
    supportEmailText: {
      fontSize: 15,
      color: ALWAYS_BLACK_TEXT,
      textAlign: "center",
      marginTop: -12,
    },
    attemptsText: {
      fontSize: 12,
      color: ALWAYS_BLACK_TEXT,
      marginTop: 10,
      textAlign: "center",
    },
    dotsRow: {
      flexDirection: "row",
      justifyContent: "center",
      gap: 14,
      marginBottom: 40,
    },
    dot: {
      width: 14,
      height: 14,
      borderRadius: 7,
      borderWidth: 1.5,
      borderColor: ALWAYS_BLACK_TEXT,
      backgroundColor: "transparent",
    },
    dotFilled: {
      backgroundColor: ALWAYS_BLACK_TEXT,
      borderColor: ALWAYS_BLACK_TEXT,
    },
    dotDark: {
      borderColor: ALWAYS_BLACK_TEXT,
    },
    dotFilledDark: {
      backgroundColor: ALWAYS_BLACK_TEXT,
      borderColor: ALWAYS_BLACK_TEXT,
    },
    padContainer: {
      width: "100%",
      maxWidth: 320,
      alignSelf: "center",
    },
    padRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: 18,
    },
    padKey: {
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: "rgba(255,255,255,0.55)",
      justifyContent: "center",
      alignItems: "center",
    },
    padKeyDark: {
      backgroundColor: "rgba(0,0,0,0.08)",
    },
    padKeyEmpty: {
      width: 72,
      height: 72,
    },
    padKeyText: {
      fontSize: 28,
      color: ALWAYS_BLACK_TEXT,
    },
    padKeyTextDark: {
      color: ALWAYS_BLACK_TEXT,
    },
    container: {
      flex: 1,
      backgroundColor: ALWAYS_YELLOW_BG,
    },
    scrollContent: {
      flexGrow: 1,
      paddingHorizontal: 20,
      paddingTop: 8,
      paddingBottom: 40,
      alignItems: "center",
    },
    headerTopRow: {
      width: "100%",
      alignItems: "flex-start",
      marginBottom: 8,
    },
    whiteBackBtn: {
      padding: 8,
      borderRadius: 10,
      backgroundColor: "rgba(255,255,255,0.65)",
    },
    iconContainer: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: "rgba(0,0,0,0.08)",
      justifyContent: "center",
      alignItems: "center",
      marginBottom: 16,
    },
    formContainer: {
      width: "100%",
      maxWidth: 400,
    },
    title: {
      fontSize: 22,
      color: ALWAYS_BLACK_TEXT,
      textAlign: "center",
      marginBottom: 6,
    },
    subtitle: {
      fontSize: 14,
      color: ALWAYS_BLACK_TEXT,
      textAlign: "center",
      marginBottom: 20,
      lineHeight: 20,
    },
    card: {
      backgroundColor: "#FFFBEB",
      borderRadius: 16,
      padding: 20,
      borderWidth: 1,
      borderColor: ALWAYS_BLACK_TEXT,
    },
    label: {
      fontSize: 13,
      fontWeight: "600",
      color: ALWAYS_BLACK_TEXT,
      marginBottom: 8,
      marginTop: 12,
    },
    input: {
      backgroundColor: "#FFFFFF",
      borderWidth: 1,
      borderColor: ALWAYS_BLACK_TEXT,
      borderRadius: 12,
      paddingVertical: 14,
      paddingHorizontal: 16,
      fontSize: 16,
      color: ALWAYS_BLACK_TEXT,
    },
    questionSelectorBox: {
      gap: 8,
    },
    questionOption: {
      backgroundColor: "#FFFFFF",
      borderWidth: 1,
      borderColor: "rgba(0,0,0,0.25)",
      paddingVertical: 12,
      paddingHorizontal: 14,
      borderRadius: 10,
    },
    selectedQuestionOption: {
      borderColor: ALWAYS_BLACK_TEXT,
      backgroundColor: ALWAYS_YELLOW_BG,
    },
    questionText: {
      fontSize: 13,
      color: ALWAYS_BLACK_TEXT,
    },
    selectedQuestionText: {
      color: ALWAYS_BLACK_TEXT,
      fontWeight: "700",
    },
    primaryButton: {
      backgroundColor: ALWAYS_BLACK_TEXT,
      width: "100%",
      height: 50,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      flexDirection: "row",
      marginTop: 20,
    },
    buttonDisabled: {
      opacity: 0.45,
    },
    buttonText: {
      color: ALWAYS_YELLOW_BG,
      fontSize: 16,
    },
    secondaryButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      height: 50,
      paddingHorizontal: 16,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: ALWAYS_BLACK_TEXT,
      backgroundColor: "#FFFFFF",
      marginTop: 20,
    },
    secondaryButtonText: {
      color: ALWAYS_BLACK_TEXT,
      fontSize: 15,
      marginLeft: 2,
    },
    buttonRow: {
      flexDirection: "row",
      gap: 12,
    },
    flexButton: {
      flex: 1,
    },
  };
});

export default SecurityPasscodeScreen;
