import { useState, useCallback } from "react";
import { View, ActivityIndicator, StyleSheet } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { AppText } from "@/src/ui/AppText";
import { getAuthToken } from "@/src/redux/services/secureStore";

import { makeThemedStyles } from "@/src/theme/themed";
import { useTheme } from "@/src/contexts/ThemeProvider";
export default function Index() {
  const styles = useStyles();
  const tc = useTheme().colors;

  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;

      const initAuth = async () => {
        try {
          console.log("🔍 Checking auth token...");
          const token = await getAuthToken();

          if (!isMounted) return;

          requestAnimationFrame(() => {
            // Something was opened on top of this loading screen while the
            // token was being read — in practice a call answered from the
            // notification on a cold start. `replace` acts on the TOP
            // screen, so going ahead here swapped the live call screen for
            // Home: the call carried on with no name, timer or controls in
            // sight. This effect runs again when the screen regains focus.
            if (!isMounted) return;
            if (token) {
              router.replace("/(tabs)/home");
            } else {
              router.replace("/(auth)/sign-in");
            }
          });
        } catch (error) {
          console.error("❌ Auth check error:", error);
          if (!isMounted) return;

          requestAnimationFrame(() => {
            router.replace("/(auth)/sign-in");
          });
        }
      };

      initAuth();

      return () => {
        isMounted = false;
      };
    }, [])
  );

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color={tc.primary} />
      <AppText style={styles.text} type="bold">
        Loading Kokohor...
      </AppText>
    </View>
  );
}

const useStyles = makeThemedStyles((c) => {
  return {
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.background,
  },
  text: {
    marginTop: 10,
    fontSize: 16,
    color: c.textMuted,
  },
};
});
