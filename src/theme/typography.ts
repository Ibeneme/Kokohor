// Bricolage Grotesque typography system.
//
// `useFonts()` in app/_layout.tsx loads these exact alias names from
// `@expo-google-fonts/bricolage-grotesque`. Components should reference
// fonts through this map (or the `typeStyle` helper below) instead of
// hardcoding a family string, so a weight change only has to happen here.
export const fontFamily = {
  regular: "BricolageGrotesque_400Regular",
  medium: "BricolageGrotesque_500Medium",
  semibold: "BricolageGrotesque_600SemiBold",
  bold: "BricolageGrotesque_700Bold",
  extrabold: "BricolageGrotesque_800ExtraBold",
} as const;

export type FontWeightRole = keyof typeof fontFamily;

// Named roles for common text treatments across the app (feed cards, detail
// views, chat bubbles, modals, nav headers). `fontFamily` is already one of
// the loaded alias names above; screens can spread this directly into a
// `StyleSheet.create` entry.
export const typeStyle = {
  displayXl: { fontFamily: fontFamily.extrabold, fontSize: 32, lineHeight: 38 },
  displayLg: { fontFamily: fontFamily.extrabold, fontSize: 26, lineHeight: 32 },
  h1: { fontFamily: fontFamily.bold, fontSize: 22, lineHeight: 28 },
  h2: { fontFamily: fontFamily.bold, fontSize: 18, lineHeight: 24 },
  h3: { fontFamily: fontFamily.semibold, fontSize: 16, lineHeight: 22 },
  bodyBold: { fontFamily: fontFamily.semibold, fontSize: 15, lineHeight: 21 },
  body: { fontFamily: fontFamily.regular, fontSize: 15, lineHeight: 21 },
  bodyMedium: { fontFamily: fontFamily.medium, fontSize: 15, lineHeight: 21 },
  caption: { fontFamily: fontFamily.regular, fontSize: 13, lineHeight: 18 },
  captionMedium: { fontFamily: fontFamily.medium, fontSize: 13, lineHeight: 18 },
  label: { fontFamily: fontFamily.medium, fontSize: 12, lineHeight: 16 },
  button: { fontFamily: fontFamily.semibold, fontSize: 15, lineHeight: 20 },
} as const;

export type TypeStyleRole = keyof typeof typeStyle;
