import React from "react";
import { Platform, View, ViewStyle } from "react-native";
import { Image } from "expo-image";
import { AppText } from "@/src/ui/AppText";
import { withAlpha } from "@/src/theme/themed";

const FAMILY_COLORS = ["#A855F7", "#EC4899", "#F97316", "#3B82F6", "#10B981"];

function colorFor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return FAMILY_COLORS[h % FAMILY_COLORS.length];
}

export interface FamilyAvatarProps {
  name?: string;
  photo?: string | null;
  size?: number;
  /** Stable seed for the fallback color (defaults to the name). */
  seed?: string;
  style?: ViewStyle;
}

/** Family/group profile photo, falling back to colored initials. */
export function FamilyAvatar({ name = "", photo, size = 48, seed, style }: FamilyAvatarProps) {
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w.charAt(0))
      .join("")
      .toUpperCase() || "?";
  const color = colorFor(seed || name || "?");
  const box = { width: size, height: size, borderRadius: size * (Platform.OS === "web" ? 0.28 : 0.5) };

  if (photo) {
    return (
      <View style={[box, { overflow: "hidden", backgroundColor: withAlpha(color, 0.2) }, style]}>
        <Image source={{ uri: photo }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={150} />
      </View>
    );
  }
  return (
    <View style={[box, { backgroundColor: withAlpha(color, 0.2), alignItems: "center", justifyContent: "center" }, style]}>
      <AppText type="bold" style={{ color, fontSize: Math.round(size * 0.36) }}>
        {initials}
      </AppText>
    </View>
  );
}

export default FamilyAvatar;
