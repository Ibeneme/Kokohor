import React, { useEffect, useState, useMemo } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Platform,
  ActivityIndicator,
  Image as RNImage,
  Linking,
  KeyboardAvoidingView,
  StatusBar,
} from "react-native";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useDispatch, useSelector } from "react-redux";
import {
  ArrowLeft,
  Check,
  Camera,
  X,
  ExternalLink,
  User,
  BookOpen,
} from "lucide-react-native";
import * as ImagePicker from "expo-image-picker";
import DropDownPicker from "react-native-dropdown-picker";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { ThemeColors } from "@/src/theme/tokens";
import { AppDispatch, RootState } from "@/src/redux/store";
import {
  createFamilyContent,
  updateFamilyContent,
} from "@/src/redux/slices/familyContentSlice";
import { appAlert } from "@/src/ui/Dialog";
import { contentTypeNoun } from "@/src/utils/familyModules";

const createStyles = (c: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.background },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      padding: 16,
      backgroundColor: c.surface,
      borderBottomWidth: 1,
      borderColor: c.border,
    },
    headerTitle: { fontSize: 18, color: c.text, flex: 1, textAlign: "center", marginHorizontal: 12 },
    label: {
      fontSize: 11,
      color: c.textMuted,
      marginBottom: 8,
      letterSpacing: 1,
    },
    input: {
      backgroundColor: c.inputBackground,
      borderWidth: 1.5,
      borderColor: c.border,
      borderRadius: 12,
      padding: 14,
      fontSize: 16,
      color: c.text,
    },
    inputError: { borderColor: c.danger },
    errorText: { color: c.danger, fontSize: 12, marginTop: 6 },
    textarea: { minHeight: 120, textAlignVertical: "top" },
    typeHeader: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: 15,
    },
    viewTitle: { fontSize: 22, color: c.text, marginLeft: 10, flex: 1 },
    viewDesc: {
      fontSize: 16,
      color: c.textSecondary,
      lineHeight: 24,
      marginBottom: 25,
    },
    metaContainer: {
      backgroundColor: c.card,
      padding: 16,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.border,
    },
    metaHeader: {
      fontSize: 12,
      color: c.primary,
      marginBottom: 12,
      letterSpacing: 1,
    },
    metaRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    metaLabel: {
      fontSize: 11,
      color: c.textMuted,
      flex: 1,
    },
    metaValue: {
      fontSize: 14,
      color: c.text,
      flex: 1.5,
      textAlign: "right",
    },
    linkBox: {
      flexDirection: "row",
      alignItems: "center",
      flex: 1.5,
      justifyContent: "flex-end",
    },
    linkText: {
      color: c.primary,
      textDecorationLine: "underline",
      marginRight: 5,
      fontSize: 14,
      flexShrink: 1,
    },
    imageRow: { flexDirection: "row", marginTop: 12 },
    addPhotoBtn: {
      width: 80,
      height: 80,
      borderRadius: 12,
      borderWidth: 2,
      borderStyle: "dashed",
      borderColor: c.border,
      backgroundColor: c.surface,
      justifyContent: "center",
      alignItems: "center",
      marginRight: 12,
    },
    preview: { width: 80, height: 80, borderRadius: 12, backgroundColor: c.surfaceAlt },
    previewWrapper: { marginRight: 12, paddingTop: 5 },
    removeBtn: {
      position: "absolute",
      top: 0,
      right: -5,
      backgroundColor: c.danger,
      borderRadius: 10,
      padding: 3,
    },
    emptyGallery: { color: c.textMuted, fontSize: 13, marginTop: 8 },
    dropdown: {
      backgroundColor: c.inputBackground,
      borderColor: c.border,
      borderRadius: 12,
      borderWidth: 1.5,
    },
    dropdownMenu: {
      backgroundColor: c.modalBackground,
      borderColor: c.border,
      borderRadius: 12,
    },
    dropdownText: {
      color: c.text,
      fontSize: 15,
    },
  });

