import React from "react";
import { BadgeCheck } from "lucide-react-native";

export type VerifiableUser =
  | {
      verificationStatus?: "unverified" | "pending" | "verified" | "rejected";
      verificationBadgeVisible?: boolean;
    }
  | null
  | undefined;

/**
 * True when this user should actually show the verified badge: they're
 * verified AND haven't chosen to hide it (defaults to visible when verified
 * but the field hasn't loaded yet).
 */
export function isVerifiedVisible(user: VerifiableUser): boolean {
  if (!user) return false;
  return user.verificationStatus === "verified" && user.verificationBadgeVisible !== false;
}

/**
 * Small verified checkmark — use next to a name anywhere a user appears
 * (posts, chats, statuses, calls, profiles). Renders nothing unless the
 * user is verified and has the badge turned on.
 */
export function VerifiedBadge({
  user,
  size = 14,
  color = "#1D9BF0",
  style,
}: {
  user: VerifiableUser;
  size?: number;
  color?: string;
  style?: any;
}) {
  if (!isVerifiedVisible(user)) return null;
  return <BadgeCheck size={size} color={color} fill={color} style={[{ marginLeft: 4 }, style]} />;
}
