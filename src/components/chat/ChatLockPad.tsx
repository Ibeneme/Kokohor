import React from "react";
import { View, TouchableOpacity } from "react-native";
import { Delete } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";

const MAX_DIGITS = 6;

/** Dots showing how many digits of a passcode have been entered. */
export function ChatLockDots({ length, max = MAX_DIGITS }: { length: number; max?: number }) {
  const styles = useStyles();
  return (
    <View style={styles.dotsRow}>
      {Array.from({ length: max }).map((_, i) => (
        <View key={i} style={[styles.dot, i < length && styles.dotFilled]} />
      ))}
    </View>
  );
}

/** Numeric keypad that appends/deletes digits on a controlled string value. */
export function ChatLockPad({
  value,
  onChange,
  maxLength = MAX_DIGITS,
}: {
  value: string;
  onChange: (next: string) => void;
  maxLength?: number;
}) {
  const styles = useStyles();
  const tc = useTheme().colors;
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
            if (key === "") return <View key="empty" style={styles.padKeyEmpty} />;
            if (key === "del") {
              return (
                <TouchableOpacity
                  key="del"
                  style={styles.padKey}
                  onPress={() => onChange(value.slice(0, -1))}
                  activeOpacity={0.6}
                >
                  <Delete size={24} color={tc.text} />
                </TouchableOpacity>
              );
            }
            return (
              <TouchableOpacity
                key={key}
                style={styles.padKey}
                onPress={() => {
                  if (value.length < maxLength) onChange(value + key);
                }}
                activeOpacity={0.6}
              >
                <AppText type="bold" style={styles.padKeyText}>
                  {key}
                </AppText>
              </TouchableOpacity>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const useStyles = makeThemedStyles((c) => ({
  dotsRow: { flexDirection: "row", justifyContent: "center", gap: 14, marginVertical: 24 },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: c.border,
    backgroundColor: "transparent",
  },
  dotFilled: { backgroundColor: c.primary, borderColor: c.primary },
  padContainer: { width: "100%", maxWidth: 300, alignSelf: "center" },
  padRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 14 },
  padKey: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: c.surfaceAlt,
    justifyContent: "center",
    alignItems: "center",
  },
  padKeyEmpty: { width: 64, height: 64 },
  padKeyText: { fontSize: 24, color: c.text },
}));
