import React from "react";
import { Platform, View } from "react-native";
import DateTimePicker, {
  type DateTimePickerEvent,
} from "@react-native-community/datetimepicker";
import { useTheme } from "@/src/contexts/ThemeProvider";

/**
 * The app's date/time picker.
 *
 * Use this everywhere instead of importing `@react-native-community/
 * datetimepicker` directly. The native picker does not inherit the app's
 * theme: on iOS it follows the SYSTEM appearance unless `themeVariant` is
 * set, so a user running Kokohor in dark mode on a light phone (or the
 * reverse) got a picker that clashed with everything around it — and on
 * Android the spinner text stays near-black unless `textColor` is passed,
 * which is invisible on a dark sheet.
 *
 * Centralising it means a picker added later is themed by default rather
 * than by remembering to pass three props.
 */
export interface ThemedDateTimePickerProps {
  value: Date;
  onChange: (event: DateTimePickerEvent, date?: Date) => void;
  mode?: "date" | "time" | "datetime";
  display?: "default" | "spinner" | "calendar" | "clock" | "inline" | "compact";
  minimumDate?: Date;
  maximumDate?: Date;
  /** Wrap in a themed surface — for pickers shown inline in a sheet. */
  surface?: boolean;
  testID?: string;
}

export function ThemedDateTimePicker({
  value,
  onChange,
  mode = "date",
  display,
  minimumDate,
  maximumDate,
  surface = false,
  testID,
}: ThemedDateTimePickerProps) {
  const { colors, isDark } = useTheme();

  // iOS "inline"/"compact" render their own themed surface; "spinner" is the
  // sensible cross-platform default elsewhere.
  const resolvedDisplay =
    display || (Platform.OS === "ios" ? "spinner" : "default");

  const picker = (
    <DateTimePicker
      testID={testID}
      value={value}
      mode={mode}
      display={resolvedDisplay}
      onChange={onChange}
      minimumDate={minimumDate}
      maximumDate={maximumDate}
      // iOS: follow the APP's theme, not the device's.
      themeVariant={isDark ? "dark" : "light"}
      // Android spinner text; ignored by the iOS inline/compact styles.
      textColor={colors.text}
      accentColor={colors.primary}
    />
  );

  if (!surface) return picker;

  return (
    <View
      style={{
        backgroundColor: colors.modalBackground,
        borderRadius: 16,
        overflow: "hidden",
        paddingVertical: Platform.OS === "ios" ? 4 : 0,
      }}
    >
      {picker}
    </View>
  );
}

export default ThemedDateTimePicker;
