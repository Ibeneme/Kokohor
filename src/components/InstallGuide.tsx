import React, { useEffect, useState } from "react";
import { Platform, ScrollView, TouchableOpacity, View } from "react-native";
import { Bell, EllipsisVertical, Share, Smartphone, SquarePlus, X } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { PopupCard } from "@/src/ui/PopupCard";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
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
  const styles = useStyles();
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
      <View style={styles.header}>
        <AppText type="bold" style={{ fontSize: 18, flex: 1 }}>Add Kokohor to your home screen</AppText>
        <TouchableOpacity accessibilityLabel="Close guide" onPress={onClose} hitSlop={10}>
          <X size={20} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={styles.body}>
        <View style={styles.tabs}>
          {(Object.keys(GUIDES) as (keyof typeof GUIDES)[]).map((key) => (
            <TouchableOpacity
              key={key}
              accessibilityRole="button"
              aria-selected={phone === key}
              onPress={() => setPhone(key)}
              style={[styles.tab, phone === key && styles.tabOn]}
            >
              <AppText type={phone === key ? "bold" : "medium"}>{GUIDES[key].label}</AppText>
            </TouchableOpacity>
          ))}
        </View>
        {GUIDES[phone].steps.map(({ Icon, text }, i) => (
          <View key={text} style={styles.step}>
            <View style={styles.icon}>
              <Icon size={19} color={colors.primaryDark} />
            </View>
            <AppText style={{ flex: 1, fontSize: 15, lineHeight: 21 }}>{`${i + 1}. ${text}`}</AppText>
          </View>
        ))}
        {!!offer && (
          <TouchableOpacity accessibilityRole="button" style={styles.install} onPress={install}>
            <AppText type="bold" style={{ color: colors.primaryText }}>Install now</AppText>
          </TouchableOpacity>
        )}
      </ScrollView>
    </PopupCard>
  );
}

/** One line above the feed in phone browsers, until it is closed or installed. */
export function InstallBanner() {
  const styles = useStyles();
  const { colors } = useTheme();
  const [shown, setShown] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setShown(canOfferInstall() && !localStorage.getItem(DISMISSED));
  }, []);
  if (!shown) return null;
  return (
    <View style={styles.banner}>
      <Smartphone size={20} color={colors.primaryDark} />
      <TouchableOpacity accessibilityRole="button" style={{ flex: 1 }} onPress={() => setOpen(true)}>
        <AppText type="bold" style={{ fontSize: 14 }}>Add Kokohor to your home screen</AppText>
        <AppText style={{ fontSize: 13, color: colors.textMuted }}>Tap to see how</AppText>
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

const useStyles = makeThemedStyles((c) => ({
  header: { flexDirection: "row", alignItems: "center", gap: 12, padding: 20, paddingBottom: 12 },
  body: { paddingHorizontal: 20, paddingBottom: 20, gap: 14 },
  tabs: { flexDirection: "row", padding: 4, borderRadius: 12, backgroundColor: c.surfaceAlt },
  tab: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: "center" },
  tabOn: { backgroundColor: c.modalBackground },
  step: { flexDirection: "row", alignItems: "center", gap: 12 },
  icon: {
    width: 40, height: 40, borderRadius: 12, backgroundColor: c.primarySoft,
    alignItems: "center", justifyContent: "center",
  },
  install: { paddingVertical: 13, borderRadius: 12, alignItems: "center", backgroundColor: c.primary },
  banner: {
    flexDirection: "row", alignItems: "center", gap: 12, marginHorizontal: 8, marginTop: 10, marginBottom: 10,
    padding: 14, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.card,
  },
}));
