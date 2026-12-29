import React, { useState, useEffect } from "react";
import {
  View,
  TouchableOpacity,
  StyleSheet,
  Platform,
  ScrollView,
  FlatList,
  ActivityIndicator,
  KeyboardAvoidingView,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import {
  ArrowLeft,
  Calendar,
  Check,
  User,
  ChevronDown,
  Clock,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { ThemedDateTimePicker } from "@/src/ui/ThemedDateTimePicker";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import { createContent } from "@/src/redux/slices/feedSlice";
import { getFamilyById } from "@/src/redux/slices/familySlice";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { appAlert } from "@/src/ui/Dialog";

const CreateTaskPage = () => {
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { colors } = useTheme();
  const { loading } = useSelector((state: RootState) => state.feed);
  const { familyId } = useLocalSearchParams<{ familyId: string }>();

  // Form States
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [date, setDate] = useState(new Date());

  // Selection States
  const [familyMembers, setFamilyMembers] = useState<any[]>([]);
  const [assignedTo, setAssignedTo] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [isMemberModalVisible, setIsMemberModalVisible] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [mode, setMode] = useState<"date" | "time">("date");

  useEffect(() => {
    const fetchFamily = async () => {
      if (familyId) {
        try {
          const response: any = await dispatch(
            getFamilyById(familyId)
          ).unwrap();
          if (response?.family?.members) {
            setFamilyMembers(response.family.members);
          }
        } catch (err) {
          console.error("Failed to fetch members:", err);
        }
      }
    };
    fetchFamily();
  }, [familyId]);

  const handleSave = async () => {
    if (!title.trim())
      return appAlert("Required", "Please enter a task title.");
    try {
      await dispatch(
        createContent({
          type: "task",
          family: familyId!,
          visibility: "family",
          title: title.trim(),
          body: details.trim(),
          meta: {
            assignedTo: assignedTo?.id,
            deadline: date.toISOString(),
            status: "pending",
          },
        })
      ).unwrap();
      router.back();
    } catch (error: any) {
      appAlert("Error", error || "Failed to create task.");
    }
  };

  const onChange = (event: any, selectedDate?: Date) => {
    const currentDate = selectedDate || date;
    setShowPicker(Platform.OS === "ios");
    setDate(currentDate);
  };

  const showMode = (currentMode: "date" | "time") => {
    setMode(currentMode);
    setShowPicker(true);
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row justify-between items-center p-4 border-b border-divider">
        <TouchableOpacity onPress={() => router.back()}>
          <ArrowLeft color={colors.text} />
        </TouchableOpacity>
        <AppText type="bold" className="text-[18px] text-text">
          New Task
        </AppText>
        <TouchableOpacity onPress={handleSave} disabled={loading}>
          {loading ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Check color={colors.primary} size={28} />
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
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <AppText className="text-[11px] tracking-[1px] mb-2 mt-6 font-extrabold text-text-muted">TASK TITLE</AppText>
          <TextInput
            className="border-b-[1.5px] py-3 text-[16px] border-divider text-text"
            placeholder="What needs to be done?"
            placeholderTextColor={colors.placeholder}
            value={title}
            onChangeText={setTitle}
          />

          <AppText className="text-[11px] tracking-[1px] mb-2 mt-6 font-extrabold text-text-muted">ASSIGNED TO</AppText>
          <TouchableOpacity
            className="flex-row items-center justify-between p-3.5 rounded-[12px] mt-[5px] border bg-input-background border-border"
            onPress={() => setIsMemberModalVisible(true)}
          >
            <View className="flex-row items-center">
              <User size={18} color={colors.primary} />
              <AppText
                className={`ml-2.5 ${assignedTo ? "text-text" : "text-placeholder"}`}
              >
                {assignedTo ? assignedTo.name : "Select someone..."}
              </AppText>
            </View>
            <ChevronDown size={18} color={colors.textMuted} />
          </TouchableOpacity>

          <AppText className="text-[11px] tracking-[1px] mb-2 mt-6 font-extrabold text-text-muted">DEADLINE</AppText>
          <View className="flex-row justify-between">
            <TouchableOpacity
              className="flex-row items-center justify-between p-3.5 rounded-[12px] mt-[5px] border flex-1 mr-2.5 bg-input-background border-border"
              onPress={() => showMode("date")}
            >
              <Calendar size={18} color={colors.primary} />
              <AppText className="ml-2.5 text-text">
                {date.toLocaleDateString()}
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              className="flex-row items-center justify-between p-3.5 rounded-[12px] mt-[5px] border flex-1 bg-input-background border-border"
              onPress={() => showMode("time")}
            >
              <Clock size={18} color={colors.primary} />
              <AppText className="ml-2.5 text-text">
                {date.toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </AppText>
            </TouchableOpacity>
          </View>

          {showPicker && (
            <View
              className={`${Platform.OS === "ios" ? "rounded-[12px] mt-2.5 pb-2.5 bg-input-background" : ""}`}
            >
              <ThemedDateTimePicker
                value={date}
                mode={mode}
                is24Hour={true}
                display={Platform.OS === "ios" ? "spinner" : "default"}
                onChange={onChange}
              />
              {Platform.OS === "ios" && (
                <TouchableOpacity
                  className="items-center p-2.5"
                  onPress={() => setShowPicker(false)}
                >
                  <AppText type="bold" className="text-primary">
                    Done
                  </AppText>
                </TouchableOpacity>
              )}
            </View>
          )}

          <AppText className="text-[11px] tracking-[1px] mb-2 mt-6 font-extrabold text-text-muted">REPORT / DETAILS</AppText>
          <TextInput
            className="border-b-0 py-3 text-[16px] h-30 p-3 rounded-[12px] mt-2.5 bg-input-background text-text"
            style={styles.textarea}
            placeholder="Add a long report here..."
            placeholderTextColor={colors.placeholder}
            value={details}
            onChangeText={setDetails}
            multiline
          />
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Member Selector Modal */}
      <Modal visible={isMemberModalVisible} transparent animationType="fade">
        <View className="flex-1 justify-center p-5 bg-overlay">
          <View className="rounded-[20px] p-5 max-h-[60%] bg-modal-background">
            <AppText type="bold" className="text-[18px] mb-5 text-center text-text">
              Assign to Member
            </AppText>
            <FlatList
              data={familyMembers}
              keyExtractor={(item) => item._id}
              renderItem={({ item }) => (
                <TouchableOpacity
                  className="flex-row items-center py-3 border-b border-b-divider"
                  onPress={() => {
                    setAssignedTo({
                      id: item._id,
                      name: `${item.firstName} ${item.lastName}`,
                    });
                    setIsMemberModalVisible(false);
                  }}
                >
                  <View className="w-[35px] h-[35px] rounded-[17.5px] justify-center items-center bg-primary">
                    <AppText className="text-primary-text">
                      {item.firstName[0]}
                    </AppText>
                  </View>
                  <AppText className="ml-3 text-[16px] text-text">
                    {item.firstName} {item.lastName}
                  </AppText>
                </TouchableOpacity>
              )}
            />
            <TouchableOpacity
              className="mt-[15px] p-[15px] items-center"
              onPress={() => setIsMemberModalVisible(false)}
            >
              <AppText type="bold" className="text-text">Cancel</AppText>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  textarea: { textAlignVertical: "top" },
});

export default CreateTaskPage;
