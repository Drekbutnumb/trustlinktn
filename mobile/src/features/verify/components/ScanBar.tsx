import { useState } from "react";
import { Pressable, View } from "react-native";

import { Icon, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { barIcon, barText, detectedPlatform, monoFit } from "../data";

/** The value's size on the bar (px). */
const VALUE_SIZE = 13;

/**
 * The search folded into one 48 px bar while a check runs and once its answer shows (the website's
 * scan strip, on the phone): what was checked (its kind as an icon, the value in mono cut in the
 * middle) and "Nouveau scan", which brings the whole search back, empty and focused. The strip's
 * title ("SCAN", "RAPPORT PRIVÉ", "RAPPORT ACHETEUR") is read to screen readers with the value.
 */
export function ScanBar({
  value,
  title,
  onNew,
}: {
  value: string;
  title: "scan" | "private" | "buyer";
  onNew: () => void;
}) {
  const t = useTranslations("verify.strip");
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const shown = barText(value, monoFit(width, VALUE_SIZE));
  return (
    <View
      testID="scan-strip"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        height: 48,
        paddingStart: 14,
        paddingEnd: 2,
        borderWidth: 1,
        borderColor: theme.colors.line,
        borderRadius: theme.radii.lg,
        backgroundColor: theme.colors.panel,
      }}
    >
      <Icon name={barIcon(detectedPlatform(value))} size={16} tone="muted" strokeWidth={2.2} />
      <View
        style={{ flex: 1, minWidth: 0 }}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityLabel={value ? `${t(title)} · ${value}` : t(title)}
      >
        <Text
          face="mono"
          size={VALUE_SIZE}
          weight={600}
          numberOfLines={1}
          ellipsizeMode="middle"
          tone={value ? "text" : "muted"}
        >
          {value ? shown : t(title)}
        </Text>
      </View>
      <Pressable
        testID="verify-new-scan"
        accessibilityRole="button"
        onPress={onNew}
        style={({ pressed }) => ({
          minHeight: 44,
          justifyContent: "center",
          paddingHorizontal: 12,
          borderRadius: theme.radii.md,
          backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        })}
      >
        <Text weight={700} size={13.5} tone="redText" numberOfLines={1}>
          {t("new")}
        </Text>
      </Pressable>
    </View>
  );
}
