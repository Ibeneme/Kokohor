import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Animated, DeviceEventEmitter, Image, PanResponder, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Bell } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";

/**
 * In-app top banner for notifications that arrive while the app is open
 * (foreground pushes and live family chat messages). Slides down from the
 * top, auto-hides after a few seconds, tap to open, swipe up to dismiss.
 *
 *   const { showBanner } = useInAppBanner();
 *   showBanner({ title, body, onPress });
 *
 * Non-React code can trigger it too:
 *   DeviceEventEmitter.emit(IN_APP_BANNER_EVENT, { title, body, data })
 */
export const IN_APP_BANNER_EVENT = "KOKOHOR_IN_APP_BANNER";

export interface BannerPayload {
  title: string;
  body?: string;
  imageUrl?: string;
  /** Used to de-duplicate the same item arriving twice (push + socket). */
  key?: string;
  onPress?: () => void;
}

interface BannerContextValue {
  showBanner: (payload: BannerPayload) => void;
}

const BannerContext = createContext<BannerContextValue>({ showBanner: () => {} });
export const useInAppBanner = () => useContext(BannerContext);

const VISIBLE_MS = 4200;

export function InAppBannerProvider({ children }: { children: React.ReactNode }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState<BannerPayload | null>(null);
  const translateY = useRef(new Animated.Value(-200)).current;
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recentKeys = useRef<Map<string, number>>(new Map());
  const queue = useRef<BannerPayload[]>([]);

  const hide = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    Animated.timing(translateY, { toValue: -200, duration: 220, useNativeDriver: true }).start(() => {
      const next = queue.current.shift();
      setCurrent(next || null);
    });
  }, [translateY]);

  const showBanner = useCallback(
    (payload: BannerPayload) => {
      if (!payload?.title) return;
      if (payload.key) {
        const now = Date.now();
        const seen = recentKeys.current.get(payload.key);
        if (seen && now - seen < 15000) return;
        recentKeys.current.set(payload.key, now);
      }
      setCurrent((prev) => {
        if (prev) {
          queue.current.push(payload);
          return prev;
        }
        return payload;
      });
    },
    []
  );

  // Animate in whenever a new banner becomes current.
  useEffect(() => {
    if (!current) return;
    translateY.setValue(-200);
    Animated.spring(translateY, { toValue: 0, useNativeDriver: true, tension: 80, friction: 11 }).start();
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(hide, VISIBLE_MS);
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [current, hide, translateY]);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(IN_APP_BANNER_EVENT, (p: BannerPayload) => showBanner(p));
    return () => sub.remove();
  }, [showBanner]);

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy < -6,
      onPanResponderMove: (_, g) => {
        if (g.dy < 0) translateY.setValue(g.dy);
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy < -30) hide();
        else Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start();
      },
    })
  ).current;

  return (
    <BannerContext.Provider value={{ showBanner }}>
      {children}
      {current && (
        <Animated.View
          {...pan.panHandlers}
          pointerEvents="box-none"
          style={[styles.wrap, { top: insets.top + 6, transform: [{ translateY }] }]}
        >
          <TouchableOpacity
            activeOpacity={0.9}
            style={styles.banner}
            onPress={() => {
              const cb = current.onPress;
              hide();
              cb?.();
            }}
          >
            {current.imageUrl ? (
              <Image source={{ uri: current.imageUrl }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, styles.iconAvatar]}>
                <Bell size={18} color={colors.primaryText} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <AppText type="bold" style={styles.title} numberOfLines={1}>
                {current.title}
              </AppText>
              {!!current.body && (
                <AppText style={styles.body} numberOfLines={2}>
                  {current.body}
                </AppText>
              )}
            </View>
          </TouchableOpacity>
        </Animated.View>
      )}
    </BannerContext.Provider>
  );
}

const useStyles = makeThemedStyles((c) => ({
  wrap: { position: "absolute", left: 10, right: 10, zIndex: 9999, elevation: 30 },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 18,
    backgroundColor: c.modalBackground,
    borderWidth: 1,
    borderColor: c.border,
    shadowColor: c.shadow,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 12,
  },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.surfaceAlt },
  iconAvatar: { backgroundColor: c.primary, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 14.5, color: c.text },
  body: { fontSize: 13, color: c.textSecondary, marginTop: 2 },
}));
