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
    const remaining = 30 - images.length;
    if (remaining <= 0) {
      appAlert("Photo limit", "You can attach up to 30 photos to one update.");
      return;
    }
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      quality: 0.7,
    });

    if (!result.canceled) {
      setImages((prev) => [...prev, ...result.assets].slice(0, 30));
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
    <SafeAreaView className="flex-1 bg-background">
      {/* --- HEADER --- */}
      <View className="flex-row justify-between items-center px-5 py-[15px] bg-background border-b border-border">
        <TouchableOpacity
          onPress={() => router.back()}
          className="w-10 h-10 rounded-[12px] bg-surface-alt items-center justify-center"
        >
          <ArrowLeft color={DARK} size={22} />
        </TouchableOpacity>
        <AppText type="bold" className="text-[18px] text-text">
          Create Update
        </AppText>
        <TouchableOpacity
          onPress={handlePost}
          disabled={loading}
          className={`w-[45px] h-[45px] rounded-[12px] bg-primary items-center justify-center ${(!title || !content) ? "opacity-50" : ""}`}
        >
          {loading ? (
            <ActivityIndicator color={DARK} size="small" />
          ) : (
            <Send color={DARK} size={20} />
          )}
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 10 : 0}
      >
        <ScrollView
          contentContainerClassName="p-5 pb-10"
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* --- INPUTS --- */}
          <View className="mb-[25px]">
            <AppText className="text-[11px] text-text-muted tracking-[1.5px] mb-2.5" type="bold">
              HEADING
            </AppText>
            <TextInput
              className="bg-card rounded-[16px] p-4.5 text-[18px] font-bold border border-border text-text"
              placeholder="What's the highlight?"
              placeholderTextColor={GRAY}
              value={title}
              onChangeText={setTitle}
            />
          </View>

          <View className="mb-[25px]">
            <AppText className="text-[11px] text-text-muted tracking-[1.5px] mb-2.5" type="bold">
              DESCRIPTION
            </AppText>
            <TextInput
              className="bg-card rounded-[16px] p-4.5 text-[16px] border border-border h-45 text-text"
              style={styles.contentInput}
              placeholder="Share the full story with the family..."
              placeholderTextColor={GRAY}
              multiline
              value={content}
              onChangeText={setContent}
            />
          </View>

          {/* --- MEDIA ACTIONS --- */}
          <AppText className="text-[11px] text-text-muted tracking-[1.5px] mb-2.5" type="bold">
            ATTACHMENTS
          </AppText>
          <View className="flex-row gap-3 mb-5">
            <TouchableOpacity className="flex-1 flex-row items-center justify-center gap-2.5 py-[15px] bg-card rounded-[16px] border border-border" onPress={pickImage}>
              <Camera color={DARK} size={20} />
              <AppText type="bold" className="text-[14px] text-text">
                Photos
              </AppText>
            </TouchableOpacity>
          </View>

          {/* --- PREVIEWS --- */}
          <View className="mt-2.5">
            {images.length === 0 && (
              <View className="h-25 rounded-[20px] border-2 border-border border-dashed items-center justify-center">
                <ImageIcon size={30} color={BORDER} />
                <AppText className="text-border text-[12px] mt-2">
                  No media attached yet
                </AppText>
              </View>
            )}

            {images.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                className="flex-row"
              >
                {images.map((img, i) => (
                  <View key={i} className="mr-3 relative">
                    <Image source={{ uri: img.uri }} className="w-22.5 h-22.5 rounded-[16px]" />
                    <TouchableOpacity
                      className="absolute -top-[5px] -right-[5px] bg-text w-5.5 h-5.5 rounded-[11px] items-center justify-center border-2 border-card"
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

  contentInput: { textAlignVertical: "top" },

};
});

export default CreateNewsPage;
