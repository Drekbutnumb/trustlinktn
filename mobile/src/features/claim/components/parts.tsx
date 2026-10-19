import { type ReactNode } from "react";
import { Pressable, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { Icon, Text, tick, type IconName } from "@/components/ui";
import { useTheme, type ThemeColors } from "@/theme";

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

export function ChoiceRow({
  label,
  icon,
  selected,
  onPress,
  testID,
}: {
  label: string;
  icon?: IconName;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      aria-checked={selected}
      accessibilityLabel={label}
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
        borderColor: selected ? t.colors.red : pressed ? t.colors.lineHi : t.colors.line,
        backgroundColor: selected || pressed ? t.colors.panel2 : "transparent",
      })}
    >
      {icon ? <Icon name={icon} size={19} tone={selected ? "text" : "muted"} /> : null}
      <Text size={15.5} weight={700} style={{ flex: 1 }}>
        {label}
      </Text>
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: 10,
          borderWidth: 2,
          borderColor: selected ? t.colors.red : t.colors.lineHi,
          backgroundColor: selected ? t.colors.red : "transparent",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {selected ? (
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.colors.onRed }} />
        ) : null}
      </View>
    </Pressable>
  );
}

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

export function CameraIcon({
  size = 22,
  tone = "text",
}: {
  size?: number;
  tone?: keyof ThemeColors;
}) {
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
