/**
 * Small pieces of the claim flow: a choice row (a radio as a big tap target), a field's label in
 * the website's form ("Titre · le fait, en une ligne"), a dashed notice, the camera icon (the
 * drawing's icon table has none yet), the step bar.
 */
import { type ReactNode } from "react";
import { Pressable, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { Icon, Text, type IconName } from "@/components/ui";
import { useTheme, type ThemeColors } from "@/theme";

/* ---------------------------------------------------------------- OptionRow */

export function OptionRow({
  label,
  hint,
  icon,
  selected,
  onPress,
  testID,
  end,
}: {
  label: string;
  hint?: string;
  icon?: IconName;
  selected: boolean;
  onPress: () => void;
  testID?: string;
  end?: ReactNode;
}) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 56,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: t.radii.tile,
        borderWidth: 1,
        borderColor: selected ? t.colors.text : t.colors.line,
        backgroundColor: selected ? t.colors.panel2 : pressed ? t.colors.panel2 : t.colors.panel,
      })}
    >
      {icon ? <Icon name={icon} size={19} tone={selected ? "text" : "muted"} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={700} size={15}>
          {label}
        </Text>
        {hint ? (
          <Text size={12.5} tone="muted" numberOfLines={2}>
            {hint}
          </Text>
        ) : null}
      </View>
      {end}
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 11,
          borderWidth: 2,
          borderColor: selected ? t.colors.red : t.colors.lineHi,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {selected ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: t.colors.red }} /> : null}
      </View>
    </Pressable>
  );
}

/* ---------------------------------------------------------------- FieldLabel */

/** "**Titre** · le fait, en une ligne" (the website's labels: bold word, muted hint). */
export function FieldLabel({ label, hint }: { label: string; hint?: string }) {
  return (
    <Text size={13.5}>
      <Text size={13.5} weight={700}>
        {label}
      </Text>
      {hint ? (
        <Text size={13.5} tone="muted">
          {` · ${hint}`}
        </Text>
      ) : null}
    </Text>
  );
}

/* ---------------------------------------------------------------- Notice */

/** A dashed notice (the open dispute, the numbers that will be masked). */
export function Notice({
  tone = "warnText",
  children,
  testID,
}: {
  tone?: keyof ThemeColors;
  children: ReactNode;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <View
      testID={testID}
      style={{
        gap: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderRadius: t.radii.md,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: t.colors[tone],
      }}
    >
      {children}
    </View>
  );
}

/* ---------------------------------------------------------------- CameraIcon */

/** A camera in the icon table's stroke style (24 x 24, round caps). */
export function CameraIcon({ size = 22, tone = "text" }: { size?: number; tone?: keyof ThemeColors }) {
  const t = useTheme();
  const c = t.colors[tone];
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={c}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
      <Circle cx={12} cy={13} r={3} />
    </Svg>
  );
}

/* ---------------------------------------------------------------- StepBar */

/** The progress bar: one segment per screen (tap one to go there), done ones in green. */
export function StepBar({
  steps,
  current,
  done,
  onPick,
  labels,
}: {
  steps: readonly string[];
  current: number;
  done: (i: number) => boolean;
  onPick: (i: number) => void;
  labels: (i: number) => string;
}) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 6 }}>
      {steps.map((s, i) => {
        const on = i === current;
        const ok = done(i);
        return (
          <Pressable
            key={s}
            testID={`claim-step-${s}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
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
