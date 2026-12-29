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
      <Pressable className="flex-1 bg-[rgba(0,0,0,0.45)] justify-end" onPress={onClose}>
        <Animated.View
          className="bg-modal-background rounded-tl-[24px] rounded-tr-[24px] px-6 pt-3 pb-7 ios:pb-10"
          style={{ transform: [{ translateY: slideAnim }] }}
        >
          <Pressable>
            <View className="w-10 h-1 rounded-[2px] bg-skeleton self-center mb-5" />
            <View className="items-center mb-3">
              <Icon size={36} color={iconColor} />
            </View>
            <AppText type="bold" className="text-[20px] text-text text-center mb-2">
              {title}
            </AppText>
            <AppText className="text-[15px] text-text-muted text-center leading-[22px] mb-6">{message}</AppText>

            <TouchableOpacity
              className="h-12.5 rounded-[14px] items-center justify-center bg-danger"
              onPress={() => {
                onPrimary?.();
                onClose();
              }}
            >
              <AppText type="bold" className="text-white text-[16px]">
                {primaryLabel}
              </AppText>
            </TouchableOpacity>

            {secondaryLabel && (
              <TouchableOpacity
                className="mt-3 h-12.5 items-center justify-center"
                onPress={() => {
                  onSecondary?.();
                  onClose();
                }}
              >
                <AppText className="text-text-muted text-[15px]">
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
      <View className="w-full max-w-80 self-center">
        {keys.map((row, rowIdx) => (
          <View key={rowIdx} className="flex-row justify-between mb-4.5">
            {row.map((key) => {
              if (key === "") {
                return <View key="empty" className="w-18 h-18" />;
              }
              if (key === "del") {
                return (
                  <TouchableOpacity
                    key="del"
                    className="w-18 h-18 rounded-[36px] bg-[rgba(255,255,255,0.55)] justify-center items-center"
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
                  className={`w-18 h-18 rounded-[36px] justify-center items-center ${dark ? "bg-[rgba(0,0,0,0.08)]" : "bg-[rgba(255,255,255,0.55)]"}`}
                  onPress={() => handleDigitPress(key)}
                  activeOpacity={0.6}
                >
                  <AppText
                    type="bold"
                    className="text-[28px] text-black"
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
  }: {
    length: number;
    max?: number;
  }) => (
    <View className="flex-row justify-center gap-3.5 mb-10">
      {Array.from({ length: max }).map((_, i) => (
        <View
          key={i}
          className={`w-3.5 h-3.5 rounded-[7px] border-[1.5px] border-black ${i < length ? "bg-black" : "bg-transparent"}`}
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
      <SafeAreaView className="flex-1 bg-[#FACC15] justify-center">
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
        <SafeAreaView className="flex-1 bg-[#FACC15]">
          <View className="flex-1 items-center justify-center px-6">
            <TouchableOpacity
              className="absolute top-3 left-4 z-10 p-2"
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

            <AppText type="bold" className="text-[22px] text-black text-center mb-2">
              {isConfirmReset ? "Confirm New Passcode" : "Set New Passcode"}
            </AppText>
            <AppText className="text-[14px] text-black text-center mb-8">
              {isConfirmReset
                ? "Re-enter your new 6-digit passcode"
                : "Enter a new 6-digit passcode for your account"}
            </AppText>

            <PasscodeDots length={currentResetVal.length} />
            <NumberPad dark />

            {loading && (
              <ActivityIndicator
                color={ALWAYS_BLACK_TEXT}
                style={{ marginTop: 20 }}
              />
            )}

            {currentResetVal.length === MAX_DIGITS && !loading && (
              <TouchableOpacity
                className="mt-7 bg-black w-full h-12.5 rounded-[14px] items-center justify-center"
                onPress={handleUpdateNewPasscode}
              >
                <AppText type="bold" className="text-[#FACC15] text-[16px]">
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
        <SafeAreaView className="flex-1 bg-[#FACC15]">
          <View className="flex-1 items-center justify-center px-6">
            <TouchableOpacity
              className="absolute top-3 left-4 z-10 p-2"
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

            <AppText type="bold" className="text-[22px] text-black text-center mb-2">
              {isConfirm ? "Confirm Passcode" : "Enter Passcode"}
            </AppText>
            <AppText className="text-[14px] text-black text-center mb-8">
              {isConfirm
                ? "Re-enter your 6-digit passcode"
                : "Create a 6-digit passcode"}
            </AppText>

            <PasscodeDots length={currentValue.length} />
            <NumberPad dark />

            {currentValue.length === MAX_DIGITS && (
              <TouchableOpacity
                className="mt-7 bg-black w-full h-12.5 rounded-[14px] items-center justify-center"
                onPress={isConfirm ? goToSecurityQuestion : goToConfirm}
              >
                <AppText type="bold" className="text-[#FACC15] text-[16px]">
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
        <SafeAreaView className="flex-1 bg-[#FACC15]">
          <KeyboardAvoidingView
            className="flex-1"
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            keyboardVerticalOffset={Platform.OS === "ios" ? 12 : 0}
          >
            <ScrollView
              contentContainerClassName="grow px-5 pt-2 pb-10 items-center"
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <View className="w-full items-start mb-2">
                <TouchableOpacity
                  className="p-2 rounded-[10px] bg-[rgba(255,255,255,0.65)]"
                  onPress={() => setSetupStep(2)}
                >
                  <ChevronLeft size={24} color={ALWAYS_BLACK_TEXT} />
                </TouchableOpacity>
              </View>

              <View className="w-14 h-14 rounded-[28px] bg-[rgba(0,0,0,0.08)] justify-center items-center mb-4">
                <Lock size={28} color={ALWAYS_BLACK_TEXT} />
              </View>

              <View className="w-full max-w-100">
                <AppText type="bold" className="text-[22px] text-black text-center mb-1.5">
                  Security Question
                </AppText>
                <AppText className="text-[14px] text-black text-center mb-5 leading-[20px]">
                  Choose a question and answer in case you forget your passcode.
                </AppText>

                <View className="bg-[#FFFBEB] rounded-[16px] p-5 border border-black">
                  <AppText className="text-[13px] font-semibold text-black mb-2 mt-3">Security Question</AppText>
                  <View className="gap-2">
                    {STATIC_QUESTIONS.map((q, idx) => (
                      <TouchableOpacity
                        key={idx}
                        className={`border py-3 px-3.5 rounded-[10px] ${selectedQuestion === q ? "bg-[#FACC15] border-black" : "bg-white border-[rgba(0,0,0,0.25)]"}`}
                        onPress={() => setSelectedQuestion(q)}
                      >
                        <AppText
                          className={`text-[13px] ${selectedQuestion === q ? "text-black" : "text-black"} ${selectedQuestion === q ? "font-bold" : ""}`}
                        >
                          {q}
                        </AppText>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <AppText className="text-[13px] font-semibold text-black mb-2 mt-3">Your Answer</AppText>
                  <TextInput
                    className="bg-white border border-black rounded-[12px] py-3.5 px-4 text-[16px] text-black"
                    value={backupAnswer}
                    onChangeText={setBackupAnswer}
                    placeholder="e.g. New York"
                    placeholderTextColor="rgba(0,0,0,0.45)"
                    autoCapitalize="words"
                  />

                  <View className="flex-row gap-3">
                    <TouchableOpacity
                      className="flex-row items-center justify-center h-12.5 px-4 rounded-[12px] border border-black bg-white mt-5"
                      onPress={() => setSetupStep(2)}
                    >
                      <ChevronLeft size={18} color={ALWAYS_BLACK_TEXT} />
                      <AppText type="bold" className="text-black text-[15px] ml-0.5">
                        Back
                      </AppText>
                    </TouchableOpacity>

                    <TouchableOpacity
                      className={`bg-black w-full h-12.5 rounded-[12px] items-center justify-center flex-row mt-5 flex-1 ${!backupAnswer.trim() ? "opacity-45" : ""}`}
                      onPress={handleSetupPasscode}
                      disabled={loading || !backupAnswer.trim()}
                    >
                      {loading ? (
                        <ActivityIndicator color={ALWAYS_YELLOW_BG} />
                      ) : (
                        <AppText type="bold" className="text-[#FACC15] text-[16px]">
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
        <SafeAreaView className="flex-1 bg-[#FACC15]">
          <View className="flex-1 items-center justify-center px-6">
            <TouchableOpacity className="absolute top-3 left-4 z-10 p-2" onPress={handleBackPress}>
              <ChevronLeft size={28} color={ALWAYS_BLACK_TEXT} />
            </TouchableOpacity>

            <View className="w-18 h-18 rounded-[36px] bg-[rgba(0,0,0,0.08)] justify-center items-center mb-5">
              <Lock size={34} color={ALWAYS_BLACK_TEXT} />
            </View>
            <AppText type="bold" className="text-[22px] text-black text-center mb-2">
              Access Locked
            </AppText>
            <AppText className="text-[14px] text-black text-center mb-8">
              Too many incorrect security answers. For your protection, access
              is locked. You can try again in:
            </AppText>
            <AppText type="bold" className="text-[38px] text-black text-center mb-5 tracking-[1px]">
              {formatRemaining(remainingMs)}
            </AppText>
            <AppText className="text-[12px] text-black text-center leading-[18px] max-w-80">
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
        <SafeAreaView className="flex-1 bg-[#FACC15]">
          <View className="flex-1 items-center justify-center px-6">
            <TouchableOpacity
              className="absolute top-3 left-4 z-10 p-2"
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

            <View className="w-18 h-18 rounded-[36px] bg-[rgba(0,0,0,0.08)] justify-center items-center mb-5">
              <Mail size={34} color={ALWAYS_BLACK_TEXT} />
            </View>
            <AppText type="bold" className="text-[22px] text-black text-center mb-2">
              Contact Support
            </AppText>
            <AppText className="text-[14px] text-black text-center mb-8">
              We could not verify your identity. To restore access, please email
              our support team for a KYC due diligence review.
            </AppText>
            <AppText type="bold" className="text-[15px] text-black text-center -mt-3">
              {SUPPORT_EMAIL}
            </AppText>

            <TouchableOpacity
              className="mt-7 bg-black w-full h-12.5 rounded-[14px] items-center justify-center"
              onPress={openSupportEmail}
            >
              <AppText type="bold" className="text-[#FACC15] text-[16px]">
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
      <SafeAreaView className="flex-1 bg-[#FACC15]">
        <View className="flex-1 items-center justify-center px-6">
          <TouchableOpacity
            className="absolute top-3 left-4 z-10 p-2"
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

          <AppText type="bold" className="text-[22px] text-black text-center mb-2">
            {inForgotMode ? "Forgot Passcode" : "Enter Passcode"}
          </AppText>
          <AppText className="text-[14px] text-black text-center mb-8">
            {inForgotMode
              ? "Answer your security question to verify it's you."
              : "Enter your 6-digit security passcode to access protected data."}
          </AppText>

          {!inForgotMode ? (
            <>
              <PasscodeDots length={enteredPasscode.length} />
              <NumberPad dark />
              {loading && (
                <ActivityIndicator
                  color={ALWAYS_BLACK_TEXT}
                  style={{ marginTop: 20 }}
                />
              )}

              <TouchableOpacity
                className="mt-2 py-3 px-4 items-center"
                onPress={() => {
                  setEnteredPasscode("");
                  setVerifyMode("forgot");
                }}
              >
                <AppText type="bold" className="text-[14px] text-black underline">
                  Forgot passcode?
                </AppText>
              </TouchableOpacity>
            </>
          ) : (
            <View className="w-full max-w-90">
              <AppText
                className="text-[14px] text-black text-center mb-2 font-semibold"
              >
                {questionText}
              </AppText>

              <TextInput
                className="bg-white border border-black rounded-[12px] py-3.5 px-4 text-[16px] text-black"
                value={recoveryAnswer}
                onChangeText={setRecoveryAnswer}
                placeholder="Enter your security answer"
                placeholderTextColor="rgba(0,0,0,0.45)"
                autoCapitalize="words"
                autoCorrect={false}
              />

              <AppText className="text-[12px] text-black mt-2.5 text-center">
                {attemptsLeft} attempt{attemptsLeft === 1 ? "" : "s"} remaining
              </AppText>

              <TouchableOpacity
                className={`mt-7 bg-black w-full h-12.5 rounded-[14px] items-center justify-center ${!recoveryAnswer.trim() ? "opacity-50" : ""}`}
                onPress={handleVerifyPasscode}
                disabled={loading || !recoveryAnswer.trim()}
              >
                {loading ? (
                  <ActivityIndicator color={ALWAYS_YELLOW_BG} />
                ) : (
                  <AppText type="bold" className="text-[#FACC15] text-[16px]">
                    Verify Answer
                  </AppText>
                )}
              </TouchableOpacity>

              {!requiresSecurityQuestion && (
                <TouchableOpacity
                  className="mt-2 py-3 px-4 items-center"
                  onPress={() => {
                    setRecoveryAnswer("");
                    setVerifyMode("passcode");
                  }}
                >
                  <AppText type="bold" className="text-[14px] text-black underline">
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

export default SecurityPasscodeScreen;
