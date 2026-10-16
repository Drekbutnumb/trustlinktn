import { Pressable, View } from "react-native";

import { Card, Divider, Icon, Text, type IconName } from "@/components/ui";
import { asTier } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { tierLook } from "@/lib/tiers";
import { useTheme, type ThemeColors } from "@/theme";

import type { Suggestion, Suggestions as List } from "../data";
import { tokenKey } from "./parts";

interface Line {
  icon: IconName;
  text: string;
  sub: string;
  kind?: string;
  dot?: keyof ThemeColors;
}

/**
 * The list under the box while it has the focus (drawing "cmd-pal", website Suggestions.tsx): one
 * group per kind of line — VÉRIFIER, SOCIÉTÉ DE LIVRAISON, PAS ICI, VOS VÉRIFICATIONS RÉCENTES ·
 * privées, ASTUCE. A tap runs a line; the lines that only say something (PAS ICI, ASTUCE) are not
 * buttons. The phone has no arrow keys, so the website's key hints are left out. Facts only; a
 * number is never kept in the list.
 */
export function Suggestions({
  list,
  store,
  onChoose,
}: {
  list: List;
  /** A verified store checks buyers: the number line says "rapport acheteur". */
  store: boolean;
  onChoose: (choice: Suggestion) => void;
}) {
  const t = useTranslations("verify.suggest");
  const tiers = useTranslations("tiers");

  const line = (choice: Suggestion): Line => {
    switch (choice.group) {
      case "check":
        return choice.kind === "store"
          ? {
              icon: "search",
              text: choice.value,
              sub: t("store.sub", { platform: t(`platforms.${choice.platform}`) }),
              kind: t("store.kind"),
              dot: "red",
            }
          : {
              icon: "user",
              text: choice.display,
              sub: store ? t("phone.subStore") : t("phone.sub"),
              kind: store ? t("phone.kindStore") : t("phone.kind"),
              dot: "faint",
            };
      case "company":
        return {
          icon: "truck",
          text: choice.name,
          sub: t("company.sub"),
          kind: t("company.kind"),
          dot: "blue",
        };
      case "recent": {
        const tier = asTier(choice.store.tier);
        return {
          icon: "verify",
          text: choice.store.url,
          sub: `${choice.store.name} · ${tiers(`${tier}.label`)}`,
          kind: t("store.kind"),
          dot: tokenKey(tierLook(tier).color),
        };
      }
    }
  };

  return (
    <Card padded={false} testID="verify-suggestions" accessibilityLabel={t("aria")}>
      {list.groups.map((g, gi) => (
        <View key={g.key} accessibilityRole="list">
          {gi > 0 ? <Divider /> : null}
          <Text
            caps
            tone="faint"
            weight={600}
            accessibilityRole="header"
            style={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: 2 }}
          >
            {t(`groups.${g.key}`)}
          </Text>
          {"items" in g ? (
            g.items.map((choice) => (
              <Row
                key={choice.id}
                testID={`suggest-${choice.group}`}
                onPress={() => onChoose(choice)}
                {...line(choice)}
              />
            ))
          ) : g.key === "notHere" ? (
            <Row
              icon="users"
              text={t("notHere.text", { q: g.query })}
              sub={t("notHere.sub")}
              info
            />
          ) : (
            <Row icon="sparkles" text={t("tip.text")} sub={t("tip.sub")} info />
          )}
        </View>
      ))}
    </Card>
  );
}

function Row({
  icon,
  text,
  sub,
  kind,
  dot,
  info = false,
  onPress,
  testID,
}: Line & { info?: boolean; onPress?: () => void; testID?: string }) {
  const theme = useTheme();
  const body = (
    <>
      <View
        style={{
          width: 32,
          height: 32,
          alignItems: "center",
          justifyContent: "center",
          borderWidth: 1,
          borderColor: theme.colors.line,
          borderRadius: theme.radii.sm,
        }}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        <Icon name={icon} size={15} tone={info ? "redText" : "text"} strokeWidth={2.2} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text size={14} weight={600} numberOfLines={1}>
          {text}
        </Text>
        <Text size={12} tone="muted" numberOfLines={2}>
          {sub}
        </Text>
      </View>
      {kind ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5, maxWidth: 110 }}>
          {dot ? (
            <View
              style={{
                width: 7,
                height: 7,
                borderRadius: 4,
                backgroundColor: theme.colors[dot],
              }}
            />
          ) : null}
          <Text face="mono" size={11} tone="faint" numberOfLines={1} style={{ flexShrink: 1 }}>
            {kind}
          </Text>
        </View>
      ) : null}
    </>
  );
  const style = {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 8,
  };
  if (info) {
    return (
      <View style={style} aria-disabled>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => [
        style,
        { backgroundColor: pressed ? theme.colors.panel2 : "transparent" },
      ]}
    >
      {body}
    </Pressable>
  );
}
