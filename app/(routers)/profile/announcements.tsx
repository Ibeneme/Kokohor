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
    <View className="flex-row items-center justify-between px-3 py-2.5">
      <TouchableOpacity
        onPress={() => (composing ? setComposing(false) : router.back())}
        className="p-2 w-10"
      >
        <ChevronLeft size={24} color={tc.text} />
      </TouchableOpacity>
      <AppText type="bold" className="text-[17px] text-text">
        {composing ? "New Announcement" : "Announcements"}
      </AppText>
      {!composing && !forbidden ? (
        <TouchableOpacity
          onPress={() => setComposing(true)}
          className="w-9 h-9 rounded-[18px] bg-primary items-center justify-center"
          accessibilityLabel="New announcement"
        >
          <Plus size={20} color="#1A1A1A" />
        </TouchableOpacity>
      ) : (
        <View className="w-10" />
      )}
    </View>
  );

  if (forbidden) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        {Header}
        <View className="items-center px-10 mt-15">
          <AppText type="bold" className="text-[16px] text-text mb-1.5">
            Not authorized
          </AppText>
          <AppText className="text-[13.5px] text-text-muted text-center leading-[19px]">
            Announcements can only be posted by the Kokohor admin accounts.
          </AppText>
        </View>
      </SafeAreaView>
    );
  }

  if (composing) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        {Header}
        <ScrollView
          contentContainerClassName="p-4 pb-12"
          keyboardShouldPersistTaps="handled"
        >
          {/* Live preview of the banner */}
          <AppText className="text-[11px] tracking-[1px] text-text-muted mt-4.5 mb-2">PREVIEW</AppText>
          <View className="rounded-[14px] p-3.5" style={{ backgroundColor }}>
            <AppText type="bold" className="text-[10.5px] tracking-[1px]" style={{ color: textColor }}>
              {(type === "custom" ? customType || "custom" : type).toUpperCase()}
            </AppText>
            {!!title.trim() && (
              <AppText type="bold" className="text-[14px] mt-[3px]" style={{ color: textColor }}>
                {title}
              </AppText>
            )}
            <AppText className="text-[13px] mt-0.5 leading-[18px]" style={{ color: textColor }}>
              {message.trim() || "Your announcement message appears here."}
            </AppText>
          </View>

          <AppText className="text-[11px] tracking-[1px] text-text-muted mt-4.5 mb-2">TITLE (OPTIONAL)</AppText>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Scheduled maintenance"
            placeholderTextColor={tc.placeholder}
            className="bg-input-background text-text rounded-[12px] px-3.5 py-[11px] text-[14.5px]"
          />

          <AppText className="text-[11px] tracking-[1px] text-text-muted mt-4.5 mb-2">MESSAGE</AppText>
          <TextInput
            value={message}
            onChangeText={setMessage}
            placeholder="What do you want everyone to know?"
            placeholderTextColor={tc.placeholder}
            className="bg-input-background text-text rounded-[12px] px-3.5 py-[11px] text-[14.5px] min-h-23"
            style={styles.inputMultiline}
            multiline
          />

          <AppText className="text-[11px] tracking-[1px] text-text-muted mt-4.5 mb-2">TYPE</AppText>
          <View className="flex-row flex-wrap gap-2">
            {TYPES.map((t) => (
              <TouchableOpacity
                key={t.value}
                onPress={() => setType(t.value)}
                className={`px-[13px] py-2 rounded-[12px] border ${type === t.value ? "border-primary bg-primary" : "border-border bg-surface"}`}
              >
                <AppText
                  className={`text-[13px] ${type === t.value ? "text-[#1A1A1A]" : "text-text"}`}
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
              className="bg-input-background text-text rounded-[12px] px-3.5 py-[11px] text-[14.5px]"
            />
          )}

          <AppText className="text-[11px] tracking-[1px] text-text-muted mt-4.5 mb-2">SCHEDULE</AppText>
          <TouchableOpacity className="flex-row items-center gap-2.5 py-[13px] px-3.5 rounded-[12px] bg-surface border border-border mb-2" onPress={() => setPicking("start")}>
            <Calendar size={17} color={tc.textMuted} />
            <AppText className="text-[14px] text-text-muted flex-1">Starts</AppText>
            <AppText className="text-[13.5px] text-text">{fmt(startDate)}</AppText>
          </TouchableOpacity>
          <TouchableOpacity className="flex-row items-center gap-2.5 py-[13px] px-3.5 rounded-[12px] bg-surface border border-border mb-2" onPress={() => setPicking("end")}>
            <Calendar size={17} color={tc.textMuted} />
            <AppText className="text-[14px] text-text-muted flex-1">Deadline</AppText>
            <AppText className="text-[13.5px] text-text">{fmt(deadline)}</AppText>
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
            <TouchableOpacity className="self-end p-2.5" onPress={() => setPicking(null)}>
              <AppText type="bold" style={{ color: tc.primary }}>
                Done
              </AppText>
            </TouchableOpacity>
          )}

          <View className="flex-row items-center gap-3 mt-4.5">
            <View className="flex-1">
              <AppText type="bold" className="text-[14.5px] text-text">
                Users can dismiss
              </AppText>
              <AppText className="text-[12px] text-text-muted mt-0.5">
                Off = the banner can't be closed and stays until the deadline.
              </AppText>
            </View>
            <Switch
              value={isClosable}
              onValueChange={setIsClosable}
              trackColor={{ true: tc.primary, false: tc.border }}
            />
          </View>

          <AppText className="text-[11px] tracking-[1px] text-text-muted mt-4.5 mb-2">BACKGROUND COLOUR</AppText>
          <View className="flex-row flex-wrap gap-2">
            {BG_SWATCHES.map((color) => (
              <TouchableOpacity
                key={color}
                onPress={() => setBackgroundColor(color)}
                className={`w-9.5 h-9.5 rounded-[19px] items-center justify-center ${backgroundColor === color ? "border-3 border-primary" : "border border-border"}`}
                style={{ backgroundColor: color }}
              >
                {backgroundColor === color && <Check size={15} color="#FFFFFF" />}
              </TouchableOpacity>
            ))}
          </View>

          <AppText className="text-[11px] tracking-[1px] text-text-muted mt-4.5 mb-2">TEXT COLOUR</AppText>
          <View className="flex-row flex-wrap gap-2">
            {TEXT_SWATCHES.map((color) => (
              <TouchableOpacity
                key={color}
                onPress={() => setTextColor(color)}
                className={`w-9.5 h-9.5 rounded-[19px] items-center justify-center ${textColor === color ? "border-3 border-primary" : "border border-border"}`}
                style={{ backgroundColor: color }}
              />
            ))}
          </View>

          <TouchableOpacity
            className={`bg-primary h-13 rounded-[14px] items-center justify-center mt-6.5 ${saving ? "opacity-60" : ""}`}
            onPress={submit}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator color="#1A1A1A" />
            ) : (
              <AppText type="bold" className="text-[#1A1A1A] text-[15px]">
                Publish Announcement
              </AppText>
            )}
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      {Header}
      {loading ? (
        <ActivityIndicator color={tc.primary} style={{ marginTop: 40 }} />
      ) : items.length === 0 ? (
        <View className="items-center px-10 mt-15">
          <AppText type="bold" className="text-[16px] text-text mb-1.5">
            No announcements yet
          </AppText>
          <AppText className="text-[13.5px] text-text-muted text-center leading-[19px]">
            Tap + to post a banner everyone will see.
          </AppText>
        </View>
      ) : (
        <ScrollView contentContainerClassName="p-4 pb-10">
          {items.map((a) => {
            const now = Date.now();
            const live =
              a.isActive &&
              new Date(a.startDate).getTime() <= now &&
              new Date(a.deadline).getTime() > now;
            return (
              <View key={a._id} className="flex-row gap-3 bg-card rounded-[16px] border border-border p-3.5 mb-3 overflow-hidden">
                <View className="w-[5px] rounded-[3px]" style={{ backgroundColor: a.backgroundColor }} />
                <View className="flex-1">
                  <View className="flex-row items-center gap-2">
                    <AppText type="bold" className="text-[10.5px] tracking-[1px] text-text-muted flex-1">
                      {(a.displayType || a.type).toUpperCase()}
                    </AppText>
                    <View
                      className="px-2 py-[3px] rounded-[8px]"
                      style={{ backgroundColor: live ? "#10B981" : tc.border }}
                    >
                      <AppText className="text-[9.5px] text-white tracking-[0.5px]">
                        {live ? "LIVE" : a.isActive ? "SCHEDULED" : "OFF"}
                      </AppText>
                    </View>
                  </View>
                  {!!a.title && (
                    <AppText type="bold" className="text-[14.5px] text-text mt-1">
                      {a.title}
                    </AppText>
                  )}
                  <AppText className="text-[13.5px] text-text-secondary mt-0.5 leading-[19px]" numberOfLines={3}>
                    {a.message}
                  </AppText>
                  <AppText className="text-[11.5px] text-text-muted mt-2">
                    {fmt(new Date(a.startDate))} → {fmt(new Date(a.deadline))}
                    {a.isClosable ? " · dismissible" : " · forced"}
                  </AppText>
                  <View className="flex-row items-center justify-between mt-3">
                    <TouchableOpacity onPress={() => toggleActive(a)} hitSlop={6}>
                      <AppText type="bold" className="text-[13px]" style={{ color: tc.primary }}>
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
  inputMultiline: { textAlignVertical: "top" },
}));
