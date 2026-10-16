/**
 * The screen's sticky footer: the reader's next step, under the thumb. It holds what the website
 * puts in the folded card's "what comes next" box and the composer's place — the turn's button
 * (Répondre, Répliquer, Ajouter la preuve, Ajouter une précision, Faire appel) with the clock, or
 * the answer to a settlement proposal (Accepter / Refuser).
 */
import { View } from "react-native";

import { Button, Icon, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { NEXT_TOKEN } from "../data";
import { countdownParts, type FooterAction } from "../logic";
import type { NextPlan } from "../web/rules";
import { K } from "./bits";

export function ActionBar({
  action,
  plan,
  outcome,
  now,
  busy,
  onCta,
  onDeal,
}: {
  action: FooterAction;
  plan: NextPlan;
  /** The proposal's outcome in words (a deal). */
  outcome: string | null;
  now: number;
  busy: "accept" | "decline" | null;
  onCta: (cta: NonNullable<NextPlan["cta"]>) => void;
  onDeal: (accept: boolean) => void;
}) {
  const t = useTranslations("dispute");
  const theme = useTheme();
  const tone = NEXT_TOKEN[plan.tone];
  const left = countdownParts(plan.until, now);

  if (action.kind === "deal") {
    return (
      <View style={{ gap: 8 }} testID="dispute-action-deal">
        <K tone="warnText">{t("folded.next.deal")}</K>
        {outcome ? (
          <Text face="display" weight={700} size={16}>
            {outcome}
          </Text>
        ) : null}
        <Text size={12.5} tone="warnText">
          {t("proposal.warn")}
        </Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Button
              testID="action-accept"
              block
              size="lg"
              label={t("folded.accept")}
              loading={busy === "accept"}
              disabled={busy !== null}
              onPress={() => onDeal(true)}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              testID="action-decline"
              block
              size="lg"
              variant="outline"
              label={t("folded.decline")}
              loading={busy === "decline"}
              disabled={busy !== null}
              onPress={() => onDeal(false)}
            />
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: 8 }} testID="dispute-action">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <K tone={tone}>
          {plan.key === "ending" ? t("thread.rule.end") : t(`folded.next.${plan.key}`)}
        </K>
        <View style={{ flex: 1 }} />
        {left ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              height: 24,
              paddingHorizontal: 8,
              borderRadius: theme.radii.xs,
              backgroundColor: theme.colors.warnBg,
            }}
          >
            <Icon name="clock" size={12} tone="warnText" strokeWidth={2.6} />
            <Text size={12} weight={700} tone="warnText">
              {t("band.countdown", left)}
            </Text>
          </View>
        ) : null}
      </View>
      <Button
        testID="action-cta"
        block
        size="lg"
        variant={action.red ? "primary" : "secondary"}
        label={t(`folded.cta.${action.cta}`)}
        onPress={() => onCta(action.cta)}
      />
    </View>
  );
}
