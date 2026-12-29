import React, { useState } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  Platform,
  KeyboardAvoidingView,
  ActivityIndicator,
} from "react-native";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  ChevronLeft,
  Users2,
  Home,
  Briefcase,
  GraduationCap,
  Building2,
  Church,
  ArrowRight,
  BoxIcon,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useDispatch } from "react-redux";
import { AppDispatch } from "@/src/redux/store";
import { createFamily, getFamilies } from "@/src/redux/slices/familySlice";

import { makeThemedStyles } from "@/src/theme/themed";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { appAlert } from "@/src/ui/Dialog";
const { width } = Dimensions.get("window");

const categoryThemes: Record<
  string,
  { color: string; bg: string; border: string }
> = {
  "Nuclear Family": { color: "#3B82F6", bg: "#EFF6FF", border: "#BFDBFE" },
  "Extended Family": { color: "#10B981", bg: "#F0FDF4", border: "#A7F3D0" },
  "Workplace Team": { color: "#8B5CF6", bg: "#F5F3FF", border: "#DDD6FE" },
  "Alumni Group": { color: "#F59E0B", bg: "#FEF3C7", border: "#FDE68A" },
  Community: { color: "#06B6D4", bg: "#ECFEFF", border: "#A5F3FC" },
  "Religious Group": { color: "#F43F5E", bg: "#FFF1F2", border: "#FECDD3" },
  Others: { color: "#6366F1", bg: "#EEF2FF", border: "#C7D2FE" },
};

