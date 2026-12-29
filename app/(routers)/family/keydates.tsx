import { fullName } from "@/src/utils/personName";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  FlatList,
  Platform,
  KeyboardAvoidingView,
  Pressable,
  RefreshControl,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { TextInput } from "@/src/ui/TextInput";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useDispatch, useSelector } from "react-redux";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  Plus,
  X,
  Edit3,
  Trash2,
  ChevronLeft,
  Calendar,
  MapPin,
  Clock,
  Lock,
  Phone,
} from "lucide-react-native";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { ThemedDateTimePicker } from "@/src/ui/ThemedDateTimePicker";
import { AppText } from "@/src/ui/AppText";
import { AppDispatch, RootState } from "@/src/redux/store";
import {
  fetchFamilyContent,
  createFamilyContent,
  updateFamilyContent,
  deleteFamilyContent,
} from "@/src/redux/slices/familyContentSlice";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { useGroupCall } from "@/src/contexts/GroupCallProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import { appAlert } from "@/src/ui/Dialog";
import { useModalBottomInset, sheetBottomPadding } from "@/src/hooks/useBottomInset";

const KEY_DATE = "Key Date";
// Meetings are key dates with `metadata.meeting`: only the website schedules
// and opens them, phones list them as a normal date and get rung at the start.
const MEETINGS = Platform.OS === "web";

// Server semantics (routes/kokohor/familyContent.js): "family" is visible to
// every member, "personal" only to the creator.
const VISIBILITY_OPTIONS = [
  { label: "Whole family", value: "family", hint: "Everyone in this family can see it" },
  { label: "Only me", value: "personal", hint: "A private reminder just for you" },
];

const normalizeVisibility = (v?: string) =>
  v === "personal" || v === "private" ? "personal" : "family";

/** Next full hour, so a new event doesn't default to "right now". */
const defaultEventDate = () => {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return d;
};

