import React, { useEffect, useRef, useState } from "react";
import { ScrollView, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { PopupCard } from "@/src/ui/PopupCard";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import type { ThemedDateTimePickerProps } from "./ThemedDateTimePicker";

/**
 * Browser version of the app's date/time picker: a calendar and time columns
 * in a card. Like Android's dialog it reports once, on Done ("set") or on
 * Cancel ("dismissed"), and the screen then stops rendering it.
 */

const ROW = 36;
const HOUR12 = !!new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12;
const pad = (n: number) => String(n).padStart(2, "0");
const range = (n: number, from = 0) => Array.from({ length: n }, (_, i) => i + from);
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

function Column({ name, items, selected, onPick }: {
  name: string;
  items: { value: number; label: string }[];
  selected: number;
  onPick: (value: number) => void;
}) {
  const ref = useRef<ScrollView>(null);
  useEffect(() => {
    // Start with the current value in the middle of the column.
    const index = items.findIndex((i) => i.value === selected);
    ref.current?.scrollTo({ y: Math.max(0, (index - 2) * ROW), animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <ScrollView ref={ref} className="flex-1" showsVerticalScrollIndicator={false}>
      {items.map((item) => {
        const on = item.value === selected;
        return (
          <TouchableOpacity
            key={item.value}
            accessibilityRole="button"
            accessibilityLabel={`${name} ${item.label}`}
            {...{ "aria-pressed": on }}
            onPress={() => onPick(item.value)}
            className={`h-9 rounded-[10px] items-center justify-center ${on ? "bg-primary" : ""}`}
          >
            <AppText type={on ? "bold" : "medium"} className={`${on ? "text-primary-text" : "text-text"}`}>
              {item.label}
            </AppText>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

export function ThemedDateTimePicker({
  value, onChange, mode = "date", minimumDate, maximumDate, testID,
}: ThemedDateTimePickerProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const [draft, setDraft] = useState(() => new Date(value));
  const [month, setMonth] = useState(() => new Date(value.getFullYear(), value.getMonth(), 1));
  const [pickingYear, setPickingYear] = useState(false);

  const withDate = mode !== "time";
  const withTime = mode !== "date";
  const sideBySide = mode === "datetime" && width >= 600;

  const min = minimumDate ? dayStart(minimumDate) : -Infinity;
  const max = maximumDate ? dayStart(maximumDate) : Infinity;
  const allowed = (d: Date) => dayStart(d) >= min && dayStart(d) <= max;
  const tooEarly = mode === "datetime" && !!minimumDate && draft < minimumDate;
  const tooLate = mode === "datetime" && !!maximumDate && draft > maximumDate;
  const valid = !withDate || (allowed(draft) && !tooEarly && !tooLate);

  const year = month.getFullYear();
  const today = new Date();
  const lastYear = maximumDate ? maximumDate.getFullYear() : today.getFullYear() + 20;
  const firstYear = minimumDate ? minimumDate.getFullYear() : today.getFullYear() - 120;
  const cells: (number | null)[] = [
    ...range(month.getDay()).map(() => null),
    ...range(new Date(year, month.getMonth() + 1, 0).getDate(), 1),
  ];

  const pickDay = (d: Date) => {
    const next = new Date(draft);
    next.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
    setDraft(next);
  };
  const setTime = (hours: number, minutes: number) => {
    const next = new Date(draft);
    next.setHours(hours, minutes, 0, 0);
    setDraft(next);
  };
  const cancel = () => onChange({ type: "dismissed", nativeEvent: {} } as any);

  const hours = draft.getHours();
  const pm = hours >= 12;
  const dateText = draft.toLocaleDateString(undefined, {
    weekday: "short", day: "numeric", month: "short", year: "numeric",
  });
  const timeText = draft.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  return (
    <PopupCard onClose={cancel} width={sideBySide ? 560 : withDate ? 348 : 300}>
      <View testID={testID} className="gap-1 px-5 py-4 border-b border-b-border">
        <AppText className="text-[13px] text-text-muted">
          {mode === "time" ? "Choose a time" : mode === "date" ? "Choose a date" : "Choose a date and time"}
        </AppText>
        <AppText type="bold" className="text-[20px]">
          {[withDate && dateText, withTime && timeText].filter(Boolean).join(", ")}
        </AppText>
      </View>

      <ScrollView className="shrink" contentContainerClassName={`${sideBySide ? "flex-row" : ""}`}>
        {withDate && (
          <View className={`p-3.5 pb-1.5 ${sideBySide ? "w-82.5 border-r border-r-border" : ""}`}>
            <View className="flex-row items-center gap-2 h-10">
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={pickingYear ? "Back to days" : "Choose year"}
                className="flex-1 flex-row items-center gap-1.5 pl-2 h-10"
                onPress={() => setPickingYear((v) => !v)}
              >
                <AppText type="bold" className="text-[15px]">
                  {month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
                </AppText>
                {pickingYear
                  ? <ChevronUp size={16} color={colors.textMuted} />
                  : <ChevronDown size={16} color={colors.textMuted} />}
              </TouchableOpacity>
              {!pickingYear && [-1, 1].map((step) => {
                const to = new Date(year, month.getMonth() + step, 1);
                const off = step < 0
                  ? new Date(year, month.getMonth(), 0).getTime() < min
                  : to.getTime() > max;
                const Icon = step < 0 ? ChevronLeft : ChevronRight;
                return (
                  <TouchableOpacity
                    key={step}
                    disabled={off}
                    accessibilityRole="button"
                    accessibilityLabel={step < 0 ? "Previous month" : "Next month"}
                    className={`w-8.5 h-8.5 rounded-[10px] border border-border items-center justify-center ${off ? "opacity-35" : ""}`}
                    onPress={() => setMonth(to)}
                  >
                    <Icon size={18} color={colors.text} />
                  </TouchableOpacity>
                );
              })}
            </View>

            {pickingYear ? (
              <ScrollView
                className="h-73.5"
                contentContainerClassName="flex-row flex-wrap content-start"
                ref={(node) => node?.scrollTo({ y: Math.max(0, Math.floor((lastYear - year) / 4) - 2) * 42, animated: false })}
              >
                {range(lastYear - firstYear + 1).map((i) => {
                  const y = lastYear - i;
                  const on = y === year;
                  return (
                    <TouchableOpacity
                      key={y}
                      accessibilityRole="button"
                      accessibilityLabel={`Year ${y}`}
                      {...{ "aria-pressed": on }}
                      className="w-[25%] h-10.5 items-center justify-center"
                      onPress={() => {
                        setMonth(new Date(y, month.getMonth(), 1));
                        setPickingYear(false);
                      }}
                    >
                      <View className={`px-3 py-[7px] rounded-[11px] ${on ? "bg-primary" : ""}`}>
                        <AppText type={on ? "bold" : "medium"} className={`${on ? "text-primary-text" : "text-text"}`}>
                          {y}
                        </AppText>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : (
              <View className="flex-row flex-wrap content-start h-73.5">
                {range(7).map((i) => (
                  <View key={`w${i}`} className="h-10.5 items-center justify-center" style={styles.cell}>
                    <AppText className="text-[12px] text-text-muted">
                      {/* 1 Jan 2023 was a Sunday. */}
                      {new Date(2023, 0, 1 + i).toLocaleDateString(undefined, { weekday: "short" }).slice(0, 2)}
                    </AppText>
                  </View>
                ))}
                {cells.map((day, i) => {
                  if (!day) return <View key={`e${i}`} className="h-10.5 items-center justify-center" style={styles.cell} />;
                  const d = new Date(year, month.getMonth(), day);
                  const on = dayStart(d) === dayStart(draft);
                  const isToday = dayStart(d) === dayStart(today);
                  const off = !allowed(d);
                  return (
                    <TouchableOpacity
                      key={day}
                      disabled={off}
                      accessibilityRole="button"
                      accessibilityLabel={d.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}
                      {...{ "aria-pressed": on }}
                      className="h-10.5 items-center justify-center"
                      style={styles.cell}
                      onPress={() => pickDay(d)}
                    >
                      <View
                        className={`w-9 h-9 rounded-[11px] border items-center justify-center ${isToday ? "border-primary" : "border-transparent"} ${on ? "bg-primary" : ""}`}
                      >
                        <AppText
                          type={on || isToday ? "bold" : "medium"}
                          className={`${on ? "text-primary-text" : "text-text"} ${off ? "opacity-30" : "opacity-100"}`}
                        >
                          {day}
                        </AppText>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>
        )}

        {withTime && (
          <View className="grow flex-row gap-1.5 p-3.5" style={{ height: sideBySide ? 354 : mode === "time" ? 220 : 150 }}>
            <Column
              name="Hour"
              selected={HOUR12 ? hours % 12 : hours}
              items={range(HOUR12 ? 12 : 24).map((h) => ({ value: h, label: pad(HOUR12 ? h || 12 : h) }))}
              onPick={(h) => setTime(HOUR12 ? h + (pm ? 12 : 0) : h, draft.getMinutes())}
            />
            <Column
              name="Minute"
              selected={draft.getMinutes()}
              items={range(60).map((m) => ({ value: m, label: pad(m) }))}
              onPick={(m) => setTime(hours, m)}
            />
            {HOUR12 && (
              <Column
                name="Half"
                selected={pm ? 1 : 0}
                items={[{ value: 0, label: "AM" }, { value: 1, label: "PM" }]}
                onPick={(half) => setTime((hours % 12) + half * 12, draft.getMinutes())}
              />
            )}
          </View>
        )}
      </ScrollView>

      {(tooEarly || tooLate) && (
        <AppText className="px-5 pb-1 text-[13px] text-danger">
          {tooEarly ? "Choose a later time." : "Choose an earlier time."}
        </AppText>
      )}
      <View className="flex-row items-center gap-1.5 p-3 border-t border-t-border">
        {withDate && allowed(today) && (
          <TouchableOpacity
            accessibilityRole="button"
            className="px-3 py-[11px]"
            onPress={() => {
              pickDay(today);
              setMonth(new Date(today.getFullYear(), today.getMonth(), 1));
              setPickingYear(false);
            }}
          >
            <AppText type="bold">Today</AppText>
          </TouchableOpacity>
        )}
        <View className="flex-1" />
        <TouchableOpacity accessibilityRole="button" className="px-3 py-[11px]" onPress={cancel}>
          <AppText type="medium" className="text-text-muted">Cancel</AppText>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Set"
          disabled={!valid}
          className={`px-6 py-[11px] rounded-[12px] bg-primary ${!valid ? "opacity-40" : ""}`}
          onPress={() => onChange({ type: "set", nativeEvent: {} } as any, draft)}
        >
          <AppText type="bold" className="text-primary-text">Set</AppText>
        </TouchableOpacity>
      </View>
    </PopupCard>
  );
}

export default ThemedDateTimePicker;

const useStyles = makeThemedStyles((c) => ({
  cell: { width: `${100 / 7}%` },
}));
