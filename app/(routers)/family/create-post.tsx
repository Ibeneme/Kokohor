import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Platform,
  KeyboardAvoidingView,
  Image,
  Modal,
  Pressable,
} from "react-native";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { ThemedDateTimePicker } from "@/src/ui/ThemedDateTimePicker";
import {
  ArrowLeft,
  Check,
  Camera,
  X,
  Plus,
  Calendar,
  Clock,
  Globe,
  Users,
  Layers,
} from "lucide-react-native";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import {
  createContentWithMedia,
  ContentType,
  Visibility,
  FAMILY_POST_CONTENT_TYPES,
} from "@/src/redux/slices/feedSlice";
import { appAlert } from "@/src/ui/Dialog";
import { getFamilies } from "@/src/redux/slices/familySlice";

/** Same limit as the server (routes/kokohor/unifiedContent.routes.js). */
const MAX_POST_IMAGES = 30;

const TYPE_OPTIONS: { value: ContentType; label: string }[] = [
  { value: "news", label: "News" },
  { value: "task", label: "Task" },
  { value: "poll", label: "Poll" },
  { value: "suggestion", label: "Suggestion" },
  { value: "feature", label: "Feature" },
  { value: "report", label: "Report" },
  { value: "note", label: "Note" },
  { value: "family_post", label: "Family Post" },
];

const VISIBILITY_OPTIONS: { value: Visibility; label: string; icon: any }[] = [
  { value: "public", label: "Public", icon: Globe },
  { value: "family", label: "Family", icon: Users },
  { value: "family_group", label: "Family Group", icon: Layers },
];

const REPORT_STATUS_OPTIONS = [
  "In Progress",
  "Completed",
  "Blocked",
  "On Hold",
  "Under Review",
];

