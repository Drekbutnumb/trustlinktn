/**
 * Small pieces the "Ma boutique" screens share on the phone: a row of pills, a checkbox with a big
 * tap area, a progress bar, a loading / error block, a spinner. The product photo, the price tag,
 * the pills and the section labels come from the kit and the brand pieces.
 */
import { type ReactNode } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";

import { Button, Icon, Skeleton, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

/** A row of pills that scrolls sideways on a narrow phone (filters). */
export function PillRow({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>{children}</View>;
}

/* ---------------------------------------------------------------- CheckBox */

/**
 * A square checkbox with a 44 px tap area (pick an order, tick a packed parcel). Ticked: the text
 * colour (a pick); `done` in green (a packed parcel: green only for what is finished).
 */
export function CheckBox({
  on,
  onChange,
  label,
  size = 22,
  done = false,
  testID,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
  size?: number;
  done?: boolean;
  testID?: string;
}) {
  const t = useTheme();
  const pad = Math.max(0, (44 - size) / 2);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      aria-checked={on}
      accessibilityLabel={label}
      onPress={() => onChange(!on)}
      hitSlop={pad}
      style={{
        width: size,
        height: size,
        borderRadius: size > 30 ? t.radii.tile : t.radii.xs,
        borderWidth: 2,
        borderColor: on ? t.colors[done ? "green" : "text"] : t.colors.lineHi,
        backgroundColor: on ? t.colors[done ? "green" : "text"] : "transparent",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {on ? <Icon name="check" size={Math.round(size * 0.6)} tone="bg" strokeWidth={3} /> : null}
    </Pressable>
  );
}

/* ---------------------------------------------------------------- Bar */

/** A thin progress bar (the sheet's completeness, packed parcels). */
export function Bar({ ratio, tone = "red" }: { ratio: number; tone?: keyof ThemeColors }) {
  const t = useTheme();
  const pct = Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <View
      style={{
        height: 6,
        borderRadius: t.radii.bar,
        backgroundColor: t.colors.panel2,
        overflow: "hidden",
      }}
    >
      <View style={{ width: `${pct}%`, height: "100%", backgroundColor: t.colors[tone] }} />
    </View>
  );
}

/* ---------------------------------------------------------------- loading and errors */

/** While a part loads: a few skeleton lines; on an error: its words and "Réessayer". */
export function LoadBlock({
  loading,
  error,
  onRetry,
  lines = 3,
}: {
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  lines?: number;
}) {
  const tCommon = useTranslations("common.actions");
  if (error)
    return (
      <View style={{ gap: 10, paddingVertical: 12, alignItems: "flex-start" }}>
        <Text tone="redText" size={14} accessibilityRole="alert">
          {error}
        </Text>
        <Button
          label={tCommon("retry")}
          variant="outline"
          size="sm"
          icon="refresh"
          onPress={onRetry}
        />
      </View>
    );
  if (!loading) return null;
  return (
    <View style={{ gap: 10 }}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} height={i === 0 ? 22 : 56} radius={12} />
      ))}
    </View>
  );
}

/** A small spinner in the text colour (a photo on its way). */
export function Spinner() {
  const t = useTheme();
  return <ActivityIndicator size="small" color={t.colors.muted} />;
}
