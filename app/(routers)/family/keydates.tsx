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
      <View className={`flex-row bg-card rounded-[16px] p-4 mb-3 border border-border ${isPast ? "opacity-70" : ""}`}>
        <View className="w-15.5 h-15.5 bg-primary rounded-[12px] justify-center items-center mr-3.5">
          <AppText className="text-[12px] text-primary-text tracking-[0.5px]" type="bold">
            {date.toLocaleString("en-GB", { month: "short" }).toUpperCase()}
          </AppText>
          <AppText className="text-[24px] text-primary-text leading-[28px]" type="bold">
            {date.getDate()}
          </AppText>
        </View>

        <View className="flex-1 justify-center">
          <View className="flex-row items-center gap-1.5 mb-1">
            <AppText type="bold" className="text-[17px] text-text shrink" numberOfLines={2}>
              {item.title}
            </AppText>
            {isPrivate && <Lock size={14} color={colors.primary} />}
          </View>

          <View className="flex-row items-center mt-1 gap-1.5">
            <Clock size={15} color={colors.textMuted} />
            <AppText className="text-[13.5px] text-text-muted shrink">
              {date.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
              {" · "}
              {date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </AppText>
          </View>

          {item.metadata?.place ? (
            <View className="flex-row items-center mt-1 gap-1.5">
              <MapPin size={15} color={colors.textMuted} />
              <AppText className="text-[13.5px] text-text-muted shrink" numberOfLines={1}>
                {item.metadata.place}
              </AppText>
            </View>
          ) : null}

          {item.description ? (
            <AppText className="text-[14px] text-text-secondary mt-2 leading-[20px]" numberOfLines={3}>
              {item.description}
            </AppText>
          ) : null}

          {!!author && <AppText className="text-[12px] text-text-muted mt-2">Added by {item.isOwner ? "you" : author}</AppText>}

          {MEETINGS && item.metadata?.meeting && filterMode === "upcoming" && (
            <TouchableOpacity
              className="flex-row items-center gap-1.5 bg-primary px-4 py-[11px] rounded-[12px] mt-2.5 self-start"
              onPress={() => openMeeting(item)}
              disabled={!!openingId}
              accessibilityRole="button"
            >
              <Phone size={16} color={colors.primaryText} />
              <AppText type="bold" className="text-primary-text text-[14px]">
                {openingId === item._id ? "Opening..." : item.isOwner ? "Start meeting" : "Join meeting"}
              </AppText>
            </TouchableOpacity>
          )}
        </View>

        {(canEditItem || canDeleteItem) && (
          <View className="justify-between items-center pl-2 gap-4.5">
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
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <View className="flex-row items-center justify-between px-4 py-3.5 bg-surface border-b border-b-divider">
        <TouchableOpacity onPress={() => router.back()} hitSlop={10}>
          <ChevronLeft size={28} color={colors.text} />
        </TouchableOpacity>
        <AppText type="bold" className="text-[20px] text-text">
          Key Dates
        </AppText>
        <TouchableOpacity onPress={openCreate} hitSlop={10}>
          <Plus size={24} color={colors.primary} />
        </TouchableOpacity>
      </View>

      <View className="flex-row mx-4 my-3 bg-surface-alt rounded-[12px] p-1">
        {(["upcoming", "past"] as const).map((m) => (
          <TouchableOpacity
            key={m}
            className={`flex-1 py-[11px] items-center rounded-[9px] ${filterMode === m ? "bg-card" : ""}`}
            onPress={() => setFilterMode(m)}
          >
            <AppText
              type={filterMode === m ? "bold" : "medium"}
              className={`text-[15px] ${filterMode === m ? "text-text" : "text-text-muted"}`}
            >
              {m === "upcoming" ? "Upcoming" : "Past"}
            </AppText>
          </TouchableOpacity>
        ))}
      </View>

      {showSpinner ? (
        <View className="flex-1 justify-center items-center">
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={filteredData}
          keyExtractor={(i: any) => i._id}
          renderItem={renderEventCard}
          contentContainerClassName={`px-4 pb-35 ${filteredData.length === 0 ? "grow" : ""}`}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          ListEmptyComponent={
            <View className="flex-1 justify-center items-center p-10 gap-3">
              <Calendar size={44} color={colors.border} />
              <AppText className="text-[15px] text-text-muted text-center leading-[22px]">
                {filterMode === "upcoming"
                  ? "No upcoming events yet.\nAdd birthdays, anniversaries and family gatherings."
                  : "No past events."}
              </AppText>
              {filterMode === "upcoming" && (
                <TouchableOpacity className="flex-row items-center gap-1.5 bg-primary px-4 py-[11px] rounded-[12px] mt-1" onPress={openCreate}>
                  <Plus size={18} color={colors.primaryText} />
                  <AppText type="bold" className="text-primary-text text-[14px]">
                    Add a key date
                  </AppText>
                </TouchableOpacity>
              )}
            </View>
          }
        />
      )}

      <TouchableOpacity className="absolute right-6 bottom-24 w-15.5 h-15.5 rounded-[31px] bg-primary justify-center items-center" onPress={openCreate} activeOpacity={0.85}>
        <Plus size={30} color={colors.primaryText} />
      </TouchableOpacity>

      {/* ── CREATE / EDIT SHEET ─────────────────────────────── */}
      <Modal visible={modalVisible} animationType="slide" transparent onRequestClose={closeModal}>
        <View className="flex-1 bg-overlay justify-end">
          <Pressable className="flex-1" onPress={closeModal} />
          <KeyboardAvoidingView behavior="padding" className={`${Platform.OS === "web" ? "max-h-[92%]" : ""}`}>
            <View className="bg-modal-background rounded-tl-[28px] rounded-tr-[28px] max-h-[92%] web:max-h-full" style={sheetBottomPadding(styles.modalContent, sheetInset)}>
              <View className="flex-row justify-between items-center px-6 py-4.5 border-b border-b-divider">
                <AppText type="bold" className="text-[20px] text-text">
                  {selectedItem ? "Edit Key Date" : "New Key Date"}
                </AppText>
                <TouchableOpacity onPress={closeModal} hitSlop={10}>
                  <X size={26} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              <ScrollView className="px-6 pt-1" keyboardShouldPersistTaps="handled">
                {MEETINGS && (
                  <View className="flex-row gap-2.5">
                    {[false, true].map((m) => (
                      <TouchableOpacity
                        key={String(m)}
                        className={`flex-1 border rounded-[12px] p-3 ${isMeeting === m ? "border-primary bg-primary" : "border-border bg-input-background"}`}
                        onPress={() => setIsMeeting(m)}
                        activeOpacity={0.85}
                      >
                        <AppText type="bold" className={`text-[14px] ${isMeeting === m ? "text-primary-text" : "text-text"}`}>
                          {m ? "Meeting" : "Event"}
                        </AppText>
                        <AppText className={`text-[11.5px] mt-[3px] ${isMeeting === m ? "text-primary-text" : "text-text-muted"}`}>
                          {m ? "A voice call the family joins" : "A birthday, reunion or other date"}
                        </AppText>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}

                <AppText type="bold" className="text-[14px] text-text-secondary mt-4.5 mb-2">
                  Event Title *
                </AppText>
                <TextInput
                  className={`bg-input-background border rounded-[12px] px-4 py-3.5 text-[16px] text-text ${!!titleError ? "border-danger" : "border-border"}`}
                  value={title}
                  onChangeText={(t) => {
                    setTitle(t);
                    if (titleError) setTitleError("");
                  }}
                  placeholder="Birthday, anniversary, reunion..."
                  placeholderTextColor={colors.placeholder}
                />
                {!!titleError && <AppText className="text-danger text-[12.5px] mt-1.5">{titleError}</AppText>}

                <AppText type="bold" className="text-[14px] text-text-secondary mt-4.5 mb-2">
                  Date & Time
                </AppText>
                <Pressable
                  className="flex-row items-center bg-input-background border border-border rounded-[12px] p-4 gap-3"
                  onPress={() =>
                    Platform.OS === "android" ? openAndroidDateTimePicker() : setShowIOSPicker((v) => !v)
                  }
                >
                  <Calendar size={20} color={colors.textMuted} />
                  <AppText className="text-[16px] text-text flex-1">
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
                  <View className={`${Platform.OS === "ios" ? "mt-2 rounded-[12px] border border-border bg-card overflow-hidden" : ""}`}>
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
                    <TouchableOpacity className="self-end px-4 py-2.5" onPress={() => setShowIOSPicker(false)}>
                      <AppText type="bold" className="text-primary">
                        Done
                      </AppText>
                    </TouchableOpacity>
                    )}
                  </View>
                )}

                <AppText type="bold" className="text-[14px] text-text-secondary mt-4.5 mb-2">
                  Location
                </AppText>
                <TextInput
                  className="bg-input-background border border-border rounded-[12px] px-4 py-3.5 text-[16px] text-text"
                  value={place}
                  onChangeText={setPlace}
                  placeholder="City, venue or online"
                  placeholderTextColor={colors.placeholder}
                />

                <AppText type="bold" className="text-[14px] text-text-secondary mt-4.5 mb-2">
                  Notes
                </AppText>
                <TextInput
                  className="bg-input-background border border-border rounded-[12px] px-4 py-3.5 text-[16px] text-text min-h-24 pt-3.5"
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
                <AppText type="bold" className="text-[14px] text-text-secondary mt-4.5 mb-2">
                  Who can see this
                </AppText>
                <View className="flex-row gap-2.5">
                  {VISIBILITY_OPTIONS.map((opt) => {
                    const active = visibility === opt.value;
                    return (
                      <TouchableOpacity
                        key={opt.value}
                        className={`flex-1 border rounded-[12px] p-3 ${active ? "border-primary bg-primary" : "border-border bg-input-background"}`}
                        onPress={() => setVisibility(opt.value)}
                        activeOpacity={0.85}
                      >
                        <AppText type="bold" className={`text-[14px] ${active ? "text-primary-text" : "text-text"}`}>
                          {opt.label}
                        </AppText>
                        <AppText className={`text-[11.5px] mt-[3px] ${active ? "text-primary-text" : "text-text-muted"}`}>
                          {opt.hint}
                        </AppText>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                  </>
                )}

                <TouchableOpacity
                  className={`mt-7 bg-primary rounded-[14px] py-[17px] items-center ${isSaving ? "opacity-60" : ""}`}
                  onPress={handleSave}
                  disabled={isSaving}
                >
                  {isSaving ? (
                    <ActivityIndicator color={colors.primaryText} />
                  ) : (
                    <AppText type="bold" className="text-primary-text text-[16px]">
                      {selectedItem ? "Update Event" : "Create Event"}
                    </AppText>
                  )}
                </TouchableOpacity>

                <View className="h-10" />
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const useStyles = makeThemedStyles((c) => ({
  modalContent: {
    backgroundColor: c.modalBackground,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    // Browsers measure this against the wrapper above, which has the 92%.
    maxHeight: Platform.OS === "web" ? "100%" : "92%",
  },
}));

export default KeyDatesPage;
