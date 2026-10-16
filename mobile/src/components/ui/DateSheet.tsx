import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";

import { useFormatter } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { Button } from "./Button";
import {
  addDays,
  clockOf,
  dayDate,
  dayOpen,
  HOURS,
  hourOpen,
  minuteSlots,
  monthGrid,
  monthOpen,
  shiftMonth,
  slotOpen,
  splitDateTime,
  withTime,
} from "./calendar";
import { Sheet } from "./controls";
import { Icon } from "./Icon";
import { Text } from "./Text";

export interface DateSheetProps {
  open: boolean;
  onClose: () => void;
  /**
   * The day picked (`YYYY-MM-DD`), or with `time` the moment (`YYYY-MM-DDTHH:MM`); "" for none
   * yet.
   */
  value: string;
  /** Today (`YYYY-MM-DD`): marked in the month, and the month shown when nothing is picked. */
  today: string;
  /** The first day (or, with `time`, moment `YYYY-MM-DDTHH:MM`) that can be picked. */
  min?: string;
  /**
   * The last day (or moment) that can be picked. Without `min` and `max` it is today: a day up to
   * today (the website's `<input type="date" max={today}>`).
   */
  max?: string;
  /**
   * A day, then an hour and a minute (the website's `<input type="datetime-local">`), the minutes
   * every `step`; the moment is picked with "done". `labels`: the feature's words.
   */
  time?: {
    step: number;
    labels: { hour: string; minute: string; done: string; changeDay: string };
  };
  onPick: (value: string) => void;
  title: string;
  /** The feature's words: the month arrows; `today` / `yesterday` for the default quick picks. */
  labels: { today?: string; yesterday?: string; prevMonth: string; nextMonth: string };
  /**
   * The quick picks above the month (a quick pick outside `min` / `max` is left out). By default:
   * today and yesterday, when their words are given.
   */
  quick?: readonly { label: string; day: string }[];
  testID?: string;
  /** Each day's test id is `${dayTestIDPrefix}-${iso}` (hours `-h<H>`, minutes `-m<M>`). */
  dayTestIDPrefix?: string;
}

/** Six cells a row for the hours and the minutes. */
const TIME_COLUMNS = 6;

/**
 * A day as a sheet: the month with weeks from Monday and quick picks one tap away; a day outside
 * `min` / `max` cannot be picked (by default no day after today). With `time` the sheet then asks
 * the hour and the minute, and the moment is kept with "done".
 */
