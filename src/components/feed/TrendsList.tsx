import React, { useCallback, useEffect, useState } from "react";
import { View, TouchableOpacity, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { fetchTrends, formatVolume, Trend } from "@/src/services/botsApi";
import { useTapGuard } from "@/src/utils/useSingleFlight";

/**
 * Twitter/X-style trending board.
 *
 * Used in two shapes: a short preview (`limit` small, `compact`) that sits in
 * the feed, and the full list on its own screen. Both render from the same
 * server ranking so a tag never appears at two different positions.
 */
export function TrendsList({
  limit = 5,
  compact = false,
  category,
  showHeader = true,
}: {
  limit?: number;
  compact?: boolean;
  category?: string;
  showHeader?: boolean;
}) {
  const tc = useTheme().colors;
  const router = useRouter();
  const [trends, setTrends] = useState<Trend[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await fetchTrends({ limit, category });
      setTrends(data);
      setFailed(false);
    } catch {
      // A trends board is decoration, not content — a failure here should
      // leave the feed alone rather than surfacing an error banner.
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [limit, category]);

  useEffect(() => {
    load();
  }, [load]);

  const openAll = useTapGuard(() => router.push("/(routers)/trends" as any));
  // Tapping a trend shows the posts that carry it.
  const openTrend = useTapGuard((tag: string) =>
    router.push({ pathname: "/(routers)/trend-posts" as any, params: { tag } })
  );

  if (loading) {
    return (
      <View className="py-6 items-center">
        <ActivityIndicator size="small" color={tc.primary} />
      </View>
    );
  }

  // Nothing trending yet, or the request failed: render nothing at all.
  if (failed || !trends.length) return null;

  return (
    <View className={`py-1.5 px-3.5 mb-3 ${compact ? "bg-transparent rounded-none mx-0" : "bg-surface rounded-[16px] mx-3.5"}`}>
      {showHeader && (
        <AppText type="bold" className="text-[17px] text-text py-2.5">
          Trending in Nigeria
        </AppText>
      )}

      {trends.map((t) => (
        <TouchableOpacity
          key={t._id}
          className="flex-row items-center justify-between py-[9px] border-b-[0.5px] border-b-border"
          activeOpacity={0.6}
          onPress={() => openTrend(t.label || t.tag)}
          accessibilityRole="button"
          accessibilityLabel={`Show posts for ${t.hashtag}`}
        >
          <View className="flex-1">
            <AppText className="text-[11.5px] text-text-muted capitalize">
              {t.rank} · {t.category === "general" ? "Trending" : t.category}
            </AppText>
            <AppText type="bold" className="text-[15px] text-text mt-px" numberOfLines={1}>
              {t.hashtag}
            </AppText>
            {t.context ? (
              <AppText className="text-[12.5px] text-text-secondary mt-px" numberOfLines={1}>
                {t.context}
              </AppText>
            ) : null}
            <AppText className="text-[11.5px] text-text-muted mt-0.5">
              {formatVolume(t.volume)} {t.volume === 1 ? "post" : "posts"}
            </AppText>
          </View>
        </TouchableOpacity>
      ))}

      {compact && (
        <TouchableOpacity onPress={openAll} className="py-3">
          <AppText className="text-[14px] text-primary">Show more</AppText>
        </TouchableOpacity>
      )}
    </View>
  );
}
