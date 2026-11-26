// Shared color tokens for the Kokohor theme system (Light, Dim, Dark).
//
// These are plain data objects (no RN dependency) so they can be imported
// from anywhere — components, non-component helpers, even outside React.
// Screens should read colors through `useTheme().colors` (see
// `src/contexts/ThemeProvider.tsx`) or the `makeThemedStyles` helper
// (`src/theme/themed.ts`) rather than importing these objects directly, so
// they automatically react to theme/system changes.

export type ThemeColors = {
  background: string;
  surface: string;
  /** A second, slightly different surface tone (chips, sections). */
  surfaceAlt: string;
  card: string;
  border: string;
  divider: string;
  text: string;
  /** Body copy that is softer than `text` but stronger than `textMuted`. */
  textSecondary: string;
  textMuted: string;
  textInverse: string;
  placeholder: string;
  primary: string;
  /** Darker shade of primary — text on primarySoft, pressed states. */
  primaryDark: string;
  /** Tinted primary background (badges, highlighted cards). */
  primarySoft: string;
  primaryText: string;
  accent: string;
  accentSoft: string;
  success: string;
  successSoft: string;
  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  /** Foreground on saturated fills (danger/success/accent buttons). */
  onColor: string;
  overlay: string;
  inputBackground: string;
  tabBarBackground: string;
  tabBarIconActive: string;
  tabBarIconInactive: string;
  chatBubbleMine: string;
  chatBubbleTheirs: string;
  chatBubbleMineText: string;
  chatBubbleTheirsText: string;
  modalBackground: string;
  skeleton: string;
  shadow: string;
  statusBarStyle: "light" | "dark";
};

// Light: pure white page, #F4F4F4 secondary surfaces.
export const lightColors: ThemeColors = {
  background: "#FFFFFF",
  surface: "#F4F4F4",
  surfaceAlt: "#F4F4F4",
  card: "#FFFFFF",
  border: "#E6E6E6",
  divider: "#EFEFEF",
  text: "#0F0F0F",
  textSecondary: "#3F3F46",
  textMuted: "#6B6B73",
  textInverse: "#FFFFFF",
  placeholder: "#9A9AA2",
  primary: "#FFC107",
  primaryDark: "#854D0E",
  primarySoft: "#FEF7D6",
  primaryText: "#0F0F0F",
  accent: "#2563EB",
  accentSoft: "#EEF4FF",
  success: "#16A34A",
  successSoft: "#EFFAF2",
  danger: "#DC2626",
  dangerSoft: "#FDEEEE",
  warning: "#D97706",
  warningSoft: "#FFF7E8",
  onColor: "#FFFFFF",
  overlay: "rgba(0, 0, 0, 0.5)",
  inputBackground: "#F4F4F4",
  tabBarBackground: "#FFFFFF",
  tabBarIconActive: "#0F0F0F",
  tabBarIconInactive: "#9A9AA2",
  chatBubbleMine: "#FFC107",
  chatBubbleTheirs: "#F4F4F4",
  chatBubbleMineText: "#0F0F0F",
  chatBubbleTheirsText: "#0F0F0F",
  modalBackground: "#FFFFFF",
  skeleton: "#ECECEC",
  shadow: "#000000",
  statusBarStyle: "dark",
};

// Dim: the previous slate "dark" theme, renamed.
export const dimColors: ThemeColors = {
  background: "#0B1120",
  surface: "#111827",
  surfaceAlt: "#162032",
  card: "#1A2332",
  border: "#273348",
  divider: "#1E293B",
  text: "#F1F5F9",
  textSecondary: "#CBD5E1",
  textMuted: "#94A3B8",
  textInverse: "#0F172A",
  placeholder: "#64748B",
  primary: "#FFC107",
  primaryDark: "#FDE68A",
  primarySoft: "rgba(255, 193, 7, 0.14)",
  primaryText: "#0F172A",
  accent: "#60A5FA",
  accentSoft: "rgba(96, 165, 250, 0.14)",
  success: "#4ADE80",
  successSoft: "rgba(74, 222, 128, 0.14)",
  danger: "#F87171",
  dangerSoft: "rgba(248, 113, 113, 0.14)",
  warning: "#FBBF24",
  warningSoft: "rgba(251, 191, 36, 0.14)",
  onColor: "#FFFFFF",
  overlay: "rgba(0, 0, 0, 0.72)",
  inputBackground: "#1E293B",
  tabBarBackground: "#111827",
  tabBarIconActive: "#F1F5F9",
  tabBarIconInactive: "#64748B",
  chatBubbleMine: "#FFC107",
  chatBubbleTheirs: "#1E293B",
  chatBubbleMineText: "#0F172A",
  chatBubbleTheirsText: "#F1F5F9",
  modalBackground: "#161F2E",
  skeleton: "#1E293B",
  shadow: "#000000",
  statusBarStyle: "light",
};

// Dark: true black page with neutral (non-blue) #121212 surfaces.
export const darkColors: ThemeColors = {
  background: "#000000",
  surface: "#121212",
  surfaceAlt: "#121212",
  card: "#121212",
  border: "#262626",
  divider: "#1C1C1C",
  text: "#F5F5F5",
  textSecondary: "#D4D4D4",
  textMuted: "#A3A3A3",
  textInverse: "#000000",
  placeholder: "#737373",
  primary: "#FFC107",
  primaryDark: "#FDE68A",
  primarySoft: "rgba(255, 193, 7, 0.14)",
  primaryText: "#000000",
  accent: "#60A5FA",
  accentSoft: "rgba(96, 165, 250, 0.14)",
  success: "#4ADE80",
  successSoft: "rgba(74, 222, 128, 0.14)",
  danger: "#F87171",
  dangerSoft: "rgba(248, 113, 113, 0.14)",
  warning: "#FBBF24",
  warningSoft: "rgba(251, 191, 36, 0.14)",
  onColor: "#FFFFFF",
  overlay: "rgba(0, 0, 0, 0.8)",
  inputBackground: "#1A1A1A",
  tabBarBackground: "#121212",
  tabBarIconActive: "#F5F5F5",
  tabBarIconInactive: "#737373",
  chatBubbleMine: "#FFC107",
  chatBubbleTheirs: "#1F1F1F",
  chatBubbleMineText: "#000000",
  chatBubbleTheirsText: "#F5F5F5",
  modalBackground: "#121212",
  skeleton: "#1F1F1F",
  shadow: "#000000",
  statusBarStyle: "light",
};

/** A concrete, applied theme. */
export type ThemeName = "light" | "dim" | "dark";

/** What the user picks: a concrete theme, or follow the OS (light/dark). */
export type ThemeMode = ThemeName | "system";

export const THEMES: Record<ThemeName, ThemeColors> = {
  light: lightColors,
  dim: dimColors,
  dark: darkColors,
};

export const THEME_OPTIONS: { mode: ThemeMode; label: string; hint: string }[] = [
  { mode: "light", label: "Light", hint: "White & light grey" },
  { mode: "dim", label: "Dim", hint: "Soft dark slate" },
  { mode: "dark", label: "Dark", hint: "True black" },
  { mode: "system", label: "System", hint: "Match your device" },
];
