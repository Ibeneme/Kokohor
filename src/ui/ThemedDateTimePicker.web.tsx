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
  const styles = useStyles();
  const { colors } = useTheme();
  const ref = useRef<ScrollView>(null);
  useEffect(() => {
    // Start with the current value in the middle of the column.
    const index = items.findIndex((i) => i.value === selected);
    ref.current?.scrollTo({ y: Math.max(0, (index - 2) * ROW), animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <ScrollView ref={ref} style={styles.column} showsVerticalScrollIndicator={false}>
      {items.map((item) => {
        const on = item.value === selected;
        return (
          <TouchableOpacity
            key={item.value}
            accessibilityRole="button"
            accessibilityLabel={`${name} ${item.label}`}
            {...{ "aria-pressed": on }}
            onPress={() => onPick(item.value)}
            style={[styles.slot, on && { backgroundColor: colors.primary }]}
          >
            <AppText type={on ? "bold" : "medium"} style={{ color: on ? colors.primaryText : colors.text }}>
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
      <View testID={testID} style={styles.header}>
        <AppText style={{ fontSize: 13, color: colors.textMuted }}>
          {mode === "time" ? "Choose a time" : mode === "date" ? "Choose a date" : "Choose a date and time"}
        </AppText>
        <AppText type="bold" style={{ fontSize: 20 }}>
          {[withDate && dateText, withTime && timeText].filter(Boolean).join(", ")}
        </AppText>
      </View>

      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={sideBySide && { flexDirection: "row" }}>
        {withDate && (
          <View style={[styles.calendar, sideBySide && styles.calendarBeside]}>
            <View style={styles.nav}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={pickingYear ? "Back to days" : "Choose year"}
                style={styles.monthBtn}
                onPress={() => setPickingYear((v) => !v)}
              >
                <AppText type="bold" style={{ fontSize: 15 }}>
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
                    style={[styles.arrow, off && { opacity: 0.35 }]}
                    onPress={() => setMonth(to)}
                  >
                    <Icon size={18} color={colors.text} />
                  </TouchableOpacity>
                );
              })}
            </View>

            {pickingYear ? (
              <ScrollView
                style={{ height: 7 * 42 }}
                contentContainerStyle={styles.grid}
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
                      style={styles.year}
                      onPress={() => {
                        setMonth(new Date(y, month.getMonth(), 1));
                        setPickingYear(false);
                      }}
                    >
                      <View style={[styles.yearPill, on && { backgroundColor: colors.primary }]}>
                        <AppText type={on ? "bold" : "medium"} style={{ color: on ? colors.primaryText : colors.text }}>
                          {y}
                        </AppText>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : (
              <View style={[styles.grid, { height: 7 * 42 }]}>
                {range(7).map((i) => (
                  <View key={`w${i}`} style={styles.cell}>
                    <AppText style={{ fontSize: 12, color: colors.textMuted }}>
                      {/* 1 Jan 2023 was a Sunday. */}
                      {new Date(2023, 0, 1 + i).toLocaleDateString(undefined, { weekday: "short" }).slice(0, 2)}
                    </AppText>
                  </View>
                ))}
                {cells.map((day, i) => {
                  if (!day) return <View key={`e${i}`} style={styles.cell} />;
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
                      style={styles.cell}
                      onPress={() => pickDay(d)}
                    >
                      <View
                        style={[
                          styles.day,
                          isToday && { borderColor: colors.primary },
                          on && { backgroundColor: colors.primary },
                        ]}
                      >
                        <AppText
                          type={on || isToday ? "bold" : "medium"}
                          style={{ color: on ? colors.primaryText : colors.text, opacity: off ? 0.3 : 1 }}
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
          <View style={[styles.time, { height: sideBySide ? 354 : mode === "time" ? 220 : 150 }]}>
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
        <AppText style={{ paddingHorizontal: 20, paddingBottom: 4, fontSize: 13, color: colors.danger }}>
          {tooEarly ? "Choose a later time." : "Choose an earlier time."}
        </AppText>
      )}
      <View style={styles.footer}>
        {withDate && allowed(today) && (
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.textBtn}
            onPress={() => {
              pickDay(today);
              setMonth(new Date(today.getFullYear(), today.getMonth(), 1));
              setPickingYear(false);
            }}
          >
            <AppText type="bold">Today</AppText>
          </TouchableOpacity>
        )}
        <View style={{ flex: 1 }} />
        <TouchableOpacity accessibilityRole="button" style={styles.textBtn} onPress={cancel}>
          <AppText type="medium" style={{ color: colors.textMuted }}>Cancel</AppText>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Set"
          disabled={!valid}
          style={[styles.set, !valid && { opacity: 0.4 }]}
          onPress={() => onChange({ type: "set", nativeEvent: {} } as any, draft)}
        >
          <AppText type="bold" style={{ color: colors.primaryText }}>Set</AppText>
        </TouchableOpacity>
      </View>
    </PopupCard>
  );
}

export default ThemedDateTimePicker;

const useStyles = makeThemedStyles((c) => ({
  header: { gap: 4, paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: c.border },
  calendar: { padding: 14, paddingBottom: 6 },
  calendarBeside: { width: 330, borderRightWidth: 1, borderRightColor: c.border },
  nav: { flexDirection: "row", alignItems: "center", gap: 8, height: 40 },
  monthBtn: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 8, height: 40 },
  arrow: {
    width: 34, height: 34, borderRadius: 10, borderWidth: 1, borderColor: c.border,
    alignItems: "center", justifyContent: "center",
  },
  grid: { flexDirection: "row", flexWrap: "wrap", alignContent: "flex-start" },
  cell: { width: `${100 / 7}%`, height: 42, alignItems: "center", justifyContent: "center" },
  day: {
    width: 36, height: 36, borderRadius: 11, borderWidth: 1, borderColor: "transparent",
    alignItems: "center", justifyContent: "center",
  },
  year: { width: "25%", height: 42, alignItems: "center", justifyContent: "center" },
  yearPill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 11 },
  time: { flexGrow: 1, flexDirection: "row", gap: 6, padding: 14 },
  column: { flex: 1 },
  slot: { height: ROW, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  footer: {
    flexDirection: "row", alignItems: "center", gap: 6, padding: 12,
    borderTopWidth: 1, borderTopColor: c.border,
  },
  textBtn: { paddingHorizontal: 12, paddingVertical: 11 },
  set: { paddingHorizontal: 24, paddingVertical: 11, borderRadius: 12, backgroundColor: c.primary },
}));
