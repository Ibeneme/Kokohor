import React from "react";
import { View, ScrollView, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import { TrendsList } from "@/src/components/feed/TrendsList";
import { useTapGuard } from "@/src/utils/useSingleFlight";

/** The full trending board. */
export default function TrendsScreen() {
  const styles = useStyles();
  const tc = useTheme().colors;
  const router = useRouter();
  const goBack = useTapGuard(() => router.back());

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={goBack} style={styles.backBtn} hitSlop={10}>
          <ChevronLeft size={24} color={tc.text} />
        </TouchableOpacity>
        <AppText type="bold" style={styles.title}>
          Trends
        </AppText>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 40, paddingTop: 8 }}>
        <TrendsList limit={25} showHeader={false} />
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeThemedStyles((c) => ({
  container: { flex: 1, backgroundColor: c.background },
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
}));
