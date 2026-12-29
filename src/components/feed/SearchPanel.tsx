import React, { useCallback, useEffect, useState } from "react";
import { View, TouchableOpacity, ScrollView } from "react-native";
import { Clock, X } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { appAlert } from "@/src/ui/Dialog";
import { useTapGuard } from "@/src/utils/useSingleFlight";
import { TrendsList } from "@/src/components/feed/TrendsList";
import {
  SearchHistoryEntry,
  loadSearchHistory,
  removeSearchTerm,
  clearSearchHistory,
} from "@/src/services/searchHistory";

/**
 * What the Search screen shows before a query is typed: the user's recent
 * searches, then Trends.
 *
 * Trends live here and nowhere else — they were previously in the home
 * timeline header, which put trending hashtags above posts that had nothing
 * to do with them.
 *
 * History is never wiped automatically. The only ways an entry disappears
 * are the ✕ on its row and "Clear all", both of which are explicit.
 */
export function SearchPanel({
  userId,
  reloadToken,
  onPickTerm,
}: {
  userId?: string | null;
  /** Bump to reload after a new search is recorded. */
  reloadToken?: number;
  onPickTerm: (term: string) => void;
}) {
  const tc = useTheme().colors;
  const [history, setHistory] = useState<SearchHistoryEntry[]>([]);

  const load = useCallback(() => {
    loadSearchHistory(userId).then(setHistory);
  }, [userId]);

  useEffect(() => {
    load();
  }, [load, reloadToken]);

  const removeOne = async (term: string) => {
    setHistory(await removeSearchTerm(term, userId));
  };

  const clearAll = useTapGuard(() => {
    appAlert(
      "Clear search history?",
      "This removes every recent search on this account. It can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear all",
          style: "destructive",
          onPress: async () => {
            await clearSearchHistory(userId);
            setHistory([]);
          },
        },
      ]
    );
  });

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerClassName="pb-10"
    >
      {history.length > 0 && (
        <View className="pt-2">
          <View className="flex-row items-center justify-between px-4 py-2.5">
            <AppText type="bold" className="text-[17px] text-text">
              Recent
            </AppText>
            <TouchableOpacity onPress={clearAll} hitSlop={8}>
              <AppText className="text-[13.5px] text-primary">Clear all</AppText>
            </TouchableOpacity>
          </View>

          {history.map((h) => (
            <View key={h.query} className="flex-row items-center justify-between px-4 py-[11px] gap-3">
              <TouchableOpacity
                className="flex-row items-center gap-[11px] flex-1 min-w-0"
                onPress={() => onPickTerm(h.query)}
                activeOpacity={0.7}
              >
                <Clock size={15} color={tc.textMuted} />
                <AppText className="text-[14.5px] text-text flex-1" numberOfLines={1}>
                  {h.query}
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => removeOne(h.query)}
                hitSlop={10}
                accessibilityLabel={`Remove ${h.query} from recent searches`}
              >
                <X size={15} color={tc.textMuted} />
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}

      {/* Trends: Search screen only. */}
      <TrendsList limit={10} />
    </ScrollView>
  );
}
