import React, { useEffect, useState } from "react";
import { View, TouchableOpacity, StyleSheet, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Eye } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { appAlert } from "@/src/ui/Dialog";
import { useViewOnly, exitViewOnlySession } from "@/src/services/viewOnlySession";
import { useTopBanner } from "@/src/contexts/TopBannerProvider";

/**
 * Persistent bar shown while a parent is inspecting a child's account.
 *
 * It is intentionally always visible and not dismissible: a parent must
 * never be unsure whose account they're looking at. The lock itself is
 * enforced by the server on every write — this bar just makes the state
 * obvious and gives a one-tap way back.
 */
export default function ViewOnlyBanner() {
  const info = useViewOnly();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [exiting, setExiting] = useState(false);
  const { setViewOnlyVisible, announcementVisible } = useTopBanner();

  const showing = Boolean(info);
  useEffect(() => {
    setViewOnlyVisible(showing);
    return () => setViewOnlyVisible(false);
  }, [showing, setViewOnlyVisible]);

  if (!info) return null;

  const leave = () => {
    appAlert(
      "Exit view-only mode?",
      "You'll go back to your own account.",
      [
        { text: "Stay", style: "cancel" },
        {
          text: "Exit",
          onPress: async () => {
            setExiting(true);
            const ok = await exitViewOnlySession();
            setExiting(false);
            if (!ok) {
              appAlert(
                "Couldn't switch back",
                "Sign in again to get back into your own account."
              );
              return;
            }
            router.replace("/(tabs)/home");
          },
        },
      ]
    );
  };

  return (
    <View
      style={[
        styles.wrap,
        // Only the topmost banner carries the status-bar inset — if an
        // announcement is showing above this one, it already took it.
        { paddingTop: announcementVisible ? 6 : insets.top + 6 },
      ]}
    >
      <Eye size={15} color="#1A1A1A" />
      <AppText style={styles.text} numberOfLines={1}>
        Viewing <AppText type="bold" style={styles.name}>{info.childName}</AppText> — read only
      </AppText>
      <TouchableOpacity onPress={leave} style={styles.exitBtn} disabled={exiting}>
        {exiting ? (
          <ActivityIndicator size="small" color="#1A1A1A" />
        ) : (
          <AppText type="bold" style={styles.exitText}>
            Exit
          </AppText>
        )}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingBottom: 10,
    backgroundColor: "#FDE68A",
  },
  text: { flex: 1, fontSize: 12.5, color: "#1A1A1A" },
  name: { fontSize: 12.5, color: "#1A1A1A" },
  exitBtn: {
    backgroundColor: "#1A1A1A",
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 10,
    minWidth: 52,
    alignItems: "center",
  },
  exitText: { color: "#FDE68A", fontSize: 12 },
});
