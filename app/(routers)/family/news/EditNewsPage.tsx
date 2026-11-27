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
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        {/* --- CUSTOM HEADER --- */}
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.headerBtn}
          >
            <ArrowLeft color={DARK} size={22} />
          </TouchableOpacity>

          <View style={styles.headerTitleContainer}>
            <AppText type="bold" style={styles.headerTitle}>
              Refine Post
            </AppText>
            <AppText style={styles.headerSub}>Circle Update</AppText>
          </View>

          <TouchableOpacity
            onPress={handleUpdate}
            disabled={loading}
            style={[
              styles.saveBtn,
              (!title.trim() || !content.trim()) && { opacity: 0.5 },
            ]}
          >
            {loading ? (
              <ActivityIndicator color={DARK} size="small" />
            ) : (
              <Check color={DARK} size={20} />
            )}
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollBody}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* --- EDIT INDICATOR --- */}
          <View style={styles.editIndicator}>
            <View style={styles.editIconBox}>
              <Edit3 size={18} color={DARK} />
            </View>
            <AppText type="bold" style={styles.editLabel}>
              UPDATING YOUR CONTENT
            </AppText>
          </View>

          {/* --- INPUT GROUPS --- */}
          <View style={styles.inputGroup}>
            <AppText style={styles.label} type="bold">
              HEADING
            </AppText>
            <TextInput
              style={styles.titleInput}
              value={title}
              onChangeText={setTitle}
              placeholder="Title your update..."
              placeholderTextColor={GRAY}
              selectionColor={DARK}
            />
          </View>

          <View style={styles.inputGroup}>
            <AppText style={styles.label} type="bold">
              FULL DESCRIPTION
            </AppText>
            <TextInput
              style={[styles.titleInput, styles.textArea]}
              value={content}
              onChangeText={setContent}
              placeholder="What would you like to change?"
              placeholderTextColor={GRAY}
              multiline
              selectionColor={DARK}
            />
          </View>

          <View style={styles.footerNote}>
            <AppText style={styles.noteText}>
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
  container: { flex: 1, backgroundColor: c.background },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 15,
    backgroundColor: c.background,
    borderBottomWidth: 1,
    borderColor: BORDER,
  },
  headerBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: c.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitleContainer: { alignItems: "center" },
  headerTitle: { fontSize: 18, color: DARK },
  headerSub: {
    fontSize: 11,
    color: GRAY,
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  saveBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: PRIMARY_YELLOW,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: DARK,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },

  scrollBody: { padding: 24 },

  editIndicator: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.card,
    padding: 12,
    borderRadius: 16,
    marginBottom: 30,
    borderWidth: 1,
    borderColor: BORDER,
    gap: 12,
  },
  editIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: PRIMARY_YELLOW,
    alignItems: "center",
    justifyContent: "center",
  },
  editLabel: { fontSize: 11, color: DARK, letterSpacing: 1.5 },

  inputGroup: { marginBottom: 25 },
  label: {
    fontSize: 11,
    color: GRAY,
    letterSpacing: 1.5,
    marginBottom: 10,
    marginLeft: 4,
  },
  titleInput: {
    backgroundColor: c.card,
    borderRadius: 18,
    padding: 18,
    fontSize: 16,
    borderWidth: 1,
    borderColor: BORDER,
    color: DARK,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.02,
    shadowRadius: 8,
    elevation: 1,
  },
  textArea: {
    height: 250,
    textAlignVertical: "top",
    lineHeight: 24,
  },

  footerNote: {
    marginTop: 10,
    paddingHorizontal: 10,
  },
  noteText: {
    fontSize: 12,
    color: GRAY,
    lineHeight: 18,
    fontStyle: "italic",
  },
};
});

export default EditNewsPage;
