// Browser stand-in for @react-native-community/datetimepicker.
import React, { useState } from "react";

const TYPES = { date: "date", time: "time", datetime: "datetime-local" };
const pad = (n, len = 2) => String(n).padStart(len, "0");

/** Local date → the string an <input> of this mode expects. */
const format = (d, mode) => {
  const date = `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return mode === "date" ? date : mode === "time" ? time : `${date}T${time}`;
};

/** What was typed → a Date; keeps the part of `base` the mode doesn't edit. */
const parse = (text, mode, base) => {
  const d = new Date(base);
  const [date, time] = mode === "time" ? [null, text] : text.split("T");
  if (date) {
    const [y, m, day] = date.split("-").map(Number);
    d.setFullYear(y, m - 1, day);
  }
  if (time) {
    const [h, min] = time.split(":").map(Number);
    d.setHours(h, min, 0, 0);
  }
  return d;
};

export default function DateTimePicker({
  value, mode = "date", onChange, minimumDate, maximumDate, themeVariant, textColor, testID,
}) {
  const [text, setText] = useState(() => format(value, mode));
  const bound = (d) => (d && mode !== "time" ? format(d, mode) : undefined);
  return (
    <input
      type={TYPES[mode]}
      aria-label={mode === "time" ? "Time" : "Date"}
      data-testid={testID}
      autoFocus
      value={text}
      min={bound(minimumDate)}
      max={bound(maximumDate)}
      onChange={(e) => {
        const next = e.target.value;
        setText(next);
        // Screens close the picker on the first change, so skip the
        // half-typed years ("0002") and out-of-range dates a browser reports.
        if (!next || !e.target.validity.valid) return;
        const d = parse(next, mode, value);
        if (d.getFullYear() >= 1000) onChange?.({ type: "set", nativeEvent: {} }, d);
      }}
      style={{
        font: "inherit", fontSize: 16, padding: 12, margin: 8, borderRadius: 12,
        border: "1px solid rgba(128,128,128,.4)", background: "transparent",
        color: textColor, colorScheme: themeVariant,
      }}
    />
  );
}
