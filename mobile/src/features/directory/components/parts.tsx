/**
 * The directory's small pieces: a store's mark (its tint, seeded by its id), the two tags
 * ("Vérifiée" on a filled chip, "Vérifiée sur TrustLinkTN" on a dashed one, as on the store page's
 * hero), and the website's right column as the list's closing sections.
 */
import { router, type Href } from "expo-router";
import { useId } from "react";
import { View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { tintOf, tintTokens } from "@/components/brand";
import { Button, Icon, Label, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { HOW, KINDS, type Kind } from "../web/data";
import { initialsOf } from "../web/rules";

/** The store's mark: its two letters on its tint's gradient (the website's `.logo`). */
export function StoreMark({
  seed,
  name,
  size = 48,
}: {
  seed: string;
  name: string;
  size?: number;
}) {
  const theme = useTheme();
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const tint = tintTokens(tintOf(seed));
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: theme.radii.tile,
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Svg width="100%" height="100%" style={{ position: "absolute" }}>
        <Defs>
          <LinearGradient id={`m${id}`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={theme.colors[tint.hi]} />
            <Stop offset="1" stopColor={theme.colors[tint.deep]} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#m${id})`} />
      </Svg>
      <Text face="display" weight={700} size={15} tone="avatarText">
        {initialsOf(name)}
      </Text>
    </View>
  );
}

/** The store's tag: "Vérifiée" (filled, the red shield) or born here (dashed, the rings). */
export function KindTag({ kind }: { kind: Kind }) {
  const t = useTranslations("directory.kinds");
  const theme = useTheme();
  const native = kind === "native";
  return (
    <View
      testID="directory-tag"
      style={{
        flexDirection: "row",
        alignItems: "center",
        alignSelf: "flex-start",
        gap: 6,
        height: 28,
        paddingStart: 8,
        paddingEnd: 10,
        borderRadius: theme.radii.lg,
        borderWidth: native ? 1.5 : 1,
        borderStyle: native ? "dashed" : "solid",
        borderColor: theme.colors.lineHi,
        backgroundColor: native ? "transparent" : theme.colors.panel2,
      }}
    >
      <Icon
        name={native ? "rings" : "shieldCheck"}
        size={14}
        strokeWidth={2.4}
        tone={native ? "text" : "redText"}
      />
      <Text size={12.5} weight={700} numberOfLines={1}>
        {t(`${kind}.tag`)}
      </Text>
    </View>
  );
}

/**
 * The website's right column under the list: how the directory is made, what the two tags mean,
 * and where a store that is not listed is (Vérifier).
 */
export function DirectorySide() {
  const t = useTranslations("directory.side");
  const kinds = useTranslations("directory.kinds");
  const theme = useTheme();
  return (
    <View style={{ gap: 22, marginTop: 10 }} testID="directory-side">
      <View style={{ gap: 10 }}>
        <Label accessibilityRole="header">{t("howK")}</Label>
        {HOW.map((h) => (
          <View key={h.key} style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ paddingTop: 2 }}>
              <Icon name={h.icon} size={15} tone="muted" />
            </View>
            <Text size={13.5} tone="textSoft" lineHeight={20} style={{ flex: 1 }}>
              {t(`how.${h.key}`)}
            </Text>
          </View>
        ))}
      </View>
      <View style={{ gap: 12 }}>
        <Label accessibilityRole="header">{t("kindsK")}</Label>
        {KINDS.map((k) => (
          <View key={k} style={{ gap: 6 }}>
            <KindTag kind={k} />
            <Text size={13} tone="muted" lineHeight={19}>
              {kinds(`${k}.text`)}
            </Text>
          </View>
        ))}
        <Text size={13} tone="muted" lineHeight={19}>
          {t("same")}
        </Text>
      </View>
      <View
        style={{
          gap: 6,
          padding: 14,
          borderRadius: theme.radii.lg,
          borderWidth: 1,
          borderColor: theme.colors.line,
          backgroundColor: theme.colors.panel2,
        }}
      >
        <Text size={14} weight={700}>
          {t("absentK")}
        </Text>
        <Text size={13} tone="muted" lineHeight={19}>
          {t("absent")}
        </Text>
        <Button
          testID="directory-check"
          label={`${t("check")} ›`}
          variant="ghost"
          size="sm"
          haptic={false}
          style={{ alignSelf: "flex-start", paddingHorizontal: 0 }}
          onPress={() => router.push(ROUTES.check as Href)}
        />
      </View>
    </View>
  );
}
