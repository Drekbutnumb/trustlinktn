/**
 * Things to pick, once for the whole app: the pill (the website's `.pill` toggle chip: filled with
 * the text colour when on), the option row (the website's ChoiceCards: a radio as a big row) and
 * the step bar of a flow (one segment per screen). A pill and an option row shrink a little under
 * the finger (see `press.tsx`).
 */
import { type ReactNode } from "react";
import { Pressable, View } from "react-native";

import { useTheme, type ThemeColors } from "@/theme";

import { tick } from "./haptics";
import { Icon, type IconName } from "./Icon";
import { ScalePressable } from "./press";
import { Text } from "./Text";

/* ---------------------------------------------------------------- Pill */

const PILL_HEIGHT = { sm: 34, md: 36, lg: 38 } as const;

export interface PillProps {
  label: string;
  /** Picked: the text colour as its ground. */
  on?: boolean;
  onPress: () => void;
  /** A count after the label ("Robes 12"). */
  count?: number | string | null;
  /** A red count badge (how many filters are on). */
  badge?: number;
  icon?: IconName;
  /** A dot in a colour token before the label (a tab's colour, a status). */
  dot?: keyof ThemeColors;
  /** sm 34 px, md 36 px (the default), lg 38 px; the tap area reaches 44 px. */
  size?: keyof typeof PILL_HEIGHT;
  /** The words' size when it says something (the subject cloud: the most talked about is bigger). */
  textSize?: number;
  mono?: boolean;
  /** Struck through in red (a governorate taken out of delivery). */
  strike?: boolean;
  disabled?: boolean;
  /** `checkbox` when pills pick several things, `radio` when they pick one of a group. */
  role?: "button" | "checkbox" | "radio";
  accessibilityLabel?: string;
  testID?: string;
}

/** A pill to pick (a filter, a sort, a day, a governorate): a light tick when tapped. */
export function Pill({
  label,
  on = false,
  onPress,
  count,
  badge,
  icon,
  dot,
  size = "md",
  textSize,
  mono = false,
  strike = false,
  disabled,
  role = "button",
  accessibilityLabel,
  testID,
}: PillProps) {
  const t = useTheme();
  const height = PILL_HEIGHT[size];
  return (
    <ScalePressable
      testID={testID}
      accessibilityRole={role}
      aria-selected={role === "button" ? on : undefined}
      aria-checked={role === "button" ? undefined : on}
      aria-disabled={!!disabled}
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={() => {
        tick();
        onPress();
      }}
      hitSlop={{ top: (44 - height) / 2, bottom: (44 - height) / 2 }}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height,
        paddingHorizontal: 13,
        borderRadius: height / 2,
        borderWidth: 1,
        borderColor: strike ? t.colors.red : on ? t.colors.text : t.colors.line,
        backgroundColor: on ? t.colors.text : pressed ? t.colors.panel2 : "transparent",
        opacity: disabled ? 0.45 : 1,
      })}
    >
      {dot ? (
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.colors[dot] }} />
      ) : null}
      {icon ? <Icon name={icon} size={13} tone={on ? "bg" : "muted"} /> : null}
      <Text
        face={mono ? "mono" : "sans"}
        size={textSize ?? 13}
        weight={700}
        tone={strike ? "redText" : on ? "bg" : "text"}
        style={strike ? { textDecorationLine: "line-through" } : undefined}
        numberOfLines={1}
      >
        {label}
      </Text>
      {count !== undefined && count !== null && count !== "" ? (
        <Text face="mono" size={11} tone={on ? "bg" : "muted"} style={{ opacity: 0.85 }}>
          {String(count)}
        </Text>
      ) : null}
      {badge ? (
        <View
          style={{
            minWidth: 18,
            height: 18,
            borderRadius: 9,
            paddingHorizontal: 4,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: t.colors.red,
          }}
        >
          <Text face="mono" size={10.5} weight={700} tone="onRed" lineHeight={14}>
            {String(badge)}
          </Text>
        </View>
      ) : null}
    </ScalePressable>
  );
}

