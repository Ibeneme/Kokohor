import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { Platform, useColorScheme as useSystemColorScheme } from "react-native";
import { setTheme } from "react-native-headwind";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { THEMES, ThemeColors, ThemeMode, ThemeName } from "@/src/theme/tokens";
import { fontFamily, typeStyle } from "@/src/theme/typography";

// Browsers: a cool near-white canvas, so flat white cards read without shadows.
if (Platform.OS === "web") {
  Object.assign(THEMES.light, { background: "#F6F8FA", border: "#E8ECF1", divider: "#EEF1F5" });
}

const STORAGE_KEY = "kokohor_theme_preference";
const VALID_MODES: ThemeMode[] = ["light", "dark", "system"];

type ThemeContextValue = {
  /** The user's stored preference: "light" | "dark" | "system". */
  mode: ThemeMode;
  /** The concrete theme being applied once "system" is resolved. */
  themeName: ThemeName;
  resolvedScheme: "light" | "dark";
  isDark: boolean;
  colors: ThemeColors;
  fontFamily: typeof fontFamily;
  typeStyle: typeof typeStyle;
  setMode: (mode: ThemeMode) => void;
  /** Cycles light -> dark -> system -> light. */
  toggleMode: () => void;
  isLoaded: boolean;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useSystemColorScheme();
  const [mode, setModeState] = useState<ThemeMode>(Platform.OS === "web" ? "light" : "system");
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const stored = await AsyncStorage.getItem(STORAGE_KEY);
        // Migrate removed themes ("dim", "darkBlue") cleanly to "dark".
        const migrated =
          stored === "dim" || stored === "darkBlue" ? "dark" : stored;
        if (!cancelled && migrated && VALID_MODES.includes(migrated as ThemeMode)) {
          setModeState(migrated as ThemeMode);
          if (migrated !== stored) {
            AsyncStorage.setItem(STORAGE_KEY, migrated).catch(() => {});
          }
        }
      } catch (err) {
        console.warn("ThemeProvider: failed to read stored preference", err);
      } finally {
        if (!cancelled) setIsLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch((err) =>
      console.warn("ThemeProvider: failed to persist preference", err)
    );
  }, []);

  const toggleMode = useCallback(() => {
    const idx = VALID_MODES.indexOf(mode);
    setMode(VALID_MODES[(idx + 1) % VALID_MODES.length]);
  }, [mode, setMode]);

  const themeName: ThemeName =
    mode === "system" ? (systemScheme === "dark" ? "dark" : "light") : mode;
  const resolvedScheme: "light" | "dark" = themeName;
  const colors = THEMES[themeName];

  // className colours: the .theme-* blocks in global.css.
  useLayoutEffect(() => {
    setTheme(themeName === "dark" ? "dark" : Platform.OS === "web" ? "web" : null);
  }, [themeName]);

  // Browsers paint the areas around the app (status bar, home indicator,
  // overscroll) from these, so they have to follow the theme too.
  useEffect(() => {
    if (Platform.OS !== "web" || !isLoaded) return;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", colors.background);
    document.documentElement.style.background = colors.background;
    document.documentElement.style.colorScheme = themeName;
  }, [colors, themeName, isLoaded]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      themeName,
      resolvedScheme,
      isDark: resolvedScheme === "dark",
      colors,
      fontFamily,
      typeStyle,
      setMode,
      toggleMode,
      isLoaded,
    }),
    [mode, themeName, resolvedScheme, colors, setMode, toggleMode, isLoaded]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return ctx;
}
