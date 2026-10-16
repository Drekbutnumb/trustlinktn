import { View } from "react-native";

import type { Tier } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { tierLook } from "@/lib/tiers";
import { useTheme, type ThemeColors } from "@/theme";

import { tierInkToken } from "./rules";
import { Text } from "./Text";

/** "--tier-one" -> "tierOne" (the synced token names). */
const tokenKey = (token: string) =>
  token
    .replace(/^--/, "")
    .replace(/-(\w)/g, (_, c: string) => c.toUpperCase()) as keyof ThemeColors;

/**
 * The filled chip of an evidence-state tier, as on the website (words: `tiers.<code>.label`): the
 * tier's colour token, its text in the tier-ink token (black on the light hues, white on the red).
 */
export function TierChip({ tier, size = "md" }: { tier: Tier; size?: "sm" | "md" }) {
  const t = useTheme();
  const tr = useTranslations("tiers");
  const look = tierLook(tier);
  return (
    <View
      style={{
        alignSelf: "flex-start",
        backgroundColor: t.colors[tokenKey(look.color)],
        borderRadius: size === "sm" ? t.radii.xs : t.radii.sm,
        paddingHorizontal: size === "sm" ? 7 : 9,
        paddingVertical: size === "sm" ? 2 : 4,
      }}
    >
      <Text size={size === "sm" ? 10.5 : 12} weight={700} tone={tierInkToken(look.ink)}>
        {tr(`${tier}.label` as "none.label")}
      </Text>
    </View>
  );
}
