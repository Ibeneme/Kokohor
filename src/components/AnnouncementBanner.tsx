import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, TouchableOpacity, StyleSheet, AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  X,
  AlertTriangle,
  Info,
  Wrench,
  Megaphone,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useSelector } from "react-redux";
import { RootState } from "@/src/redux/store";
import {
  Announcement,
  fetchActiveAnnouncements,
} from "@/src/services/announcements";
import { useTopBanner } from "@/src/contexts/TopBannerProvider";

const DISMISSED_KEY = "kokohor:dismissedAnnouncements";
const REFRESH_MS = 5 * 60 * 1000;

/**
 * App-wide announcement banner.
 *
 * Shows announcements whose window (startDate → deadline) covers now. A
 * closable banner can be dismissed per device — the id is remembered in
 * AsyncStorage so it stays dismissed across restarts. When isClosable is
 * false there is no close button and no way to dismiss it: it disappears
 * only once the deadline passes, which the banner checks on a timer so it
 * self-hides without waiting for a refetch.
 */
export default function AnnouncementBanner() {
  const insets = useSafeAreaInsets();
  const { setAnnouncementVisible } = useTopBanner();
  // Gated on being signed in — /announcements/active is an authed endpoint.
  const userId = useSelector((s: RootState) => s.user.user?._id);

  const [items, setItems] = useState<Announcement[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const loadedDismissed = useRef(false);

  // Remembered dismissals (per device).
  useEffect(() => {
    AsyncStorage.getItem(DISMISSED_KEY)
      .then((raw) => {
        if (raw) setDismissed(JSON.parse(raw));
      })
      .catch(() => {})
      .finally(() => {
        loadedDismissed.current = true;
      });
  }, []);

  const load = useCallback(() => {
    if (!userId) return;
    fetchActiveAnnouncements()
      .then(({ announcements }) => setItems(announcements))
      .catch(() => {
        /* a missing banner must never break the app shell */
      });
  }, [userId]);

  // Fetch on sign-in, then poll slowly and on every return to foreground.
  useEffect(() => {
    if (!userId) {
      setItems([]);
      return;
    }
    load();
    const interval = setInterval(load, REFRESH_MS);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") load();
    });
    return () => {
      clearInterval(interval);
      sub.remove();
    };
  }, [userId, load]);

  // Ticks the clock so a banner drops off exactly at its deadline.
  useEffect(() => {
    if (items.length === 0) return;
    const interval = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(interval);
  }, [items.length]);

  const dismiss = async (id: string) => {
    const next = [...dismissed, id];
    setDismissed(next);
    try {
      await AsyncStorage.setItem(DISMISSED_KEY, JSON.stringify(next.slice(-100)));
    } catch {
      /* dismissal is a convenience — losing it is not worth surfacing */
    }
  };

  const visible = items.filter((a) => {
    const started = new Date(a.startDate).getTime() <= now;
    const live = new Date(a.deadline).getTime() > now;
    if (!started || !live) return false;
    // Non-closable banners ignore any stored dismissal entirely, so an older
    // dismissal can't suppress a mandatory notice.
    if (!a.isClosable) return true;
    return !dismissed.includes(a._id);
  });

  const showing =
    Boolean(userId) && loadedDismissed.current && visible.length > 0;

  // Tells app/_layout.tsx to stop the screens below re-applying the status
  // bar inset this banner has already taken. In an effect, not inline,
  // because setting state during render would loop.
  useEffect(() => {
    setAnnouncementVisible(showing);
    return () => setAnnouncementVisible(false);
  }, [showing, setAnnouncementVisible]);

  if (!showing) return null;

  return (
    // One wrapper carrying the status-bar inset, then every active
    // announcement stacked inside it. The banner sits above the navigator in
    // app/_layout.tsx, outside any SafeAreaView, so the top inset has to be
    // applied here or the first row renders behind the notch.
    <View
      style={{
        paddingTop: insets.top,
        // The first banner's colour carries up behind the translucent status
        // bar, so it reads as one band at the very top of the screen rather
        // than a stripe floating below a gap.
        backgroundColor: visible[0].backgroundColor,
      }}
    >
      {visible.map((a, i) => {
        const Icon =
          a.type === "warning"
            ? AlertTriangle
            : a.type === "info"
              ? Info
              : a.type === "maintenance"
                ? Wrench
                : Megaphone;

        return (
          <View
            key={a._id}
            style={[
              styles.wrap,
              {
                backgroundColor: a.backgroundColor,
                // Hairline between stacked banners so two similar colours
                // don't read as one tall block.
                borderTopWidth: i === 0 ? 0 : StyleSheet.hairlineWidth,
                borderTopColor: a.textColor,
              },
            ]}
          >
            <Icon size={17} color={a.textColor} style={styles.icon} />
            <View style={styles.body}>
              <View style={styles.topLine}>
                <AppText
                  type="bold"
                  style={[styles.tag, { color: a.textColor }]}
                  numberOfLines={1}
                >
                  {(a.displayType || a.type).toUpperCase()}
                </AppText>
                {visible.length > 1 && (
                  <AppText style={[styles.count, { color: a.textColor }]}>
                    {i + 1} of {visible.length}
                  </AppText>
                )}
              </View>
              {!!a.title && (
                <AppText
                  type="bold"
                  style={[styles.title, { color: a.textColor }]}
                  numberOfLines={2}
                >
                  {a.title}
                </AppText>
              )}
              <AppText
                style={[styles.message, { color: a.textColor }]}
                numberOfLines={4}
              >
                {a.message}
              </AppText>
            </View>

            {a.isClosable && (
              <TouchableOpacity
                onPress={() => dismiss(a._id)}
                hitSlop={10}
                style={styles.closeBtn}
                accessibilityLabel="Dismiss announcement"
              >
                <X size={17} color={a.textColor} />
              </TouchableOpacity>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    gap: 10,
  },
  icon: { marginTop: 2 },
  body: { flex: 1, minWidth: 0 },
  topLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  tag: { fontSize: 10.5, letterSpacing: 1, flexShrink: 1 },
  count: { fontSize: 10.5, opacity: 0.8 },
  title: { fontSize: 14, marginTop: 2 },
  message: { fontSize: 13, marginTop: 1, lineHeight: 18 },
  closeBtn: { padding: 2, marginTop: 1 },
});
