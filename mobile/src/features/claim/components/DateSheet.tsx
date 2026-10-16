import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";

import { Button, Icon, Sheet, Text } from "@/components/ui";
import { useAppLocale, useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { addDays, dayDate, monthGrid, shiftMonth } from "../data";

/**
 * The date of the incident: the website's `<input type="date" max={today}>` as a sheet with the
 * month (weeks from Monday), today and yesterday one tap away; a day after today cannot be picked.
 */
export function DateSheet({
  open,
  onClose,
  value,
  today,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  value: string;
  today: string;
  onPick: (iso: string) => void;
}) {
  const t = useTranslations("claim");
  const tApp = useTranslations("app.claim");
  const format = useFormatter();
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const start = value || today;
  const [view, setView] = useState(() => ({
    year: Number(start.slice(0, 4)),
    month: Number(start.slice(5, 7)) - 1,
  }));
  const cells = useMemo(() => monthGrid(view.year, view.month), [view]);
  const lastMonth = view.year > Number(today.slice(0, 4)) ||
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
  const flip = rtl ? { transform: [{ scaleX: -1 }] } : null;

  return (
    <Sheet open={open} onClose={onClose} title={t("story.date")} testID="claim-date-sheet">
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Button label={tApp("today")} variant="outline" size="sm" onPress={() => pick(today)} />
        <Button label={tApp("yesterday")} variant="outline" size="sm" onPress={() => pick(addDays(today, -1))} />
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tApp("prevMonth")}
          onPress={() => setView((v) => shiftMonth(v.year, v.month, -1))}
          style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
        >
          <View style={flip}>
            <Icon name="arrowLeft" size={18} />
          </View>
        </Pressable>
        <Text face="display" weight={700} size={16} align="center" style={{ flex: 1, textTransform: "capitalize" }}>
          {monthName}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tApp("nextMonth")}
          accessibilityState={{ disabled: lastMonth }}
          disabled={lastMonth}
          onPress={() => setView((v) => shiftMonth(v.year, v.month, 1))}
          style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: lastMonth ? 0.35 : 1 }}
        >
          <View style={flip}>
            <Icon name="arrowRight" size={18} />
          </View>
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
                testID={`claim-day-${iso}`}
                accessibilityRole="button"
                accessibilityState={{ selected: on, disabled: future }}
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
                  backgroundColor: on ? theme.colors.red : pressed ? theme.colors.panel2 : "transparent",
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
