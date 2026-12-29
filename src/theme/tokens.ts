// Shared color tokens for the Kokohor theme system (Light & Dark).
//
// Plain data objects (no RN dependency) so they can be imported anywhere.
// Screens read colors through `useTheme().colors` or classes (`bg-card`, see global.css).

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

// Light: soft warm-grey canvas with white, borderless, rounded cards
// floating on it; charcoal text and slate-grey secondary text. Yellow stays
// the brand colour; dark charcoal is used for strong neutral actions.
export const lightColors: ThemeColors = {
  background: "#F3F3F1",
  surface: "#FFFFFF",
  surfaceAlt: "#F3F4F6",
  card: "#FFFFFF",
  border: "#E9E9E6",
  divider: "#EFEFEC",
  text: "#222222",
  textSecondary: "#4B5160",
  textMuted: "#7B8294",
  textInverse: "#FFFFFF",
  placeholder: "#A4A9B6",
  primary: "#FFC107",
  primaryDark: "#854D0E",
  primarySoft: "#FFF4CC",
  primaryText: "#222222",
  accent: "#2563EB",
  accentSoft: "#E3EDFD",
  success: "#16A34A",
  successSoft: "#E8F7EC",
  danger: "#DC2626",
  dangerSoft: "#FDECEC",
  warning: "#D97706",
  warningSoft: "#FFF4E2",
  onColor: "#FFFFFF",
  overlay: "rgba(20, 20, 20, 0.40)",
  inputBackground: "#FFFFFF",
  tabBarBackground: "#FFFFFF",
  tabBarIconActive: "#222222",
  tabBarIconInactive: "#A4A9B6",
  chatBubbleMine: "#FFC107",
  chatBubbleTheirs: "#FFFFFF",
  chatBubbleMineText: "#222222",
  chatBubbleTheirsText: "#222222",
  modalBackground: "#FFFFFF",
  skeleton: "#E8E8E5",
  shadow: "#1A1A1A",
  statusBarStyle: "dark",
};

// Dark: deep obsidian #09090B canvas, flat #141416 cards, subtle #26262A borders.
export const darkColors: ThemeColors = {
  background: "#09090B",
  surface: "#141416",
  surfaceAlt: "#1C1C1F",
  card: "#141416",
  border: "#26262A",
  divider: "#1E1E22",
  text: "#FAFAFA",
  textSecondary: "#D4D4D8",
  textMuted: "#9CA3AF",
  textInverse: "#09090B",
  placeholder: "#71717A",
  primary: "#FFC107",
  primaryDark: "#FDE68A",
  primarySoft: "rgba(255, 193, 7, 0.14)",
  primaryText: "#09090B",
  accent: "#3B82F6",
  accentSoft: "rgba(59, 130, 246, 0.16)",
  success: "#22C55E",
  successSoft: "rgba(34, 197, 94, 0.16)",
  danger: "#EF4444",
  dangerSoft: "rgba(239, 68, 68, 0.16)",
  warning: "#F59E0B",
  warningSoft: "rgba(245, 158, 11, 0.16)",
  onColor: "#FFFFFF",
  overlay: "rgba(0, 0, 0, 0.72)",
  inputBackground: "#1C1C1F",
  tabBarBackground: "#09090B",
  tabBarIconActive: "#FAFAFA",
  tabBarIconInactive: "#71717A",
  chatBubbleMine: "#FFC107",
  chatBubbleTheirs: "#1C1C1F",
  chatBubbleMineText: "#09090B",
  chatBubbleTheirsText: "#FAFAFA",
  modalBackground: "#141416",
  skeleton: "#1F1F23",
  shadow: "#000000",
  statusBarStyle: "light",
};

/** A concrete, applied theme. */
export type ThemeName = "light" | "dark";

/** What the user picks: a concrete theme, or follow the OS (light/dark). */
export type ThemeMode = ThemeName | "system";

export const THEMES: Record<ThemeName, ThemeColors> = {
  light: lightColors,
  dark: darkColors,
};

export const THEME_OPTIONS: { mode: ThemeMode; label: string; hint: string }[] = [
  { mode: "light", label: "Light", hint: "Soft grey with white cards" },
  { mode: "dark", label: "Dark", hint: "Obsidian black & charcoal" },
  { mode: "system", label: "System", hint: "Match your device" },
];
