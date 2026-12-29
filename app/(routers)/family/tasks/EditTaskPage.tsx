import React, { useState } from "react";
import {
  View,
  TouchableOpacity,
  Platform,
  ScrollView,
  ActivityIndicator,
  ViewStyle,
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
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row justify-between items-center p-4 border-b border-divider">
        <TouchableOpacity onPress={() => router.back()}>
          <ArrowLeft color={colors.text} />
        </TouchableOpacity>
        <AppText type="bold" className="text-[18px] text-text">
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
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="p-5">
        <AppText className="text-[12px] mb-2 mt-5 font-bold text-text-muted">Title</AppText>
        <TextInput
          className="border-b py-2.5 text-[16px] border-divider text-text"
          value={title}
          onChangeText={setTitle}
        />

        <AppText className="text-[12px] mb-2 mt-5 font-bold text-text-muted">Details</AppText>
        <TextInput
          className="border-b py-2.5 text-[16px] h-20 border-divider text-text"
          style={{ textAlignVertical: "top" }}
          value={details}
          onChangeText={setDetails}
          multiline
        />

        <AppText className="text-[12px] mb-2 mt-5 font-bold text-text-muted">Deadline</AppText>
        <TouchableOpacity
          className="flex-row items-center p-3 rounded-[8px] mt-[5px] border bg-input-background border-border"
          onPress={() => {
            setPickerMode("date");
            setShowPicker(true);
          }}
        >
          <Calendar size={18} color={colors.text} />
          <AppText className="ml-2.5 text-text">{date.toLocaleString()}</AppText>
        </TouchableOpacity>

        <AppText className="text-[12px] mb-2 mt-5 font-bold text-text-muted">Status</AppText>
        <View className="flex-row gap-2 mt-2.5">
          {["pending", "in-progress", "completed"].map((s) => (
            <TouchableOpacity
              key={s}
              onPress={() => setStatus(s)}
              style={getChipStyle(s)}
            >
              <AppText
                className={`text-[11px] font-bold ${status === s ? "text-background" : "text-text"}`}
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

export default EditTaskPage;
