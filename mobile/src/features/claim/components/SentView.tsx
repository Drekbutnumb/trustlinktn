import { useEffect, useState } from "react";
import { Animated, Platform, ScrollView, View } from "react-native";

import { animatedSpring, Icon, Kicker, SectionLabel, SPRINGS, Text, Title } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import type { Filed } from "../web/api";
import { SENT_STEPS, type PrivateSet } from "../web/data";

type Lines = (key: string, values: Record<string, string | number>) => string;

/**
 * The flow after `201` (drawing state "sent", the website's SentView): the case number (or
 * "privée"), where the claim stands now as the answer says it, what happens next. "Voir le litige"
 * and "Fermer" sit in the flow's footer.
 */
export function SentView({
  filed,
  isPrivate,
  privateSet,
  party,
  days,
}: {
  filed: Filed;
  isPrivate: boolean;
  privateSet: PrivateSet;
  party: "store" | "company";
  days: number;
}) {
  const t = useTranslations("claim.sent");
  const tc = useTranslations("claim");
  const theme = useTheme();
  // the lines come from data arrays (web/data.ts): the website's tests check their words
  const tx = t as unknown as Lines;
  const set = isPrivate ? "private" : "public";
  const online = filed.public_state !== null && filed.public_state !== undefined;
  const values = {
    party: tc(`party.${party}`),
    who: privateSet,
    days,
    online: online ? "yes" : "no",
  };
  const [pop] = useState(() => new Animated.Value(theme.reducedMotion ? 1 : 0.6));
  useEffect(() => {
    if (theme.reducedMotion) return;
    // the motion language's spring: it settles, never bounces
    Animated.spring(pop, {
      ...animatedSpring(SPRINGS.rise),
      toValue: 1,
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [pop, theme.reducedMotion]);

  return (
    <ScrollView
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: "center",
        alignItems: "center",
        gap: 14,
        paddingHorizontal: 20,
        paddingVertical: 28,
      }}
      testID="claim-sent"
      accessibilityLiveRegion="polite"
    >
      <Animated.View
        style={{
          width: 72,
          height: 72,
          borderRadius: 36,
          alignItems: "center",
          justifyContent: "center",
          borderWidth: 2,
          borderColor: theme.colors.green,
          transform: [{ scale: pop }],
        }}
      >
        <Icon name="check" size={34} tone="green" strokeWidth={2.4} />
      </Animated.View>
      <Kicker tone="green">
        {filed.case_number
          ? t("kCase", { case: filed.case_number })
          : isPrivate
            ? t("kPrivate")
            : t("k")}
      </Kicker>
      <Title size={26} align="center" accessibilityRole="header">
        {isPrivate ? t("titlePrivate") : online ? t("titleOnline") : t("titleChecking")}
      </Title>
      <View style={{ alignSelf: "stretch", gap: 10, marginTop: 6 }}>
        <SectionLabel tone="muted">{t("nextK")}</SectionLabel>
        {SENT_STEPS[set].map((s) => (
          <View key={s.key} style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                marginTop: 7,
                backgroundColor: s.tone === "green" ? theme.colors.green : theme.colors.lineHi,
              }}
            />
            <Text size={14} tone="textSoft" style={{ flex: 1 }}>
              <Text size={14} weight={700}>
                {tx(`steps.${set}.${s.key}.k`, values)}
              </Text>
              {` ${tx(`steps.${set}.${s.key}.v`, values)}`}
            </Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
