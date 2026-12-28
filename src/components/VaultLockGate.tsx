import React, { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useRouter } from "expo-router";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import { fetchUserProfile } from "@/src/redux/slices/userSlice";
import { useTheme } from "@/src/contexts/ThemeProvider";
import SecurityPasscodeScreen from "@/app/(routers)/family/security-passcode";
import { isVaultUnlocked, markVaultUnlocked } from "@/src/services/vaultLock";

/**
 * Puts a screen behind the shared Safety Net / Personal Notes passcode
 * (src/services/vaultLock.ts). The wrapped screen is not mounted — so it
 * loads and shows nothing — until the passcode has been entered. A user
 * without a passcode yet is taken through setting one, exactly as Safety
 * Net already did.
 */
export function withVaultLock<P extends object>(
  Screen: React.ComponentType<P>,
  options: { area?: "notes" | "safety" } = {}
) {
  function Locked(props: P) {
    const router = useRouter();
    const dispatch = useDispatch<AppDispatch>();
    const { colors } = useTheme();
    const user = useSelector((s: RootState) => s.user.user);
    const [unlocked, setUnlocked] = useState(isVaultUnlocked());
    // The passcode screen decides "enter" vs "create" from the profile, so
    // it must be loaded first (a deep link can land here on a cold start).
    const [profileReady, setProfileReady] = useState(!!user);

    useEffect(() => {
      if (profileReady) return;
      let alive = true;
      Promise.resolve(dispatch(fetchUserProfile() as any)).finally(() => {
        if (alive) setProfileReady(true);
      });
      return () => {
        alive = false;
      };
    }, [dispatch, profileReady]);

    if (unlocked) return <Screen {...props} />;
    // Notes can be left unlocked (Passcode settings → "Lock Notes"). Safety
    // Net never uses this gate option, so it always asks.
    if (options.area === "notes" && user?.notesLockEnabled === false) {
      return <Screen {...props} />;
    }

    if (!profileReady) {
      return (
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.background,
          }}
        >
          <ActivityIndicator color={colors.primary} />
        </View>
      );
    }

    return (
      <SecurityPasscodeScreen
        onSuccessUnlock={() => {
          markVaultUnlocked();
          setUnlocked(true);
        }}
        onCancel={() =>
          router.canGoBack() ? router.back() : router.replace("/(tabs)/home")
        }
      />
    );
  }
  Locked.displayName = `VaultLocked(${Screen.displayName || Screen.name || "Screen"})`;
  return Locked;
}
