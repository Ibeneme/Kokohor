import React from "react";
import { View, ScrollView, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { TrendsList } from "@/src/components/feed/TrendsList";
import { useTapGuard } from "@/src/utils/useSingleFlight";

/** The full trending board. */
export default function TrendsScreen() {
  const tc = useTheme().colors;
  const router = useRouter();
  const goBack = useTapGuard(() => router.back());

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row items-center justify-between px-3.5 py-3 border-b-[0.5px] border-b-border">
        <TouchableOpacity onPress={goBack} className="p-0.5" hitSlop={10}>
          <ChevronLeft size={24} color={tc.text} />
        </TouchableOpacity>
        <AppText type="bold" className="text-[18px] text-text">
          Trends
        </AppText>
        <View className="w-6" />
      </View>

      <ScrollView contentContainerClassName="pb-10 pt-2">
        <TrendsList limit={25} showHeader={false} />
      </ScrollView>
    </SafeAreaView>
  );
}
