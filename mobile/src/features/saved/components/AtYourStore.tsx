/**
 * "CHEZ VOUS" (a verified store; website: SavedScreen's AtYourStore, drawing saved-desktop): how
 * many times its own products were saved this week (`GET /me/store/saves-week`), the change from
 * the week before, and the way to "Ma boutique › Analyse". Counts only, never who saved.
 */
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { Icon, OutlineChip, Text } from "@/components/ui";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { dashboardHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { weekChange } from "../logic";
import { savesWeek } from "../web/api";

/** "Ma boutique › Analyse", on its reach part (the website's link). */
export const REACH_HREF = `${dashboardHref("analysis")}?sub=reach`;

export function AtYourStore({ version }: { version: number }) {
  const t = useTheme();
  const tr = useTranslations("saved.holes.home");
  const { rtl } = useAppLocale();
  const [week, setWeek] = useState<{ saves: number; before: number } | null>(null);
  useEffect(() => {
    const c = new AbortController();
    savesWeek(c.signal).then(
      (r) => setWeek({ saves: r.saves, before: r.saves_previous_week ?? 0 }),
      () => setWeek(null),
    );
    return () => c.abort();
  }, [version]);
  if (!week) return null;
  const change = weekChange(week.saves, week.before);
  return (
    <Pressable
      testID="saved-at-your-store"
      accessibilityRole="link"
      accessibilityHint={tr("go")}
      onPress={() => router.push(REACH_HREF as Href)}
      style={({ pressed }) => ({
        overflow: "hidden",
        gap: 8,
        paddingVertical: 12,
        paddingStart: 16,
        paddingEnd: 12,
        borderRadius: t.radii.lg,
        borderWidth: 1,
        borderColor: pressed ? t.colors.faint : t.colors.lineHi,
        backgroundColor: t.colors.panel,
      })}
    >
      {/* the dashed bar of the drawing, as on "Depuis votre dernière visite" */}
      <View
        pointerEvents="none"
        style={{ position: "absolute", top: 0, bottom: 0, start: 0, width: 4, gap: 5 }}
      >
        {Array.from({ length: 16 }, (_, i) => (
          <View key={i} style={{ height: 9, backgroundColor: t.colors.stepReview }} />
        ))}
      </View>
      <Text caps size={10.5} weight={700}>
        {tr("k")}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <Text face="display" weight={700} size={17} style={{ flexShrink: 1 }}>
          {tr("count", { n: week.saves })}
        </Text>
        <OutlineChip
          tone={change.dir === "up" ? "green" : change.dir === "down" ? "warnText" : "muted"}
          label={
            change.dir === "up"
              ? tr("up", { n: change.n })
              : change.dir === "down"
                ? tr("down", { n: change.n })
                : tr("same")
          }
        />
      </View>
      <Text size={12} tone="muted">
        {`${tr("vs")} · ${tr("never")}`}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <Text weight={700} size={13.5}>
          {tr("go")}
        </Text>
        <Icon name={rtl ? "arrowLeft" : "arrowRight"} size={13} />
      </View>
    </Pressable>
  );
}
