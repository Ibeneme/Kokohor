import React, { useState } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useDispatch } from "react-redux";
import {
  ArrowLeft,
  Plus,
  X,
  Calendar,
  Check,
  Clock,
} from "lucide-react-native";
import { ThemedDateTimePicker } from "@/src/ui/ThemedDateTimePicker";
import { AppText } from "@/src/ui/AppText";
import { AppDispatch } from "@/src/redux/store";
import { createContent } from "@/src/redux/slices/feedSlice";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { appAlert } from "@/src/ui/Dialog";

const CreatePollPage = () => {
  const router = useRouter();
  const { colors } = useTheme();
  const dispatch = useDispatch<AppDispatch>();
  const { familyId } = useLocalSearchParams<{ familyId: string }>();

  const [isSubmitting, setIsSubmitting] = useState(false);

  // FIXED: showSlider replaces the old pop-up state
  const [showSlider, setShowSlider] = useState(false);
  const [pickerMode, setPickerMode] = useState<"date" | "time">("date");

  const [form, setForm] = useState({
    title: "",
    description: "",
    options: ["", ""],
    endDate: new Date(new Date().getTime() + 24 * 60 * 60 * 1000),
  });

  const onDateChange = (event: any, selectedDate?: Date) => {
    // Android requires specific handling for the rolling view
    if (Platform.OS === "web" || (Platform.OS === "android" && event.type === "set")) {
      setShowSlider(false);
    }

    if (selectedDate) {
      setForm({ ...form, endDate: selectedDate });
    }
  };

  const addOption = () => {
    if (form.options.length < 6) {
      setForm({ ...form, options: [...form.options, ""] });
    } else {
      appAlert("Limit Reached", "Max 6 options.");
    }
  };

  const removeOption = (index: number) => {
    if (form.options.length > 2) {
      const newOpts = form.options.filter((_, i) => i !== index);
      setForm({ ...form, options: newOpts });
    }
  };

  const handlePublish = async () => {
    const validOptions = form.options.filter((opt) => opt.trim() !== "");
    const now = new Date();

    if (!form.title.trim())
      return appAlert("Required", "Please enter a question.");
    if (validOptions.length < 2)
      return appAlert("Required", "Minimum 2 options.");

    // Future Check (1-minute buffer)
    if (form.endDate.getTime() <= now.getTime() + 60000) {
      return appAlert("Invalid Date", "The deadline must be in the future.");
    }

    setIsSubmitting(true);
    try {
      const action = await dispatch(
        createContent({
          type: "poll",
          family: familyId!,
          visibility: "family",
          title: form.title.trim(),
          body: form.description.trim(),
          meta: {
            options: validOptions.map((text) => ({ text, votes: [] })),
            endDate: form.endDate.toISOString(),
            status: "active",
          },
        })
      );
      if (createContent.fulfilled.match(action)) {
        router.back();
      } else {
        appAlert("Error", "Failed to launch poll.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row items-center justify-between p-[15px] border-b border-b-divider">
        <TouchableOpacity onPress={() => router.back()} className="p-[5px]">
          <ArrowLeft size={26} color={colors.text} />
        </TouchableOpacity>
        <AppText type="bold" className="text-[18px] text-text">
          New Family Poll
        </AppText>
        <TouchableOpacity
          onPress={handlePublish}
          disabled={isSubmitting}
          className="p-[5px]"
        >
          {isSubmitting ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <Check size={28} color={colors.primary} />
          )}
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        className="flex-1"
      >
        <ScrollView
          contentContainerClassName="p-5 pb-12.5"
          keyboardShouldPersistTaps="handled"
        >
          <AppText className="text-[11px] font-extrabold mb-2 mt-6 tracking-[1px] text-text-muted">Poll Question *</AppText>
          <TextInput
            className="border-[1.5px] rounded-[12px] p-3.5 text-[16px] mb-2.5 bg-input-background border-border text-text"
            placeholder="e.g. Where should we go for Christmas?"
            placeholderTextColor={colors.placeholder}
            value={form.title}
            onChangeText={(t) => setForm({ ...form, title: t })}
          />

          <View className="flex-row justify-between items-center mt-2.5 mb-[5px]">
            <AppText className="text-[11px] font-extrabold mb-2 mt-6 tracking-[1px] text-text-muted">Options *</AppText>
            {form.options.length < 6 && (
              <TouchableOpacity onPress={addOption} className="flex-row items-center gap-1">
                <Plus size={16} color={colors.primary} />
                <AppText className="font-bold text-[14px] text-primary">Add Option</AppText>
              </TouchableOpacity>
            )}
          </View>

          {form.options.map((opt, i) => (
            <View key={i} className="flex-row items-center gap-2.5 mb-3">
              <TextInput
                className="border-[1.5px] rounded-[12px] p-3.5 text-[16px] mb-0 flex-1 bg-input-background border-border text-text"
                placeholder={`Option ${i + 1}`}
                placeholderTextColor={colors.placeholder}
                value={opt}
                onChangeText={(t) => {
                  const o = [...form.options];
                  o[i] = t;
                  setForm({ ...form, options: o });
                }}
              />
              {form.options.length > 2 && (
                <TouchableOpacity
                  onPress={() => removeOption(i)}
                  className="p-[5px]"
                >
                  <X size={20} color={colors.danger} />
                </TouchableOpacity>
              )}
            </View>
          ))}

          <AppText className="text-[11px] font-extrabold mb-2 mt-6 tracking-[1px] text-text-muted">Voting Deadline *</AppText>
          <View className="flex-row justify-between mt-[5px]">
            <TouchableOpacity
              className="flex-row items-center p-3.5 rounded-[12px] border-[1.5px] flex-1 mr-2 bg-input-background border-border"
              onPress={() => {
                setPickerMode("date");
                setShowSlider(!showSlider);
              }}
            >
              <Calendar size={18} color={colors.primary} />
              <AppText className="ml-2.5 text-[15px] font-semibold text-text">
                {form.endDate.toLocaleDateString()}
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              className="flex-row items-center p-3.5 rounded-[12px] border-[1.5px] flex-1 bg-input-background border-border"
              onPress={() => {
                setPickerMode("time");
                setShowSlider(!showSlider);
              }}
            >
              <Clock size={18} color={colors.primary} />
              <AppText className="ml-2.5 text-[15px] font-semibold text-text">
                {form.endDate.toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </AppText>
            </TouchableOpacity>
          </View>

          {showSlider && (
            <View className="rounded-[12px] mt-2.5 overflow-hidden border-[1.5px] bg-input-background border-border">
              <ThemedDateTimePicker
                value={form.endDate}
                mode={pickerMode}
                minimumDate={new Date()}
                display="spinner" // This creates the rolling vertical slider
                onChange={onDateChange}
              />
              {Platform.OS === "ios" && (
                <TouchableOpacity
                  className="items-center p-3 border-t bg-card border-t-border"
                  onPress={() => setShowSlider(false)}
                >
                  <AppText type="bold" className="text-primary">
                    Confirm {pickerMode}
                  </AppText>
                </TouchableOpacity>
              )}
            </View>
          )}

          <TouchableOpacity
            className={`p-4.5 rounded-[16px] items-center mt-10 bg-text ${isSubmitting ? "opacity-70" : ""}`}
            onPress={handlePublish}
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <ActivityIndicator color={colors.background} />
            ) : (
              <AppText type="bold" className="text-[16px] text-background">
                LAUNCH POLL
              </AppText>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

export default CreatePollPage;
