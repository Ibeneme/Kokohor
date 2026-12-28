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
      <SafeAreaView style={[s.fill, { backgroundColor: colors.background, alignItems: "center", justifyContent: "center" }]}>
        <AppText style={{ color: colors.textMuted }}>This link can't be opened.</AppText>
        <TouchableOpacity onPress={close} style={{ marginTop: 12 }}>
          <AppText type="bold" style={{ color: colors.primary }}>Close</AppText>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={["top", "bottom"]} style={[s.fill, { backgroundColor: colors.card }]}>
      {/* Header */}
      <View style={[s.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity hitSlop={12} onPress={close} accessibilityLabel="Close">
          <X size={22} color={colors.text} />
        </TouchableOpacity>
        <View style={s.titleBox}>
          <AppText type="bold" numberOfLines={1} style={{ color: colors.text, fontSize: 15 }}>
            {title || hostOf(current)}
          </AppText>
          <View style={s.hostRow}>
            {secure && <Lock size={11} color={colors.textMuted} />}
            <AppText numberOfLines={1} style={{ color: colors.textMuted, fontSize: 12 }}>
              {hostOf(current)}
            </AppText>
          </View>
        </View>
        <TouchableOpacity hitSlop={12} onPress={() => setMenu(true)} accessibilityLabel="More">
          <MoreHorizontal size={22} color={colors.text} />
        </TouchableOpacity>
      </View>

      {/* Loading bar */}
      <View style={{ height: 2, backgroundColor: "transparent" }}>
        {loading && (
          <View
            style={{
              height: 2,
              width: `${Math.max(8, Math.round(progress * 100))}%`,
              backgroundColor: colors.primary,
            }}
          />
        )}
      </View>

      {failed ? (
        <View style={[s.fill, s.center, { backgroundColor: colors.background }]}>
          <AppText type="bold" style={{ color: colors.text, fontSize: 16 }}>
            Couldn't load this page
          </AppText>
          <AppText style={{ color: colors.textMuted, marginTop: 6, textAlign: "center", paddingHorizontal: 32 }}>
            Check your connection, or open it in your browser.
          </AppText>
          <View style={{ flexDirection: "row", gap: 12, marginTop: 18 }}>
            <TouchableOpacity
              onPress={() => {
                setFailed(false);
                web.current?.reload();
              }}
              style={[s.pill, { backgroundColor: colors.text }]}
            >
              <AppText type="bold" style={{ color: colors.background }}>Try again</AppText>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => Linking.openURL(current).catch(() => {})}
              style={[s.pill, { borderWidth: 1, borderColor: colors.border }]}
            >
              <AppText type="bold" style={{ color: colors.text }}>Open in browser</AppText>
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
      <View style={[s.bottomBar, { borderTopColor: colors.border, backgroundColor: colors.card }]}>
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
        <Pressable style={[s.fill, { backgroundColor: colors.overlay, justifyContent: "flex-end" }]} onPress={() => setMenu(false)}>
          <Pressable style={[s.sheet, { backgroundColor: colors.modalBackground }]}>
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
                style={s.menuRow}
                onPress={() => {
                  item.run();
                  if (!item.keepOpen) setMenu(false);
                }}
              >
                {item.icon}
                <AppText style={{ color: colors.text, fontSize: 15 }}>{item.label}</AppText>
              </TouchableOpacity>
            ))}
            <AppText numberOfLines={2} style={{ color: colors.textMuted, fontSize: 12, marginTop: 8 }}>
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
  center: { alignItems: "center", justifyContent: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  titleBox: { flex: 1, alignItems: "center" },
  hostRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 1 },
  bottomBar: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  pill: { borderRadius: 999, paddingHorizontal: 18, paddingVertical: 11 },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 34,
  },
  menuRow: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 13 },
});
