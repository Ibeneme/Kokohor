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
import DateTimePicker from "@react-native-community/datetimepicker";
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
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { borderColor: colors.divider }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <ArrowLeft color={colors.text} />
        </TouchableOpacity>
        <AppText type="bold" style={{ fontSize: 18, color: colors.text }}>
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
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 10 : 0}
      >
        <ScrollView
          contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <AppText style={[styles.label, { color: colors.textMuted }]}>TASK TITLE</AppText>
          <TextInput
            style={[styles.input, { borderColor: colors.divider, color: colors.text }]}
            placeholder="What needs to be done?"
            placeholderTextColor={colors.placeholder}
            value={title}
            onChangeText={setTitle}
          />

          <AppText style={[styles.label, { color: colors.textMuted }]}>ASSIGNED TO</AppText>
          <TouchableOpacity
            style={[styles.selectorBtn, { backgroundColor: colors.inputBackground, borderColor: colors.border }]}
            onPress={() => setIsMemberModalVisible(true)}
          >
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <User size={18} color={colors.primary} />
              <AppText
                style={{
                  marginLeft: 10,
                  color: assignedTo ? colors.text : colors.placeholder,
                }}
              >
                {assignedTo ? assignedTo.name : "Select someone..."}
              </AppText>
            </View>
            <ChevronDown size={18} color={colors.textMuted} />
          </TouchableOpacity>

          <AppText style={[styles.label, { color: colors.textMuted }]}>DEADLINE</AppText>
          <View style={styles.dateTimeRow}>
            <TouchableOpacity
              style={[
                styles.selectorBtn,
                { flex: 1, marginRight: 10, backgroundColor: colors.inputBackground, borderColor: colors.border },
              ]}
              onPress={() => showMode("date")}
            >
              <Calendar size={18} color={colors.primary} />
              <AppText style={{ marginLeft: 10, color: colors.text }}>
                {date.toLocaleDateString()}
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.selectorBtn,
                { flex: 1, backgroundColor: colors.inputBackground, borderColor: colors.border },
              ]}
              onPress={() => showMode("time")}
            >
              <Clock size={18} color={colors.primary} />
              <AppText style={{ marginLeft: 10, color: colors.text }}>
                {date.toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </AppText>
            </TouchableOpacity>
          </View>

          {showPicker && (
            <View
              style={Platform.OS === "ios" ? [styles.iosPickerContainer, { backgroundColor: colors.inputBackground }] : null}
            >
              <DateTimePicker
                value={date}
                mode={mode}
                is24Hour={true}
                display={Platform.OS === "ios" ? "spinner" : "default"}
                onChange={onChange}
                textColor={colors.text}
              />
              {Platform.OS === "ios" && (
                <TouchableOpacity
                  style={styles.doneBtn}
                  onPress={() => setShowPicker(false)}
                >
                  <AppText type="bold" style={{ color: colors.primary }}>
                    Done
                  </AppText>
                </TouchableOpacity>
              )}
            </View>
          )}

          <AppText style={[styles.label, { color: colors.textMuted }]}>REPORT / DETAILS</AppText>
          <TextInput
            style={[styles.input, styles.textarea, { backgroundColor: colors.inputBackground, color: colors.text }]}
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
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View style={[styles.modalContent, { backgroundColor: colors.modalBackground }]}>
            <AppText type="bold" style={[styles.modalTitle, { color: colors.text }]}>
              Assign to Member
            </AppText>
            <FlatList
              data={familyMembers}
              keyExtractor={(item) => item._id}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[styles.memberItem, { borderBottomColor: colors.divider }]}
                  onPress={() => {
                    setAssignedTo({
                      id: item._id,
                      name: `${item.firstName} ${item.lastName}`,
                    });
                    setIsMemberModalVisible(false);
                  }}
                >
                  <View style={[styles.avatarCircle, { backgroundColor: colors.primary }]}>
                    <AppText style={{ color: colors.primaryText }}>
                      {item.firstName[0]}
                    </AppText>
                  </View>
                  <AppText style={{ marginLeft: 12, fontSize: 16, color: colors.text }}>
                    {item.firstName} {item.lastName}
                  </AppText>
                </TouchableOpacity>
              )}
            />
            <TouchableOpacity
              style={styles.closeBtn}
              onPress={() => setIsMemberModalVisible(false)}
            >
              <AppText type="bold" style={{ color: colors.text }}>Cancel</AppText>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    borderBottomWidth: 1,
  },
  label: {
    fontSize: 11,
    letterSpacing: 1,
    marginBottom: 8,
    marginTop: 24,
    fontWeight: "800",
  },
  input: {
    borderBottomWidth: 1.5,
    paddingVertical: 12,
    fontSize: 16,
  },
  textarea: {
    height: 120,
    textAlignVertical: "top",
    borderBottomWidth: 0,
    padding: 12,
    borderRadius: 12,
    marginTop: 10,
  },
  selectorBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 14,
    borderRadius: 12,
    marginTop: 5,
    borderWidth: 1,
  },
  dateTimeRow: { flexDirection: "row", justifyContent: "space-between" },
  iosPickerContainer: {
    borderRadius: 12,
    marginTop: 10,
    paddingBottom: 10,
  },
  doneBtn: { alignItems: "center", padding: 10 },
  modalOverlay: {
    flex: 1,
    justifyContent: "center",
    padding: 20,
  },
  modalContent: {
    borderRadius: 20,
    padding: 20,
    maxHeight: "60%",
  },
  modalTitle: { fontSize: 18, marginBottom: 20, textAlign: "center" },
  memberItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  avatarCircle: {
    width: 35,
    height: 35,
    borderRadius: 17.5,
    justifyContent: "center",
    alignItems: "center",
  },
  closeBtn: { marginTop: 15, padding: 15, alignItems: "center" },
});

export default CreateTaskPage;