const CreatePostPage = () => {
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { colors, typeStyle } = useTheme();
  const families = useSelector((state: RootState) => state.family.families);
  const { familyId: initialFamilyId } = useLocalSearchParams<{
    familyId?: string;
  }>();

  const [familyId, setFamilyId] = useState<string | null>(
    initialFamilyId || families[0]?._id || null,
  );
  const [type, setType] = useState<ContentType>("news");
  const [visibility, setVisibility] = useState<Visibility>("family");
  const [groupFamilyIds, setGroupFamilyIds] = useState<string[]>([]);
  const [showConfirmSheet, setShowConfirmSheet] = useState(false);

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [images, setImages] = useState<
    { uri: string; name: string; type: string; base64?: string | null }[]
  >([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Task-only
  const [assignedTo, setAssignedTo] = useState<string | null>(null);
  const [deadline, setDeadline] = useState(
    new Date(Date.now() + 24 * 60 * 60 * 1000),
  );
  const [showDeadlinePicker, setShowDeadlinePicker] = useState(false);

  // Poll-only
  const [options, setOptions] = useState(["", ""]);
  const [endDate, setEndDate] = useState(
    new Date(Date.now() + 24 * 60 * 60 * 1000),
  );
  const [showEndDatePicker, setShowEndDatePicker] = useState(false);

  // Suggestion-only
  const [audience, setAudience] = useState<"all" | "admins">("all");

  // Report-only
  const [reportStatus, setReportStatus] = useState("In Progress");
  const [completionPercentage, setCompletionPercentage] = useState("0");
  const [sharedWith, setSharedWith] = useState<string[]>([]);

  // Family Post-only
  const [familyPostCategory, setFamilyPostCategory] = useState<string>(
    FAMILY_POST_CONTENT_TYPES[0],
  );

  // The family list may not be loaded yet (opened from a link, or right
  // after sign-in). Without it there was nothing to post to: "POST TO" was
  // empty and the Post button stayed disabled.
  useEffect(() => {
    dispatch(getFamilies());
  }, [dispatch]);
  useEffect(() => {
    if (!families.length) return;
    // Nothing chosen yet, or the chosen family isn't one of mine any more.
    if (!familyId || !families.some((f) => f._id === familyId)) {
      const wanted = families.find((f) => f._id === initialFamilyId);
      setFamilyId((wanted || families[0])._id);
    }
    // Never keep a group selection the user is no longer a member of.
    setGroupFamilyIds((prev) => prev.filter((id) => families.some((f) => f._id === id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [families]);

  const selectedFamily = useMemo(
    () => families.find((f) => f._id === familyId) || null,
    [families, familyId],
  );
  const otherFamilies = useMemo(
    () => families.filter((f) => f._id !== familyId),
    [families, familyId],
  );

  const pickImage = async () => {
    const remaining = MAX_POST_IMAGES - images.length;
    if (remaining <= 0) {
      appAlert(
        "Photo limit",
        `You can attach up to ${MAX_POST_IMAGES} photos.`,
      );
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      quality: 0.7,
      base64: true,
    });
    if (!result.canceled && result.assets?.length) {
      const normalized = result.assets
        .filter((a) => Boolean(a?.uri))
        .map((a, idx) => {
          const mime =
            a.mimeType && a.mimeType.startsWith("image/")
              ? a.mimeType
              : "image/jpeg";
          const ext = mime.split("/")[1]?.replace("jpeg", "jpg") || "jpg";
          const fallbackName = `post_${Date.now()}_${idx}.${ext}`;
          return {
            uri: a.uri,
            name: a.fileName || fallbackName,
            type: mime,
            base64: a.base64 || null,
          };
        });

      setImages((prev) => [...prev, ...normalized].slice(0, MAX_POST_IMAGES));
    }
  };

  const toggleGroupFamily = (id: string) => {
    setGroupFamilyIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleSharedWith = (id: string) => {
    setSharedWith((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const addOption = () => {
    if (options.length < 6) setOptions((prev) => [...prev, ""]);
  };
  const removeOption = (i: number) => {
    if (options.length > 2)
      setOptions((prev) => prev.filter((_, idx) => idx !== i));
  };

  const openConfirmModal = () => {
    if (!title.trim()) {
      return appAlert("Required", "A title is required.");
    }
    if (type === "poll" && options.filter((o) => o.trim()).length < 2) {
      return appAlert("Required", "Polls need at least 2 options.");
    }
    if (type === "task" && !deadline) {
      return appAlert("Required", "Pick a deadline for this task.");
    }
    if (
      type === "family_post" &&
      !FAMILY_POST_CONTENT_TYPES.includes(familyPostCategory as any)
    ) {
      return appAlert("Required", "Pick a category for this family post.");
    }

    if (!familyId && families[0]?._id) {
      setFamilyId(families[0]._id);
    }
    setShowConfirmSheet(true);
  };

  const handleConfirmSubmit = async () => {
    if (!familyId) {
      return appAlert(
        "Required",
        "Pick a family to post to before submitting.",
      );
    }

    const groupTargets = groupFamilyIds.filter((id) => id !== familyId);
    if (visibility === "family_group" && groupTargets.length === 0) {
      return appAlert(
        "Choose families",
        otherFamilies.length === 0
          ? "Family Group shares a post with more than one of your families, and you're only in one. Choose \"Family\" instead."
          : "Pick at least one other family to share this post with, or choose \"Family\" to post to one family only.",
      );
    }

    setShowConfirmSheet(false);

    let meta: Record<string, any> = {};
    switch (type) {
      case "task":
        meta = {
          assignedTo: assignedTo || undefined,
          deadline: deadline.toISOString(),
          status: "pending",
        };
        break;
      case "poll":
        meta = {
          options: options
            .filter((o) => o.trim())
            .map((text) => ({ text: text.trim(), votes: [] })),
          endDate: endDate.toISOString(),
          status: "active",
        };
        break;
      case "suggestion":
        meta = { audience, status: "pending" };
        break;
      case "report":
        meta = {
          workDone: body,
          status: reportStatus,
          completionPercentage: Number(completionPercentage) || 0,
          sharedWith,
        };
        break;
      case "family_post":
        meta = { contentType: familyPostCategory };
        break;
      default:
        meta = {};
    }

    setIsSubmitting(true);
    try {
      const allowsImages = type !== "poll";
      const payloadImages =
        allowsImages && images.length > 0 ? images : undefined;
      const result = await dispatch(
        createContentWithMedia({
          type,
          family: familyId,
          visibility,
          familyGroupIds:
            visibility === "family_group" ? groupTargets : undefined,
          title: title.trim(),
          body: body.trim(),
          meta,
          images: payloadImages,
        }),
      );
      if (createContentWithMedia.fulfilled.match(result)) {
        router.back();
      } else {
        // The server's own reason (not a member, permission turned off,
        // suspended ...) is shown as-is, and the form is kept so nothing
        // typed is lost.
        appAlert("Couldn't post", String(result.payload || "Failed to post."));
        setShowConfirmSheet(true);
      }
    } catch (err: any) {
      // Surface anything unexpected (e.g. a network drop mid-upload) instead
      // of failing silently with no feedback.
      appAlert("Error", err?.message || "Something went wrong while posting. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const Chip = ({
    active,
    label,
    onPress,
    icon: Icon,
  }: {
    active: boolean;
    label: string;
    onPress: () => void;
    icon?: any;
  }) => (
    <TouchableOpacity
      onPress={onPress}
      className={`flex-row items-center px-3.5 py-[9px] rounded-[20px] border ${active ? "bg-primary border-primary" : "bg-input-background border-border"}`}
    >
      {Icon && (
        <Icon
          size={14}
          color={active ? colors.primaryText : colors.textMuted}
        />
      )}
      <AppText
        style={[
          typeStyle.captionMedium,
          {
            color: active ? colors.primaryText : colors.text,
            marginLeft: Icon ? 6 : 0,
          },
        ]}
      >
        {label}
      </AppText>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView
      className="flex-1 bg-background"
    >
      <View
        className="flex-row justify-between items-center px-4 py-3.5 border-b border-border bg-surface"
      >
        <TouchableOpacity
          onPress={() => router.back()}
          className="w-10.5 h-10.5 rounded-[12px] items-center justify-center bg-input-background"
        >
          <ArrowLeft color={colors.text} size={22} />
        </TouchableOpacity>
        <AppText style={[typeStyle.h2, { color: colors.text }]}>
          New Post
        </AppText>
        <TouchableOpacity
          onPress={openConfirmModal}
          disabled={isSubmitting}
          className="w-10.5 h-10.5 rounded-[12px] items-center justify-center bg-primary"
        >
          {isSubmitting ? (
            <ActivityIndicator color={colors.primaryText} size="small" />
          ) : (
            <Check color={colors.primaryText} size={22} />
          )}
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 10 : 0}
      >
        <ScrollView
          contentContainerClassName="p-5 pb-15"
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Type picker */}
          <AppText
            style={[
              typeStyle.label,
              { color: colors.textMuted, marginBottom: 8 },
            ]}
          >
            TYPE
          </AppText>
          <View className="flex-row flex-wrap gap-2">
            {TYPE_OPTIONS.map((opt) => (
              <Chip
                key={opt.value}
                active={type === opt.value}
                label={opt.label}
                onPress={() => setType(opt.value)}
              />
            ))}
          </View>

          {/* Title / body */}
          <AppText
            style={[
              typeStyle.label,
              { color: colors.textMuted, marginTop: 20, marginBottom: 8 },
            ]}
          >
            {type === "poll" ? "QUESTION" : "TITLE"}
          </AppText>
          <TextInput
            className="border rounded-[14px] p-3.5 text-[15px] bg-input-background border-border text-text"
            placeholder={
              type === "poll"
                ? "e.g. Where should we go for Christmas?"
                : "Give it a title"
            }
            placeholderTextColor={colors.placeholder}
            value={title}
            onChangeText={setTitle}
          />

          {type !== "poll" && (
            <>
              <AppText
                style={[
                  typeStyle.label,
                  { color: colors.textMuted, marginTop: 16, marginBottom: 8 },
                ]}
              >
                {type === "report" ? "WORK DONE" : "DETAILS"}
              </AppText>
              <TextInput
                className="border rounded-[14px] p-3.5 text-[15px] h-35 bg-input-background border-border text-text"
                style={styles.textarea}
                placeholder="Write the details..."
                placeholderTextColor={colors.placeholder}
                value={body}
                onChangeText={setBody}
                multiline
              />
            </>
          )}

          {/* Type-specific fields */}
          {type === "task" && (
            <>
              <AppText
                style={[
                  typeStyle.label,
                  { color: colors.textMuted, marginTop: 16, marginBottom: 8 },
                ]}
              >
                ASSIGNED TO
              </AppText>
              <View className="flex-row flex-wrap gap-2">
                <Chip
                  active={!assignedTo}
                  label="Everyone"
                  onPress={() => setAssignedTo(null)}
                />
                {(selectedFamily?.members || []).map((m: any) => (
                  <Chip
                    key={m._id}
                    active={assignedTo === m._id}
                    label={`${m.firstName} ${m.lastName}`}
                    onPress={() => setAssignedTo(m._id)}
                  />
                ))}
              </View>

              <AppText
                style={[
                  typeStyle.label,
                  { color: colors.textMuted, marginTop: 16, marginBottom: 8 },
                ]}
              >
                DEADLINE
              </AppText>
              <TouchableOpacity
                className="flex-row items-center border rounded-[14px] p-3.5 bg-input-background border-border"
                onPress={() => setShowDeadlinePicker(true)}
              >
                <Calendar size={18} color={colors.primary} />
                <AppText
                  style={[
                    typeStyle.bodyMedium,
                    { color: colors.text, marginLeft: 10 },
                  ]}
                >
                  {deadline.toLocaleString()}
                </AppText>
              </TouchableOpacity>
              {showDeadlinePicker && (
                <ThemedDateTimePicker
                  value={deadline}
                  mode={Platform.OS === "android" ? "date" : "datetime"}
                  onChange={(_, selected) => {
                    if (Platform.OS !== "ios") setShowDeadlinePicker(false);
                    if (selected) setDeadline(selected);
                  }}
                />
              )}
            </>
          )}

          {type === "poll" && (
            <>
              <View className="flex-row justify-between items-center mt-4">
                <AppText style={[typeStyle.label, { color: colors.textMuted }]}>
                  OPTIONS
                </AppText>
                {options.length < 6 && (
                  <TouchableOpacity
                    onPress={addOption}
                    className="flex-row items-center"
                  >
                    <Plus size={16} color={colors.primary} />
                    <AppText
                      style={[
                        typeStyle.captionMedium,
                        { color: colors.primary, marginLeft: 4 },
                      ]}
                    >
                      Add Option
                    </AppText>
                  </TouchableOpacity>
                )}
              </View>
              {options.map((opt, i) => (
                <View key={i} className="flex-row items-center gap-2 mb-2.5">
                  <TextInput
                    className="border rounded-[14px] p-3.5 text-[15px] flex-1 mb-0 bg-input-background border-border text-text"
                    placeholder={`Option ${i + 1}`}
                    placeholderTextColor={colors.placeholder}
                    value={opt}
                    onChangeText={(t) => {
                      const next = [...options];
                      next[i] = t;
                      setOptions(next);
                    }}
                  />
                  {options.length > 2 && (
                    <TouchableOpacity
                      onPress={() => removeOption(i)}
                      className="p-1.5"
                    >
                      <X size={18} color={colors.danger} />
                    </TouchableOpacity>
                  )}
                </View>
              ))}

              <AppText
                style={[
                  typeStyle.label,
                  { color: colors.textMuted, marginTop: 10, marginBottom: 8 },
                ]}
              >
                VOTING DEADLINE
              </AppText>
              <TouchableOpacity
                className="flex-row items-center border rounded-[14px] p-3.5 bg-input-background border-border"
                onPress={() => setShowEndDatePicker(true)}
              >
                <Clock size={18} color={colors.primary} />
                <AppText
                  style={[
                    typeStyle.bodyMedium,
                    { color: colors.text, marginLeft: 10 },
                  ]}
                >
                  {endDate.toLocaleString()}
                </AppText>
              </TouchableOpacity>
              {showEndDatePicker && (
                <ThemedDateTimePicker
                  value={endDate}
                  mode={Platform.OS === "android" ? "date" : "datetime"}
                  minimumDate={new Date()}
                  onChange={(_, selected) => {
                    if (Platform.OS !== "ios") setShowEndDatePicker(false);
                    if (selected) setEndDate(selected);
                  }}
                />
              )}
            </>
          )}

          {type === "suggestion" && (
            <>
              <AppText
                style={[
                  typeStyle.label,
                  { color: colors.textMuted, marginTop: 16, marginBottom: 8 },
                ]}
              >
                WHO CAN SEE THIS?
              </AppText>
              <View className="flex-row flex-wrap gap-2">
                <Chip
                  active={audience === "all"}
                  label="Everyone"
                  onPress={() => setAudience("all")}
                />
                <Chip
                  active={audience === "admins"}
                  label="Admins Only"
                  onPress={() => setAudience("admins")}
                />
              </View>
            </>
          )}

          {type === "report" && (
            <>
              <AppText
                style={[
                  typeStyle.label,
                  { color: colors.textMuted, marginTop: 16, marginBottom: 8 },
                ]}
              >
                STATUS
              </AppText>
              <View className="flex-row flex-wrap gap-2">
                {REPORT_STATUS_OPTIONS.map((s) => (
                  <Chip
                    key={s}
                    active={reportStatus === s}
                    label={s}
                    onPress={() => setReportStatus(s)}
                  />
                ))}
              </View>

              <AppText
                style={[
                  typeStyle.label,
                  { color: colors.textMuted, marginTop: 16, marginBottom: 8 },
                ]}
              >
                COMPLETION ({completionPercentage}%)
              </AppText>
              <TextInput
                className="border rounded-[14px] p-3.5 text-[15px] bg-input-background border-border text-text"
                keyboardType="numeric"
                value={completionPercentage}
                onChangeText={setCompletionPercentage}
              />

              <AppText
                style={[
                  typeStyle.label,
                  { color: colors.textMuted, marginTop: 16, marginBottom: 8 },
                ]}
              >
                SHARE WITH
              </AppText>
              <View className="flex-row flex-wrap gap-2">
                {(selectedFamily?.members || []).map((m: any) => (
                  <Chip
                    key={m._id}
                    active={sharedWith.includes(m._id)}
                    label={`${m.firstName} ${m.lastName}`}
                    onPress={() => toggleSharedWith(m._id)}
                  />
                ))}
              </View>
            </>
          )}

          {type === "family_post" && (
            <>
              <AppText
                style={[
                  typeStyle.label,
                  { color: colors.textMuted, marginTop: 16, marginBottom: 8 },
                ]}
              >
                CATEGORY
              </AppText>
              <View className="flex-row flex-wrap gap-2">
                {FAMILY_POST_CONTENT_TYPES.map((cat) => (
                  <Chip
                    key={cat}
                    active={familyPostCategory === cat}
                    label={cat}
                    onPress={() => setFamilyPostCategory(cat)}
                  />
                ))}
              </View>
            </>
          )}

          {type !== "poll" && (
            <>
              <AppText
                style={[
                  typeStyle.label,
                  { color: colors.textMuted, marginTop: 16, marginBottom: 8 },
                ]}
              >
                ATTACHMENTS
              </AppText>
              <TouchableOpacity
                className="flex-row items-center justify-center py-3.5 rounded-[14px] border bg-input-background border-border"
                onPress={pickImage}
              >
                <Camera color={colors.text} size={20} />
                <AppText
                  style={[
                    typeStyle.bodyMedium,
                    { color: colors.text, marginLeft: 10 },
                  ]}
                >
                  Add Photo
                </AppText>
              </TouchableOpacity>
              {images.length > 0 && (
                <AppText
                  style={[
                    typeStyle.caption,
                    { color: colors.textMuted, marginTop: 10 },
                  ]}
                >
                  {isSubmitting
                    ? `Uploading ${images.length} photo${images.length > 1 ? "s" : ""}…`
                    : `${images.length} of ${MAX_POST_IMAGES} photos — they're uploaded when you post`}
                </AppText>
              )}
              {images.length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  className="mt-3"
                >
                  {images.map((img, i) => (
                    <View key={`${img.uri}-${i}`} className="mr-3 relative">
                      <Image
                        source={{ uri: img.uri }}
                        className="w-20 h-20 rounded-[14px] bg-border"
                        resizeMode="cover"
                      />
                      <TouchableOpacity
                        className="absolute -top-[5px] -right-[5px] w-5.5 h-5.5 rounded-[11px] items-center justify-center border-2 bg-text border-surface"
                        onPress={() =>
                          setImages((prev) =>
                            prev.filter((_, idx) => idx !== i),
                          )
                        }
                      >
                        <X color={colors.surface} size={12} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </ScrollView>
              )}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Bottom confirmation modal to adjust Post To & Visibility before submitting */}
      <Modal
        visible={showConfirmSheet}
        transparent
        animationType="slide"
        onRequestClose={() => setShowConfirmSheet(false)}
      >
        <Pressable
          className="flex-1 bg-[rgba(0,0,0,0.45)] justify-end"
          onPress={() => setShowConfirmSheet(false)}
        >
          <Pressable
            className="rounded-tl-[24px] rounded-tr-[24px] border-t max-h-[82%] bg-surface border-border"
            onPress={(e) => e.stopPropagation()}
          >
            <View className="items-center pt-2.5 pb-1">
              <View
                className="w-10 h-1 rounded-[2px] bg-border"
              />
            </View>

            <View className="flex-row items-center justify-between px-5 py-3">
              <AppText style={[typeStyle.h2, { color: colors.text }]}>
                Confirm Post Settings
              </AppText>
              <TouchableOpacity
                onPress={() => setShowConfirmSheet(false)}
                className="w-8.5 h-8.5 rounded-[17px] items-center justify-center bg-input-background"
              >
                <X color={colors.text} size={18} />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerClassName="px-5 pb-4"
            >
              {/* Post To */}
              <AppText
                style={[
                  typeStyle.label,
                  { color: colors.textMuted, marginBottom: 8 },
                ]}
              >
                POST TO
              </AppText>
              {families.length === 0 ? (
                <AppText
                  style={[
                    typeStyle.body,
                    { color: colors.textMuted, marginBottom: 16 },
                  ]}
                >
                  You're not a member of any family yet.
                </AppText>
              ) : (
                <View className="flex-row flex-wrap gap-2 mb-4.5">
                  {families.map((f) => (
                    <Chip
                      key={f._id}
                      active={familyId === f._id}
                      label={f.familyName}
                      onPress={() => {
                        setFamilyId(f._id);
                        setAssignedTo(null);
                        setSharedWith([]);
                        setGroupFamilyIds((prev) =>
                          prev.filter((id) => id !== f._id),
                        );
                      }}
                    />
                  ))}
                </View>
              )}

              {/* Visibility */}
              <AppText
                style={[
                  typeStyle.label,
                  { color: colors.textMuted, marginBottom: 8 },
                ]}
              >
                VISIBILITY
              </AppText>
              <View className="flex-row flex-wrap gap-2">
                {VISIBILITY_OPTIONS.map((opt) => (
                  <Chip
                    key={opt.value}
                    active={visibility === opt.value}
                    label={opt.label}
                    icon={opt.icon}
                    onPress={() => setVisibility(opt.value)}
                  />
                ))}
              </View>

              {visibility === "family_group" && (
                <View className="mt-3.5">
                  <AppText
                    style={[
                      typeStyle.caption,
                      { color: colors.textMuted, marginBottom: 8 },
                    ]}
                  >
                    Also share with these families:
                  </AppText>
                  <View className="flex-row flex-wrap gap-2">
                    {otherFamilies.length === 0 ? (
                      <AppText
                        style={[typeStyle.caption, { color: colors.textMuted }]}
                      >
                        You need to be in more than one family to use Family
                        Group.
                      </AppText>
                    ) : (
                      otherFamilies.map((f) => (
                        <Chip
                          key={f._id}
                          active={groupFamilyIds.includes(f._id)}
                          label={f.familyName}
                          onPress={() => toggleGroupFamily(f._id)}
                        />
                      ))
                    )}
                  </View>
                </View>
              )}
            </ScrollView>

            <View
              className="flex-row gap-3 px-5 pt-3.5 pb-6 border-t border-border"
            >
              <TouchableOpacity
                onPress={() => setShowConfirmSheet(false)}
                className="flex-1 border rounded-[14px] py-3.5 items-center justify-center bg-input-background border-border"
              >
                <AppText
                  style={[typeStyle.bodyMedium, { color: colors.text }]}
                >
                  Cancel
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleConfirmSubmit}
                disabled={isSubmitting || !familyId}
                className={`flex-[1.5] rounded-[14px] py-3.5 flex-row items-center justify-center bg-primary ${(isSubmitting || !familyId) ? "opacity-60" : "opacity-100"}`}
              >
                <Check color={colors.primaryText} size={18} />
                <AppText
                  style={[
                    typeStyle.bodyMedium,
                    { color: colors.primaryText, marginLeft: 8 },
                  ]}
                >
                  Post Now
                </AppText>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  textarea: { textAlignVertical: "top" },
});

export default CreatePostPage;
