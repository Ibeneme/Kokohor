import React from "react";
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  StyleSheet,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { Family } from "@/src/redux/slices/familySlice";

interface Props {
  visible: boolean;
  families: Family[];
  onSelect: (familyId: string) => void;
  onClose: () => void;
}

/** Minimal bottom-sheet family picker for "Repost to…" — repostContent
 * requires a target family (routes/kokohor/unifiedContent.routes.js's
 * `/:id/repost`), so reposting needs the user to pick one of their own
 * families even when the original item was public. */
export function RepostPicker({ visible, families, onSelect, onClose }: Props) {
  const { colors, typeStyle } = useTheme();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity className="flex-1 justify-end bg-overlay" activeOpacity={1} onPress={onClose}>
        <View className="rounded-tl-[20px] rounded-tr-[20px] p-5 pb-9 max-h-[60%] bg-modal-background">
          <Text style={[typeStyle.h3, { color: colors.text, marginBottom: 12 }]}>Repost to…</Text>
          {families.length === 0 ? (
            <Text style={[typeStyle.body, { color: colors.textMuted }]}>
              You're not a member of any family yet.
            </Text>
          ) : (
            <FlatList
              data={families}
              keyExtractor={(f) => f._id}
              renderItem={({ item }) => (
                <TouchableOpacity
                  className="py-3.5 border-border"
                  style={styles.row}
                  onPress={() => onSelect(item._id)}
                >
                  <Text style={[typeStyle.bodyMedium, { color: colors.text }]}>{item.familyName}</Text>
                </TouchableOpacity>
              )}
            />
          )}
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  row: { borderBottomWidth: StyleSheet.hairlineWidth },
});
