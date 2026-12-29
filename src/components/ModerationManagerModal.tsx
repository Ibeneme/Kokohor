import React, { useEffect } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  TouchableOpacity,
  View,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { useDispatch, useSelector } from "react-redux";
import { AppText } from "@/src/ui/AppText";
import { FamilyAvatar } from "@/src/ui/FamilyAvatar";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { AppDispatch, RootState } from "@/src/redux/store";
import { fetchModeration, updateModeration } from "@/src/redux/slices/moderationSlice";
import { fetchUnreadCounts } from "@/src/redux/slices/feedSlice";

/** Profile → "Blocked & snoozed": review and undo blocks and snoozes. */
export function ModerationManagerModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const dispatch = useDispatch<AppDispatch>();
  const { blockedUsers, blockedFamilies, snoozes, saving, loaded } = useSelector((s: RootState) => s.moderation);

  useEffect(() => {
    if (visible) dispatch(fetchModeration());
  }, [visible, dispatch]);

  const undo = async (action: "unblock" | "unsnooze", targetType: "user" | "family", targetId: string) => {
    try {
      await dispatch(updateModeration({ action, targetType, targetId })).unwrap();
      dispatch(fetchUnreadCounts());
    } catch {
      /* the slice keeps the error; list stays as-is */
    }
  };

  const empty = loaded && !blockedUsers.length && !blockedFamilies.length && !snoozes.length;

  const Row = ({ title, sub, photo, seed, onPress, label }: any) => (
    <View className="flex-row items-center gap-3 py-2.5 border-b border-b-divider">
      <FamilyAvatar name={title} photo={photo} seed={seed} size={40} />
      <View className="flex-1">
        <AppText type="bold" className="text-[15px] text-text" numberOfLines={1}>
          {title}
        </AppText>
        {!!sub && <AppText className="text-[12px] text-text-muted mt-0.5">{sub}</AppText>}
      </View>
      <TouchableOpacity className="px-3.5 py-2 rounded-[12px] bg-surface-alt" onPress={onPress} disabled={saving}>
        <AppText type="bold" className="text-[13px] text-text">
          {label}
        </AppText>
      </TouchableOpacity>
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 bg-overlay justify-end">
        <Pressable className="flex-1" onPress={onClose} />
        <View className="bg-modal-background rounded-tl-[28px] rounded-tr-[28px] px-5 pt-2.5 pb-8.5">
          <View className="w-10 h-1 rounded-[2px] bg-border self-center mb-4" />
          <View className="flex-row items-center">
            <AppText type="bold" className="text-[19px] text-text flex-1">
              Blocked & snoozed
            </AppText>
            {saving && <ActivityIndicator color={colors.primary} />}
          </View>
          <ScrollView className="max-h-115" contentContainerClassName="pb-2">
            {!loaded && <ActivityIndicator style={{ marginTop: 24 }} color={colors.primary} />}
            {empty && (
              <AppText className="text-text-muted text-[14px] text-center mt-7 leading-[20px]">
                Nothing here. Use the ⋮ menu in a chat or on a member to snooze or block.
              </AppText>
            )}

            {snoozes.length > 0 && <AppText type="bold" className="text-[11px] tracking-[1px] text-text-muted mt-4.5 mb-2">SNOOZED</AppText>}
            {snoozes.map((sn) => (
              <Row
                key={`${sn.targetType}-${sn.target}`}
                title={sn.name || (sn.targetType === "user" ? "User" : "Family")}
                seed={sn.target}
                sub={`${sn.targetType === "user" ? "Person" : "Family"} · until ${new Date(sn.until).toLocaleString([], {
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}`}
                label="Unsnooze"
                onPress={() => undo("unsnooze", sn.targetType, sn.target)}
              />
            ))}

            {blockedFamilies.length > 0 && <AppText type="bold" className="text-[11px] tracking-[1px] text-text-muted mt-4.5 mb-2">BLOCKED FAMILIES</AppText>}
            {blockedFamilies.map((f) => (
              <Row
                key={f._id}
                title={f.familyName || "Family"}
                photo={f.familyPhoto}
                seed={f._id}
                label="Unblock"
                onPress={() => undo("unblock", "family", f._id)}
              />
            ))}

            {blockedUsers.length > 0 && <AppText type="bold" className="text-[11px] tracking-[1px] text-text-muted mt-4.5 mb-2">BLOCKED PEOPLE</AppText>}
            {blockedUsers.map((u) => (
              <Row
                key={u._id}
                title={`${u.firstName || ""} ${u.lastName || ""}`.trim() || "User"}
                photo={u.profilePicture}
                seed={u._id}
                label="Unblock"
                onPress={() => undo("unblock", "user", u._id)}
              />
            ))}
          </ScrollView>
          <TouchableOpacity className="mt-3.5 items-center py-3.5 rounded-[14px] bg-surface-alt" onPress={onClose}>
            <AppText type="bold" className="text-[15px] text-text">
              Done
            </AppText>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}
