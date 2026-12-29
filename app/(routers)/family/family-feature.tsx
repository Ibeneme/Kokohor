import React, { useEffect, useState, useMemo } from "react";
import {
  Platform,
  View,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  ActivityIndicator,
  TextInput,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useDispatch, useSelector } from "react-redux";
import { AppText } from "@/src/ui/AppText";
import { AppDispatch, RootState } from "@/src/redux/store";
import {
  fetchFamilyFeed,
  createContent,
  deleteContent,
  ContentType,
  FeedContent,
} from "@/src/redux/slices/feedSlice";
import { useFeedSocket } from "@/src/hooks/useFeedSocket";
import { useTheme } from "@/src/contexts/ThemeProvider";

import { KeyboardAvoider } from "@/src/ui/KeyboardAvoider";
import { appAlert } from "@/src/ui/Dialog";
const { width } = Dimensions.get("window");
const ITEM_WIDTH = Platform.OS === "web" ? "100%" : width - 40;

// This screen's route param keeps the legacy plural spelling
// ("news" | "tasks" | "suggestions" | "polls"); the unified feed's
// `ContentType` enum uses the singular form for all but "news".
type LegacyFeatureType = "news" | "tasks" | "suggestions" | "polls";

const TYPE_MAP: Record<LegacyFeatureType, ContentType> = {
  news: "news",
  tasks: "task",
  suggestions: "suggestion",
  polls: "poll",
};

const FamilyFeaturePage = () => {
  const { familyId, type, isOwner } = useLocalSearchParams() as {
    familyId: string;
    type: LegacyFeatureType;
    isOwner: string;
  };
  const dispatch = useDispatch<AppDispatch>();
  const router = useRouter();
  const { colors, typeStyle } = useTheme();
  const { byId, familyIds, loading } = useSelector(
    (state: RootState) => state.feed
  );

  const contentType = TYPE_MAP[type];

  const [newItemTitle, setNewItemTitle] = useState("");
  const [newItemContent, setNewItemContent] = useState("");

  const featureList = useMemo(() => {
    const ids = (familyId && familyIds[familyId]) || [];
    return ids
      .map((id) => byId[id])
      .filter((c): c is FeedContent => !!c && c.type === contentType)
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
  }, [byId, familyIds, familyId, contentType]);

  useFeedSocket({ familyIds: familyId ? [familyId] : [] });

  useEffect(() => {
    if (!familyId || !contentType) return;
    dispatch(fetchFamilyFeed({ familyId, type: contentType }));
  }, [dispatch, familyId, contentType]);

  const handleCreate = async () => {
    if (!newItemTitle) return appAlert("Error", "Title is required");
    const body =
      type === "news" ? newItemContent : type === "suggestions" ? newItemTitle : "";
    const meta: Record<string, any> =
      type === "tasks"
        ? { deadline: newItemContent, status: "pending" }
        : type === "polls"
        ? { options: [{ text: newItemTitle, votes: [] }], status: "active" } // For simplicity, one option by default
        : type === "suggestions"
        ? { status: "pending" }
        : {};
    try {
      await dispatch(
        createContent({
          type: contentType,
          family: familyId,
          visibility: "family",
          title: newItemTitle,
          body,
          meta,
        })
      ).unwrap();
      setNewItemTitle("");
      setNewItemContent("");
    } catch (err) {
      appAlert("Error", "Failed to create item");
    }
  };

  const handleDelete = async (id: string) => {
    appAlert("Confirm Delete", "Are you sure?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await dispatch(deleteContent(id)).unwrap();
          } catch (err) {
            appAlert("Error", "Failed to delete item");
          }
        },
      },
    ]);
  };

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <AppText type="bold" style={{ marginTop: 10, color: colors.text }}>
          Loading...
        </AppText>
      </View>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <KeyboardAvoider>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 15 }}>
        <AppText type="bold" style={[typeStyle.h2, { color: colors.text }]}>
          {type.charAt(0).toUpperCase() + type.slice(1)}
        </AppText>

        {isOwner === "true" && (
          <View style={styles.createSection}>
            <TextInput
              style={[styles.input, { backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.text }]}
              placeholder="Title / Question"
              placeholderTextColor={colors.placeholder}
              value={newItemTitle}
              onChangeText={setNewItemTitle}
            />
            {(type === "news" || type === "tasks") && (
              <TextInput
                style={[styles.input, { backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.text }]}
                placeholder={type === "news" ? "Content" : "Deadline"}
                placeholderTextColor={colors.placeholder}
                value={newItemContent}
                onChangeText={setNewItemContent}
              />
            )}
            <TouchableOpacity style={[styles.createBtn, { backgroundColor: colors.success }]} onPress={handleCreate}>
              <AppText type="bold" style={{ color: "#FFFFFF" }}>
                Create {type.slice(0, -1)}
              </AppText>
            </TouchableOpacity>
          </View>
        )}

        {featureList.length === 0 ? (
          <AppText style={{ color: colors.textMuted }}>No {type} yet. Create one!</AppText>
        ) : (
          featureList.map((item) => (
            <View key={item._id} style={[styles.itemCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <AppText type="bold" style={{ color: colors.text }}>{item.title}</AppText>
              {item.body && <AppText style={{ color: colors.textMuted }}>{item.body}</AppText>}
              {item.meta?.deadline && (
                <AppText style={{ color: colors.textMuted }}>Deadline: {item.meta.deadline}</AppText>
              )}
              {isOwner === "true" && (
                <TouchableOpacity
                  style={[styles.deleteBtn, { backgroundColor: colors.danger }]}
                  onPress={() => handleDelete(item._id)}
                >
                  <AppText type="bold" style={{ color: "#FFFFFF" }}>
                    Delete
                  </AppText>
                </TouchableOpacity>
              )}
            </View>
          ))
        )}
      </ScrollView>
      </KeyboardAvoider>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  loadingContainer: { flex: 1, justifyContent: "center", alignItems: "center" },
  itemCard: {
    width: ITEM_WIDTH,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
  },
  deleteBtn: {
    marginTop: 10,
    padding: 8,
    borderRadius: 8,
    alignItems: "center",
  },
  createSection: { gap: 10 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  createBtn: {
    padding: 12,
    borderRadius: 10,
    alignItems: "center",
  },
});

export default FamilyFeaturePage;