const KeyDatesPage = () => {
  const sheetInset = useModalBottomInset();
  const styles = useStyles();
  const { colors } = useTheme();
  const { familyId, isOwner, meeting } = useLocalSearchParams<{
    familyId: string;
    isOwner: string;
    meeting?: string;
  }>();
  const { callId, startGroupCall, joinGroupCall } = useGroupCall();
  const isFamilyOwner = isOwner === "true";
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();

  const { contents, loading } = useSelector((state: RootState) => state.familyContent);

  const [modalVisible, setModalVisible] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedItem, setSelectedItem] = useState<any>(null);
  const [filterMode, setFilterMode] = useState<"upcoming" | "past">("upcoming");

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [eventDate, setEventDate] = useState<Date>(defaultEventDate());
  const [place, setPlace] = useState("");
  const [visibility, setVisibility] = useState("family");
  const [isMeeting, setIsMeeting] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const startedMeetingRef = useRef<any>(null);
  const [titleError, setTitleError] = useState("");
  const [showIOSPicker, setShowIOSPicker] = useState(false);

  const load = useCallback(() => {
    if (familyId) return dispatch(fetchFamilyContent({ familyId, type: KEY_DATE }));
  }, [dispatch, familyId]);

  // Refetch whenever the screen regains focus (e.g. back from another module).
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  const resetForm = (item: any = null) => {
    setTitleError("");
    setShowIOSPicker(false);
    if (item) {
      setSelectedItem(item);
      setTitle(item.title || "");
      setDescription(item.description || "");
      const d = new Date(item.metadata?.eventDate);
      setEventDate(isNaN(d.getTime()) ? defaultEventDate() : d);
      setPlace(item.metadata?.place || "");
      setVisibility(normalizeVisibility(item.metadata?.visibility));
      setIsMeeting(!!item.metadata?.meeting);
    } else {
      setSelectedItem(null);
      setTitle("");
      setDescription("");
      setEventDate(defaultEventDate());
      setPlace("");
      setVisibility("family");
      setIsMeeting(false);
    }
  };

  const openCreate = () => {
    resetForm();
    setModalVisible(true);
  };

  // "Schedule for later" on the group call screen lands here.
  useEffect(() => {
    if (!MEETINGS || !meeting) return;
    setIsMeeting(true);
    setModalVisible(true);
  }, [meeting]);

  // Save the running call on the meeting so people who open it later can join.
  useEffect(() => {
    const item = startedMeetingRef.current;
    if (!callId || !item) return;
    startedMeetingRef.current = null;
    dispatch(updateFamilyContent({ id: item._id, metadata: { ...item.metadata, callId } }));
  }, [callId, dispatch]);

  const openMeeting = async (item: any) => {
    if (!familyId || openingId) return;
    setOpeningId(item._id);
    try {
      const latest = await dispatch(fetchFamilyContent({ familyId, type: KEY_DATE })).unwrap();
      const runningId = latest?.find((c: any) => c._id === item._id)?.metadata?.callId;
      if (runningId && (await joinGroupCall(runningId, [familyId]))) {
        router.push("/family/group-call" as any);
      } else if (item.isOwner) {
        startedMeetingRef.current = item;
        await startGroupCall({ familyIds: [familyId] });
      } else {
        appAlert(
          "Not started yet",
          `${fullName(item.creator, "The organiser")} starts this meeting. You will be rung when it begins.`
        );
      }
    } catch (e: any) {
      // A refused microphone has already been explained.
      if (typeof e === "string") appAlert("Error", e);
    } finally {
      setOpeningId(null);
    }
  };

  const openEdit = (item: any) => {
    resetForm(item);
    setModalVisible(true);
  };

  const closeModal = () => {
    if (isSaving) return;
    setModalVisible(false);
    setShowIOSPicker(false);
  };

  const openAndroidDateTimePicker = () => {
    DateTimePickerAndroid.open({
      value: eventDate,
      mode: "date",
      onChange: (event, selectedDate) => {
        if (event.type !== "set" || !selectedDate) return;
        const updated = new Date(eventDate);
        updated.setFullYear(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate());
        DateTimePickerAndroid.open({
          value: updated,
          mode: "time",
          is24Hour: true,
          onChange: (e, selectedTime) => {
            // Keep the picked date even if the time step is dismissed.
            if (e.type === "set" && selectedTime) {
              updated.setHours(selectedTime.getHours(), selectedTime.getMinutes(), 0, 0);
            }
            setEventDate(new Date(updated));
          },
        });
      },
    });
  };

  // Only Key Date items (the slice is shared with other content modules).
  const keyDates = useMemo(
    () =>
      (contents || []).filter(
        (item: any) =>
          (!item.contentType || item.contentType === KEY_DATE) &&
          !isNaN(new Date(item.metadata?.eventDate).getTime())
      ),
    [contents]
  );

  const filteredData = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return keyDates
      .filter((item: any) => {
        const d = new Date(item.metadata?.eventDate);
        return filterMode === "upcoming" ? d >= today : d < today;
      })
      .sort((a: any, b: any) => {
        const aTime = new Date(a.metadata?.eventDate).getTime();
        const bTime = new Date(b.metadata?.eventDate).getTime();
        return filterMode === "upcoming" ? aTime - bTime : bTime - aTime;
      });
  }, [keyDates, filterMode]);

  const handleSave = async () => {
    if (!title.trim()) {
      setTitleError("Please enter an event title");
      return;
    }
    if (!familyId) {
      appAlert("Error", "Missing family. Please go back and try again.");
      return;
    }

    setIsSaving(true);
    const payload = {
      familyId,
      contentType: KEY_DATE,
      title: title.trim(),
      description: description.trim(),
      metadata: {
        ...selectedItem?.metadata,
        eventDate: eventDate.toISOString(),
        place: place.trim() || (isMeeting ? "Kokohor call" : ""),
        visibility: isMeeting ? "family" : visibility,
        ...(MEETINGS && { meeting: isMeeting }),
      },
    };

    try {
      if (selectedItem) {
        await dispatch(updateFamilyContent({ id: selectedItem._id, ...payload })).unwrap();
      } else {
        await dispatch(createFamilyContent(payload)).unwrap();
        // Jump to the tab the new event belongs in.
        setFilterMode(eventDate >= new Date(new Date().setHours(0, 0, 0, 0)) ? "upcoming" : "past");
      }
      setModalVisible(false);
      resetForm();
    } catch (e: any) {
      appAlert("Error", typeof e === "string" ? e : "Could not save event");
    } finally {
      setIsSaving(false);
    }
  };

  const confirmDelete = (item: any) => {
    appAlert("Delete event?", `"${item.title}" will be removed for everyone.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await dispatch(deleteFamilyContent(item._id)).unwrap();
          } catch (e: any) {
            appAlert("Error", typeof e === "string" ? e : "Could not delete event");
          }
        },
      },
    ]);
  };

  const renderEventCard = ({ item }: { item: any }) => {
    const date = new Date(item.metadata?.eventDate);
    const isPast = date < new Date();
    const isPrivate = normalizeVisibility(item.metadata?.visibility) === "personal";
    const canEditItem = !!item.isOwner;
    const canDeleteItem = !!item.isOwner || isFamilyOwner;
    const author = item.creator ? fullName(item.creator, "") : "";

    return (
      <View style={[styles.eventCard, isPast && styles.eventCardPast]}>
        <View style={styles.dateBox}>
          <AppText style={styles.dateBoxMonth} type="bold">
            {date.toLocaleString("en-GB", { month: "short" }).toUpperCase()}
          </AppText>
          <AppText style={styles.dateBoxDay} type="bold">
            {date.getDate()}
          </AppText>
        </View>

        <View style={styles.eventInfo}>
          <View style={styles.titleRow}>
            <AppText type="bold" style={styles.eventTitle} numberOfLines={2}>
              {item.title}
            </AppText>
            {isPrivate && <Lock size={14} color={colors.primary} />}
          </View>

          <View style={styles.metaRow}>
            <Clock size={15} color={colors.textMuted} />
            <AppText style={styles.metaText}>
              {date.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
              {" · "}
              {date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </AppText>
          </View>

          {item.metadata?.place ? (
            <View style={styles.metaRow}>
              <MapPin size={15} color={colors.textMuted} />
              <AppText style={styles.metaText} numberOfLines={1}>
                {item.metadata.place}
              </AppText>
            </View>
          ) : null}

          {item.description ? (
            <AppText style={styles.eventDescription} numberOfLines={3}>
              {item.description}
            </AppText>
          ) : null}

          {!!author && <AppText style={styles.byText}>Added by {item.isOwner ? "you" : author}</AppText>}

          {MEETINGS && item.metadata?.meeting && filterMode === "upcoming" && (
            <TouchableOpacity
              style={[styles.emptyBtn, { alignSelf: "flex-start", marginTop: 10 }]}
              onPress={() => openMeeting(item)}
              disabled={!!openingId}
              accessibilityRole="button"
            >
              <Phone size={16} color={colors.primaryText} />
              <AppText type="bold" style={styles.emptyBtnText}>
                {openingId === item._id ? "Opening..." : item.isOwner ? "Start meeting" : "Join meeting"}
              </AppText>
            </TouchableOpacity>
          )}
        </View>

        {(canEditItem || canDeleteItem) && (
          <View style={styles.cardActions}>
            {canEditItem && (
              <TouchableOpacity hitSlop={12} onPress={() => openEdit(item)}>
                <Edit3 size={19} color={colors.primary} />
              </TouchableOpacity>
            )}
            {canDeleteItem && (
              <TouchableOpacity hitSlop={12} onPress={() => confirmDelete(item)}>
                <Trash2 size={18} color={colors.danger} />
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>
    );
  };

  const showSpinner = loading && keyDates.length === 0 && !refreshing;

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={10}>
          <ChevronLeft size={28} color={colors.text} />
        </TouchableOpacity>
        <AppText type="bold" style={styles.headerTitle}>
          Key Dates
        </AppText>
        <TouchableOpacity onPress={openCreate} hitSlop={10}>
          <Plus size={24} color={colors.primary} />
        </TouchableOpacity>
      </View>

      <View style={styles.filterContainer}>
        {(["upcoming", "past"] as const).map((m) => (
          <TouchableOpacity
            key={m}
            style={[styles.filterTab, filterMode === m && styles.filterTabActive]}
            onPress={() => setFilterMode(m)}
          >
            <AppText
              type={filterMode === m ? "bold" : "medium"}
              style={[styles.filterTabText, filterMode === m && styles.filterTabTextActive]}
            >
              {m === "upcoming" ? "Upcoming" : "Past"}
            </AppText>
          </TouchableOpacity>
        ))}
      </View>

      {showSpinner ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={filteredData}
          keyExtractor={(i: any) => i._id}
          renderItem={renderEventCard}
          contentContainerStyle={[styles.listContent, filteredData.length === 0 && { flexGrow: 1 }]}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Calendar size={44} color={colors.border} />
              <AppText style={styles.emptyText}>
                {filterMode === "upcoming"
                  ? "No upcoming events yet.\nAdd birthdays, anniversaries and family gatherings."
                  : "No past events."}
              </AppText>
              {filterMode === "upcoming" && (
                <TouchableOpacity style={styles.emptyBtn} onPress={openCreate}>
                  <Plus size={18} color={colors.primaryText} />
                  <AppText type="bold" style={styles.emptyBtnText}>
                    Add a key date
                  </AppText>
                </TouchableOpacity>
              )}
            </View>
          }
        />
      )}

      <TouchableOpacity style={styles.fab} onPress={openCreate} activeOpacity={0.85}>
        <Plus size={30} color={colors.primaryText} />
      </TouchableOpacity>

      {/* ── CREATE / EDIT SHEET ─────────────────────────────── */}
      <Modal visible={modalVisible} animationType="slide" transparent onRequestClose={closeModal}>
        <View style={styles.modalOverlay}>
          <Pressable style={{ flex: 1 }} onPress={closeModal} />
          <KeyboardAvoidingView behavior="padding" style={Platform.OS === "web" && { maxHeight: "92%" }}>
            <View style={[styles.modalContent, sheetBottomPadding(styles.modalContent, sheetInset)]}>
              <View style={styles.modalHeader}>
                <AppText type="bold" style={styles.modalTitle}>
                  {selectedItem ? "Edit Key Date" : "New Key Date"}
                </AppText>
                <TouchableOpacity onPress={closeModal} hitSlop={10}>
                  <X size={26} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.modalScroll} keyboardShouldPersistTaps="handled">
                {MEETINGS && (
                  <View style={styles.visibilityRow}>
                    {[false, true].map((m) => (
                      <TouchableOpacity
                        key={String(m)}
                        style={[styles.visibilityOption, isMeeting === m && styles.visibilityOptionActive]}
                        onPress={() => setIsMeeting(m)}
                        activeOpacity={0.85}
                      >
                        <AppText type="bold" style={[styles.visibilityLabel, isMeeting === m && { color: colors.primaryText }]}>
                          {m ? "Meeting" : "Event"}
                        </AppText>
                        <AppText style={[styles.visibilityHint, isMeeting === m && { color: colors.primaryText }]}>
                          {m ? "A voice call the family joins" : "A birthday, reunion or other date"}
                        </AppText>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}

                <AppText type="bold" style={styles.formLabel}>
                  Event Title *
                </AppText>
                <TextInput
                  style={[styles.input, !!titleError && { borderColor: colors.danger }]}
                  value={title}
                  onChangeText={(t) => {
                    setTitle(t);
                    if (titleError) setTitleError("");
                  }}
                  placeholder="Birthday, anniversary, reunion..."
                  placeholderTextColor={colors.placeholder}
                />
                {!!titleError && <AppText style={styles.errorText}>{titleError}</AppText>}

                <AppText type="bold" style={styles.formLabel}>
                  Date & Time
                </AppText>
                <Pressable
                  style={styles.datePickerTrigger}
                  onPress={() =>
                    Platform.OS === "android" ? openAndroidDateTimePicker() : setShowIOSPicker((v) => !v)
                  }
                >
                  <Calendar size={20} color={colors.textMuted} />
                  <AppText style={styles.dateText}>
                    {eventDate.toLocaleString([], {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </AppText>
                </Pressable>

                {Platform.OS !== "android" && showIOSPicker && (
                  <View style={Platform.OS === "ios" && styles.iosPickerBox}>
                    <ThemedDateTimePicker
                      value={eventDate}
                      mode="datetime"
                      display="inline"
                      onChange={(_, d) => {
                        if (d) setEventDate(d);
                        if (Platform.OS === "web") setShowIOSPicker(false);
                      }}
                    />
                    {Platform.OS === "ios" && (
                    <TouchableOpacity style={styles.iosDoneBtn} onPress={() => setShowIOSPicker(false)}>
                      <AppText type="bold" style={{ color: colors.primary }}>
                        Done
                      </AppText>
                    </TouchableOpacity>
                    )}
                  </View>
                )}

                <AppText type="bold" style={styles.formLabel}>
                  Location
                </AppText>
                <TextInput
                  style={styles.input}
                  value={place}
                  onChangeText={setPlace}
                  placeholder="City, venue or online"
                  placeholderTextColor={colors.placeholder}
                />

                <AppText type="bold" style={styles.formLabel}>
                  Notes
                </AppText>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  value={description}
                  onChangeText={setDescription}
                  placeholder="Anything the family should know..."
                  placeholderTextColor={colors.placeholder}
                  multiline
                  numberOfLines={4}
                  textAlignVertical="top"
                />

                {!isMeeting && (
                  <>
                <AppText type="bold" style={styles.formLabel}>
                  Who can see this
                </AppText>
                <View style={styles.visibilityRow}>
                  {VISIBILITY_OPTIONS.map((opt) => {
                    const active = visibility === opt.value;
                    return (
                      <TouchableOpacity
                        key={opt.value}
                        style={[styles.visibilityOption, active && styles.visibilityOptionActive]}
                        onPress={() => setVisibility(opt.value)}
                        activeOpacity={0.85}
                      >
                        <AppText type="bold" style={[styles.visibilityLabel, active && { color: colors.primaryText }]}>
                          {opt.label}
                        </AppText>
                        <AppText style={[styles.visibilityHint, active && { color: colors.primaryText }]}>
                          {opt.hint}
                        </AppText>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                  </>
                )}

                <TouchableOpacity
                  style={[styles.saveBtn, isSaving && styles.saveBtnDisabled]}
                  onPress={handleSave}
                  disabled={isSaving}
                >
                  {isSaving ? (
                    <ActivityIndicator color={colors.primaryText} />
                  ) : (
                    <AppText type="bold" style={styles.saveBtnText}>
                      {selectedItem ? "Update Event" : "Create Event"}
                    </AppText>
                  )}
                </TouchableOpacity>

                <View style={{ height: 40 }} />
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const useStyles = makeThemedStyles((c) => ({
  container: { flex: 1, backgroundColor: c.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: c.surface,
    borderBottomWidth: 1,
    borderBottomColor: c.divider,
  },
  headerTitle: { fontSize: 20, color: c.text },
  filterContainer: {
    flexDirection: "row",
    marginHorizontal: 16,
    marginVertical: 12,
    backgroundColor: c.surfaceAlt,
    borderRadius: 12,
    padding: 4,
  },
  filterTab: { flex: 1, paddingVertical: 11, alignItems: "center", borderRadius: 9 },
  filterTabActive: {
    backgroundColor: c.card,
  },
  filterTabText: { fontSize: 15, color: c.textMuted },
  filterTabTextActive: { color: c.text },
  listContent: { paddingHorizontal: 16, paddingBottom: 140 },
  eventCard: {
    flexDirection: "row",
    backgroundColor: c.card,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: c.border,
  },
  eventCardPast: { opacity: 0.7 },
  dateBox: {
    width: 62,
    height: 62,
    backgroundColor: c.primary,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 14,
  },
  dateBoxMonth: { fontSize: 12, color: c.primaryText, letterSpacing: 0.5 },
  dateBoxDay: { fontSize: 24, color: c.primaryText, lineHeight: 28 },
  eventInfo: { flex: 1, justifyContent: "center" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 },
  eventTitle: { fontSize: 17, color: c.text, flexShrink: 1 },
  metaRow: { flexDirection: "row", alignItems: "center", marginTop: 4, gap: 6 },
  metaText: { fontSize: 13.5, color: c.textMuted, flexShrink: 1 },
  eventDescription: { fontSize: 14, color: c.textSecondary, marginTop: 8, lineHeight: 20 },
  byText: { fontSize: 12, color: c.textMuted, marginTop: 8 },
  cardActions: { justifyContent: "space-between", alignItems: "center", paddingLeft: 8, gap: 18 },
  fab: {
    position: "absolute",
    right: 24,
    bottom: 96,
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: c.primary,
    justifyContent: "center",
    alignItems: "center",
  },
  modalOverlay: { flex: 1, backgroundColor: c.overlay, justifyContent: "flex-end" },
  modalContent: {
    backgroundColor: c.modalBackground,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    // Browsers measure this against the wrapper above, which has the 92%.
    maxHeight: Platform.OS === "web" ? "100%" : "92%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingVertical: 18,
    borderBottomWidth: 1,
    borderBottomColor: c.divider,
  },
  modalTitle: { fontSize: 20, color: c.text },
  modalScroll: { paddingHorizontal: 24, paddingTop: 4 },
  formLabel: { fontSize: 14, color: c.textSecondary, marginTop: 18, marginBottom: 8 },
  input: {
    backgroundColor: c.inputBackground,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: c.text,
  },
  errorText: { color: c.danger, fontSize: 12.5, marginTop: 6 },
  textArea: { minHeight: 96, paddingTop: 14 },
  datePickerTrigger: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.inputBackground,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 12,
    padding: 16,
    gap: 12,
  },
  dateText: { fontSize: 16, color: c.text, flex: 1 },
  iosPickerBox: {
    marginTop: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.card,
    overflow: "hidden",
  },
  iosDoneBtn: { alignSelf: "flex-end", paddingHorizontal: 16, paddingVertical: 10 },
  visibilityRow: { flexDirection: "row", gap: 10 },
  visibilityOption: {
    flex: 1,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.inputBackground,
    borderRadius: 12,
    padding: 12,
  },
  visibilityOptionActive: { backgroundColor: c.primary, borderColor: c.primary },
  visibilityLabel: { fontSize: 14, color: c.text },
  visibilityHint: { fontSize: 11.5, color: c.textMuted, marginTop: 3 },
  saveBtn: {
    marginTop: 28,
    backgroundColor: c.primary,
    borderRadius: 14,
    paddingVertical: 17,
    alignItems: "center",
  },
  saveBtnDisabled: { opacity: 0.6 },
  saveBtnText: { color: c.primaryText, fontSize: 16 },
  loadingContainer: { flex: 1, justifyContent: "center", alignItems: "center" },
  emptyContainer: { flex: 1, justifyContent: "center", alignItems: "center", padding: 40, gap: 12 },
  emptyText: { fontSize: 15, color: c.textMuted, textAlign: "center", lineHeight: 22 },
  emptyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: c.primary,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
    marginTop: 4,
  },
  emptyBtnText: { color: c.primaryText, fontSize: 14 },
}));

export default KeyDatesPage;
