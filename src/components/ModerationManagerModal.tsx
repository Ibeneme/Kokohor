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
import { makeThemedStyles } from "@/src/theme/themed";
import { AppDispatch, RootState } from "@/src/redux/store";
import { fetchModeration, updateModeration } from "@/src/redux/slices/moderationSlice";
import { fetchUnreadCounts } from "@/src/redux/slices/feedSlice";

/** Profile → "Blocked & snoozed": review and undo blocks and snoozes. */
export function ModerationManagerModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const styles = useStyles();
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
    <View style={styles.row}>
      <FamilyAvatar name={title} photo={photo} seed={seed} size={40} />
      <View style={{ flex: 1 }}>
        <AppText type="bold" style={styles.rowTitle} numberOfLines={1}>
          {title}
        </AppText>
        {!!sub && <AppText style={styles.rowSub}>{sub}</AppText>}
      </View>
      <TouchableOpacity style={styles.undoBtn} onPress={onPress} disabled={saving}>
        <AppText type="bold" style={styles.undoText}>
          {label}
        </AppText>
      </TouchableOpacity>
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <AppText type="bold" style={[styles.title, { flex: 1 }]}>
              Blocked & snoozed
            </AppText>
            {saving && <ActivityIndicator color={colors.primary} />}
          </View>
          <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ paddingBottom: 8 }}>
            {!loaded && <ActivityIndicator style={{ marginTop: 24 }} color={colors.primary} />}
            {empty && (
              <AppText style={styles.empty}>
                Nothing here. Use the ⋮ menu in a chat or on a member to snooze or block.
              </AppText>
            )}

            {snoozes.length > 0 && <AppText type="bold" style={styles.section}>SNOOZED</AppText>}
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

            {blockedFamilies.length > 0 && <AppText type="bold" style={styles.section}>BLOCKED FAMILIES</AppText>}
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

            {blockedUsers.length > 0 && <AppText type="bold" style={styles.section}>BLOCKED PEOPLE</AppText>}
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
          <TouchableOpacity style={styles.close} onPress={onClose}>
            <AppText type="bold" style={styles.closeText}>
              Done
            </AppText>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeThemedStyles((c) => ({
  overlay: { flex: 1, backgroundColor: c.overlay, justifyContent: "flex-end" },
  sheet: {
    backgroundColor: c.modalBackground,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 34,
  },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: c.border, alignSelf: "center", marginBottom: 16 },
  title: { fontSize: 19, color: c.text },
  section: { fontSize: 11, letterSpacing: 1, color: c.textMuted, marginTop: 18, marginBottom: 8 },
  empty: { color: c.textMuted, fontSize: 14, textAlign: "center", marginTop: 28, lineHeight: 20 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: c.divider,
  },
  rowTitle: { fontSize: 15, color: c.text },
  rowSub: { fontSize: 12, color: c.textMuted, marginTop: 2 },
  undoBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, backgroundColor: c.surfaceAlt },
  undoText: { fontSize: 13, color: c.text },
  close: { marginTop: 14, alignItems: "center", paddingVertical: 14, borderRadius: 14, backgroundColor: c.surfaceAlt },
  closeText: { fontSize: 15, color: c.text },
}));