export function DateSheet({
  open,
  onClose,
  value,
  today,
  min,
  max: maxProp,
  time,
  onPick,
  title,
  labels,
  quick,
  testID,
  dayTestIDPrefix = "day",
}: DateSheetProps) {
  const format = useFormatter();
  const theme = useTheme();
  const max = maxProp ?? (min === undefined ? today : undefined);
  const step = time?.step;
  const given = splitDateTime(value);
  const [day, setDay] = useState<string | null>(given?.day ?? null);
  const [hour, setHour] = useState<number | null>(given?.hour ?? null);
  const [minute, setMinute] = useState<number | null>(given?.minute ?? null);
  const [phase, setPhase] = useState<"day" | "time">(
    time && given?.hour !== null && given?.hour !== undefined ? "time" : "day",
  );
  const start = given?.day ?? clampDay(today, min, max);
  const [view, setView] = useState(() => ({
    year: Number(start.slice(0, 4)),
    month: Number(start.slice(5, 7)) - 1,
  }));
  const cells = useMemo(() => monthGrid(view.year, view.month), [view]);
  const canPrev = monthOpen(view.year, view.month, -1, min, max);
  const canNext = monthOpen(view.year, view.month, 1, min, max);
  // 2024-01-01 was a Monday: the week's initials in the reader's language.
  const weekdays = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) =>
        format.dateTime(dayDate(addDays("2024-01-01", i)), { weekday: "narrow" }),
      ),
    [format],
  );
  const monthName = format.dateTime(
    dayDate(`${view.year}-${String(view.month + 1).padStart(2, "0")}-01`),
    { month: "long", year: "numeric" },
  );
  const quickPicks = (
    quick ??
    [
      labels.today ? { label: labels.today, day: today } : null,
      labels.yesterday ? { label: labels.yesterday, day: addDays(today, -1) } : null,
    ].filter((q): q is { label: string; day: string } => q !== null)
  ).filter((q) => dayOpen(q.day, min, max, step));

  const pickDay = (iso: string) => {
    if (!step) {
      onPick(iso);
      onClose();
      return;
    }
    setDay(iso);
    setPhase("time");
    if (hour === null || !hourOpen(iso, hour, step, min, max)) {
      setHour(null);
      setMinute(null);
    } else if (minute === null || !slotOpen(iso, hour, minute, min, max)) {
      setMinute(firstMinute(iso, hour, step, min, max));
    }
  };
  const pickHour = (h: number) => {
    if (!day || !step) return;
    setHour(h);
    if (minute === null || !slotOpen(day, h, minute, min, max))
      setMinute(firstMinute(day, h, step, min, max));
  };
  const ready =
    !!step &&
    day !== null &&
    hour !== null &&
    minute !== null &&
    slotOpen(day, hour, minute, min, max);
  const done = () => {
    if (!ready) return;
    onPick(withTime(day!, hour!, minute!));
    onClose();
  };

  const footer =
    time && phase === "time" ? (
      <Button
        label={time.labels.done}
        block
        disabled={!ready}
        onPress={done}
        testID={testID ? `${testID}-done` : undefined}
      />
    ) : undefined;

  return (
    <Sheet open={open} onClose={onClose} title={title} testID={testID} footer={footer}>
      {time && phase === "time" && day ? (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Icon name="calendar" size={17} tone="muted" />
            <Text weight={700} size={15} style={{ flex: 1 }}>
              {firstUpper(
                format.dateTime(dayDate(day), { weekday: "long", day: "numeric", month: "long" }),
              )}
            </Text>
            <Button
              label={time.labels.changeDay}
              variant="outline"
              size="sm"
              onPress={() => setPhase("day")}
              testID={`${dayTestIDPrefix}-change`}
            />
          </View>
          <Text size={12} tone="faint" weight={600} caps>
            {time.labels.hour}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {HOURS.map((h) => (
              <Cell
                key={h}
                label={clockOf(h, 0)}
                a11y={clockOf(h, 0)}
                on={h === hour}
                off={!hourOpen(day, h, time.step, min, max)}
                onPress={() => pickHour(h)}
                testID={`${dayTestIDPrefix}-h${h}`}
              />
            ))}
          </View>
          <Text size={12} tone="faint" weight={600} caps>
            {time.labels.minute}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {minuteSlots(time.step).map((m) => (
              <Cell
                key={m}
                label={`:${String(m).padStart(2, "0")}`}
                a11y={hour === null ? `:${String(m).padStart(2, "0")}` : clockOf(hour, m)}
                on={m === minute && hour !== null}
                off={hour === null || !slotOpen(day, hour, m, min, max)}
                onPress={() => setMinute(m)}
                testID={`${dayTestIDPrefix}-m${m}`}
              />
            ))}
          </View>
        </>
      ) : (
        <>
          {quickPicks.length > 0 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              {quickPicks.map((q) => (
                <Button
                  key={`${q.label}-${q.day}`}
                  label={q.label}
                  variant="outline"
                  size="sm"
                  onPress={() => pickDay(q.day)}
                />
              ))}
            </View>
          ) : null}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={labels.prevMonth}
              aria-disabled={!canPrev}
              disabled={!canPrev}
              onPress={() => setView((v) => shiftMonth(v.year, v.month, -1))}
              style={{
                width: 44,
                height: 44,
                alignItems: "center",
                justifyContent: "center",
                opacity: canPrev ? 1 : 0.35,
              }}
            >
              <Icon name="arrowLeft" size={18} flipRtl />
            </Pressable>
            <Text
              face="display"
              weight={700}
              size={16}
              align="center"
              style={{ flex: 1, textTransform: "capitalize" }}
            >
              {monthName}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={labels.nextMonth}
              aria-disabled={!canNext}
              disabled={!canNext}
              onPress={() => setView((v) => shiftMonth(v.year, v.month, 1))}
              style={{
                width: 44,
                height: 44,
                alignItems: "center",
                justifyContent: "center",
                opacity: canNext ? 1 : 0.35,
              }}
            >
              <Icon name="arrowRight" size={18} flipRtl />
            </Pressable>
          </View>
          <View style={{ flexDirection: "row" }}>
            {weekdays.map((w, i) => (
              <Text key={i} size={12} tone="faint" weight={600} align="center" style={{ flex: 1 }}>
                {w}
              </Text>
            ))}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {cells.map((iso, i) => {
              if (!iso) return <View key={`b${i}`} style={{ width: `${100 / 7}%`, height: 44 }} />;
              const closed = !dayOpen(iso, min, max, step);
              const on = iso === (step ? day : given?.day);
              const isToday = iso === today;
              return (
                <View key={iso} style={{ width: `${100 / 7}%`, height: 44, padding: 2 }}>
                  <Pressable
                    testID={`${dayTestIDPrefix}-${iso}`}
                    accessibilityRole="button"
                    aria-selected={on}
                    aria-disabled={closed}
                    accessibilityLabel={format.dateTime(dayDate(iso), { dateStyle: "long" })}
                    disabled={closed}
                    onPress={() => pickDay(iso)}
                    style={({ pressed }) => ({
                      flex: 1,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: theme.radii.md,
                      borderWidth: isToday && !on ? 1 : 0,
                      borderColor: theme.colors.lineHi,
                      backgroundColor: on
                        ? theme.colors.red
                        : pressed
                          ? theme.colors.panel2
                          : "transparent",
                      opacity: closed ? 0.3 : 1,
                    })}
                  >
                    <Text
                      face="mono"
                      size={14}
                      weight={on ? 700 : 400}
                      tone={on ? "onRed" : "text"}
                    >
                      {String(Number(iso.slice(8)))}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </>
      )}
    </Sheet>
  );
}

/** An hour or a minute of the time sheet (six a row, 44 px high). */
function Cell({
  label,
  a11y,
  on,
  off,
  onPress,
  testID,
}: {
  label: string;
  a11y: string;
  on: boolean;
  off: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <View style={{ width: `${100 / TIME_COLUMNS}%`, height: 44, padding: 2 }}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={a11y}
        aria-selected={on}
        aria-disabled={off}
        disabled={off}
        onPress={onPress}
        style={({ pressed }) => ({
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: theme.radii.md,
          borderWidth: on ? 0 : 1,
          borderColor: theme.colors.line,
          backgroundColor: on ? theme.colors.red : pressed ? theme.colors.panel2 : "transparent",
          opacity: off ? 0.3 : 1,
        })}
      >
        <Text face="mono" size={14} weight={on ? 700 : 400} tone={on ? "onRed" : "text"}>
          {label}
        </Text>
      </Pressable>
    </View>
  );
}

/** "mardi 20 octobre" -> "Mardi 20 octobre" (only the first letter: French months stay small). */
function firstUpper(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The month shown first when nothing is picked: today, or the nearest day that can be picked. */
function clampDay(today: string, min?: string, max?: string): string {
  if (min && today < min.slice(0, 10)) return min.slice(0, 10);
  if (max && today > max.slice(0, 10)) return max.slice(0, 10);
  return today;
}

/** The first open minute of an hour (the minute picked with the hour). */
function firstMinute(
  day: string,
  hour: number,
  step: number,
  min?: string,
  max?: string,
): number | null {
  return minuteSlots(step).find((m) => slotOpen(day, hour, m, min, max)) ?? null;
}
