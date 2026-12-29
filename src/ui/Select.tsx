import React, { useState } from "react";
import { FlatList, StyleProp, TouchableOpacity, View, ViewStyle } from "react-native";
import { Check, ChevronDown, Search, X } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { PopupCard } from "@/src/ui/PopupCard";
import { TextInput } from "@/src/ui/TextInput";
import { useTheme } from "@/src/contexts/ThemeProvider";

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
  const { colors } = useTheme();
  const [query, setQuery] = useState("");
  const shown = options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()));

  const close = () => {
    setQuery("");
    onClose();
  };

  return (
    <PopupCard visible={visible} onClose={close} width={400}>
      <View className="flex-row items-center justify-between px-5 pt-4.5 pb-3">
        <AppText type="bold" className="text-[17px]">{title}</AppText>
        <TouchableOpacity accessibilityLabel={`Close ${title}`} onPress={close} hitSlop={10}>
          <X size={20} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
      {options.length > 7 && (
        <View className="flex-row items-center gap-2 mx-4 mb-2.5 px-3 rounded-[12px] bg-surface-alt">
          <Search size={17} color={colors.placeholder} />
          <TextInput
            className="flex-1 min-w-0 py-[11px] text-[15px] text-text"
            value={query}
            onChangeText={setQuery}
            placeholder="Search"
            accessibilityLabel={`Search ${title}`}
            placeholderTextColor={colors.placeholder}
          />
        </View>
      )}
      <FlatList
        className="max-h-85 shrink"
        contentContainerClassName="px-2.5 pb-2.5"
        keyboardShouldPersistTaps="handled"
        data={shown}
        extraData={value}
        keyExtractor={(o) => o.value}
        ListEmptyComponent={<AppText className="text-center p-6 text-text-muted">Nothing found</AppText>}
        renderItem={({ item }) => {
          const active = multiple ? !!value?.includes(item.value) : value === item.value;
          return (
            <TouchableOpacity
              accessibilityRole={multiple ? "checkbox" : "radio"}
              aria-checked={active}
              accessibilityLabel={item.label}
              className={`flex-row items-center gap-3 px-3 py-3 rounded-[12px] mb-0.5 ${active ? "bg-primary-soft" : ""}`}
              onPress={() => {
                onSelect(item.value);
                if (!multiple) close();
              }}
            >
              <AppText type={active ? "bold" : "medium"} className="flex-1 text-[15px]">
                {item.label}
              </AppText>
              <View className={`w-5.5 h-5.5 border-[1.5px] items-center justify-center ${active ? "border-primary" : "border-border"} ${multiple ? "rounded-[6px]" : "rounded-[11px]"} ${active ? "bg-primary" : ""}`}>
                {active && <Check size={14} color={colors.primaryText} />}
              </View>
            </TouchableOpacity>
          );
        }}
      />
      {multiple && (
        <TouchableOpacity accessibilityRole="button" className="m-4 mt-1.5 py-[13px] rounded-[12px] items-center bg-primary" onPress={close}>
          <AppText type="bold" className="text-primary-text">Done</AppText>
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
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label ?? placeholder}`}
        className="flex-row items-center gap-2.5 min-h-12.5 px-3.5 rounded-[12px] border-[1.5px] border-border bg-input-background"
        style={style}
        onPress={() => setOpen(true)}
      >
        <AppText className={`flex-1 text-[15px] ${current ? "text-text" : "text-placeholder"}`}>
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
