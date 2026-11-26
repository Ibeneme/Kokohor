import React from "react";
import { Text, TextProps } from "react-native";
import { useTheme } from "@/src/contexts/ThemeProvider";

interface AppTextProps extends TextProps {
  type?: "regular" | "medium" | "semibold" | "bold";
}

const FONT_BY_TYPE: Record<NonNullable<AppTextProps["type"]>, string> = {
  regular: "DMSansRegular",
  medium: "DMSansMedium",
  // DM Sans is loaded in 400/500/700 only, so semibold maps to bold.
  semibold: "DMSansBold",
  bold: "DMSansBold",
};

/**
 * App-wide text primitive. Defaults to the active theme's text color (it
 * used to hardcode a near-black, which made unstyled text invisible in the
 * dark themes); any `color` in `style` still wins.
 */
export const AppText = ({ style, type = "regular", ...props }: AppTextProps) => {
  const { colors } = useTheme();
  return (
    <Text
      style={[{ fontFamily: FONT_BY_TYPE[type] || FONT_BY_TYPE.regular, color: colors.text }, style]}
      {...props}
    />
  );
};
