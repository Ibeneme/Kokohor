import React, { forwardRef } from "react";
import {
  StyleSheet,
  TextInput as RNTextInput,
  TextInputProps,
  TextStyle,
} from "react-native";
import { fontFamily } from "@/src/theme/typography";

/**
 * Drop-in replacement for React Native's `TextInput` that always renders in
 * the Bricolage Grotesque family (loaded in app/_layout.tsx).
 *
 * Usage is identical — screens import it instead of the RN one:
 *   import { TextInput } from "@/src/ui/TextInput";
 *   const ref = useRef<TextInput>(null);
 *
 * Any `fontWeight` in the passed style picks the matching Bricolage weight
 * file (custom fonts don't synthesize weights reliably on Android), and the
 * font family is always overridden so every input in the app is consistent.
 */
function familyForWeight(weight: TextStyle["fontWeight"]): string {
  switch (String(weight ?? "400")) {
    case "500":
    case "medium":
      return fontFamily.medium;
    case "600":
    case "semibold":
      return fontFamily.semibold;
    case "700":
    case "bold":
      return fontFamily.bold;
    case "800":
    case "900":
    case "heavy":
    case "black":
      return fontFamily.extrabold;
    default:
      return fontFamily.regular;
  }
}

export const TextInput = forwardRef<RNTextInput, TextInputProps>(function BricolageTextInput(
  { style, ...rest },
  ref
) {
  const flat = (StyleSheet.flatten(style) || {}) as TextStyle;
  return (
    <RNTextInput
      ref={ref}
      {...rest}
      style={[style, { fontFamily: familyForWeight(flat.fontWeight), fontWeight: "normal" }]}
    />
  );
});

// Lets `useRef<TextInput>(null)` keep working with the same name.
export type TextInput = RNTextInput;

export default TextInput;
