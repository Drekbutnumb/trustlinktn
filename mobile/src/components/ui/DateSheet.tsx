import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";

import { useFormatter } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { Button } from "./Button";
import { addDays, dayDate, monthGrid, shiftMonth } from "./calendar";
import { Sheet } from "./controls";
import { Icon } from "./Icon";
import { Text } from "./Text";

export interface DateSheetProps {
  open: boolean;
  onClose: () => void;
  /** The day picked (`YYYY-MM-DD`), or "" for none yet. */
  value: string;
  /** Today (`YYYY-MM-DD`): no day after it can be picked. */
  today: string;
  onPick: (iso: string) => void;
  title: string;
  /** The feature's words for the quick picks and the month arrows. */
  labels: { today: string; yesterday: string; prevMonth: string; nextMonth: string };
  testID?: string;
  /** Each day's test id is `${dayTestIDPrefix}-${iso}`. */
  dayTestIDPrefix?: string;
}

/**
 * A day up to today (the website's `<input type="date" max={today}>`) as a sheet: the month with
 * weeks from Monday, today and yesterday one tap away; a day after today cannot be picked.
 */
export function DateSheet({
  open,
  onClose,
  value,
  today,
  onPick,
  title,
  labels,
  testID,
  dayTestIDPrefix = "day",
}: DateSheetProps) {
  const format = useFormatter();
  const theme = useTheme();
  const start = value || today;
  const [view, setView] = useState(() => ({
    year: Number(start.slice(0, 4)),
    month: Number(start.slice(5, 7)) - 1,
  }));
  const cells = useMemo(() => monthGrid(view.year, view.month), [view]);
  const lastMonth =
    view.year > Number(today.slice(0, 4)) ||
    (view.year === Number(today.slice(0, 4)) && view.month >= Number(today.slice(5, 7)) - 1);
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
  const pick = (iso: string) => {
    onPick(iso);
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title={title} testID={testID}>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Button label={labels.today} variant="outline" size="sm" onPress={() => pick(today)} />
        <Button
          label={labels.yesterday}
          variant="outline"
          size="sm"
          onPress={() => pick(addDays(today, -1))}
        />
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={labels.prevMonth}
          onPress={() => setView((v) => shiftMonth(v.year, v.month, -1))}
          style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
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
          aria-disabled={lastMonth}
          disabled={lastMonth}
          onPress={() => setView((v) => shiftMonth(v.year, v.month, 1))}
          style={{
            width: 44,
            height: 44,
            alignItems: "center",
            justifyContent: "center",
            opacity: lastMonth ? 0.35 : 1,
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
          const future = iso > today;
          const on = iso === value;
          const isToday = iso === today;
          return (
            <View key={iso} style={{ width: `${100 / 7}%`, height: 44, padding: 2 }}>
              <Pressable
                testID={`${dayTestIDPrefix}-${iso}`}
                accessibilityRole="button"
                aria-selected={on}
                aria-disabled={future}
                accessibilityLabel={format.dateTime(dayDate(iso), { dateStyle: "long" })}
                disabled={future}
                onPress={() => pick(iso)}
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
                  opacity: future ? 0.3 : 1,
                })}
              >
                <Text face="mono" size={14} weight={on ? 700 : 400} tone={on ? "onRed" : "text"}>
                  {String(Number(iso.slice(8)))}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>
    </Sheet>
  );
}