const CreateFamilyPage = () => {
  const styles = useStyles();
  const tc = useTheme().colors;

  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const [familyName, setFamilyName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedType, setSelectedType] = useState("Nuclear Family");
  const [loading, setLoading] = useState(false);

  const familyTypes = [
    { id: "1", title: "Nuclear Family", icon: <Users2 size={20} /> },
    { id: "2", title: "Extended Family", icon: <Home size={20} /> },
    { id: "3", title: "Workplace Team", icon: <Briefcase size={20} /> },
    { id: "4", title: "Alumni Group", icon: <GraduationCap size={20} /> },
    { id: "5", title: "Community", icon: <Building2 size={20} /> },
    { id: "6", title: "Religious Group", icon: <Church size={20} /> },
    { id: "7", title: "Others", icon: <BoxIcon size={20} /> },
  ];

  const handleCreateFamily = async () => {
    if (!familyName.trim()) {
      appAlert("Missing Info", "Please give your circle a name.");
      return;
    }
    setLoading(true);
    try {
      const resultAction = await dispatch(
        createFamily({
          familyName: familyName.trim(),
          familyType: selectedType,
          description: description.trim() || undefined,
        })
      );
      if (createFamily.fulfilled.match(resultAction)) {
        await dispatch(getFamilies());
        router.back();
      } else {
        appAlert(
          "Error",
          (resultAction.payload as string) || "Failed to create."
        );
      }
    } catch (err) {
      appAlert("Error", "Check your connection.");
    } finally {
      setLoading(false);
    }
  };

  const currentTheme = categoryThemes[selectedType] || {
    color: tc.accent,
    bg: tc.accentSoft,
    border: tc.accent,
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        className="flex-1"
      >
        {/* Header */}
        <View className="flex-row items-center justify-between px-4 h-15 bg-background border-b border-b-border">
          <TouchableOpacity
            onPress={() => router.back()}
            className="w-10 h-10 items-center justify-center"
          >
            <ChevronLeft size={24} color={tc.text} />
          </TouchableOpacity>
          <AppText type="bold" className="text-[13px] tracking-[1.5px] text-text">
            CREATE CIRCLE
          </AppText>
          <View className="w-10" />
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerClassName="px-6 pt-5 pb-10"
        >
          <View className="mb-7.5">
            <AppText type="bold" className="text-[34px] text-text leading-[40px] mb-3">
              Start Your{"\n"}
              <AppText
                type="bold"
                className="text-[34px] leading-[40px]"
                style={{ color: currentTheme.color }}
              >
                Family Circle.
              </AppText>
            </AppText>
            <AppText className="text-[15px] text-text-muted leading-[22px]">
              Organize your family, team, or community in a colorful private
              space.
            </AppText>
          </View>

          {/* Type Selection (Pills) */}
          <AppText className="text-[11px] text-text-muted tracking-[1px] mb-[15px] font-extrabold">CHOOSE CATEGORY</AppText>
          <View className="flex-row flex-wrap gap-3 mb-[35px]">
            {familyTypes.map((type) => {
              const isSelected = selectedType === type.title;
              const theme = categoryThemes[type.title] || {
                color: tc.accent,
                bg: tc.accentSoft,
                border: tc.accent,
              };
              return (
                <TouchableOpacity
                  key={type.id}
                  activeOpacity={0.7}
                  className="flex-row items-center px-4 py-3 rounded-[16px] border-[1.5px]"
                  style={{
                      backgroundColor: isSelected ? theme.bg : tc.background,
                      borderColor: isSelected ? theme.color : "#E5E7EB",
                    }}
                  onPress={() => setSelectedType(type.title)}
                >
                  {React.cloneElement(type.icon as React.ReactElement, {
                    color: isSelected ? theme.color : tc.textMuted,
                  })}
                  <AppText
                    className={`ml-2 text-[13px] ${isSelected ? "font-extrabold" : "font-semibold"}`}
                    style={{ color: isSelected ? theme.color : tc.textMuted }}
                  >
                    {type.title}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Input Fields */}
          <View className="gap-7">
            <View
              className="border-b-2 pb-1"
              style={{ borderBottomColor: currentTheme.color }}
            >
              <AppText
                className="text-[10px] font-extrabold mb-1 tracking-[0.5px]"
                style={{ color: currentTheme.color }}
              >
                FAMILY OR GROUP NAME
              </AppText>
              <TextInput
                className="text-text text-[18px] font-semibold py-2.5"
                placeholder="The Smith Family"
                placeholderTextColor={tc.placeholder}
                value={familyName}
                onChangeText={setFamilyName}
              />
            </View>
            <View
              className="border-b-2 pb-1"
              style={{ borderBottomColor: currentTheme.color }}
            >
              <AppText
                className="text-[10px] font-extrabold mb-1 tracking-[0.5px]"
                style={{ color: currentTheme.color }}
              >
                DESCRIPTION (OPTIONAL)
              </AppText>
              <TextInput
                className="text-text text-[15px] font-semibold py-2.5 min-h-20"
                style={styles.textArea}
                placeholder="Share the purpose of this circle..."
                placeholderTextColor={tc.placeholder}
                multiline
                numberOfLines={3}
                value={description}
                onChangeText={setDescription}
              />
            </View>
          </View>

          {/* Large Action Button */}
          <TouchableOpacity
            className="mt-[45px] h-16 rounded-[18px] items-center justify-center"
            style={{ backgroundColor: familyName ? currentTheme.color : "#E5E7EB" }}
            onPress={handleCreateFamily}
            disabled={!familyName || loading}
          >
            {loading ? (
              <ActivityIndicator color={familyName ? "#FFFFFF" : tc.placeholder} />
            ) : (
              <View className="flex-row items-center gap-2.5">
                <AppText
                  type="bold"
                  className="text-[16px] tracking-[0.5px]"
                  style={{ color: familyName ? "#FFFFFF" : tc.placeholder }}
                >
                  CREATE CIRCLE
                </AppText>
                <ArrowRight
                  size={20}
                  color={familyName ? "#FFFFFF" : tc.placeholder}
                />
              </View>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const useStyles = makeThemedStyles((c) => {
  return {
  textArea: { textAlignVertical: "top" },
};
});

export default CreateFamilyPage;
