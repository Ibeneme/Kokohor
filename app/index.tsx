
import "../src/services/Callbackground";
import "expo-router/entry";

import { useState, useCallback } from "react";
import { View, ActivityIndicator, StyleSheet } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { AppText } from "@/src/ui/AppText";
import { getAuthToken } from "@/src/redux/services/secureStore";

export default function Index() {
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
      <ActivityIndicator size="large" color="#EAB308" />
      <AppText style={styles.text} type="bold">
        Loading Kokohor...
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FDFBF7",
  },
  text: {
    marginTop: 10,
    fontSize: 16,
    color: "#6B7280",
  },
});
