import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  AlertButton,
  AlertOptions,
  Animated,
  BackHandler,
  Easing,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { FullWindowOverlay } from "react-native-screens";
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  XCircle,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";

/**
 * App-wide confirm / alert dialog in the app's own theme, replacing the
 * system Alert. Use it exactly like Alert.alert:
 *
 *   appAlert("Delete post?", "This can't be undone.", [
 *     { text: "Cancel", style: "cancel" },
 *     { text: "Delete", style: "destructive", onPress: remove },
 *   ]);
 *
 * Always drawn above everything, including other open modals / sheets:
 *  - iOS: in a FullWindowOverlay (its own window). A second RN <Modal> can't
 *    be presented while another modal is open on iOS — it silently never
 *    appears, which is why alerts from inside sheets were invisible.
 *  - Android: in a <Modal>, which is its own window stacked on top of any
 *    open modal.
 *
 * Mounted once by <DialogProvider> in app/_layout.tsx. Dialogs opened while
 * another is showing are queued. If the provider isn't mounted (very early
 * startup), it falls back to the system Alert so nothing is ever lost.
 */
type Tone = "info" | "success" | "danger" | "warning";

interface DialogRequest {
  id: number;
  title: string;
  message?: string;
  buttons: AlertButton[];
  cancelable: boolean;
  onDismiss?: () => void;
  tone: Tone;
}

let nextId = 1;
let enqueue: ((d: DialogRequest) => void) | null = null;

function inferTone(
  title: string,
  message: string | undefined,
  buttons: AlertButton[],
): Tone {
  const t = `${title} ${message || ""}`.toLowerCase();
  if (buttons.some((b) => b.style === "destructive")) return "danger";
  if (
    /\b(error|failed|fail|unable|couldn'?t|could not|denied|invalid|not allowed)\b/.test(
      t,
    )
  )
    return "danger";
  if (/\b(success|saved|done|sent|created|updated|added|copied|thank)/.test(t))
    return "success";
  if (
    /\b(warning|are you sure|confirm|required|missing|needed|please)\b/.test(t)
  )
    return "warning";
  return "info";
}

export function appAlert(
  title: string,
  message?: string,
  buttons?: AlertButton[],
  options?: AlertOptions,
) {
  const list = buttons && buttons.length ? buttons : [{ text: "OK" }];
  if (!enqueue) {
    Alert.alert(title, message, list, options);
    return;
  }
  enqueue({
    id: nextId++,
    title: String(title ?? ""),
    message: message ? String(message) : undefined,
    buttons: list,
    // Like Android's Alert: tapping outside closes it unless told otherwise,
    // but only when there's a safe way out (a cancel button or a single OK).
    cancelable:
      options?.cancelable ??
      (list.length === 1 || list.some((b) => b.style === "cancel")),
    onDismiss: options?.onDismiss,
    tone: inferTone(String(title ?? ""), message, list),
  });
}

/** Puts its children in a layer above every screen and modal. */
function TopLayer({
  children,
  onRequestClose,
}: {
  children: React.ReactNode;
  onRequestClose: () => void;
}) {
  if (Platform.OS === "ios") {
    return (
      <FullWindowOverlay>
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          {children}
        </View>
      </FullWindowOverlay>
    );
  }
  return (
    <Modal
      transparent
      visible
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      hardwareAccelerated
      onRequestClose={onRequestClose}
    >
      {children}
    </Modal>
  );
}

/** Promise helper: resolves true when the confirm button is pressed. */
export function appConfirm(
  title: string,
  message?: string,
  opts: {
    confirmText?: string;
    cancelText?: string;
    destructive?: boolean;
  } = {},
): Promise<boolean> {
  return new Promise((resolve) => {
    appAlert(
      title,
      message,
      [
        {
          text: opts.cancelText || "Cancel",
          style: "cancel",
          onPress: () => resolve(false),
        },
        {
          text: opts.confirmText || "Confirm",
          style: opts.destructive ? "destructive" : "default",
          onPress: () => resolve(true),
        },
      ],
      { onDismiss: () => resolve(false) },
    );
  });
}

export function DialogProvider({ children }: { children: React.ReactNode }) {
  const [queue, setQueue] = useState<DialogRequest[]>([]);
  const current = queue[0] || null;

  useEffect(() => {
    enqueue = (d) => setQueue((q) => [...q, d]);
    return () => {
      enqueue = null;
    };
  }, []);

  const close = useCallback((after?: () => void) => {
    setQueue((q) => q.slice(1));
    // Run the button's action after the dialog is gone, so an action that
    // opens another dialog or navigates doesn't fight this one.
    if (after) setTimeout(after, 180);
  }, []);

  return (
    <>
      {children}
      {current && (
        <DialogView key={current.id} dialog={current} onClose={close} />
      )}
    </>
  );
}

