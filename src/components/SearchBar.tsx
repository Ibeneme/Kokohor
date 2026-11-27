import React, { useEffect, useRef } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { ChevronDown, ChevronUp, Search, X } from "lucide-react-native";
import { TextInput } from "@/src/ui/TextInput";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";

/**
 * Search field used by the chat screens and Home.
 *
 *  - Filter mode (Home): just the field + clear + Cancel.
 *  - Find-in-chat mode: pass `matchCount` / `activeIndex` / `onPrev` /
 *    `onNext` to get "2 of 7" and up/down arrows that jump between matches.
 */
export interface SearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  onClose: () => void;
  placeholder?: string;
  autoFocus?: boolean;
  matchCount?: number;
  activeIndex?: number; // 0-based
  onPrev?: () => void;
  onNext?: () => void;
}

export function SearchBar({
  value,
  onChangeText,
  onClose,
  placeholder = "Search",
  autoFocus = true,
  matchCount,
  activeIndex = 0,
  onPrev,
  onNext,
}: SearchBarProps) {
  const { colors } = useTheme();
  const inputRef = useRef<any>(null);
  const navigable = typeof matchCount === "number";
  const hasQuery = value.trim().length > 0;

  useEffect(() => {
    if (!autoFocus) return;
    const t = setTimeout(() => inputRef.current?.focus?.(), 120);
    return () => clearTimeout(t);
  }, [autoFocus]);

  return (
    <View style={[styles.row, { borderBottomColor: colors.border }]}>
      <View style={[styles.field, { backgroundColor: colors.inputBackground }]}>
        <Search size={16} color={colors.textMuted} />
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.placeholder}
          style={[styles.input, { color: colors.text }]}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          onSubmitEditing={() => onNext?.()}
          blurOnSubmit={!navigable}
        />
        {navigable && hasQuery && (
          <AppText style={[styles.count, { color: colors.textMuted }]}>
            {matchCount ? `${activeIndex + 1} of ${matchCount}` : "No results"}
          </AppText>
        )}
        {hasQuery && (
          <TouchableOpacity
            onPress={() => onChangeText("")}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="Clear search"
          >
            <X size={16} color={colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      {navigable && (
        <>
          <TouchableOpacity
            style={styles.navBtn}
            onPress={onPrev}
            disabled={!matchCount}
            accessibilityLabel="Previous match"
          >
            <ChevronUp size={20} color={matchCount ? colors.text : colors.placeholder} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.navBtn}
            onPress={onNext}
            disabled={!matchCount}
            accessibilityLabel="Next match"
          >
            <ChevronDown size={20} color={matchCount ? colors.text : colors.placeholder} />
          </TouchableOpacity>
        </>
      )}

      <TouchableOpacity onPress={onClose} style={styles.cancel} accessibilityLabel="Close search">
        <AppText type="medium" style={{ color: colors.primary, fontSize: 14 }}>
          Cancel
        </AppText>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  field: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    paddingHorizontal: 10,
    height: 40,
    gap: 8,
  },
  input: { flex: 1, fontSize: 15, paddingVertical: 0 },
  count: { fontSize: 12 },
  navBtn: { padding: 6 },
  cancel: { paddingLeft: 6, paddingVertical: 6 },
});
