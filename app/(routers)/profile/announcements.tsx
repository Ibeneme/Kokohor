import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  Switch,
  ActivityIndicator,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ThemedDateTimePicker } from "@/src/ui/ThemedDateTimePicker";
import { ChevronLeft, Plus, Trash2, Calendar, Check } from "lucide-react-native";
import { useSelector } from "react-redux";
import { RootState } from "@/src/redux/store";
import { AppText } from "@/src/ui/AppText";
import { TextInput } from "@/src/ui/TextInput";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import { appAlert } from "@/src/ui/Dialog";
import {
  Announcement,
  AnnouncementType,
  listAnnouncements,
  createAnnouncement,
  deleteAnnouncement,
  updateAnnouncement,
} from "@/src/services/announcements";

const TYPES: { value: AnnouncementType; label: string }[] = [
  { value: "announcement", label: "Announcement" },
  { value: "warning", label: "Warning" },
  { value: "info", label: "Info" },
  { value: "maintenance", label: "Maintenance" },
  { value: "custom", label: "Custom" },
];

const BG_SWATCHES = ["#FFD000", "#EF4444", "#3B82F6", "#10B981", "#111827", "#F59E0B"];
const TEXT_SWATCHES = ["#1A1A1A", "#FFFFFF"];

const fmt = (d: Date) =>
  `${d.toLocaleDateString()} ${d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  })}`;

