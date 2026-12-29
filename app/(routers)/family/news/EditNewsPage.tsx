import React, { useState } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { ArrowLeft, Check, Edit3 } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useDispatch, useSelector } from "react-redux";
import { updateContent, fetchFamilyFeed } from "@/src/redux/slices/feedSlice";
import { AppDispatch, RootState } from "@/src/redux/store";

import { makeThemedStyles, makeThemedPalette } from "@/src/theme/themed";
import { ThemeColors } from "@/src/theme/tokens";
import { appAlert } from "@/src/ui/Dialog";
const buildPalette = (c: ThemeColors) => ({
  DARK: c.text,
  PRIMARY_YELLOW: c.primary,
  GRAY: c.textMuted,
  BORDER: c.border,
});
const usePalette = makeThemedPalette(buildPalette);

const EditNewsPage = () => {
  const { DARK, GRAY } = usePalette();
  const styles = useStyles();

  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { newsId, familyId } = useLocalSearchParams<{
    newsId: string;
    familyId: string;
  }>();

  // Find the specific item from the unified feed store (news.tsx filters
  // state.feed by type === "news" the same way).
  const itemToEdit = useSelector((state: RootState) => state.feed.byId[newsId!]);

  const [title, setTitle] = useState(itemToEdit?.title || "");
  const [content, setContent] = useState(itemToEdit?.body || "");
  const [loading, setLoading] = useState(false);

  const handleUpdate = async () => {
    if (!title.trim() || !content.trim()) {
      return appAlert("Required", "Title and Description cannot be empty.");
    }

    setLoading(true);
    try {
      const res = await dispatch(
        updateContent({
          id: newsId!,
          changes: { title, body: content },
        })
      );

      if (res.meta.requestStatus === "fulfilled") {
        // Refresh feed and go back
        dispatch(fetchFamilyFeed({ familyId: familyId!, type: "news" }));
        router.back();
      }
    } catch (err) {
      appAlert("Update Failed", "We couldn't save your changes right now.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        {/* --- CUSTOM HEADER --- */}
        <View className="flex-row justify-between items-center px-5 py-[15px] bg-background border-b border-border">
          <TouchableOpacity
            onPress={() => router.back()}
            className="w-11 h-11 rounded-[14px] bg-surface-alt items-center justify-center"
          >
            <ArrowLeft color={DARK} size={22} />
          </TouchableOpacity>

          <View className="items-center">
            <AppText type="bold" className="text-[18px] text-text">
              Refine Post
            </AppText>
            <AppText className="text-[11px] text-text-muted uppercase tracking-[1px]">Circle Update</AppText>
          </View>

          <TouchableOpacity
            onPress={handleUpdate}
            disabled={loading}
            className={`w-11 h-11 rounded-[14px] bg-primary items-center justify-center ${(!title.trim() || !content.trim()) ? "opacity-50" : ""}`}
          >
            {loading ? (
              <ActivityIndicator color={DARK} size="small" />
            ) : (
              <Check color={DARK} size={20} />
            )}
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerClassName="p-6"
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* --- EDIT INDICATOR --- */}
          <View className="flex-row items-center bg-card p-3 rounded-[16px] mb-7.5 border border-border gap-3">
            <View className="w-8.5 h-8.5 rounded-[10px] bg-primary items-center justify-center">
              <Edit3 size={18} color={DARK} />
            </View>
            <AppText type="bold" className="text-[11px] text-text tracking-[1.5px]">
              UPDATING YOUR CONTENT
            </AppText>
          </View>

          {/* --- INPUT GROUPS --- */}
          <View className="mb-[25px]">
            <AppText className="text-[11px] text-text-muted tracking-[1.5px] mb-2.5 ml-1" type="bold">
              HEADING
            </AppText>
            <TextInput
              className="bg-card rounded-[18px] p-4.5 text-[16px] border border-border text-text"
              value={title}
              onChangeText={setTitle}
              placeholder="Title your update..."
              placeholderTextColor={GRAY}
              selectionColor={DARK}
            />
          </View>

          <View className="mb-[25px]">
            <AppText className="text-[11px] text-text-muted tracking-[1.5px] mb-2.5 ml-1" type="bold">
              FULL DESCRIPTION
            </AppText>
            <TextInput
              className="bg-card rounded-[18px] p-4.5 text-[16px] border border-border text-text h-62.5 leading-[24px]"
              style={styles.textArea}
              value={content}
              onChangeText={setContent}
              placeholder="What would you like to change?"
              placeholderTextColor={GRAY}
              multiline
              selectionColor={DARK}
            />
          </View>

          <View className="mt-2.5 px-2.5">
            <AppText className="text-[12px] text-text-muted leading-[18px]">
              Note: Changes will be visible to all members of the circle
              immediately after saving.
            </AppText>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const useStyles = makeThemedStyles((c) => {
  const { DARK, PRIMARY_YELLOW, GRAY, BORDER } = buildPalette(c);
  return {

  textArea: { textAlignVertical: "top" },

};
});

export default EditNewsPage;
