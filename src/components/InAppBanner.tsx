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
          className="absolute left-2.5 right-2.5 z-9999"
          style={[styles.wrap, { top: insets.top + 6, transform: [{ translateY }] }]}
        >
          <TouchableOpacity
            activeOpacity={0.9}
            className="flex-row items-center gap-3 p-3 rounded-[18px] bg-modal-background border border-border"
            onPress={() => {
              const cb = current.onPress;
              hide();
              cb?.();
            }}
          >
            {current.imageUrl ? (
              <Image source={{ uri: current.imageUrl }} className="w-10 h-10 rounded-[20px] bg-surface-alt" />
            ) : (
              <View className="w-10 h-10 rounded-[20px] bg-primary items-center justify-center">
                <Bell size={18} color={colors.primaryText} />
              </View>
            )}
            <View className="flex-1">
              <AppText type="bold" className="text-[14.5px] text-text" numberOfLines={1}>
                {current.title}
              </AppText>
              {!!current.body && (
                <AppText className="text-[13px] text-text-secondary mt-0.5" numberOfLines={2}>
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
  wrap: { elevation: 30 },
}));
