import React, { useState } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Dimensions,
  Platform,
  KeyboardAvoidingView,
} from "react-native";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import {
  Camera,
  Square,
  Trash2,
  ArrowLeft,
  Send,
  Image as ImageIcon,
  X,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import * as ImagePicker from "expo-image-picker";
import { useDispatch } from "react-redux";
import { createContentWithMedia } from "@/src/redux/slices/feedSlice";
import { AppDispatch } from "@/src/redux/store";
import { Image } from "expo-image";

import { makeThemedStyles, makeThemedPalette } from "@/src/theme/themed";
import { ThemeColors } from "@/src/theme/tokens";
import { appAlert } from "@/src/ui/Dialog";
const { width } = Dimensions.get("window");
const buildPalette = (c: ThemeColors) => ({
  PRIMARY_YELLOW: c.primary,
  DARK: c.text,
  GRAY: c.textMuted,
  BORDER: c.border,
});
const usePalette = makeThemedPalette(buildPalette);


const CreateNewsPage = () => {
  const { DARK, GRAY, BORDER } = usePalette();
  const styles = useStyles();

  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { familyId } = useLocalSearchParams<{ familyId: string }>();

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [images, setImages] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const pickImage = async () => {
    const remaining = 5 - images.length; // server limit: 5 photos
    if (remaining <= 0) {
      appAlert("Photo limit", "You can attach up to 5 photos.");
      return;
    }
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      quality: 0.7,
    });

    if (!result.canceled) {
      setImages((prev) => [...prev, ...result.assets].slice(0, 5));
    }
  };

  const removeImage = (index: number) => {
    const newImages = [...images];
    newImages.splice(index, 1);
    setImages(newImages);
  };

  const handlePost = async () => {
    if (!title.trim() || !content.trim()) {
      return appAlert(
        "Missing Info",
        "Please provide both a title and a description."
      );
    }

    setLoading(true);

    // Real file name + type per photo (they were all sent as "image.jpg").
    const imageFiles = images.map((img) => ({
      uri: img.uri,
      name: img.fileName || undefined,
      type: img.mimeType || undefined,
    }));

    const res = await dispatch(
      createContentWithMedia({
        type: "news",
        family: familyId!,
        visibility: "family",
        title,
        body: content,
        images: imageFiles,
      })
    );

    setLoading(false);

    if (res.meta.requestStatus === "fulfilled") {
      router.back();
    } else {
      appAlert("Couldn't post", String((res as any).payload || "Please try again."));
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* --- HEADER --- */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.headerBtn}
        >
          <ArrowLeft color={DARK} size={22} />
        </TouchableOpacity>
        <AppText type="bold" style={styles.headerTitle}>
          Create Update
        </AppText>
        <TouchableOpacity
          onPress={handlePost}
          disabled={loading}
          style={[styles.sendBtn, (!title || !content) && { opacity: 0.5 }]}
        >
          {loading ? (
            <ActivityIndicator color={DARK} size="small" />
          ) : (
            <Send color={DARK} size={20} />
          )}
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 10 : 0}
      >
        <ScrollView
          contentContainerStyle={styles.scrollBody}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* --- INPUTS --- */}
          <View style={styles.inputGroup}>
            <AppText style={styles.label} type="bold">
              HEADING
            </AppText>
            <TextInput
              style={styles.titleInput}
              placeholder="What's the highlight?"
              placeholderTextColor={GRAY}
              value={title}
              onChangeText={setTitle}
            />
          </View>

          <View style={styles.inputGroup}>
            <AppText style={styles.label} type="bold">
              DESCRIPTION
            </AppText>
            <TextInput
              style={styles.contentInput}
              placeholder="Share the full story with the family..."
              placeholderTextColor={GRAY}
              multiline
              value={content}
              onChangeText={setContent}
            />
          </View>

          {/* --- MEDIA ACTIONS --- */}
          <AppText style={styles.label} type="bold">
            ATTACHMENTS
          </AppText>
          <View style={styles.mediaActions}>
            <TouchableOpacity style={styles.mediaBtn} onPress={pickImage}>
              <Camera color={DARK} size={20} />
              <AppText type="bold" style={styles.mediaBtnText}>
                Photos
              </AppText>
            </TouchableOpacity>
          </View>

          {/* --- PREVIEWS --- */}
          <View style={styles.previewContainer}>
            {images.length === 0 && (
              <View style={styles.placeholderBox}>
                <ImageIcon size={30} color={BORDER} />
                <AppText style={styles.placeholderText}>
                  No media attached yet
                </AppText>
              </View>
            )}

            {images.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.imageScroll}
              >
                {images.map((img, i) => (
                  <View key={i} style={styles.thumbWrapper}>
                    <Image source={{ uri: img.uri }} style={styles.thumb} />
                    <TouchableOpacity
                      style={styles.removeImgBtn}
                      onPress={() => removeImage(i)}
                    >
                      <X color="#FFF" size={12} />
                    </TouchableOpacity>
                  </View>
                ))}
              </ScrollView>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const useStyles = makeThemedStyles((c) => {
  const { PRIMARY_YELLOW, DARK, GRAY, BORDER } = buildPalette(c);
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
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: c.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 18, color: DARK },
  sendBtn: {
    width: 45,
    height: 45,
    borderRadius: 12,
    backgroundColor: PRIMARY_YELLOW,
    alignItems: "center",
    justifyContent: "center",
  },

  scrollBody: { padding: 20, paddingBottom: 40 },
  inputGroup: { marginBottom: 25 },
  label: { fontSize: 11, color: GRAY, letterSpacing: 1.5, marginBottom: 10 },

  titleInput: {
    backgroundColor: c.card,
    borderRadius: 16,
    padding: 18,
    fontSize: 18,
    fontWeight: "bold",
    borderWidth: 1,
    borderColor: BORDER,
    color: DARK,
  },
  contentInput: {
    backgroundColor: c.card,
    borderRadius: 16,
    padding: 18,
    fontSize: 16,
    borderWidth: 1,
    borderColor: BORDER,
    height: 180,
    textAlignVertical: "top",
    color: DARK,
  },

  mediaActions: { flexDirection: "row", gap: 12, marginBottom: 20 },
  mediaBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingVertical: 15,
    backgroundColor: c.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
  },
  mediaBtnText: { fontSize: 14, color: DARK },

  previewContainer: { marginTop: 10 },
  placeholderBox: {
    height: 100,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: BORDER,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
  placeholderText: { color: BORDER, fontSize: 12, marginTop: 8 },

  imageScroll: { flexDirection: "row" },
  thumbWrapper: { marginRight: 12, position: "relative" },
  thumb: { width: 90, height: 90, borderRadius: 16 },
  removeImgBtn: {
    position: "absolute",
    top: -5,
    right: -5,
    backgroundColor: DARK,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: c.card,
  },
};
});

export default CreateNewsPage;