/* ---------------------------------------------------------------- OptionRow */

export interface OptionRowProps {
  label: string;
  /** A line under the label. */
  hint?: string;
  icon?: IconName;
  /** The icon in its own tile (the sign-up's account kinds) instead of plain. */
  iconTile?: boolean;
  selected: boolean;
  onPress: () => void;
  /** Before the radio (a count, a chip). */
  end?: ReactNode;
  /** Not available now (dimmed, not tappable, said to assistive tech). */
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * A choice of a radio group as a full-width row (the website's ChoiceCards): the picked one with a
 * 2 px text-coloured border, panel2 and the filled dot, never red; a light tick when picked.
 */
export function OptionRow({
  label,
  hint,
  icon,
  iconTile = false,
  selected,
  onPress,
  end,
  disabled = false,
  accessibilityLabel,
  testID,
}: OptionRowProps) {
  const t = useTheme();
  return (
    <ScalePressable
      testID={testID}
      accessibilityRole="radio"
      aria-checked={selected}
      aria-disabled={disabled}
      disabled={disabled}
      accessibilityLabel={accessibilityLabel ?? (hint ? `${label}. ${hint}` : label)}
      onPress={() => {
        if (!selected) tick();
        onPress();
      }}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 56,
        padding: selected ? 13 : 14,
        borderRadius: t.radii.strip,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? t.colors.text : pressed ? t.colors.lineHi : t.colors.line,
        backgroundColor: selected ? t.colors.panel2 : "transparent",
        opacity: disabled ? 0.45 : 1,
      })}
    >
      {icon && iconTile ? (
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: t.radii.tile,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: t.colors.panel2,
          }}
        >
          <Icon name={icon} size={19} strokeWidth={2.1} />
        </View>
      ) : icon ? (
        <Icon name={icon} size={19} tone={selected ? "text" : "muted"} />
      ) : null}
      <View style={{ flex: 1, gap: 3 }}>
        <Text size={15.5} weight={700}>
          {label}
        </Text>
        {hint ? (
          <Text size={12.5} tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      {end}
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: 10,
          borderWidth: 2,
          borderColor: selected ? t.colors.text : t.colors.lineHi,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {selected ? (
          <View
            style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: t.colors.text }}
          />
        ) : null}
      </View>
    </ScalePressable>
  );
}

/* ---------------------------------------------------------------- StepBar */

export interface StepBarProps {
  /** The steps' ids (one segment each). */
  steps: readonly string[];
  current: number;
  /** A step already filled in (its segment turns green). */
  done: (i: number) => boolean;
  onPick: (i: number) => void;
  /** Each segment's accessible name. */
  labels: (i: number) => string;
  /** Each segment's test id is `${testIDPrefix}-${step}`. */
  testIDPrefix?: string;
}

/** The progress of a flow: one segment per screen (tap one to go there), the current one red. */
export function StepBar({
  steps,
  current,
  done,
  onPick,
  labels,
  testIDPrefix = "step",
}: StepBarProps) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 6 }}>
      {steps.map((s, i) => {
        const on = i === current;
        const ok = done(i);
        return (
          <Pressable
            key={s}
            testID={`${testIDPrefix}-${s}`}
            accessibilityRole="tab"
            aria-selected={on}
            accessibilityLabel={labels(i)}
            onPress={() => onPick(i)}
            hitSlop={{ top: 14, bottom: 14 }}
            style={{ flex: 1, paddingVertical: 4 }}
          >
            <View
              style={{
                height: 4,
                borderRadius: t.radii.bar,
                backgroundColor: on ? t.colors.red : ok ? t.colors.green : t.colors.lineHi,
              }}
            />
          </Pressable>
        );
      })}
    </View>
  );
}
