import { useState } from "react";
import { Pressable, View } from "react-native";

import { Button, DateSheet, IconButton, Input, SectionLabel, Text } from "@/components/ui";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { completeTime, dayDate, sanitizeTime } from "../data";
import { TIMELINE_MAX } from "../web/data";
import type { StoryLine } from "../web/rules";

const LINE_MAX = 300;

/**
 * "Les faits, jour par jour" (a delivery report, the website's storyline): one line per step with
 * its day (the date sheet), an optional hour and what happened; sent as the claim's timeline.
 */
export function Storyline({
  lines,
  onLines,
  today,
}: {
  lines: StoryLine[];
  onLines: (lines: StoryLine[]) => void;
  today: string;
}) {
  const t = useTranslations("claim.storyline");
  const tApp = useTranslations("app.claim");
  const format = useFormatter();
  const theme = useTheme();
  const [dayOf, setDayOf] = useState<number | null>(null);
  const set = (i: number, change: Partial<StoryLine>) =>
    onLines(lines.map((l, j) => (j === i ? { ...l, ...change } : l)));
  const open = dayOf !== null ? lines[dayOf] : undefined;

  return (
    <View style={{ gap: 10 }} testID="claim-storyline">
      <SectionLabel tone="faint">{t("k")}</SectionLabel>
      <Text size={12.5} tone="muted">
        {t("note")}
      </Text>
      {lines.map((l, i) => (
        <View
          key={i}
          testID={`claim-step-line-${i + 1}`}
          style={{
            gap: 8,
            padding: 10,
            borderRadius: theme.radii.lg,
            borderWidth: 1,
            borderColor: theme.colors.line2,
            backgroundColor: theme.colors.panel,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("dayAria", { n: i + 1 })}
              onPress={() => setDayOf(i)}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: 44,
                justifyContent: "center",
                paddingHorizontal: 10,
                borderRadius: theme.radii.md,
                borderWidth: 1,
                borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
                backgroundColor: theme.colors.input,
              })}
            >
              <Text face="mono" size={13} tone={l.date ? "text" : "faint"} numberOfLines={1}>
                {l.date
                  ? format.dateTime(dayDate(l.date), { dateStyle: "medium" })
                  : tApp("pickDate")}
              </Text>
            </Pressable>
            <View style={{ width: 92 }}>
              <Input
                value={l.time}
                onChangeText={(v) => set(i, { time: sanitizeTime(v) })}
                onBlur={() => set(i, { time: completeTime(l.time) })}
                placeholder="--:--"
                keyboardType="number-pad"
                maxLength={5}
                mono
                accessibilityLabel={t("timeAria", { n: i + 1 })}
              />
            </View>
            <IconButton
              icon="close"
              label={t("removeAria", { n: i + 1 })}
              iconSize={14}
              onPress={() => onLines(lines.filter((_, j) => j !== i))}
            />
          </View>
          <Input
            value={l.text}
            onChangeText={(v) => set(i, { text: v.slice(0, LINE_MAX) })}
            placeholder={t("linePh")}
            maxLength={LINE_MAX}
            accessibilityLabel={t("lineAria", { n: i + 1 })}
          />
        </View>
      ))}
      {lines.length < TIMELINE_MAX ? (
        <Button
          testID="claim-step-line-add"
          label={t("add")}
          icon="plus"
          variant="subtle"
          size="sm"
          haptic={false}
          style={{ alignSelf: "flex-start" }}
          onPress={() => onLines([...lines, { date: "", time: "", text: "" }])}
        />
      ) : null}

      {open && dayOf !== null ? (
        <DateSheet
          open
          onClose={() => setDayOf(null)}
          value={open.date}
          today={today}
          onPick={(day) => set(dayOf, { date: day })}
          title={t("dayAria", { n: dayOf + 1 })}
          labels={{
            today: tApp("today"),
            yesterday: tApp("yesterday"),
            prevMonth: tApp("prevMonth"),
            nextMonth: tApp("nextMonth"),
          }}
          testID="claim-step-day-sheet"
        />
      ) : null}
    </View>
  );
}
