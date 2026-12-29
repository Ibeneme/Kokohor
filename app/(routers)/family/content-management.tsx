import React, { useEffect, useState, useMemo } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  TextInput,
  ActivityIndicator,
  FlatList,
  Dimensions,
  Platform,
  KeyboardAvoidingView,
  Image,
  Switch,
  Pressable,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useDispatch, useSelector } from "react-redux";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  Plus,
  X,
  Edit3,
  Trash2,
  ChevronLeft,
  CheckCircle2,
  BookOpen,
  Camera,
  Search,
  Calendar,
  Clock,
} from "lucide-react-native";
import * as ImagePicker from "expo-image-picker";
import { SelectField } from "@/src/ui/Select";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { ThemedDateTimePicker } from "@/src/ui/ThemedDateTimePicker";
import { AppText } from "@/src/ui/AppText";
import { AppDispatch, RootState } from "@/src/redux/store";
import {
  fetchFamilyContent,
  createFamilyContent,
  updateFamilyContent,
  deleteFamilyContent,
  FamilyContent,
} from "@/src/redux/slices/familyContentSlice";
import { appAlert } from "@/src/ui/Dialog";

const { height: SCREEN_HEIGHT } = Dimensions.get("window");

const formatItemDate = (dateString?: string) => {
  if (!dateString) return "—";
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return "Invalid date";
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const formatFullDateTime = (dateString?: string) => {
  if (!dateString) return "—";
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return "Invalid date";
  return date.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

type ContentType =
  | "Family History"
  | "Family Tree"
  | "Village Story"
  | "Village Tradition"
  | "Language Lesson"
  | "Patriarch"
  | "Resolution"
  | "Suggestion Box"
  | "Key Date"
  | "Task";

type FilterMode = "all" | "upcoming" | "past" | "pending" | "completed";

interface FormFieldConfig {
  key: string;
  label: string;
  placeholder?: string;
  type:
    | "text"
    | "textarea"
    | "date"
    | "switch"
    | "dropdown"
    | "number"
    | any
    | string
    | never;
  options?: { label: string; value: string }[];
  required?: boolean;
}

const getFormFieldsForType = (type: ContentType): FormFieldConfig[] => {
  const common = [
    { key: "title", label: "Title *", type: "text", required: true },
    { key: "description", label: "Brief Details", type: "textarea" },
  ];

  switch (type) {
    case "Key Date":
      return [
        ...common,
        {
          key: "eventDate",
          label: "Event Date & Time *",
          type: "date",
          required: true,
        },
        { key: "place", label: "Place / Location", type: "text" },
        {
          key: "visibility",
          label: "Visibility",
          type: "dropdown",
          options: [
            { label: "Private (only me)", value: "private" },
            { label: "Public (all members)", value: "public" },
          ],
          required: true,
        },
      ];

    case "Task":
      return [
        ...common,
        {
          key: "visibility",
          label: "Visibility",
          type: "dropdown",
          options: [
            { label: "Private (only me)", value: "private" },
            { label: "Public (all members)", value: "public" },
          ],
          required: true,
        },
        {
          key: "dueDate",
          label: "Due Date & Time (optional)",
          type: "date",
        },
        { key: "completed", label: "Mark as Completed", type: "switch" },
      ];

    case "Family History":
    case "Village Story":
      return [
        { key: "title", label: "Title *", type: "text", required: true },
        {
          key: "description",
          label: "Story / Details *",
          type: "textarea",
          required: true,
        },
      ];

    // ... other cases remain unchanged ...

    default:
      return common;
  }
};

const ContentManagementPage = () => {
  const {
    familyId,
    contentType: rawType,
    isOwner,
  } = useLocalSearchParams<{
    familyId: string;
    contentType: string;
    isOwner: string;
  }>();

  const contentType = rawType as ContentType;
  const canEdit = isOwner === "true";
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();

  const { contents, loading } = useSelector(
    (state: RootState) => state.familyContent
  );

  console.warn(contents, "contentscontents");
  const [modalVisible, setModalVisible] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [viewMode, setViewMode] = useState(false);
  const [selectedItem, setSelectedItem] = useState<FamilyContent | null>(null);
  const [formValues, setFormValues] = useState<Record<string, any>>({});
  const [selectedImages, setSelectedImages] = useState<any[]>([]);

  // Date picker states
  const [pickerField, setPickerField] = useState<string | null>(null);

  // Search & Filter states
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<FilterMode>("all");

  const formFields = useMemo(
    () => getFormFieldsForType(contentType),
    [contentType]
  );

  const isKeyDate = contentType === "Key Date";
  const isTask = contentType === "Task";
  const showPhotos =
    contentType !== "Patriarch" &&
    contentType !== "Key Date" &&
    contentType !== "Task";

  useEffect(() => {
    if (familyId && contentType) {
      dispatch(fetchFamilyContent({ familyId, type: contentType }))
        .unwrap()
        .then((response) => {
          console.log("✅ Family Content Response:", response);
        })
        .catch((error) => {
          console.log("❌ Error fetching family content:", error);
        });
    }
  }, [familyId, contentType, dispatch]);
  

  useEffect(() => {
    if (selectedItem) {
      setFormValues({
        title: selectedItem.title || "",
        description: selectedItem.description || "",
        ...selectedItem.metadata,
        completed: selectedItem.metadata?.completed ?? false,
      });
      setSelectedImages([]);
    } else {
      setFormValues({});
      setSelectedImages([]);
    }
  }, [selectedItem]);

  const pickImage = async () => {
    if (!showPhotos) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      quality: 0.7,
    });
    if (!result.canceled) {
      const assets = result.assets.map((asset) => ({
        uri: asset.uri,
        name: asset.fileName || `upload_${Date.now()}.jpg`,
        type: asset.mimeType || "image/jpeg",
      }));
      setSelectedImages((prev) => [...prev, ...assets]);
    }
  };

  const filteredContents = useMemo(() => {
    let result = [...contents];
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (item) =>
          item.title?.toLowerCase().includes(q) ||
          item.description?.toLowerCase().includes(q)
      );
    }
    if (isKeyDate) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (filterMode === "upcoming") {
        result = result.filter((item) => {
          const d = new Date(item.metadata?.eventDate);
          return !isNaN(d.getTime()) && d >= today;
        });
      } else if (filterMode === "past") {
        result = result.filter((item) => {
          const d = new Date(item.metadata?.eventDate);
          return !isNaN(d.getTime()) && d < today;
        });
      }
    }
    if (isTask) {
      if (filterMode === "pending") {
        result = result.filter((item) => !item.metadata?.completed);
      } else if (filterMode === "completed") {
        result = result.filter((item) => !!item.metadata?.completed);
      }
    }
    return result;
  }, [contents, searchQuery, filterMode, isKeyDate, isTask]);

  const openAndroidDateTimePicker = (fieldKey: string) => {
    setPickerField(fieldKey);

    const currentValue = formValues[fieldKey]
      ? new Date(formValues[fieldKey])
      : new Date();

    DateTimePickerAndroid.open({
      value: currentValue,
      mode: "date",
      is24Hour: true,
      onChange: (event: AndroidEvent, selectedDate?: Date) => {
        if (event.type !== "set" || !selectedDate) {
          setPickerField(null);
          return;
        }

        const updated = new Date(currentValue);
        updated.setFullYear(
          selectedDate.getFullYear(),
          selectedDate.getMonth(),
          selectedDate.getDate()
        );

        DateTimePickerAndroid.open({
          value: updated,
          mode: "time",
          is24Hour: true,
          onChange: (e: AndroidEvent, selectedTime?: Date) => {
            if (e.type !== "set" || !selectedTime) {
              setPickerField(null);
              return;
            }

            updated.setHours(
              selectedTime.getHours(),
              selectedTime.getMinutes(),
              0,
              0
            );

            setFormValues((prev: any) => ({
              ...prev,
              [fieldKey]: updated.toISOString(),
            }));

            setPickerField(null);
          },
        });
      },
    });
  };

  const handleOpenModal = (
    item?: FamilyContent,
    mode: "edit" | "view" = "edit"
  ) => {
    setSelectedItem(item || null);
    setViewMode(mode === "view");
    setModalVisible(true);
  };

  const handleSave = async () => {
    for (const field of formFields) {
      if (field.required && !formValues[field.key]?.toString()?.trim()) {
        appAlert(
          "Required Field",
          `${field.label.replace("*", "").trim()} is required`
        );
        return;
      }
    }

    setIsSaving(true);

    const metadata: any = { ...formValues };
    delete metadata.title;
    delete metadata.description;

    const payload: any = {
      familyId: familyId!,
      contentType,
      title: formValues.title?.trim() || "",
      description: formValues.description?.trim() || "",
      images:
        showPhotos && selectedImages.length > 0 ? selectedImages : undefined,
      metadata,
    };

    try {
      if (selectedItem) {
        await dispatch(
          updateFamilyContent({ id: selectedItem._id, ...payload })
        ).unwrap();
      } else {
        await dispatch(createFamilyContent(payload)).unwrap();
      }
      setModalVisible(false);
      appAlert("Success", "Saved successfully!");
    } catch (err: any) {
      appAlert("Error", err?.message || "Failed to save");
    } finally {
      setIsSaving(false);
    }
  };

  const renderFilterToggle = () => {
    if (!isKeyDate && !isTask) return null;

    return (
      <View className="flex-row px-4 py-3 bg-white gap-3">
        <TouchableOpacity
          className={`py-2 px-4 rounded-[20px] ${(filterMode === (isKeyDate ? "upcoming" : "pending")) ? "bg-[#EAB308]" : "bg-[#F3F4F6]"}`}
          onPress={() => setFilterMode(isKeyDate ? "upcoming" : "pending")}
        >
          <AppText className="text-[14px] font-semibold text-[#111827]">
            {isKeyDate ? "Upcoming" : "Pending"}
          </AppText>
        </TouchableOpacity>

        <TouchableOpacity
          className={`py-2 px-4 rounded-[20px] ${(filterMode === (isKeyDate ? "past" : "completed")) ? "bg-[#EAB308]" : "bg-[#F3F4F6]"}`}
          onPress={() => setFilterMode(isKeyDate ? "past" : "completed")}
        >
          <AppText className="text-[14px] font-semibold text-[#111827]">
            {isKeyDate ? "Past" : "Completed"}
          </AppText>
        </TouchableOpacity>

        <TouchableOpacity
          className={`py-2 px-4 rounded-[20px] ${filterMode === "all" ? "bg-[#EAB308]" : "bg-[#F3F4F6]"}`}
          onPress={() => setFilterMode("all")}
        >
          <AppText className="text-[14px] font-semibold text-[#111827]">All</AppText>
        </TouchableOpacity>
      </View>
    );
  };

  const renderItem = ({ item }: { item: FamilyContent }) => {
    const isLong = (item.description?.length || 0) > 140;
    const preview = isLong
      ? item.description?.substring(0, 140) + "..."
      : item.description || "—";

    const firstImg = item.images?.[0]?.url;
    const showThumbnail = showPhotos && firstImg;

    let extraBadge = null;
    if (isKeyDate && item.metadata?.eventDate) {
      extraBadge = (
        <View className="flex-row items-center self-start px-2.5 py-1 rounded-[12px] mt-1.5 mb-1 bg-[#E0F2FE]">
          <Calendar size={14} color="#0369A1" />
          <AppText
            className="text-[13px] font-semibold text-[#0369A1] ml-1"
          >
            {formatItemDate(item.metadata.eventDate)}
          </AppText>
        </View>
      );
    } else if (isTask) {
      const isDone = !!item.metadata?.completed;
      extraBadge = (
        <View
          className={`flex-row items-center self-start px-2.5 py-1 rounded-[12px] mt-1.5 mb-1 ${isDone ? "bg-[#DCFCE7]" : "bg-[#FEF3C7]"}`}
        >
          <CheckCircle2 size={14} color={isDone ? "#16A34A" : "#D97706"} />
          <AppText
            className={`text-[13px] font-semibold ml-1 ${isDone ? "text-[#166534]" : "text-[#92400E]"}`}
          >
            {isDone ? "Completed" : "Pending"}
          </AppText>
        </View>
      );
    }

    return (
      <View className="bg-white rounded-[16px] p-4 mb-3.5">
        <View className="flex-row justify-between items-start">
          <TouchableOpacity
            className="flex-1"
            onPress={() => handleOpenModal(item, "view")}
          >
            <AppText type="bold" className="text-[17px] text-[#111827]">
              {item.title}
            </AppText>
            {extraBadge}
            <AppText className="text-[12px] text-[#9CA3AF] mt-1">
              {formatFullDateTime(item.createdAt)}
            </AppText>
          </TouchableOpacity>

          {canEdit && (
            <View className="flex-row gap-3">
              <TouchableOpacity
                onPress={() => handleOpenModal(item, "edit")}
                className="p-1.5 bg-[#EFF6FF] rounded-[8px]"
              >
                <Edit3 size={18} color="#3B82F6" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() =>
                  appAlert("Delete", "Delete permanently?", [
                    { text: "Cancel" },
                    {
                      text: "Delete",
                      style: "destructive",
                      onPress: () => dispatch(deleteFamilyContent(item._id)),
                    },
                  ])
                }
              >
                <Trash2 size={18} color="#EF4444" />
              </TouchableOpacity>
            </View>
          )}
        </View>

        <View className="flex-row mt-2 gap-3">
          {showThumbnail && (
            <Image source={{ uri: firstImg }} className="w-17.5 h-17.5 rounded-[10px] bg-[#F3F4F6]" />
          )}
          <AppText className="flex-1 text-[14px] text-[#4B5563] leading-[20px]">{preview}</AppText>
        </View>
      </View>
    );
  };

  const renderFormField = (field: FormFieldConfig) => {
    const value = formValues[field.key];

    if (field.type === "dropdown") {
      return (
        <View className="mt-3">
          <AppText className="text-[14.5px] text-[#374151] mb-1.5 mt-4 font-semibold">{field.label}</AppText>
          <SelectField
            label={field.label}
            value={value}
            options={field.options || []}
            onChange={(v) => setFormValues((prev) => ({ ...prev, [field.key]: v }))}
          />
        </View>
      );
    }

    if (field.type === "switch") {
      return (
        <View className="flex-row justify-between items-center py-2.5">
          <AppText className="text-[14.5px] text-[#374151] mb-1.5 mt-4 font-semibold">{field.label}</AppText>
          <Switch
            value={!!value}
            onValueChange={(v) =>
              setFormValues({ ...formValues, [field.key]: v })
            }
            trackColor={{ false: "#767577", true: "#EAB308" }}
            thumbColor={value ? "#f4f3f4" : "#f4f3f4"}
          />
        </View>
      );
    }

    if (field.type === "number") {
      return (
        <>
          <AppText className="text-[14.5px] text-[#374151] mb-1.5 mt-4 font-semibold">{field.label}</AppText>
          <TextInput
            className="bg-[#F9FAFB] border border-[#E5E7EB] rounded-[12px] p-3.5 text-[16px]"
            value={value?.toString() ?? ""}
            onChangeText={(t) => {
              const num = t === "" ? undefined : Number(t);
              setFormValues({
                ...formValues,
                [field.key]: isNaN(num!) ? undefined : num,
              });
            }}
            keyboardType="numeric"
            placeholder="Year..."
          />
        </>
      );
    }

    if (field.type === "textarea") {
      return (
        <>
          <AppText className="text-[14.5px] text-[#374151] mb-1.5 mt-4 font-semibold">{field.label}</AppText>
          <TextInput
            className="bg-[#F9FAFB] border border-[#E5E7EB] rounded-[12px] p-3.5 text-[16px] h-27.5"
            style={styles.textarea}
            value={value ?? ""}
            onChangeText={(t) =>
              setFormValues({ ...formValues, [field.key]: t })
            }
            multiline
            numberOfLines={5}
          />
        </>
      );
    }

    if (field.type === "date") {
      const displayValue = value
        ? new Date(value).toLocaleString("en-GB", {
            weekday: "short",
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })
        : "";

      return (
        <>
          <AppText className="text-[14.5px] text-[#374151] mb-1.5 mt-4 font-semibold">{field.label}</AppText>
          <Pressable
            className="flex-row items-center bg-[#F9FAFB] border border-[#E5E7EB] rounded-[12px] p-3.5"
            onPress={() =>
              Platform.OS === "android"
                ? openAndroidDateTimePicker(field.key)
                : setPickerField(field.key)
            }
          >
            <Calendar size={20} color="#6B7280" style={{ marginRight: 12 }} />
            <AppText className="text-[16px] text-[#111827] flex-1">
              {displayValue || "Select date & time..."}
            </AppText>
          </Pressable>

          {Platform.OS !== "android" && pickerField === field.key && (
            <ThemedDateTimePicker
              value={value ? new Date(value) : new Date()}
              mode="datetime"
              display="inline"
              onChange={(_, selectedDate) => {
                if (Platform.OS === "web") setPickerField(null);
                if (selectedDate) {
                  setFormValues((prev: any) => ({
                    ...prev,
                    [field.key]: selectedDate.toISOString(),
                  }));
                }
              }}
              style={{ alignSelf: "center", marginTop: 12 }}
            />
          )}
        </>
      );
    }

    return (
      <>
        <AppText className="text-[14.5px] text-[#374151] mb-1.5 mt-4 font-semibold">{field.label}</AppText>
        <TextInput
          className="bg-[#F9FAFB] border border-[#E5E7EB] rounded-[12px] p-3.5 text-[16px]"
          value={value ?? ""}
          onChangeText={(t) => setFormValues({ ...formValues, [field.key]: t })}
          placeholder={field.placeholder}
        />
      </>
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-[#F9FAFB]">
      <View className="flex-row items-center justify-between px-4 h-15 bg-white border-b border-b-[#F3F4F6]">
        <TouchableOpacity
          onPress={() => router.back()}
          className="p-2"
        >
          <ChevronLeft size={24} color="#111827" />
        </TouchableOpacity>
        <AppText type="bold" className="text-[19px] capitalize">
          {contentType || "Content"}
        </AppText>
        <View className="w-11" />
      </View>

      <View className="px-4 py-3 bg-white">
        <View className="flex-row items-center bg-[#F3F4F6] rounded-[12px] px-3 h-12">
          <Search size={20} color="#6B7280" style={{ marginRight: 8 }} />
          <TextInput
            className="flex-1 text-[16px] text-[#111827]"
            placeholder={`Search ${contentType || "items"}...`}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholderTextColor="#9CA3AF"
            autoCapitalize="none"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery("")}>
              <X size={20} color="#6B7280" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {renderFilterToggle()}

      {loading ? (
        <ActivityIndicator
          size="large"
          color="#EAB308"
          style={{ marginTop: 80 }}
        />
      ) : (
        <FlatList
          data={filteredContents}
          keyExtractor={(item) => item._id}
          renderItem={renderItem}
          contentContainerClassName="p-4 pb-25"
          ListEmptyComponent={
            <View className="flex-1 items-center justify-center mt-30">
              <BookOpen size={60} color="#D1D5DB" />
              <AppText className="text-[#9CA3AF] mt-4 text-[16px]">No records found</AppText>
            </View>
          }
        />
      )}

      {canEdit && (
        <TouchableOpacity className="absolute bottom-24 right-6 bg-[#EAB308] w-16 h-16 rounded-[32px] justify-center items-center" onPress={() => handleOpenModal()}>
          <Plus size={32} color="#FFFFFF" />
        </TouchableOpacity>
      )}

      <Modal
        animationType="fade"
        transparent={true}
        visible={modalVisible}
        onRequestClose={() => setModalVisible(false)}
      >
        <View className="flex-1 bg-[rgba(0,0,0,0.55)] justify-center items-center p-0">
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            className="w-full max-w-130 max-h-[92%]"
            keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 20}
          >
            <View className="bg-white rounded-[20px] w-full max-h-full overflow-hidden">
              <View className="flex-row justify-between items-center px-6 py-4.5 border-b border-b-[#F3F4F6]">
                <AppText type="bold" className="text-[20px] text-[#111827]">
                  {viewMode ? "View" : selectedItem ? "Edit" : "Add New"}{" "}
                  {contentType}
                </AppText>
                <TouchableOpacity onPress={() => setModalVisible(false)}>
                  <X size={24} color="#6B7280" />
                </TouchableOpacity>
              </View>

              <ScrollView
                keyboardShouldPersistTaps="handled"
                contentContainerClassName="p-6 pb-25 ios:pb-35"
              >
                {viewMode && selectedItem ? (
                  <View>
                    <AppText type="bold" className="text-[24px] text-[#111827] mb-1">
                      {selectedItem.title}
                    </AppText>
                    <AppText className="text-[12px] text-[#9CA3AF] mt-1">
                      {formatFullDateTime(selectedItem.createdAt)}
                    </AppText>
                    <View className="h-px bg-[#F3F4F6] my-4" />
                    <AppText className="text-[16px] text-[#374151] leading-[26px]">
                      {selectedItem.description || "No description provided."}
                    </AppText>

                    {showPhotos && selectedItem.images?.length > 0 && (
                      <ScrollView horizontal className="mt-5">
                        {selectedItem.images.map((img: any, idx: number) => (
                          <Image
                            key={idx}
                            source={{ uri: img.url }}
                            className="w-45 h-45 rounded-[12px] mr-3"
                          />
                        ))}
                      </ScrollView>
                    )}
                  </View>
                ) : (
                  <>
                    {formFields.map((field) => (
                      <View key={field.key} className="mb-1">
                        {renderFormField(field)}
                      </View>
                    ))}

                    {showPhotos && (
                      <View className="mt-6">
                        <AppText className="text-[14.5px] text-[#374151] mb-1.5 mt-4 font-semibold">
                          Photos (optional)
                        </AppText>
                        <View className="flex-row items-center mt-2">
                          <TouchableOpacity
                            className="w-20 h-20 bg-[#F3F4F6] rounded-[12px] justify-center items-center border-[1.5px] border-dashed border-[#D1D5DB] mr-3"
                            onPress={pickImage}
                          >
                            <Camera size={28} color="#6B7280" />
                            <AppText className="text-[12px] text-[#6B7280] mt-1">Add</AppText>
                          </TouchableOpacity>

                          <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                          >
                            {selectedImages.map((img, idx) => (
                              <View key={idx} className="relative mr-3">
                                <Image
                                  source={{ uri: img.uri }}
                                  className="w-20 h-20 rounded-[12px]"
                                />
                                <TouchableOpacity
                                  className="absolute -top-1.5 -right-1.5 bg-[#EF4444] rounded-[12px] p-1"
                                  onPress={() =>
                                    setSelectedImages((prev) =>
                                      prev.filter((_, i) => i !== idx)
                                    )
                                  }
                                >
                                  <X size={14} color="#FFF" />
                                </TouchableOpacity>
                              </View>
                            ))}
                          </ScrollView>
                        </View>
                      </View>
                    )}

                    <TouchableOpacity
                      className={`flex-row bg-[#111827] py-4.5 rounded-[14px] items-center justify-center mt-8 gap-3 ${isSaving ? "opacity-60" : ""}`}
                      onPress={handleSave}
                      disabled={isSaving}
                    >
                      {isSaving ? (
                        <ActivityIndicator color="#FFF" />
                      ) : (
                        <>
                          <CheckCircle2 size={22} color="#FFF" />
                          <AppText type="bold" className="text-white text-[16.5px]">
                            SAVE
                          </AppText>
                        </>
                      )}
                    </TouchableOpacity>

                    <View
                      className="h-15 ios:h-25"
                    />
                  </>
                )}
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({

  textarea: { textAlignVertical: "top" },
});

export default ContentManagementPage;
