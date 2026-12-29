import React, { useState } from "react";
import { FlatList, StyleProp, TouchableOpacity, View, ViewStyle } from "react-native";
import { Check, ChevronDown, Search, X } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { PopupCard } from "@/src/ui/PopupCard";
import { TextInput } from "@/src/ui/TextInput";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";

export interface SelectOption {
  label: string;
  value: string;
}

interface SelectModalProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  options: SelectOption[];
  /** One value, or the list of picked values when `multiple`. */
  value?: string | string[] | null;
  /** Called with the tapped value; with `multiple` the caller toggles it. */
  onSelect: (value: string) => void;
  multiple?: boolean;
}

/** The app's list picker: one choice closes it, several choices end with Done. */
export function SelectModal({
  visible, onClose, title, options, value, onSelect, multiple = false,
}: SelectModalProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [query, setQuery] = useState("");
  const shown = options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()));

  const close = () => {
    setQuery("");
    onClose();
  };

  return (
    <PopupCard visible={visible} onClose={close} width={400}>
      <View style={styles.header}>
        <AppText type="bold" style={{ fontSize: 17 }}>{title}</AppText>
        <TouchableOpacity accessibilityLabel={`Close ${title}`} onPress={close} hitSlop={10}>
          <X size={20} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
      {options.length > 7 && (
        <View style={styles.search}>
          <Search size={17} color={colors.placeholder} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder="Search"
            accessibilityLabel={`Search ${title}`}
            placeholderTextColor={colors.placeholder}
          />
        </View>
      )}
      <FlatList
        style={{ maxHeight: 340, flexShrink: 1 }}
        contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: 10 }}
        keyboardShouldPersistTaps="handled"
        data={shown}
        extraData={value}
        keyExtractor={(o) => o.value}
        ListEmptyComponent={<AppText style={styles.empty}>Nothing found</AppText>}
        renderItem={({ item }) => {
          const active = multiple ? !!value?.includes(item.value) : value === item.value;
          return (
            <TouchableOpacity
              accessibilityRole={multiple ? "checkbox" : "radio"}
              aria-checked={active}
              accessibilityLabel={item.label}
              style={[styles.row, active && { backgroundColor: colors.primarySoft }]}
              onPress={() => {
                onSelect(item.value);
                if (!multiple) close();
              }}
            >
              <AppText type={active ? "bold" : "medium"} style={{ flex: 1, fontSize: 15 }}>
                {item.label}
              </AppText>
              <View style={[styles.mark, { borderRadius: multiple ? 6 : 11 }, active && styles.markOn]}>
                {active && <Check size={14} color={colors.primaryText} />}
              </View>
            </TouchableOpacity>
          );
        }}
      />
      {multiple && (
        <TouchableOpacity accessibilityRole="button" style={styles.done} onPress={close}>
          <AppText type="bold" style={{ color: colors.primaryText }}>Done</AppText>
        </TouchableOpacity>
      )}
    </PopupCard>
  );
}

/** A form field that opens a SelectModal. */
export function SelectField({
  label, value, options, onChange, placeholder = "Select...", style,
}: {
  label: string;
  value?: string | null;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label ?? placeholder}`}
        style={[styles.field, style]}
        onPress={() => setOpen(true)}
      >
        <AppText style={{ flex: 1, fontSize: 15, color: current ? colors.text : colors.placeholder }}>
          {current?.label ?? placeholder}
        </AppText>
        <ChevronDown size={18} color={colors.textMuted} />
      </TouchableOpacity>
      <SelectModal
        visible={open}
        onClose={() => setOpen(false)}
        title={label}
        options={options}
        value={value}
        onSelect={onChange}
      />
    </>
  );
}

const useStyles = makeThemedStyles((c) => ({
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 20, paddingTop: 18, paddingBottom: 12,
  },
  search: {
    flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: 16, marginBottom: 10,
    paddingHorizontal: 12, borderRadius: 12, backgroundColor: c.surfaceAlt,
  },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: 11, fontSize: 15, color: c.text },
  empty: { textAlign: "center", padding: 24, color: c.textMuted },
  row: {
    flexDirection: "row", alignItems: "center", gap: 12,
    paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12, marginBottom: 2,
  },
  mark: {
    width: 22, height: 22, borderWidth: 1.5, borderColor: c.border,
    alignItems: "center", justifyContent: "center",
  },
  markOn: { backgroundColor: c.primary, borderColor: c.primary },
  done: {
    margin: 16, marginTop: 6, paddingVertical: 13, borderRadius: 12,
    alignItems: "center", backgroundColor: c.primary,
  },
  field: {
    flexDirection: "row", alignItems: "center", gap: 10, minHeight: 50, paddingHorizontal: 14,
    borderRadius: 12, borderWidth: 1.5, borderColor: c.border, backgroundColor: c.inputBackground,
  },
}));
