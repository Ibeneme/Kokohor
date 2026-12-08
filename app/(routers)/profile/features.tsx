import React, { useCallback, useEffect, useState } from "react";
import { View, ScrollView, TouchableOpacity, Switch, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronLeft, Ban } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import { appAlert } from "@/src/ui/Dialog";
import { useTapGuard } from "@/src/utils/useSingleFlight";
import { useFeatureFlags } from "@/src/contexts/FeatureFlagsProvider";
import axiosInstance from "@/src/redux/services/axiosInstance";

interface CatalogItem {
  key: string;
  label: string;
  description: string;
  enabled: boolean;
}

/**
 * Admin feature toggles.
 *
 * Shows the server's catalog rather than a hardcoded list, so a flag added
 * on the backend appears here without an app release — which matters
 * because the app ships over OTA on a different cadence.
 */
export default function FeaturesScreen() {
  const styles = useStyles();
  const tc = useTheme().colors;
  const router = useRouter();
  const { refresh } = useFeatureFlags();

  const [catalog, setCatalog] = useState<CatalogItem[] | null>(null);
  const [canManage, setCanManage] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await axiosInstance.get("/bots/features");
      setCanManage(Boolean(res.data?.canManage));
      setCatalog(res.data?.catalog || null);
    } catch {
      setCanManage(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggle = async (key: string, value: boolean) => {
    setBusy(key);
    // Optimistic, then reconciled from the server's catalog.
    setCatalog((prev) =>
      prev ? prev.map((f) => (f.key === key ? { ...f, enabled: value } : f)) : prev
    );
    try {
      const res = await axiosInstance.patch("/bots/features", {
        features: { [key]: value },
      });
      if (res.data?.catalog) setCatalog(res.data.catalog);
      refresh();
    } catch (err: any) {
      await load();
      appAlert(
        "Couldn't update",
        err?.response?.data?.message || "Please try again."
      );
    } finally {
      setBusy(null);
    }
  };

  const goBack = useTapGuard(() => router.back());

  const header = (
    <View style={styles.header}>
      <TouchableOpacity onPress={goBack} style={styles.backBtn} hitSlop={10}>
        <ChevronLeft size={24} color={tc.text} />
      </TouchableOpacity>
      <AppText type="bold" style={styles.title}>
        Features
      </AppText>
      <View style={{ width: 24 }} />
    </View>
  );

  if (canManage === null) {
    return (
      <SafeAreaView style={styles.container}>
        {header}
        <View style={styles.centered}>
          <ActivityIndicator color={tc.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (!canManage) {
    return (
      <SafeAreaView style={styles.container}>
        {header}
        <View style={styles.centered}>
          <Ban size={30} color={tc.textMuted} />
          <AppText style={styles.muted}>
            This section isn't available on your account.
          </AppText>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {header}
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
        <AppText style={styles.intro}>
          Turning a feature off hides its entry points and makes the server
          refuse the matching actions. Everything else keeps working.
        </AppText>

        {(catalog || []).map((f) => (
          <View key={f.key} style={styles.card}>
            <View style={styles.row}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <AppText type="bold" style={styles.label}>
                  {f.label}
                </AppText>
                <AppText style={styles.desc}>{f.description}</AppText>
              </View>
              <Switch
                value={f.enabled}
                onValueChange={(v) => toggle(f.key, v)}
                disabled={busy === f.key}
                trackColor={{ true: tc.primary, false: tc.border }}
              />
            </View>
            {!f.enabled && (
              <AppText style={styles.off}>
                Off — hidden in the app and refused by the server.
              </AppText>
            )}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeThemedStyles((c) => ({
  container: { flex: 1, backgroundColor: c.background },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 32 },
  muted: { fontSize: 14, color: c.textMuted, textAlign: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 0.5,
    borderBottomColor: c.border,
  },
  backBtn: { padding: 2 },
  title: { fontSize: 18, color: c.text },
  intro: { fontSize: 13, color: c.textMuted, lineHeight: 19, marginBottom: 14 },
  card: { backgroundColor: c.surface, borderRadius: 16, padding: 16, marginBottom: 12 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  label: { fontSize: 15.5, color: c.text },
  desc: { fontSize: 12.8, color: c.textMuted, marginTop: 3, lineHeight: 18 },
  off: { fontSize: 12, color: c.textSecondary, marginTop: 12 },
}));
