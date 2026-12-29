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
    <View className="flex-row items-center px-3 py-2 gap-1 border-b-border" style={styles.row}>
      <View className="flex-1 flex-row items-center rounded-[12px] px-2.5 h-10 gap-2 bg-input-background">
        <Search size={16} color={colors.textMuted} />
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.placeholder}
          className="flex-1 text-[15px] py-0 text-text"
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          onSubmitEditing={() => onNext?.()}
          blurOnSubmit={!navigable}
        />
        {navigable && hasQuery && (
          <AppText className="text-[12px] text-text-muted">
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
            className="p-1.5"
            onPress={onPrev}
            disabled={!matchCount}
            accessibilityLabel="Previous match"
          >
            <ChevronUp size={20} color={matchCount ? colors.text : colors.placeholder} />
          </TouchableOpacity>
          <TouchableOpacity
            className="p-1.5"
            onPress={onNext}
            disabled={!matchCount}
            accessibilityLabel="Next match"
          >
            <ChevronDown size={20} color={matchCount ? colors.text : colors.placeholder} />
          </TouchableOpacity>
        </>
      )}

      <TouchableOpacity onPress={onClose} className="pl-1.5 py-1.5" accessibilityLabel="Close search">
        <AppText type="medium" className="text-primary text-[14px]">
          Cancel
        </AppText>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { borderBottomWidth: StyleSheet.hairlineWidth },
});
