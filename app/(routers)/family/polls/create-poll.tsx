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
import { useDispatch } from "react-redux";
import {
  ArrowLeft,
  Plus,
  X,
  Calendar,
  Check,
  Clock,
} from "lucide-react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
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
    if (Platform.OS === "android" && event.type === "set") {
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
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { borderBottomColor: colors.divider }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <ArrowLeft size={26} color={colors.text} />
        </TouchableOpacity>
        <AppText type="bold" style={[styles.headerTitle, { color: colors.text }]}>
          New Family Poll
        </AppText>
        <TouchableOpacity
          onPress={handlePublish}
          disabled={isSubmitting}
          style={styles.iconBtn}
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
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <AppText style={[styles.label, { color: colors.textMuted }]}>Poll Question *</AppText>
          <TextInput
            style={[styles.input, { backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.text }]}
            placeholder="e.g. Where should we go for Christmas?"
            placeholderTextColor={colors.placeholder}
            value={form.title}
            onChangeText={(t) => setForm({ ...form, title: t })}
          />

          <View style={styles.sectionHeader}>
            <AppText style={[styles.label, { color: colors.textMuted }]}>Options *</AppText>
            {form.options.length < 6 && (
              <TouchableOpacity onPress={addOption} style={styles.addBtn}>
                <Plus size={16} color={colors.primary} />
                <AppText style={[styles.addText, { color: colors.primary }]}>Add Option</AppText>
              </TouchableOpacity>
            )}
          </View>

          {form.options.map((opt, i) => (
            <View key={i} style={styles.optionWrapper}>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0, backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.text }]}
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
                  style={styles.removeBtn}
                >
                  <X size={20} color={colors.danger} />
                </TouchableOpacity>
              )}
            </View>
          ))}

          <AppText style={[styles.label, { color: colors.textMuted }]}>Voting Deadline *</AppText>
          <View style={styles.dateTimeRow}>
            <TouchableOpacity
              style={[styles.dateBtn, { flex: 1, marginRight: 8, backgroundColor: colors.inputBackground, borderColor: colors.border }]}
              onPress={() => {
                setPickerMode("date");
                setShowSlider(!showSlider);
              }}
            >
              <Calendar size={18} color={colors.primary} />
              <AppText style={[styles.dateValue, { color: colors.text }]}>
                {form.endDate.toLocaleDateString()}
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.dateBtn, { flex: 1, backgroundColor: colors.inputBackground, borderColor: colors.border }]}
              onPress={() => {
                setPickerMode("time");
                setShowSlider(!showSlider);
              }}
            >
              <Clock size={18} color={colors.primary} />
              <AppText style={[styles.dateValue, { color: colors.text }]}>
                {form.endDate.toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </AppText>
            </TouchableOpacity>
          </View>

          {showSlider && (
            <View style={[styles.sliderWrapper, { backgroundColor: colors.inputBackground, borderColor: colors.border }]}>
              <DateTimePicker
                value={form.endDate}
                mode={pickerMode}
                minimumDate={new Date()}
                display="spinner" // This creates the rolling vertical slider
                onChange={onDateChange}
                textColor={colors.text}
              />
              {Platform.OS === "ios" && (
                <TouchableOpacity
                  style={[styles.doneBtn, { backgroundColor: colors.card, borderTopColor: colors.border }]}
                  onPress={() => setShowSlider(false)}
                >
                  <AppText type="bold" style={{ color: colors.primary }}>
                    Confirm {pickerMode}
                  </AppText>
                </TouchableOpacity>
              )}
            </View>
          )}

          <TouchableOpacity
            style={[styles.publishBtn, { backgroundColor: colors.text }, isSubmitting && styles.disabledBtn]}
            onPress={handlePublish}
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <ActivityIndicator color={colors.background} />
            ) : (
              <AppText type="bold" style={[styles.publishBtnText, { color: colors.background }]}>
                LAUNCH POLL
              </AppText>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 15,
    borderBottomWidth: 1,
  },
  headerTitle: { fontSize: 18 },
  iconBtn: { padding: 5 },
  scrollContent: { padding: 20, paddingBottom: 50 },
  label: {
    fontSize: 11,
    fontWeight: "800",
    marginBottom: 8,
    marginTop: 24,
    letterSpacing: 1,
  },
  input: {
    borderWidth: 1.5,
    borderRadius: 12,
    padding: 14,
    fontSize: 16,
    marginBottom: 10,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 10,
    marginBottom: 5,
  },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 4 },
  addText: { fontWeight: "bold", fontSize: 14 },
  optionWrapper: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 12,
  },
  removeBtn: { padding: 5 },
  dateTimeRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 5,
  },
  dateBtn: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  dateValue: { marginLeft: 10, fontSize: 15, fontWeight: "600" },
  sliderWrapper: {
    borderRadius: 12,
    marginTop: 10,
    overflow: "hidden",
    borderWidth: 1.5,
  },
  doneBtn: {
    alignItems: "center",
    padding: 12,
    borderTopWidth: 1,
  },
  publishBtn: {
    padding: 18,
    borderRadius: 16,
    alignItems: "center",
    marginTop: 40,
  },
  disabledBtn: { opacity: 0.7 },
  publishBtnText: { fontSize: 16 },
});

export default CreatePollPage;
