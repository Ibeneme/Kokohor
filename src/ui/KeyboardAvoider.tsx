import React from "react";
import {
  KeyboardAvoidingView,
  KeyboardAvoidingViewProps,
  Platform,
  StyleSheet,
} from "react-native";

/**
 * One keyboard behaviour for every screen and sheet.
 *
 * Android runs edge-to-edge (app.json `edgeToEdgeEnabled`, always on from
 * Android 15), and there the window is no longer resized for the soft
 * keyboard — a KeyboardAvoidingView with `behavior={undefined}` on Android
 * therefore leaves inputs hidden behind the keyboard. KeyboardAvoidingView
 * only adds the space the keyboard actually overlaps, so it is also correct
 * on older Android versions where the window still resizes.
 *
 *  - screens:   <KeyboardAvoider> … </KeyboardAvoider>  (flex: 1)
 *  - modals / bottom sheets: <KeyboardAvoider sheet> … </KeyboardAvoider>
 *    (pads the bottom so the sheet rides up above the keyboard)
 */
export function KeyboardAvoider({
  sheet,
  style,
  behavior,
  children,
  ...rest
}: KeyboardAvoidingViewProps & { sheet?: boolean }) {
  const resolved =
    behavior ?? (Platform.OS === "ios" || sheet ? "padding" : "height");
  return (
    <KeyboardAvoidingView
      behavior={resolved}
      style={[sheet ? styles.sheet : styles.fill, style]}
      {...rest}
    >
      {children}
    </KeyboardAvoidingView>
  );
}

/** Default behaviour for an existing KeyboardAvoidingView. */
export const keyboardBehavior: "padding" | "height" =
  Platform.OS === "ios" ? "padding" : "height";

const styles = StyleSheet.create({
  fill: { flex: 1 },
  sheet: { flex: 1, justifyContent: "flex-end" },
});
