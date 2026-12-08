import { Globe, RefreshCw } from "lucide-react-native";
import React, { useEffect } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useNetwork } from "@/src/contexts/NetworkProvider";
import { useTopBanner } from "@/src/contexts/TopBannerProvider";
import { AppText } from "@/src/ui/AppText";

/**
 * Top bar shown while offline, and briefly while catching up afterwards.
 *
 * Takes `insets.top` itself and reports its visibility to TopBannerProvider,
 * which is what stops the screens below adding the status-bar inset a
 * second time — the same arrangement AnnouncementBanner and ViewOnlyBanner
 * use. Without the report, this banner would reintroduce the double-gap
 * bug that provider exists to prevent.
 *
 * It never blocks interaction. Cached screens stay fully browsable
 * offline; this only explains why nothing new is arriving.
 */
export default function OfflineBanner() {
  const { online, syncing } = useNetwork();
  const insets = useSafeAreaInsets();
  const { setOfflineVisible } = useTopBanner();

  const showing = !online || syncing;

  useEffect(() => {
    setOfflineVisible(showing);
    return () => setOfflineVisible(false);
  }, [showing, setOfflineVisible]);

  if (!showing) return null;

  const offline = !online;

  return (
    <View
      style={[
        styles.bar,
        { paddingTop: insets.top, backgroundColor: offline ? "#3F3F46" : "#1D4ED8" },
      ]}
    >
      <View style={styles.row}>
        {offline ? (
          <Globe size={15} color="#FFFFFF" />
        ) : (
          <RefreshCw size={15} color="#FFFFFF" />
        )}
        <AppText style={styles.text} numberOfLines={1}>
          {offline
            ? "You're offline — showing saved content"
            : "Back online — catching up"}
        </AppText>
        {!offline ? (
          <ActivityIndicator size="small" color="#FFFFFF" style={styles.spinner} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    width: "100%",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  text: {
    flex: 1,
    color: "#FFFFFF",
    fontSize: 12.5,
  },
  spinner: {
    transform: [{ scale: 0.75 }],
  },
});
