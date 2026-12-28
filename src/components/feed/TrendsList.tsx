import React, { useCallback, useEffect, useState } from "react";
import { View, TouchableOpacity, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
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
  const styles = useStyles();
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
      <View style={styles.loadingWrap}>
        <ActivityIndicator size="small" color={tc.primary} />
      </View>
    );
  }

  // Nothing trending yet, or the request failed: render nothing at all.
  if (failed || !trends.length) return null;

  return (
    <View style={[styles.card, compact && styles.cardCompact]}>
      {showHeader && (
        <AppText type="bold" style={styles.heading}>
          Trending in Nigeria
        </AppText>
      )}

      {trends.map((t) => (
        <TouchableOpacity
          key={t._id}
          style={styles.row}
          activeOpacity={0.6}
          onPress={() => openTrend(t.label || t.tag)}
          accessibilityRole="button"
          accessibilityLabel={`Show posts for ${t.hashtag}`}
        >
          <View style={{ flex: 1 }}>
            <AppText style={styles.meta}>
              {t.rank} · {t.category === "general" ? "Trending" : t.category}
            </AppText>
            <AppText type="bold" style={styles.tag} numberOfLines={1}>
              {t.hashtag}
            </AppText>
            {t.context ? (
              <AppText style={styles.context} numberOfLines={1}>
                {t.context}
              </AppText>
            ) : null}
            <AppText style={styles.volume}>
              {formatVolume(t.volume)} {t.volume === 1 ? "post" : "posts"}
            </AppText>
          </View>
        </TouchableOpacity>
      ))}

      {compact && (
        <TouchableOpacity onPress={openAll} style={styles.showMore}>
          <AppText style={styles.showMoreText}>Show more</AppText>
        </TouchableOpacity>
      )}
    </View>
  );
}

const useStyles = makeThemedStyles((c) => ({
  loadingWrap: { paddingVertical: 24, alignItems: "center" },
  card: {
    backgroundColor: c.surface,
    borderRadius: 16,
    paddingVertical: 6,
    paddingHorizontal: 14,
    marginHorizontal: 14,
    marginBottom: 12,
  },
  cardCompact: { marginHorizontal: 0, borderRadius: 0, backgroundColor: "transparent" },
  heading: { fontSize: 17, color: c.text, paddingVertical: 10 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 9,
    borderBottomWidth: 0.5,
    borderBottomColor: c.border,
  },
  meta: { fontSize: 11.5, color: c.textMuted, textTransform: "capitalize" },
  tag: { fontSize: 15, color: c.text, marginTop: 1 },
  context: { fontSize: 12.5, color: c.textSecondary, marginTop: 1 },
  volume: { fontSize: 11.5, color: c.textMuted, marginTop: 2 },
  showMore: { paddingVertical: 12 },
  showMoreText: { fontSize: 14, color: c.primary },
}));