type FieldType = "text" | "textarea" | "dropdown" | "number" | "url";

type FormField = {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: { label: string; value: string }[];
  placeholder?: string;
};

const VISIBILITY_OPTIONS = [
  { label: "Family Members", value: "family" },
  { label: "Private (only me)", value: "private" },
];

const STATUS_OPTIONS = ["Pending", "In Progress", "Completed", "Cancelled"].map((v) => ({
  label: v,
  value: v,
}));

const GENDER_OPTIONS = ["Male", "Female", "Other"].map((v) => ({ label: v, value: v }));

// Extra fields per content type — keys match the server's
// FamilyContent.metadata schema (models/kokohor/FamilyContent.js), so
// nothing typed here is silently dropped on save.
const EXTRA_FIELDS: Record<string, FormField[]> = {
  Hero: [
    { key: "role", label: "Known for / Role", type: "text", placeholder: "e.g. Founder, Teacher, Warrior" },
    { key: "yearOfBirth", label: "Year of Birth (optional)", type: "number", placeholder: "e.g. 1935" },
    { key: "yearOfDeath", label: "Year of Passing (optional)", type: "number", placeholder: "e.g. 2010" },
    { key: "placeOfBirth", label: "Place of Birth", type: "text" },
    { key: "significance", label: "Why they are a hero", type: "textarea" },
  ],
  Patriarch: [
    { key: "yearOfBirth", label: "Year of Birth", type: "number", placeholder: "e.g. 1935" },
    { key: "yearOfDeath", label: "Year of Passing (optional)", type: "number", placeholder: "e.g. 2010" },
    { key: "placeOfBirth", label: "Place of Birth", type: "text" },
    { key: "occupation", label: "Occupation", type: "text" },
  ],
  King: [
    { key: "role", label: "Title / Role", type: "text" },
    { key: "startYear", label: "Reign Start Year", type: "number" },
    { key: "endYear", label: "Reign End Year (optional)", type: "number" },
    { key: "significance", label: "Significance", type: "textarea" },
  ],
  "Family Tree": [
    { key: "relationshipType", label: "Relationship", type: "text", placeholder: "e.g. Grandfather" },
    { key: "gender", label: "Gender", type: "dropdown", options: GENDER_OPTIONS },
    { key: "yearOfBirth", label: "Year of Birth", type: "number" },
    { key: "yearOfDeath", label: "Year of Passing (optional)", type: "number" },
    { key: "parentName", label: "Parent's Name", type: "text" },
    { key: "spouseName", label: "Spouse's Name", type: "text" },
  ],
  "Language Lesson": [
    { key: "lessonCategory", label: "Lesson Category", type: "text", placeholder: "e.g. Greetings" },
    { key: "videoUrl", label: "Lesson Video Link (URL)", type: "url", placeholder: "https://..." },
  ],
  "Village Tradition": [
    { key: "traditionType", label: "Tradition Type", type: "text", placeholder: "e.g. Festival, Rite" },
    { key: "place", label: "Where it is observed", type: "text" },
    { key: "significance", label: "Significance", type: "textarea" },
  ],
  "My Village": [{ key: "place", label: "Location", type: "text" }],
  "Village Story": [{ key: "place", label: "Location", type: "text" }],
  History: [
    { key: "place", label: "Place", type: "text" },
    { key: "significance", label: "Significance", type: "textarea" },
  ],
  "Family History": [
    { key: "place", label: "Place", type: "text" },
    { key: "significance", label: "Significance", type: "textarea" },
  ],
  Resolution: [{ key: "resolutionStatus", label: "Status", type: "dropdown", options: STATUS_OPTIONS }],
  "Suggestion Box": [{ key: "resolutionStatus", label: "Status", type: "dropdown", options: STATUS_OPTIONS }],
};

