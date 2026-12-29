import React, { useCallback, useEffect, useState } from "react";
import { View, ScrollView, TouchableOpacity, Switch, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronLeft, Ban } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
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
    <View className="flex-row items-center justify-between px-3.5 py-3 border-b-[0.5px] border-b-border">
      <TouchableOpacity onPress={goBack} className="p-0.5" hitSlop={10}>
        <ChevronLeft size={24} color={tc.text} />
      </TouchableOpacity>
      <AppText type="bold" className="text-[18px] text-text">
        Features
      </AppText>
      <View className="w-6" />
    </View>
  );

  if (canManage === null) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        {header}
        <View className="flex-1 items-center justify-center gap-3 p-8">
          <ActivityIndicator color={tc.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (!canManage) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        {header}
        <View className="flex-1 items-center justify-center gap-3 p-8">
          <Ban size={30} color={tc.textMuted} />
          <AppText className="text-[14px] text-text-muted text-center">
            This section isn't available on your account.
          </AppText>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      {header}
      <ScrollView contentContainerClassName="p-4 pb-12">
        <AppText className="text-[13px] text-text-muted leading-[19px] mb-3.5">
          Turning a feature off hides its entry points and makes the server
          refuse the matching actions. Everything else keeps working.
        </AppText>

        {(catalog || []).map((f) => (
          <View key={f.key} className="bg-surface rounded-[16px] p-4 mb-3">
            <View className="flex-row items-center justify-between">
              <View className="flex-1 pr-3">
                <AppText type="bold" className="text-[15.5px] text-text">
                  {f.label}
                </AppText>
                <AppText className="text-[12.8px] text-text-muted mt-[3px] leading-[18px]">{f.description}</AppText>
              </View>
              <Switch
                value={f.enabled}
                onValueChange={(v) => toggle(f.key, v)}
                disabled={busy === f.key}
                trackColor={{ true: tc.primary, false: tc.border }}
              />
            </View>
            {!f.enabled && (
              <AppText className="text-[12px] text-text-secondary mt-3">
                Off — hidden in the app and refused by the server.
              </AppText>
            )}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
