import React, { useEffect, useState } from "react";
import { Platform, ScrollView, TouchableOpacity, View } from "react-native";
import { Bell, EllipsisVertical, Share, Smartphone, SquarePlus, X } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { PopupCard } from "@/src/ui/PopupCard";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { isInstalledWebApp, isIosBrowser } from "@/src/services/webPush";

const DISMISSED = "kokohor_install_dismissed";

const isPhoneBrowser = () =>
  Platform.OS === "web" && (isIosBrowser() || /Android/.test(navigator.userAgent));

/** Whether to offer the guide: a phone browser that isn't already the installed app. */
export const canOfferInstall = () => isPhoneBrowser() && !isInstalledWebApp();

const GUIDES = {
  ios: {
    label: "iPhone & iPad",
    steps: [
      { Icon: Share, text: "Tap the Share button in Safari. If you don't see it, tap ••• first." },
      { Icon: SquarePlus, text: "Scroll down and tap Add to Home Screen, then Add." },
      { Icon: Smartphone, text: "Open Kokohor from your home screen and sign in once more." },
      { Icon: Bell, text: "Go to Profile and turn on Notifications (iOS 16.4 or newer)." },
    ],
  },
  android: {
    label: "Android",
    steps: [
      { Icon: EllipsisVertical, text: "Tap the ⋮ menu at the top right of Chrome." },
      { Icon: SquarePlus, text: "Tap Add to Home screen or Install app, then Install." },
      { Icon: Smartphone, text: "Open Kokohor from your home screen." },
      { Icon: Bell, text: "Go to Profile and turn on Notifications." },
    ],
  },
} as const;

/** Step-by-step "add to home screen", opened on the visitor's own kind of phone. */
export function InstallGuide({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const [phone, setPhone] = useState<keyof typeof GUIDES>(() => (isIosBrowser() ? "ios" : "android"));
  // Chrome on Android can install in one tap; public/index.html keeps its offer.
  const offer = phone === "android" && Platform.OS === "web" ? (window as any).kokohorInstall : null;

  const install = async () => {
    (window as any).kokohorInstall = null; // an offer works once
    offer.prompt();
    if ((await offer.userChoice)?.outcome === "accepted") onClose();
  };

  return (
    <PopupCard visible={visible} onClose={onClose} width={400}>
      <View className="flex-row items-center gap-3 p-5 pb-3">
        <AppText type="bold" className="text-[18px] flex-1">Add Kokohor to your home screen</AppText>
        <TouchableOpacity accessibilityLabel="Close guide" onPress={onClose} hitSlop={10}>
          <X size={20} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
      <ScrollView className="shrink" contentContainerClassName="px-5 pb-5 gap-3.5">
        <View className="flex-row p-1 rounded-[12px] bg-surface-alt">
          {(Object.keys(GUIDES) as (keyof typeof GUIDES)[]).map((key) => (
            <TouchableOpacity
              key={key}
              accessibilityRole="button"
              aria-selected={phone === key}
              onPress={() => setPhone(key)}
              className={`flex-1 py-[9px] rounded-[9px] items-center ${phone === key ? "bg-modal-background" : ""}`}
            >
              <AppText type={phone === key ? "bold" : "medium"}>{GUIDES[key].label}</AppText>
            </TouchableOpacity>
          ))}
        </View>
        {GUIDES[phone].steps.map(({ Icon, text }, i) => (
          <View key={text} className="flex-row items-center gap-3">
            <View className="w-10 h-10 rounded-[12px] bg-primary-soft items-center justify-center">
              <Icon size={19} color={colors.primaryDark} />
            </View>
            <AppText className="flex-1 text-[15px] leading-[21px]">{`${i + 1}. ${text}`}</AppText>
          </View>
        ))}
        {!!offer && (
          <TouchableOpacity accessibilityRole="button" className="py-[13px] rounded-[12px] items-center bg-primary" onPress={install}>
            <AppText type="bold" className="text-primary-text">Install now</AppText>
          </TouchableOpacity>
        )}
      </ScrollView>
    </PopupCard>
  );
}

/** One line above the feed in phone browsers, until it is closed or installed. */
export function InstallBanner() {
  const { colors } = useTheme();
  const [shown, setShown] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setShown(canOfferInstall() && !localStorage.getItem(DISMISSED));
  }, []);
  if (!shown) return null;
  return (
    <View className="flex-row items-center gap-3 mx-2 mt-2.5 mb-2.5 p-3.5 rounded-[14px] border border-border bg-card">
      <Smartphone size={20} color={colors.primaryDark} />
      <TouchableOpacity accessibilityRole="button" className="flex-1" onPress={() => setOpen(true)}>
        <AppText type="bold" className="text-[14px]">Add Kokohor to your home screen</AppText>
        <AppText className="text-[13px] text-text-muted">Tap to see how</AppText>
      </TouchableOpacity>
      <TouchableOpacity
        accessibilityLabel="Dismiss"
        hitSlop={10}
        onPress={() => {
          localStorage.setItem(DISMISSED, "1");
          setShown(false);
        }}
      >
        <X size={18} color={colors.textMuted} />
      </TouchableOpacity>
      <InstallGuide visible={open} onClose={() => setOpen(false)} />
    </View>
  );
}
