import React, { useEffect, useRef } from "react";
import { ActivityIndicator, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useDispatch, useSelector } from "react-redux";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { AppDispatch, RootState } from "@/src/redux/store";
import { getAuthToken } from "@/src/redux/services/secureStore";
import { getFamilies } from "@/src/redux/slices/familySlice";
import { fetchUserProfile } from "@/src/redux/slices/userSlice";
import {
  referralCodeInLink,
  resolveAppLink,
  savePendingLink,
} from "@/src/services/deepLinks";
import { getFamilyByInviteCode } from "@/src/redux/slices/familySlice";
import { rememberReferralCode } from "@/src/services/referral";

/**
 * Deep-link resolver. app/+native-intent.tsx sends every link that needs the
 * signed-in user here as /open?to=<app path>; this screen waits for what the
 * link needs (a session, the family list), then replaces itself with the
 * real destination — so Back never returns to a blank screen.
 *
 * Signed out: the link is remembered and opened right after sign-in
 * (app/_layout.tsx). A referral code is remembered either way.
 */
export default function OpenLinkScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { to } = useLocalSearchParams<{ to?: string }>();
  const userId = useSelector((s: RootState) => s.user.user?._id);
  const families = useSelector((s: RootState) => s.family.families);
  const done = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const go = (href: any) => {
      if (cancelled || done.current) return;
      done.current = true;
      router.replace(href);
    };

    (async () => {
      const target = typeof to === "string" && to ? to : "/";

      // A referral code is worth keeping whether or not anyone is signed in.
      const first = resolveAppLink(target, { userId, families: families || [] }, false);
      if (first.kind === "referral") {
        await rememberReferralCode(first.code, "link");
      } else {
        // A shared post / family invite carrying the sharer's code.
        const ref = referralCodeInLink(target);
        if (ref) await rememberReferralCode(ref, "link");
      }

      const token = await getAuthToken().catch(() => null);
      if (!token) {
        if (first.kind !== "referral") await savePendingLink(target);
        return go("/(auth)/sign-in");
      }

      if (first.kind === "referral") {
        return go({ pathname: "/referrals", params: { code: first.code } });
      }

      if (first.kind === "familyInvite") {
        try {
          const res: any = await dispatch(getFamilyByInviteCode(first.code) as any).unwrap();
          const fid = res?.family?._id;
          if (fid) return go({ pathname: "/family/[id]", params: { id: String(fid) } });
        } catch {}
        // Unknown / expired code: the Families tab has "Join with a code".
        return go("/(tabs)/families");
      }

      let me = userId;
      if (!me) {
        const res: any = await dispatch(fetchUserProfile() as any);
        me = res?.payload?._id || res?.payload?.user?._id;
      }

      let list = families || [];
      let resolved = resolveAppLink(target, { userId: me, families: list }, false);
      if (resolved.kind === "needsFamilies") {
        const res: any = await dispatch(getFamilies() as any);
        const loaded = res?.payload?.families ?? res?.payload;
        if (Array.isArray(loaded)) list = loaded;
        resolved = resolveAppLink(target, { userId: me, families: list }, true);
      }
      if (resolved.kind === "route") return go(resolved.href);
      go("/(tabs)/home");
    })().catch(() => go("/(tabs)/home"));

    return () => {
      cancelled = true;
    };
    // Resolved once per link; store updates must not re-run it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [to]);

  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.background,
        gap: 12,
      }}
    >
      <ActivityIndicator color={colors.primary} />
      <AppText style={{ color: colors.textMuted }}>Opening…</AppText>
    </View>
  );
}
