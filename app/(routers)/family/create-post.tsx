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
      style={[
        styles.chip,
        {
          backgroundColor: active ? colors.primary : colors.inputBackground,
          borderColor: active ? colors.primary : colors.border,
        },
      ]}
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
      style={[styles.container, { backgroundColor: colors.background }]}
    >
      <View
        style={[
          styles.header,
          { borderColor: colors.border, backgroundColor: colors.surface },
        ]}
      >
        <TouchableOpacity
          onPress={() => router.back()}
          style={[
            styles.headerBtn,
            { backgroundColor: colors.inputBackground },
          ]}
        >
          <ArrowLeft color={colors.text} size={22} />
        </TouchableOpacity>
        <AppText style={[typeStyle.h2, { color: colors.text }]}>
          New Post
        </AppText>
        <TouchableOpacity
          onPress={openConfirmModal}
          disabled={isSubmitting}
          style={[styles.headerBtn, { backgroundColor: colors.primary }]}
        >
          {isSubmitting ? (
            <ActivityIndicator color={colors.primaryText} size="small" />
          ) : (
            <Check color={colors.primaryText} size={22} />
          )}
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 10 : 0}
      >
        <ScrollView
          contentContainerStyle={styles.scrollBody}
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
          <View style={styles.wrapRow}>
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
            style={[
              styles.input,
              {
                backgroundColor: colors.inputBackground,
                borderColor: colors.border,
                color: colors.text,
              },
            ]}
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
                style={[
                  styles.input,
                  styles.textarea,
                  {
                    backgroundColor: colors.inputBackground,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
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
              <View style={styles.wrapRow}>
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
                style={[
                  styles.dateBtn,
                  {
                    backgroundColor: colors.inputBackground,
                    borderColor: colors.border,
                  },
                ]}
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
              <View style={[styles.sectionHeaderRow, { marginTop: 16 }]}>
                <AppText style={[typeStyle.label, { color: colors.textMuted }]}>
                  OPTIONS
                </AppText>
                {options.length < 6 && (
                  <TouchableOpacity
                    onPress={addOption}
                    style={styles.addOptionBtn}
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
                <View key={i} style={styles.optionRow}>
                  <TextInput
                    style={[
                      styles.input,
                      {
                        flex: 1,
                        marginBottom: 0,
                        backgroundColor: colors.inputBackground,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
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
                      style={{ padding: 6 }}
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
                style={[
                  styles.dateBtn,
                  {
                    backgroundColor: colors.inputBackground,
                    borderColor: colors.border,
                  },
                ]}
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
              <View style={styles.wrapRow}>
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
              <View style={styles.wrapRow}>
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
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.inputBackground,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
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
              <View style={styles.wrapRow}>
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
              <View style={styles.wrapRow}>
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
                style={[
                  styles.mediaBtn,
                  {
                    backgroundColor: colors.inputBackground,
                    borderColor: colors.border,
                  },
                ]}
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
                  style={{ marginTop: 12 }}
                >
                  {images.map((img, i) => (
                    <View key={`${img.uri}-${i}`} style={styles.thumbWrapper}>
                      <Image
                        source={{ uri: img.uri }}
                        style={[
                          styles.thumb,
                          { backgroundColor: colors.border },
                        ]}
                        resizeMode="cover"
                      />
                      <TouchableOpacity
                        style={[
                          styles.removeImgBtn,
                          {
                            backgroundColor: colors.text,
                            borderColor: colors.surface,
                          },
                        ]}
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
          style={styles.sheetBackdrop}
          onPress={() => setShowConfirmSheet(false)}
        >
          <Pressable
            style={[
              styles.sheetContainer,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.sheetHandleRow}>
              <View
                style={[styles.sheetHandle, { backgroundColor: colors.border }]}
              />
            </View>

            <View style={styles.sheetHeader}>
              <AppText style={[typeStyle.h2, { color: colors.text }]}>
                Confirm Post Settings
              </AppText>
              <TouchableOpacity
                onPress={() => setShowConfirmSheet(false)}
                style={[
                  styles.sheetCloseBtn,
                  { backgroundColor: colors.inputBackground },
                ]}
              >
                <X color={colors.text} size={18} />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.sheetScroll}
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
                <View style={[styles.wrapRow, { marginBottom: 18 }]}>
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
              <View style={styles.wrapRow}>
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
                <View style={{ marginTop: 14 }}>
                  <AppText
                    style={[
                      typeStyle.caption,
                      { color: colors.textMuted, marginBottom: 8 },
                    ]}
                  >
                    Also share with these families:
                  </AppText>
                  <View style={styles.wrapRow}>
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
              style={[styles.sheetFooter, { borderColor: colors.border }]}
            >
              <TouchableOpacity
                onPress={() => setShowConfirmSheet(false)}
                style={[
                  styles.cancelSheetBtn,
                  {
                    backgroundColor: colors.inputBackground,
                    borderColor: colors.border,
                  },
                ]}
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
                style={[
                  styles.confirmSheetBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: isSubmitting || !familyId ? 0.6 : 1,
                  },
                ]}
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
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  headerBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollBody: { padding: 20, paddingBottom: 60 },
  wrapRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
    borderWidth: 1,
  },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    fontSize: 15,
  },
  textarea: { height: 140, textAlignVertical: "top" },
  dateBtn: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  addOptionBtn: { flexDirection: "row", alignItems: "center" },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
  },
  mediaBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  thumbWrapper: { marginRight: 12, position: "relative" },
  thumb: { width: 80, height: 80, borderRadius: 14 },
  removeImgBtn: {
    position: "absolute",
    top: -5,
    right: -5,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
  },
  sheetContainer: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    maxHeight: "82%",
  },
  sheetHandleRow: {
    alignItems: "center",
    paddingTop: 10,
    paddingBottom: 4,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  sheetCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetScroll: {
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  sheetFooter: {
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 24,
    borderTopWidth: 1,
  },
  cancelSheetBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmSheetBtn: {
    flex: 1.5,
    borderRadius: 14,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
});

export default CreatePostPage;
