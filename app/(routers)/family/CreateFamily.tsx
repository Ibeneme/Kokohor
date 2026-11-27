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
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.backBtn}
          >
            <ChevronLeft size={24} color={tc.text} />
          </TouchableOpacity>
          <AppText type="bold" style={styles.headerTitle}>
            CREATE CIRCLE
          </AppText>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          <View style={styles.heroSection}>
            <AppText type="bold" style={styles.heroTitle}>
              Start Your{"\n"}
              <AppText
                type="bold"
                style={[styles.heroTitleAccent, { color: currentTheme.color }]}
              >
                Family Circle.
              </AppText>
            </AppText>
            <AppText style={styles.heroSub}>
              Organize your family, team, or community in a colorful private
              space.
            </AppText>
          </View>

          {/* Type Selection (Pills) */}
          <AppText style={styles.sectionLabel}>CHOOSE CATEGORY</AppText>
          <View style={styles.typeGrid}>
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
                  style={[
                    styles.typePill,
                    {
                      backgroundColor: isSelected ? theme.bg : tc.background,
                      borderColor: isSelected ? theme.color : "#E5E7EB",
                    },
                    isSelected && {
                      shadowColor: theme.color,
                      shadowOffset: { width: 0, height: 4 },
                      shadowOpacity: 0.25,
                      shadowRadius: 6,
                      elevation: 4,
                    },
                  ]}
                  onPress={() => setSelectedType(type.title)}
                >
                  {React.cloneElement(type.icon as React.ReactElement, {
                    color: isSelected ? theme.color : tc.textMuted,
                  })}
                  <AppText
                    style={[
                      styles.typeText,
                      { color: isSelected ? theme.color : tc.textMuted },
                      isSelected && { fontWeight: "800" },
                    ]}
                  >
                    {type.title}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Input Fields */}
          <View style={styles.formSection}>
            <View
              style={[
                styles.inputContainer,
                { borderBottomColor: currentTheme.color },
              ]}
            >
              <AppText
                style={[styles.inputLabel, { color: currentTheme.color }]}
              >
                FAMILY OR GROUP NAME
              </AppText>
              <TextInput
                style={styles.textInput}
                placeholder="The Smith Family"
                placeholderTextColor={tc.placeholder}
                value={familyName}
                onChangeText={setFamilyName}
              />
            </View>
            <View
              style={[
                styles.inputContainer,
                { borderBottomColor: currentTheme.color },
              ]}
            >
              <AppText
                style={[styles.inputLabel, { color: currentTheme.color }]}
              >
                DESCRIPTION (OPTIONAL)
              </AppText>
              <TextInput
                style={[styles.textInput, styles.textArea]}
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
            style={[
              styles.createBtn,
              { backgroundColor: familyName ? currentTheme.color : "#E5E7EB" },
              familyName && {
                shadowColor: currentTheme.color,
                shadowOffset: { width: 0, height: 6 },
                shadowOpacity: 0.4,
                shadowRadius: 10,
                elevation: 6,
              },
            ]}
            onPress={handleCreateFamily}
            disabled={!familyName || loading}
          >
            {loading ? (
              <ActivityIndicator color={familyName ? "#FFFFFF" : tc.placeholder} />
            ) : (
              <View style={styles.btnContent}>
                <AppText
                  type="bold"
                  style={[
                    styles.createBtnText,
                    { color: familyName ? "#FFFFFF" : tc.placeholder },
                  ]}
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
  container: {
    flex: 1,
    backgroundColor: c.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    height: 60,
    backgroundColor: c.background,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  backBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 13,
    letterSpacing: 1.5,
    color: c.text,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 40,
  },
  heroSection: {
    marginBottom: 30,
  },
  heroTitle: {
    fontSize: 34,
    color: c.text,
    lineHeight: 40,
    marginBottom: 12,
  },
  heroTitleAccent: {
    fontSize: 34,
    lineHeight: 40,
  },
  heroSub: {
    fontSize: 15,
    color: c.textMuted,
    lineHeight: 22,
  },
  sectionLabel: {
    fontSize: 11,
    color: c.textMuted,
    letterSpacing: 1,
    marginBottom: 15,
    fontWeight: "800",
  },
  typeGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 35,
  },
  typePill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  typeText: {
    marginLeft: 8,
    fontWeight: "600",
    fontSize: 13,
  },
  formSection: {
    gap: 28,
  },
  inputContainer: {
    borderBottomWidth: 2,
    paddingBottom: 4,
  },
  inputLabel: {
    fontSize: 10,
    fontWeight: "800",
    marginBottom: 4,
    letterSpacing: 0.5,
  },
  textInput: {
    color: c.text,
    fontSize: 18,
    fontWeight: "600",
    paddingVertical: 10,
  },
  textArea: {
    fontSize: 15,
    minHeight: 80,
    textAlignVertical: "top",
  },
  createBtn: {
    marginTop: 45,
    height: 64,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  btnContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  createBtnText: {
    fontSize: 16,
    letterSpacing: 0.5,
  },
};
});

export default CreateFamilyPage;
