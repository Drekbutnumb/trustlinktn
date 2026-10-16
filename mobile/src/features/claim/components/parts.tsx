/**
 * Small pieces of the claim flow: a field's label in the website's form ("Titre · le fait, en une
 * ligne"), a dashed notice, the camera icon (the drawing's icon table has none yet). The option
 * rows, the step bar and the date sheet come from the kit.
 */
import { type ReactNode } from "react";
import { View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { Text } from "@/components/ui";
import { useTheme, type ThemeColors } from "@/theme";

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
