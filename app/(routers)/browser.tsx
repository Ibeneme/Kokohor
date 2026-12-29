import React, { useEffect, useRef, useState } from "react";
import {
  BackHandler,
  Linking,
  Modal,
  Pressable,
  Share,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { WebView, type WebViewNavigation } from "react-native-webview";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Lock,
  MoreHorizontal,
  RotateCw,
  Share2,
  X,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { routeForIncomingLink } from "@/src/services/deepLinks";

/**
 * In-app browser for links tapped in posts and comments (like X/Twitter):
 * the page opens over the app, with its title and domain on top, and
 * closes back to where you were.
 */
const hostOf = (u: string) => {
  try {
    return new URL(u).host.replace(/^www\./, "");
  } catch {
    return u;
  }
};

export default function BrowserScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { url: rawUrl } = useLocalSearchParams<{ url?: string }>();
  const startUrl = /^https?:\/\//i.test(String(rawUrl || "")) ? String(rawUrl) : "";

  const web = useRef<WebView>(null);
  const [current, setCurrent] = useState(startUrl);
  const [title, setTitle] = useState("");
  const [progress, setProgress] = useState(0);
  const [loading, setLoading] = useState(true);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const [menu, setMenu] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  const close = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)/home"));

  // Android back: go back inside the page first, then close.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (canGoBack) {
        web.current?.goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [canGoBack]);

  const onNav = (s: WebViewNavigation) => {
    setCurrent(s.url);
    if (s.title && !/^https?:\/\//.test(s.title)) setTitle(s.title);
    setCanGoBack(s.canGoBack);
    setCanGoForward(s.canGoForward);
  };

  // Non-web links (tel:, mailto:, app intents) and Kokohor's own links
  // leave the web view.
  const onShouldStart = (req: { url: string }) => {
    const u = req.url || "";
    if (/^(about:|data:|blob:)/i.test(u)) return true;
    if (!/^https?:\/\//i.test(u)) {
      Linking.openURL(u).catch(() => {});
      return false;
    }
    const internal = routeForIncomingLink(u);
    if (internal) {
      router.replace(internal as any);
      return false;
    }
    return true;
  };

  const secure = /^https:\/\//i.test(current);

  if (!startUrl) {
    return (
      <SafeAreaView className="flex-1 bg-background items-center justify-center">
        <AppText className="text-text-muted">This link can't be opened.</AppText>
        <TouchableOpacity onPress={close} className="mt-3">
          <AppText type="bold" className="text-primary">Close</AppText>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={["top", "bottom"]} className="flex-1 bg-card">
      {/* Header */}
      <View className="flex-row items-center gap-3.5 px-4 py-2.5 border-b-border" style={s.header}>
        <TouchableOpacity hitSlop={12} onPress={close} accessibilityLabel="Close">
          <X size={22} color={colors.text} />
        </TouchableOpacity>
        <View className="flex-1 items-center">
          <AppText type="bold" numberOfLines={1} className="text-text text-[15px]">
            {title || hostOf(current)}
          </AppText>
          <View className="flex-row items-center gap-1 mt-px">
            {secure && <Lock size={11} color={colors.textMuted} />}
            <AppText numberOfLines={1} className="text-text-muted text-[12px]">
              {hostOf(current)}
            </AppText>
          </View>
        </View>
        <TouchableOpacity hitSlop={12} onPress={() => setMenu(true)} accessibilityLabel="More">
          <MoreHorizontal size={22} color={colors.text} />
        </TouchableOpacity>
      </View>

      {/* Loading bar */}
      <View className="h-0.5 bg-transparent">
        {loading && (
          <View
            className="h-0.5 bg-primary"
            style={{ width: `${Math.max(8, Math.round(progress * 100))}%` }}
          />
        )}
      </View>

      {failed ? (
        <View className="flex-1 items-center justify-center bg-background">
          <AppText type="bold" className="text-text text-[16px]">
            Couldn't load this page
          </AppText>
          <AppText className="text-text-muted mt-1.5 text-center px-8">
            Check your connection, or open it in your browser.
          </AppText>
          <View className="flex-row gap-3 mt-4.5">
            <TouchableOpacity
              onPress={() => {
                setFailed(false);
                web.current?.reload();
              }}
              className="rounded-[999px] px-4.5 py-[11px] bg-text"
            >
              <AppText type="bold" className="text-background">Try again</AppText>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => Linking.openURL(current).catch(() => {})}
              className="rounded-[999px] px-4.5 py-[11px] border border-border"
            >
              <AppText type="bold" className="text-text">Open in browser</AppText>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <WebView
          ref={web}
          source={{ uri: startUrl }}
          style={s.fill}
          onNavigationStateChange={onNav}
          onShouldStartLoadWithRequest={onShouldStart}
          onLoadStart={() => setLoading(true)}
          onLoadProgress={(e) => setProgress(e.nativeEvent.progress)}
          onLoadEnd={() => setLoading(false)}
          onError={() => setFailed(true)}
          allowsBackForwardNavigationGestures
          allowsInlineMediaPlayback
          setSupportMultipleWindows={false}
          pullToRefreshEnabled
          sharedCookiesEnabled={false}
          thirdPartyCookiesEnabled={false}
        />
      )}

      {/* Bottom bar: back / forward / reload */}
      <View className="flex-row justify-around items-center py-2.5 border-t-border bg-card" style={s.bottomBar}>
        <TouchableOpacity disabled={!canGoBack} onPress={() => web.current?.goBack()} hitSlop={10}>
          <ChevronLeft size={24} color={canGoBack ? colors.text : colors.placeholder} />
        </TouchableOpacity>
        <TouchableOpacity disabled={!canGoForward} onPress={() => web.current?.goForward()} hitSlop={10}>
          <ChevronRight size={24} color={canGoForward ? colors.text : colors.placeholder} />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => web.current?.reload()} hitSlop={10}>
          <RotateCw size={20} color={colors.text} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => Share.share({ message: current, url: current }).catch(() => {})}
          hitSlop={10}
        >
          <Share2 size={20} color={colors.text} />
        </TouchableOpacity>
      </View>

      {/* More menu */}
      <Modal visible={menu} transparent animationType="fade" onRequestClose={() => setMenu(false)}>
        <Pressable className="flex-1 bg-overlay justify-end" onPress={() => setMenu(false)}>
          <Pressable className="rounded-tl-[24px] rounded-tr-[24px] p-5 pb-8.5 bg-modal-background">
            {[
              {
                icon: <Copy size={19} color={colors.text} />,
                label: copied ? "Link copied" : "Copy link",
                run: async () => {
                  await Clipboard.setStringAsync(current);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                },
                keepOpen: true,
              },
              {
                icon: <ExternalLink size={19} color={colors.text} />,
                label: "Open in browser",
                run: () => Linking.openURL(current).catch(() => {}),
              },
              {
                icon: <Share2 size={19} color={colors.text} />,
                label: "Share",
                run: () => Share.share({ message: current, url: current }).catch(() => {}),
              },
              {
                icon: <RotateCw size={19} color={colors.text} />,
                label: "Reload",
                run: () => web.current?.reload(),
              },
            ].map((item) => (
              <TouchableOpacity
                key={item.label}
                className="flex-row items-center gap-3.5 py-[13px]"
                onPress={() => {
                  item.run();
                  if (!item.keepOpen) setMenu(false);
                }}
              >
                {item.icon}
                <AppText className="text-text text-[15px]">{item.label}</AppText>
              </TouchableOpacity>
            ))}
            <AppText numberOfLines={2} className="text-text-muted text-[12px] mt-2">
              {current}
            </AppText>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  header: { borderBottomWidth: StyleSheet.hairlineWidth },
  bottomBar: { borderTopWidth: StyleSheet.hairlineWidth },
});
