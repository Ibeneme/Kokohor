import { StyleSheet } from "react-native";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { ThemeColors } from "@/src/theme/tokens";

/**
 * Theme-aware replacement for a module-level `StyleSheet.create({...})`.
 *
 *   const useStyles = makeThemedStyles((c) => ({
 *     container: { flex: 1, backgroundColor: c.background },
 *   }));
 *
 *   function Screen() {
 *     const styles = useStyles();
 *     ...
 *   }
 *
 * The sheet is built once per theme and cached, so calling the hook from
 * several components in the same file costs nothing after the first call.
 */
export function makeThemedStyles<T extends StyleSheet.NamedStyles<T> | StyleSheet.NamedStyles<any>>(
  factory: (c: ThemeColors, isDark: boolean) => T
): () => T {
  const cache = new WeakMap<ThemeColors, T>();
  return function useThemedStyles(): T {
    const { colors, isDark } = useTheme();
    let sheet = cache.get(colors);
    if (!sheet) {
      sheet = StyleSheet.create(factory(colors, isDark)) as T;
      cache.set(colors, sheet);
    }
    return sheet;
  };
}

/**
 * Theme-aware replacement for a module-level palette object
 * (`const COLORS = { primary: "#...", ... }`). Returns a hook that yields
 * the palette for the active theme, cached per theme.
 */
export function makeThemedPalette<P>(build: (c: ThemeColors, isDark: boolean) => P): () => P {
  const cache = new WeakMap<ThemeColors, P>();
  return function useThemedPalette(): P {
    const { colors, isDark } = useTheme();
    let palette = cache.get(colors);
    if (!palette) {
      palette = build(colors, isDark);
      cache.set(colors, palette);
    }
    return palette;
  };
}

/** Adds an alpha channel to a #RRGGBB color (e.g. withAlpha(c.primary, 0.15)). */
export function withAlpha(hex: string, alpha: number): string {
  if (!hex?.startsWith("#") || (hex.length !== 7 && hex.length !== 4)) return hex;
  const full =
    hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex;
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, "0");
  return `${full}${a}`;
}