export default function AnnouncementsScreen() {
  const styles = useStyles();
  const tc = useTheme().colors;
  const router = useRouter();
  const user = useSelector((s: RootState) => s.user.user);

  const [items, setItems] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [composing, setComposing] = useState(false);
  const [saving, setSaving] = useState(false);

  // Composer state
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [type, setType] = useState<AnnouncementType>("announcement");
  const [customType, setCustomType] = useState("");
  const [startDate, setStartDate] = useState(() => new Date());
  const [deadline, setDeadline] = useState(
    () => new Date(Date.now() + 24 * 60 * 60 * 1000)
  );
  const [isClosable, setIsClosable] = useState(true);
  const [backgroundColor, setBackgroundColor] = useState("#FFD000");
  const [textColor, setTextColor] = useState("#1A1A1A");
  const [picking, setPicking] = useState<null | "start" | "end">(null);

  const load = useCallback(() => {
    setLoading(true);
    listAnnouncements()
      .then(setItems)
      .catch((err) => {
        if (err?.response?.status === 403) setForbidden(true);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  const resetComposer = () => {
    setTitle("");
    setMessage("");
    setType("announcement");
    setCustomType("");
    setStartDate(new Date());
    setDeadline(new Date(Date.now() + 24 * 60 * 60 * 1000));
    setIsClosable(true);
    setBackgroundColor("#FFD000");
    setTextColor("#1A1A1A");
  };

  const submit = async () => {
    if (!message.trim()) {
      appAlert("Message required", "Write the announcement message first.");
      return;
    }
    if (type === "custom" && !customType.trim()) {
      appAlert("Label required", "Give your custom type a label.");
      return;
    }
    if (deadline <= startDate) {
      appAlert("Check the dates", "The deadline must be after the start date.");
      return;
    }
    setSaving(true);
    try {
      const created = await createAnnouncement({
        title: title.trim(),
        message: message.trim(),
        type,
        customType: customType.trim(),
        startDate,
        deadline,
        isClosable,
        backgroundColor,
        textColor,
      });
      setItems((prev) => [created, ...prev]);
      setComposing(false);
      resetComposer();
    } catch (err: any) {
      appAlert(
        "Couldn't publish",
        err?.response?.data?.message || "Please try again."
      );
    } finally {
      setSaving(false);
    }
  };

  const remove = (a: Announcement) => {
    appAlert("Delete announcement?", "This removes it for everyone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteAnnouncement(a._id);
            setItems((prev) => prev.filter((x) => x._id !== a._id));
          } catch {
            appAlert("Couldn't delete", "Please try again.");
          }
        },
      },
    ]);
  };

  const toggleActive = async (a: Announcement) => {
    try {
      const updated = await updateAnnouncement(a._id, { isActive: !a.isActive });
      setItems((prev) => prev.map((x) => (x._id === a._id ? updated : x)));
    } catch {
      appAlert("Couldn't update", "Please try again.");
    }
  };

  const Header = (
    <View style={styles.headerRow}>
      <TouchableOpacity
        onPress={() => (composing ? setComposing(false) : router.back())}
        style={styles.backBtn}
      >
        <ChevronLeft size={24} color={tc.text} />
      </TouchableOpacity>
      <AppText type="bold" style={styles.headerTitle}>
        {composing ? "New Announcement" : "Announcements"}
      </AppText>
      {!composing && !forbidden ? (
        <TouchableOpacity
          onPress={() => setComposing(true)}
          style={styles.addBtn}
          accessibilityLabel="New announcement"
        >
          <Plus size={20} color="#1A1A1A" />
        </TouchableOpacity>
      ) : (
        <View style={{ width: 40 }} />
      )}
    </View>
  );

  if (forbidden) {
    return (
      <SafeAreaView style={styles.container}>
        {Header}
        <View style={styles.emptyWrap}>
          <AppText type="bold" style={styles.emptyTitle}>
            Not authorized
          </AppText>
          <AppText style={styles.emptyText}>
            Announcements can only be posted by the Kokohor admin accounts.
          </AppText>
        </View>
      </SafeAreaView>
    );
  }

  if (composing) {
    return (
      <SafeAreaView style={styles.container}>
        {Header}
        <ScrollView
          contentContainerStyle={styles.form}
          keyboardShouldPersistTaps="handled"
        >
          {/* Live preview of the banner */}
          <AppText style={styles.label}>PREVIEW</AppText>
          <View style={[styles.preview, { backgroundColor }]}>
            <AppText type="bold" style={[styles.previewTag, { color: textColor }]}>
              {(type === "custom" ? customType || "custom" : type).toUpperCase()}
            </AppText>
            {!!title.trim() && (
              <AppText type="bold" style={[styles.previewTitle, { color: textColor }]}>
                {title}
              </AppText>
            )}
            <AppText style={[styles.previewMsg, { color: textColor }]}>
              {message.trim() || "Your announcement message appears here."}
            </AppText>
          </View>

          <AppText style={styles.label}>TITLE (OPTIONAL)</AppText>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Scheduled maintenance"
            placeholderTextColor={tc.placeholder}
            style={styles.input}
          />

          <AppText style={styles.label}>MESSAGE</AppText>
          <TextInput
            value={message}
            onChangeText={setMessage}
            placeholder="What do you want everyone to know?"
            placeholderTextColor={tc.placeholder}
            style={[styles.input, styles.inputMultiline]}
            multiline
          />

          <AppText style={styles.label}>TYPE</AppText>
          <View style={styles.chipRow}>
            {TYPES.map((t) => (
              <TouchableOpacity
                key={t.value}
                onPress={() => setType(t.value)}
                style={[styles.chip, type === t.value && styles.chipActive]}
              >
                <AppText
                  style={[styles.chipText, type === t.value && styles.chipTextActive]}
                >
                  {t.label}
                </AppText>
              </TouchableOpacity>
            ))}
          </View>
          {type === "custom" && (
            <TextInput
              value={customType}
              onChangeText={setCustomType}
              placeholder="Custom label (e.g. Event)"
              placeholderTextColor={tc.placeholder}
              style={styles.input}
            />
          )}

          <AppText style={styles.label}>SCHEDULE</AppText>
          <TouchableOpacity style={styles.dateRow} onPress={() => setPicking("start")}>
            <Calendar size={17} color={tc.textMuted} />
            <AppText style={styles.dateLabel}>Starts</AppText>
            <AppText style={styles.dateValue}>{fmt(startDate)}</AppText>
          </TouchableOpacity>
          <TouchableOpacity style={styles.dateRow} onPress={() => setPicking("end")}>
            <Calendar size={17} color={tc.textMuted} />
            <AppText style={styles.dateLabel}>Deadline</AppText>
            <AppText style={styles.dateValue}>{fmt(deadline)}</AppText>
          </TouchableOpacity>
          {picking && (
            <ThemedDateTimePicker
              value={picking === "start" ? startDate : deadline}
              mode="datetime"
              display={Platform.OS === "ios" ? "spinner" : "default"}
              onChange={(_e, date) => {
                setPicking(Platform.OS === "ios" ? picking : null);
                if (!date) {
                  setPicking(null);
                  return;
                }
                if (picking === "start") setStartDate(date);
                else setDeadline(date);
                if (Platform.OS !== "ios") setPicking(null);
              }}
            />
          )}
          {Platform.OS === "ios" && picking && (
            <TouchableOpacity style={styles.doneBtn} onPress={() => setPicking(null)}>
              <AppText type="bold" style={{ color: tc.primary }}>
                Done
              </AppText>
            </TouchableOpacity>
          )}

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <AppText type="bold" style={styles.switchTitle}>
                Users can dismiss
              </AppText>
              <AppText style={styles.switchDesc}>
                Off = the banner can't be closed and stays until the deadline.
              </AppText>
            </View>
            <Switch
              value={isClosable}
              onValueChange={setIsClosable}
              trackColor={{ true: tc.primary, false: tc.border }}
            />
          </View>

          <AppText style={styles.label}>BACKGROUND COLOUR</AppText>
          <View style={styles.chipRow}>
            {BG_SWATCHES.map((color) => (
              <TouchableOpacity
                key={color}
                onPress={() => setBackgroundColor(color)}
                style={[
                  styles.swatch,
                  { backgroundColor: color },
                  backgroundColor === color && styles.swatchActive,
                ]}
              >
                {backgroundColor === color && <Check size={15} color="#FFFFFF" />}
              </TouchableOpacity>
            ))}
          </View>

          <AppText style={styles.label}>TEXT COLOUR</AppText>
          <View style={styles.chipRow}>
            {TEXT_SWATCHES.map((color) => (
              <TouchableOpacity
                key={color}
                onPress={() => setTextColor(color)}
                style={[
                  styles.swatch,
                  { backgroundColor: color },
                  textColor === color && styles.swatchActive,
                ]}
              />
            ))}
          </View>

          <TouchableOpacity
            style={[styles.primaryBtn, saving && { opacity: 0.6 }]}
            onPress={submit}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator color="#1A1A1A" />
            ) : (
              <AppText type="bold" style={styles.primaryBtnText}>
                Publish Announcement
              </AppText>
            )}
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {Header}
      {loading ? (
        <ActivityIndicator color={tc.primary} style={{ marginTop: 40 }} />
      ) : items.length === 0 ? (
        <View style={styles.emptyWrap}>
          <AppText type="bold" style={styles.emptyTitle}>
            No announcements yet
          </AppText>
          <AppText style={styles.emptyText}>
            Tap + to post a banner everyone will see.
          </AppText>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          {items.map((a) => {
            const now = Date.now();
            const live =
              a.isActive &&
              new Date(a.startDate).getTime() <= now &&
              new Date(a.deadline).getTime() > now;
            return (
              <View key={a._id} style={styles.card}>
                <View style={[styles.cardStripe, { backgroundColor: a.backgroundColor }]} />
                <View style={{ flex: 1 }}>
                  <View style={styles.cardTop}>
                    <AppText type="bold" style={styles.cardTag}>
                      {(a.displayType || a.type).toUpperCase()}
                    </AppText>
                    <View
                      style={[
                        styles.statusPill,
                        { backgroundColor: live ? "#10B981" : tc.border },
                      ]}
                    >
                      <AppText style={styles.statusText}>
                        {live ? "LIVE" : a.isActive ? "SCHEDULED" : "OFF"}
                      </AppText>
                    </View>
                  </View>
                  {!!a.title && (
                    <AppText type="bold" style={styles.cardTitle}>
                      {a.title}
                    </AppText>
                  )}
                  <AppText style={styles.cardMsg} numberOfLines={3}>
                    {a.message}
                  </AppText>
                  <AppText style={styles.cardMeta}>
                    {fmt(new Date(a.startDate))} → {fmt(new Date(a.deadline))}
                    {a.isClosable ? " · dismissible" : " · forced"}
                  </AppText>
                  <View style={styles.cardActions}>
                    <TouchableOpacity onPress={() => toggleActive(a)} hitSlop={6}>
                      <AppText type="bold" style={{ color: tc.primary, fontSize: 13 }}>
                        {a.isActive ? "Turn off" : "Turn on"}
                      </AppText>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => remove(a)} hitSlop={6}>
                      <Trash2 size={16} color={tc.danger} />
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            );
          })}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const useStyles = makeThemedStyles((c) => ({
  container: { flex: 1, backgroundColor: c.background },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  backBtn: { padding: 8, width: 40 },
  headerTitle: { fontSize: 17, color: c.text },
  addBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: c.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  form: { padding: 16, paddingBottom: 48 },
  label: {
    fontSize: 11,
    letterSpacing: 1,
    color: c.textMuted,
    marginTop: 18,
    marginBottom: 8,
  },
  input: {
    backgroundColor: c.inputBackground,
    color: c.text,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14.5,
  },
  inputMultiline: { minHeight: 92, textAlignVertical: "top" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  chipActive: { backgroundColor: c.primary, borderColor: c.primary },
  chipText: { fontSize: 13, color: c.text },
  chipTextActive: { color: "#1A1A1A" },
  swatch: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
  },
  swatchActive: { borderWidth: 3, borderColor: c.primary },
  preview: {
    borderRadius: 14,
    padding: 14,
  },
  previewTag: { fontSize: 10.5, letterSpacing: 1 },
  previewTitle: { fontSize: 14, marginTop: 3 },
  previewMsg: { fontSize: 13, marginTop: 2, lineHeight: 18 },
  dateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    marginBottom: 8,
  },
  dateLabel: { fontSize: 14, color: c.textMuted, flex: 1 },
  dateValue: { fontSize: 13.5, color: c.text },
  doneBtn: { alignSelf: "flex-end", padding: 10 },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 18,
  },
  switchTitle: { fontSize: 14.5, color: c.text },
  switchDesc: { fontSize: 12, color: c.textMuted, marginTop: 2 },
  primaryBtn: {
    backgroundColor: c.primary,
    height: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 26,
  },
  primaryBtnText: { color: "#1A1A1A", fontSize: 15 },
  emptyWrap: { alignItems: "center", paddingHorizontal: 40, marginTop: 60 },
  emptyTitle: { fontSize: 16, color: c.text, marginBottom: 6 },
  emptyText: { fontSize: 13.5, color: c.textMuted, textAlign: "center", lineHeight: 19 },
  card: {
    flexDirection: "row",
    gap: 12,
    backgroundColor: c.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    padding: 14,
    marginBottom: 12,
    overflow: "hidden",
  },
  cardStripe: { width: 5, borderRadius: 3 },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardTag: { fontSize: 10.5, letterSpacing: 1, color: c.textMuted, flex: 1 },
  statusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  statusText: { fontSize: 9.5, color: "#FFFFFF", letterSpacing: 0.5 },
  cardTitle: { fontSize: 14.5, color: c.text, marginTop: 4 },
  cardMsg: { fontSize: 13.5, color: c.textSecondary, marginTop: 2, lineHeight: 19 },
  cardMeta: { fontSize: 11.5, color: c.textMuted, marginTop: 8 },
  cardActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 12,
  },
}));
