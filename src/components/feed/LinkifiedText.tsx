import React, { useMemo } from "react";
import { Linking, Platform, Text, TextProps } from "react-native";
import { router } from "expo-router";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { routeForIncomingLink } from "@/src/services/deepLinks";

/**
 * Post / comment text with tappable links and hashtags, like X/Twitter:
 *
 *   https://… / www.…   shown shortened ("punchng.com/some-story…") and
 *                       opened in the in-app browser (Kokohor links open
 *                       their screen in the app instead)
 *   #tag                opens the posts for that tag
 */

// URL: scheme or www., up to whitespace. Trailing punctuation is trimmed below.
const TOKEN_RE =
  /(https?:\/\/[^\s<>"]+|www\.[^\s<>"]+)|(^|[^A-Za-z0-9_&])#([A-Za-z][A-Za-z0-9_]{1,40})/g;
const TRAILING = /[.,!?;:'")\]}]$/;

type Part =
  | { kind: "text"; text: string }
  | { kind: "url"; text: string; url: string }
  | { kind: "tag"; text: string; tag: string };

export function splitLinks(input: string): Part[] {
  const text = String(input || "");
  const out: Part[] = [];
  let last = 0;
  TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN_RE.exec(text))) {
    if (m[1]) {
      let raw = m[1];
      // Drop trailing punctuation, but keep a ")" that closes a "(" inside
      // the URL, e.g. wiki/Lagos_(state).
      while (TRAILING.test(raw)) {
        const ch = raw[raw.length - 1];
        const open = (raw.match(/\(/g) || []).length;
        const close = (raw.match(/\)/g) || []).length;
        if (ch === ")" && close <= open) break;
        raw = raw.slice(0, -1);
      }
      const start = m.index;
      if (start > last) out.push({ kind: "text", text: text.slice(last, start) });
      const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      out.push({ kind: "url", text: raw, url });
      last = start + raw.length;
      TOKEN_RE.lastIndex = last;
    } else {
      const lead = m[2] || "";
      const start = m.index + lead.length;
      if (start > last) out.push({ kind: "text", text: text.slice(last, start) });
      out.push({ kind: "tag", text: `#${m[3]}`, tag: m[3] });
      last = start + 1 + m[3].length;
    }
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) });
  return out;
}

/** "https://www.punchng.com/a/very/long/path?x=1" → "punchng.com/a/very/long/pa…" */
export function displayUrl(raw: string, max = 32): string {
  const s = raw.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** Opens a link the way the app does everywhere: in-app screen or browser. */
export function openLink(url: string) {
  const internal = routeForIncomingLink(url);
  if (internal) {
    router.push(internal as any);
    return;
  }
  // On the web most sites refuse to be embedded, so links open in a new tab.
  if (Platform.OS !== "web" && /^https?:\/\//i.test(url)) {
    router.push({ pathname: "/browser", params: { url } } as any);
    return;
  }
  Linking.openURL(url).catch(() => {});
}

export function openTag(tag: string) {
  router.push({ pathname: "/(routers)/trend-posts", params: { tag } } as any);
}

interface Props extends TextProps {
  children: string;
  /** Turn #tags into links too (default true). */
  tags?: boolean;
}

export function LinkifiedText({ children, tags = true, style, ...rest }: Props) {
  const { colors } = useTheme();
  const parts = useMemo(() => splitLinks(children), [children]);
  const linkStyle = { color: colors.accent };

  return (
    <AppText style={style} {...rest}>
      {parts.map((p, i) => {
        if (p.kind === "url") {
          return (
            <Text
              key={i}
              style={linkStyle}
              onPress={(e: any) => {
                e?.stopPropagation?.();
                openLink(p.url);
              }}
              suppressHighlighting
              accessibilityRole="link"
            >
              {displayUrl(p.text)}
            </Text>
          );
        }
        if (p.kind === "tag" && tags) {
          return (
            <Text
              key={i}
              style={linkStyle}
              onPress={(e: any) => {
                e?.stopPropagation?.();
                openTag(p.tag);
              }}
              suppressHighlighting
            >
              {p.text}
            </Text>
          );
        }
        return <React.Fragment key={i}>{p.text}</React.Fragment>;
      })}
    </AppText>
  );
}