const getFormFieldsForType = (contentType: string): FormField[] => {
  const isPatriarch = contentType === "Patriarch";
  const isPerson = ["Hero", "King", "Family Tree"].includes(contentType);
  return [
    {
      key: "title",
      label: isPatriarch ? "Patriarch Name *" : isPerson ? "Full Name *" : "Title *",
      type: "text",
      required: true,
    },
    {
      key: "description",
      label: isPatriarch || isPerson ? "Biography *" : "Description *",
      type: "textarea",
      required: true,
    },
    ...(EXTRA_FIELDS[contentType] || []),
    { key: "visibility", label: "Visibility", type: "dropdown", options: VISIBILITY_OPTIONS },
  ];
};

const NUMBER_KEYS_RE = /^(year|startYear|endYear|birthOrder)/;
const isHttpUrl = (v: string) => /^https?:\/\/\S+$/i.test(v.trim());

const ContentFormPage = () => {
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { colors, isDark } = useTheme();
  const {
    familyId,
    contentType = "History",
    mode = "add",
    itemId,
  } = useLocalSearchParams<{ familyId: string; contentType: string; mode?: string; itemId?: string }>();
  const { contents } = useSelector((state: RootState) => state.familyContent);

  const styles = useMemo(() => createStyles(colors), [colors]);

  const [formValues, setFormValues] = useState<Record<string, any>>({ visibility: "family" });
  const [selectedImages, setSelectedImages] = useState<{ uri: string; isRemote?: boolean; mimeType?: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const fields = useMemo(() => getFormFieldsForType(contentType), [contentType]);
  const isView = mode === "view";
  const isEdit = mode === "edit";

  useEffect(() => {
    if ((isEdit || isView) && itemId) {
      const item: any = contents.find((c: any) => c._id === itemId);
      if (item) {
        const meta = { ...(item.metadata || {}) };
        setFormValues({
          ...meta,
          visibility: meta.visibility || "family",
          title: item.title || "",
          description: item.description || "",
          videoUrl: item.videoUrl || "",
        });
        setSelectedImages((item.images || []).map((img: any) => ({ uri: img.url, isRemote: true })));
      }
    }
  }, [isEdit, isView, itemId, contents]);

  const setValue = (key: string, value: any) => {
    setFormValues((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: "" }));
  };

  const handleOpenLink = async (url: string) => {
    if (!url) return;
    const formattedUrl = url.startsWith("http") ? url : `https://${url}`;
    try {
      const supported = await Linking.canOpenURL(formattedUrl);
      if (supported) await Linking.openURL(formattedUrl);
      else appAlert("Error", "Could not open this link.");
    } catch {
      appAlert("Error", "Could not open this link.");
    }
  };

  const pickImages = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      selectionLimit: 5,
      quality: 0.8,
    });
    if (!res.canceled) {
      setSelectedImages((prev) =>
        [...prev, ...res.assets.map((a) => ({ uri: a.uri, mimeType: a.mimeType || undefined }))].slice(0, 10)
      );
    }
  };

  // Only the fields defined for this content type are shown in view mode
  // (previously every metadata default like "taskStatus: Pending" leaked in).
  const renderMetadataDisplay = () => {
    const entries = fields
      .filter((f) => !["title", "description", "visibility"].includes(f.key))
      .map((f) => [f, formValues[f.key]] as const)
      .filter(([, val]) => val !== null && val !== undefined && String(val).trim() !== "");

    if (entries.length === 0) return null;

    return (
      <View style={styles.metaContainer}>
        <AppText type="bold" style={styles.metaHeader}>
          RECORDED INFORMATION
        </AppText>
        {entries.map(([field, val]) => {
          const text = String(val);
          const isUrl = field.type === "url" || isHttpUrl(text);
          return (
            <View key={field.key} style={styles.metaRow}>
              <AppText type="bold" style={styles.metaLabel}>
                {field.label.replace(/\s*\(optional\)|\s*\*/gi, "").toUpperCase()}
              </AppText>
              {isUrl ? (
                <TouchableOpacity onPress={() => handleOpenLink(text)} style={styles.linkBox}>
                  <AppText style={styles.linkText} numberOfLines={1}>
                    {text}
                  </AppText>
                  <ExternalLink size={14} color={colors.primary} />
                </TouchableOpacity>
              ) : (
                <AppText style={styles.metaValue}>{text}</AppText>
              )}
            </View>
          );
        })}
      </View>
    );
  };

  const validate = () => {
    const next: Record<string, string> = {};
    for (const f of fields) {
      const raw = formValues[f.key];
      const val = raw === undefined || raw === null ? "" : String(raw).trim();
      if (f.required && !val) next[f.key] = "This field is required";
      if (val && f.type === "number" && !/^\d{1,4}$/.test(val)) next[f.key] = "Enter a valid year (numbers only)";
      if (val && f.type === "url" && !isHttpUrl(val.startsWith("http") ? val : `https://${val}`)) {
        next[f.key] = "Enter a valid link";
      }
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = async () => {
    if (!familyId) return appAlert("Error", "Missing family. Please go back and try again.");
    if (!validate()) return;

    // Only real metadata keys go into `metadata` (title/description/videoUrl
    // are top-level fields on the server).
    const metadata: Record<string, any> = {};
    for (const f of fields) {
      if (["title", "description", "videoUrl"].includes(f.key)) continue;
      const v = formValues[f.key];
      if (v === undefined || v === null || String(v).trim() === "") continue;
      metadata[f.key] = f.type === "number" || NUMBER_KEYS_RE.test(f.key) ? Number(v) : v;
    }
    if (!metadata.visibility) metadata.visibility = "family";

    const rawVideo = String(formValues.videoUrl || "").trim();
    const payload: Record<string, any> = {
      familyId,
      contentType,
      title: String(formValues.title || "").trim(),
      description: String(formValues.description || "").trim(),
      videoUrl: rawVideo ? (rawVideo.startsWith("http") ? rawVideo : `https://${rawVideo}`) : isEdit ? "" : undefined,
      metadata,
      images: selectedImages.filter((img) => !img.isRemote),
    };

    setLoading(true);
    try {
      if (isEdit && itemId) {
        await dispatch(
          updateFamilyContent({
            id: itemId,
            ...payload,
            existingImages: selectedImages.filter((img) => img.isRemote).map((img) => img.uri),
          })
        ).unwrap();
      } else {
        await dispatch(createFamilyContent(payload)).unwrap();
      }
      router.back();
    } catch (e: any) {
      appAlert("Error", typeof e === "string" ? e : "Failed to save content");
    } finally {
      setLoading(false);
    }
  };

  const renderField = (field: FormField, index: number) => {
    const value = formValues[field.key];
    const error = errors[field.key];
    // Lower fields sit under earlier dropdown menus when they open.
    const zIndex = (fields.length - index) * 100;

    return (
      <View key={field.key} style={{ marginTop: 16, zIndex, elevation: openDropdown === field.key ? 5 : 0 }}>
        <AppText type="bold" style={styles.label}>
          {field.label.toUpperCase()}
        </AppText>
        {field.type === "dropdown" ? (
          <DropDownPicker
            open={openDropdown === field.key}
            value={value ?? (field.key === "visibility" ? "family" : null)}
            items={field.options || []}
            setOpen={(next: any) => {
              const isOpen = typeof next === "function" ? next(openDropdown === field.key) : next;
              setOpenDropdown(isOpen ? field.key : null);
            }}
            setValue={(cb: any) => setValue(field.key, typeof cb === "function" ? cb(value) : cb)}
            listMode="SCROLLVIEW"
            placeholder={`Select ${field.label.toLowerCase()}`}
            theme={isDark ? "DARK" : "LIGHT"}
            style={[styles.dropdown, !!error && styles.inputError]}
            dropDownContainerStyle={styles.dropdownMenu}
            textStyle={styles.dropdownText}
            placeholderStyle={{ color: colors.placeholder }}
            zIndex={zIndex}
          />
        ) : (
          <TextInput
            style={[styles.input, field.type === "textarea" && styles.textarea, !!error && styles.inputError]}
            value={value === undefined || value === null ? "" : String(value)}
            onChangeText={(t) => setValue(field.key, field.type === "number" ? t.replace(/[^0-9]/g, "") : t)}
            multiline={field.type === "textarea"}
            keyboardType={field.type === "number" ? "number-pad" : field.type === "url" ? "url" : "default"}
            autoCapitalize={field.type === "url" ? "none" : "sentences"}
            maxLength={field.type === "number" ? 4 : undefined}
            placeholder={field.placeholder || `Enter ${field.label.replace(/\s*\*|\s*\(optional\)/gi, "").toLowerCase()}...`}
            placeholderTextColor={colors.placeholder}
          />
        )}
        {!!error && <AppText style={styles.errorText}>{error}</AppText>}
      </View>
    );
  };

  const noun = contentTypeNoun(contentType);
  const headerTitle = isView ? noun : `${isEdit ? "Edit" : "New"} ${noun}`;

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} backgroundColor={colors.surface} />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={10}>
          <ArrowLeft color={colors.text} size={26} />
        </TouchableOpacity>
        <AppText type="bold" style={styles.headerTitle} numberOfLines={1}>
          {headerTitle}
        </AppText>
        {!isView ? (
          <TouchableOpacity onPress={handleSave} disabled={loading} hitSlop={10}>
            {loading ? <ActivityIndicator color={colors.primary} /> : <Check color={colors.primary} size={28} />}
          </TouchableOpacity>
        ) : (
          <View style={{ width: 28 }} />
        )}
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 10 : 0}
      >
        <ScrollView
          contentContainerStyle={{ padding: 20, paddingBottom: 120 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
        >
          {isView ? (
            <View>
              <View style={styles.typeHeader}>
                {["Patriarch", "Hero", "King", "Family Tree"].includes(contentType) ? (
                  <User color={colors.primary} size={24} />
                ) : (
                  <BookOpen color={colors.primary} size={24} />
                )}
                <AppText type="bold" style={styles.viewTitle}>
                  {formValues.title}
                </AppText>
              </View>
              {!!formValues.description && <AppText style={styles.viewDesc}>{formValues.description}</AppText>}
              {renderMetadataDisplay()}
            </View>
          ) : (
            fields.map(renderField)
          )}

          {/* Photos */}
          {(!isView || selectedImages.length > 0) && (
            <View style={{ marginTop: 30 }}>
              <AppText type="bold" style={styles.label}>
                GALLERY
              </AppText>
              <View style={styles.imageRow}>
                {!isView && (
                  <TouchableOpacity style={styles.addPhotoBtn} onPress={pickImages}>
                    <Camera size={28} color={colors.textMuted} />
                  </TouchableOpacity>
                )}
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  {selectedImages.map((img, idx) => (
                    <View key={`${img.uri}-${idx}`} style={styles.previewWrapper}>
                      <RNImage source={{ uri: img.uri }} style={styles.preview} />
                      {!isView && (
                        <TouchableOpacity
                          style={styles.removeBtn}
                          onPress={() => setSelectedImages((p) => p.filter((_, i) => i !== idx))}
                        >
                          <X size={14} color={colors.onColor} />
                        </TouchableOpacity>
                      )}
                    </View>
                  ))}
                </ScrollView>
              </View>
              {!isView && selectedImages.length === 0 && (
                <AppText style={styles.emptyGallery}>Add photos to bring this entry to life.</AppText>
              )}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

export default ContentFormPage;