function DialogView({
  dialog,
  onClose,
}: {
  dialog: DialogRequest;
  onClose: (after?: () => void) => void;
}) {
  const { colors } = useTheme();
  const anim = useRef(new Animated.Value(0)).current;
  const closingRef = useRef(false);

  useEffect(() => {
    Animated.timing(anim, {
      toValue: 1,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [anim]);

  const finish = useCallback(
    (action?: () => void) => {
      if (closingRef.current) return;
      closingRef.current = true;
      Animated.timing(anim, {
        toValue: 0,
        duration: 130,
        useNativeDriver: true,
      }).start(() => onClose(action));
    },
    [anim, onClose],
  );

  const cancelButton = dialog.buttons.find((b) => b.style === "cancel");
  const dismiss = useCallback(() => {
    if (!dialog.cancelable) return;
    finish(() => {
      cancelButton?.onPress?.();
      dialog.onDismiss?.();
    });
  }, [dialog, cancelButton, finish]);

  // Android back button behaves like tapping outside.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      dismiss();
      return true;
    });
    return () => sub.remove();
  }, [dismiss]);

  const toneColor =
    dialog.tone === "danger"
      ? colors.danger
      : dialog.tone === "success"
        ? colors.success
        : dialog.tone === "warning"
          ? colors.warning
          : colors.primary;
  const toneSoft =
    dialog.tone === "danger"
      ? colors.dangerSoft
      : dialog.tone === "success"
        ? colors.successSoft
        : dialog.tone === "warning"
          ? colors.warningSoft
          : colors.primarySoft;
  const ToneIcon =
    dialog.tone === "danger"
      ? dialog.buttons.some((b) => b.style === "destructive")
        ? AlertTriangle
        : XCircle
      : dialog.tone === "success"
        ? CheckCircle2
        : dialog.tone === "warning"
          ? AlertTriangle
          : Info;

  // Cancel first (left / bottom), main action last — like iOS.
  const ordered = [
    ...dialog.buttons.filter((b) => b.style === "cancel"),
    ...dialog.buttons.filter((b) => b.style !== "cancel"),
  ];
  const stacked =
    ordered.length > 2 || ordered.some((b) => (b.text || "").length > 14);

  const buttonStyle = (b: AlertButton, isMain: boolean) => {
    if (b.style === "cancel") {
      return {
        box: {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderWidth: 1,
        },
        text: colors.text,
      };
    }
    if (b.style === "destructive") {
      return { box: { backgroundColor: colors.danger }, text: "#FFFFFF" };
    }
    if (isMain)
      return {
        box: { backgroundColor: colors.primary },
        text: colors.primaryText,
      };
    return {
      box: {
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderWidth: 1,
      },
      text: colors.text,
    };
  };

  return (
    <TopLayer onRequestClose={dismiss}>
      <Animated.View
        style={[
          styles.backdrop,
          { backgroundColor: colors.overlay, opacity: anim },
        ]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={dismiss}
          accessibilityLabel="Close dialog"
        />
        <Animated.View
          accessibilityRole="alert"
          style={[
            styles.card,
            {
              backgroundColor: colors.modalBackground,
              borderColor: colors.border,
              opacity: anim,
              transform: [
                {
                  scale: anim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.94, 1],
                  }),
                },
              ],
            },
          ]}
        >
          <View style={[styles.iconWrap, { backgroundColor: toneSoft }]}>
            <ToneIcon size={24} color={toneColor} />
          </View>

          {!!dialog.title && (
            <AppText type="bold" style={[styles.title, { color: colors.text }]}>
              {dialog.title}
            </AppText>
          )}
          {!!dialog.message && (
            <AppText style={[styles.message, { color: colors.textMuted }]}>
              {dialog.message}
            </AppText>
          )}

          <View style={[styles.buttons, stacked && styles.buttonsStacked]}>
            {(stacked ? [...ordered].reverse() : ordered).map((b, i, arr) => {
              const isMain = stacked ? i === 0 : i === arr.length - 1;
              const st = buttonStyle(b, isMain);
              return (
                <TouchableOpacity
                  key={`${b.text}-${i}`}
                  activeOpacity={0.85}
                  style={[styles.button, !stacked && styles.buttonFlex, st.box]}
                  onPress={() =>
                    finish(() => {
                      b.onPress?.();
                    })
                  }
                  accessibilityRole="button"
                >
                  <AppText
                    type="bold"
                    style={[styles.buttonText, { color: st.text }]}
                    numberOfLines={1}
                  >
                    {b.text || "OK"}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>
        </Animated.View>
      </Animated.View>
    </TopLayer>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9999,
    elevation: 9999,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  card: {
    width: "100%",
    maxWidth: 380,
    borderRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 18,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  iconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  title: { fontSize: 17, textAlign: "center", marginBottom: 6 },
  message: { fontSize: 14, lineHeight: 20, textAlign: "center" },
  buttons: {
    flexDirection: "row",
    gap: 10,
    marginTop: 20,
    alignSelf: "stretch",
  },
  buttonsStacked: { flexDirection: "column" },
  button: {
    height: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  buttonFlex: { flex: 1 },
  buttonText: { fontSize: 15 },
});
