import React, { useState } from "react";
import {
  View,
  TouchableOpacity,
  StyleSheet,
  Platform,
  ScrollView,
  ViewStyle,
  TextStyle,
  ActivityIndicator,
} from "react-native";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { ArrowLeft, Check, Calendar } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { ThemedDateTimePicker } from "@/src/ui/ThemedDateTimePicker";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import { updateContent } from "@/src/redux/slices/feedSlice";
import { useTheme } from "@/src/contexts/ThemeProvider";

import { KeyboardAvoider } from "@/src/ui/KeyboardAvoider";
import { appAlert } from "@/src/ui/Dialog";
const EditTaskPage = () => {
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { colors } = useTheme();
  const params = useLocalSearchParams<any>();

  const { loading } = useSelector((state: RootState) => state.feed);

  const [title, setTitle] = useState(params.title || "");
  const [details, setDetails] = useState(params.details || "");
  const [status, setStatus] = useState(params.status || "pending");
  const [date, setDate] = useState(new Date(params.deadline || Date.now()));
  const [showPicker, setShowPicker] = useState(false);
  const [pickerMode, setPickerMode] = useState<"date" | "time">("date");

  const handleUpdate = async () => {
    if (!title.trim()) return appAlert("Error", "Title cannot be empty");

    try {
      await dispatch(
        updateContent({
          id: params.taskId,
          changes: {
            title: title.trim(),
            body: details.trim(),
            meta: {
              deadline: date.toISOString(),
              status,
            },
          },
        })
      ).unwrap();
      router.back();
    } catch (err) {
      appAlert("Update Failed", String(err));
    }
  };

  const onDateChange = (event: any, selectedDate?: Date) => {
    if (event.type === "dismissed") {
      setShowPicker(false);
      setPickerMode("date");
      return;
    }
    const currentDate = selectedDate || date;
    if (Platform.OS === "android") {
      if (pickerMode === "date") {
        setDate(currentDate);
        setPickerMode("time");
        setShowPicker(false);
        setTimeout(() => setShowPicker(true), 100);
      } else {
        setDate(currentDate);
        setShowPicker(false);
        setPickerMode("date");
      }
    } else {
      setDate(currentDate);
      if (Platform.OS === "web") setShowPicker(false);
    }
  };

  const getChipStyle = (s: string): ViewStyle => ({
    flex: 1,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: status === s ? colors.text : colors.border,
    alignItems: "center",
    backgroundColor: status === s ? colors.text : "transparent",
  });

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { borderColor: colors.divider }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <ArrowLeft color={colors.text} />
        </TouchableOpacity>
        <AppText type="bold" style={{ fontSize: 18, color: colors.text }}>
          Edit Task
        </AppText>
        <TouchableOpacity onPress={handleUpdate} disabled={loading}>
          {loading ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Check color={colors.primary} size={28} />
          )}
        </TouchableOpacity>
      </View>
      <KeyboardAvoider>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20 }}>
        <AppText style={[styles.label, { color: colors.textMuted }]}>Title</AppText>
        <TextInput
          style={[styles.input, { borderColor: colors.divider, color: colors.text }]}
          value={title}
          onChangeText={setTitle}
        />

        <AppText style={[styles.label, { color: colors.textMuted }]}>Details</AppText>
        <TextInput
          style={[styles.input, { height: 80, textAlignVertical: "top", borderColor: colors.divider, color: colors.text }]}
          value={details}
          onChangeText={setDetails}
          multiline
        />

        <AppText style={[styles.label, { color: colors.textMuted }]}>Deadline</AppText>
        <TouchableOpacity
          style={[styles.dateBtn, { backgroundColor: colors.inputBackground, borderColor: colors.border }]}
          onPress={() => {
            setPickerMode("date");
            setShowPicker(true);
          }}
        >
          <Calendar size={18} color={colors.text} />
          <AppText style={{ marginLeft: 10, color: colors.text }}>{date.toLocaleString()}</AppText>
        </TouchableOpacity>

        <AppText style={[styles.label, { color: colors.textMuted }]}>Status</AppText>
        <View style={styles.statusRow}>
          {["pending", "in-progress", "completed"].map((s) => (
            <TouchableOpacity
              key={s}
              onPress={() => setStatus(s)}
              style={getChipStyle(s)}
            >
              <AppText
                style={{
                  color: status === s ? colors.background : colors.text,
                  fontSize: 11,
                  fontWeight: "bold",
                }}
              >
                {s.toUpperCase()}
              </AppText>
            </TouchableOpacity>
          ))}
        </View>

        {showPicker && (
          <ThemedDateTimePicker
            value={date}
            mode={Platform.OS === "android" ? pickerMode : "datetime"}
            onChange={onDateChange}
          />
        )}
      </ScrollView>
      </KeyboardAvoider>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 } as ViewStyle,
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    borderBottomWidth: 1,
  } as ViewStyle,
  label: {
    fontSize: 12,
    marginBottom: 8,
    marginTop: 20,
    fontWeight: "bold",
  } as TextStyle,
  input: {
    borderBottomWidth: 1,
    paddingVertical: 10,
    fontSize: 16,
  } as TextStyle,
  dateBtn: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 8,
    marginTop: 5,
    borderWidth: 1,
  } as ViewStyle,
  statusRow: { flexDirection: "row", gap: 8, marginTop: 10 } as ViewStyle,
});

export default EditTaskPage;
