import { router, type Href } from "expo-router";
import { View } from "react-native";

import { Icon, Text } from "@/components/ui";
import { useReference } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { useLookupWords } from "@/lib/lookups";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { STATE_LOOK } from "../data";
import {
  APPEAL_FACTS,
  FILE_FACTS,
  OUTCOME_GROUPS,
  PUBLIC_STATES,
  RULE_SECTIONS,
  TURN_FACTS,
} from "../web/data";
import { disputeNumbers, known, outcomesBySetter } from "../web/rules";
import { FactList, InfoPage, InfoSection, TextLink } from "./parts";

const id = (section: string) => `rules-${section}`;

/**
 * "Règles des litiges" (`/rules`, website `info/components/RulesScreen.tsx`): how a dispute goes,
 * as facts. Every deadline and threshold is read from `GET /reference` (settings an admin can
 * change), the outcomes and their words from its `claim_outcomes`; until it answers, a rule is
 * said without its number.
 */
export function RulesScreen() {
  const t = useTranslations("info.rules");
  const info = useTranslations("info");
  const theme = useTheme();
  const { data: reference } = useReference();
  const words = useLookupWords();
  const n = disputeNumbers(reference);
  const days = (d: number) => info("days", { n: d });
  const outcomes = outcomesBySetter(reference?.claim_outcomes);
  const sections = RULE_SECTIONS.map((s) => ({ id: id(s), label: t(`titles.${s}`) }));
  const kicker = (s: (typeof RULE_SECTIONS)[number]) =>
    t("step", { n: RULE_SECTIONS.indexOf(s) + 1 });

  const answer = n.answer
    ? n.answer.min === n.answer.max
      ? t("turns.answer", { state: "one", days: days(n.answer.min), min: 0, max: 0 })
      : t("turns.answer", { state: "range", days: "", min: n.answer.min, max: n.answer.max })
    : t("turns.answer", { state: "unknown", days: "", min: 0, max: 0 });

  const fileText: Record<(typeof FILE_FACTS)[number], string> = {
    what: t("file.what"),
    photo: t("file.photo", { state: known(n.minPhotos), n: n.minPhotos ?? 0 }),
    immutable: t("file.immutable"),
    others: t("file.others", { state: known(n.minReporters), n: n.minReporters ?? 0 }),
  };
  const turnText: Record<(typeof TURN_FACTS)[number], string> = {
    answer,
    turns: t("turns.turns", {
      state: known(n.turnDays),
      days: n.turnDays ? days(n.turnDays) : "",
    }),
    ajout: t("turns.ajout"),
    rounds: t("turns.rounds", { state: known(n.rounds), n: n.rounds ?? 0 }),
    late: t("turns.late"),
    proof: t("turns.proof"),
  };
  const stateText: Record<(typeof PUBLIC_STATES)[number]["key"], string> = {
    unverified: t("public.states.unverified.v"),
    final_review: t("public.states.final_review.v", {
      state: known(n.fastTrack),
      n: n.fastTrack ?? 0,
    }),
    verified: t("public.states.verified.v"),
  };
  const appealText: Record<(typeof APPEAL_FACTS)[number], string> = {
    window: t("appeal.window", {
      state: known(n.appealDays),
      days: n.appealDays ? days(n.appealDays) : "",
    }),
    other: t("appeal.other"),
  };

  return (
    <InfoPage page="rules" title={t("title")} lead={t("lead")} sections={sections}>
      <InfoSection id={id("file")} kicker={kicker("file")} title={t("titles.file")}>
        <FactList items={FILE_FACTS.map((k) => ({ key: k, text: fileText[k] }))} />
        <TextLink
          testID="rules-file-go"
          label={t("file.go")}
          onPress={() => router.push(ROUTES.newClaim as Href)}
        />
      </InfoSection>

      <InfoSection id={id("public")} kicker={kicker("public")} title={t("titles.public")}>
        <Text size={14} tone="textSoft" lineHeight={21} style={{ marginTop: 6 }}>
          {t("public.intro")}
        </Text>
        <View style={{ gap: 10, marginTop: 10 }} testID="rules-states">
          {PUBLIC_STATES.map((s) => {
            const look = STATE_LOOK[s.key];
            return (
              <View
                key={s.key}
                testID={`rules-state-${s.key}`}
                style={{
                  gap: 4,
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  borderRadius: theme.radii.strip,
                  borderWidth: 1,
                  borderStyle: look.dashed ? "dashed" : "solid",
                  borderColor: theme.colors[look.border],
                  backgroundColor: theme.colors.input,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Icon name={s.icon} size={15} strokeWidth={2.3} tone={look.text} />
                  <Text size={14} weight={700} tone={look.text}>
                    {t(`public.states.${s.key}.k`)}
                  </Text>
                </View>
                <Text size={13.5} tone="textSoft" lineHeight={20}>
                  {stateText[s.key]}
                </Text>
              </View>
            );
          })}
        </View>
        <FactList
          icon="info"
          items={[
            { key: "ai", text: t("public.ai") },
            { key: "private", text: t("public.private") },
          ]}
        />
      </InfoSection>

      <InfoSection id={id("turns")} kicker={kicker("turns")} title={t("titles.turns")}>
        <FactList items={TURN_FACTS.map((k) => ({ key: k, text: turnText[k] }))} />
      </InfoSection>

      <InfoSection id={id("end")} kicker={kicker("end")} title={t("titles.end")}>
        <Text size={14} tone="textSoft" lineHeight={21} style={{ marginTop: 6 }}>
          {t("end.intro")}
        </Text>
        <View style={{ gap: 10, marginTop: 10 }} testID="rules-outcomes">
          {OUTCOME_GROUPS.map((g) => (
            <View
              key={g}
              testID={`rules-outcomes-${g}`}
              style={{
                gap: 2,
                paddingHorizontal: 14,
                paddingVertical: 12,
                borderRadius: theme.radii.strip,
                borderWidth: 1,
                borderColor: theme.colors.line,
                backgroundColor: theme.colors.input,
              }}
            >
              <Text size={14} weight={700}>
                {t(`end.groups.${g}.k`)}
              </Text>
              <Text size={13} tone="muted" lineHeight={19}>
                {t(`end.groups.${g}.v`)}
              </Text>
              {outcomes[g].length ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                  {outcomes[g].map((o) => (
                    <View
                      key={o.code}
                      accessible
                      // the website's tooltip: the outcome's description, read with its name
                      accessibilityHint={words.description("outcomes", o.code) ?? undefined}
                      style={{
                        minHeight: 28,
                        justifyContent: "center",
                        paddingHorizontal: 10,
                        borderRadius: theme.radii.lg,
                        borderWidth: 1,
                        borderColor: theme.colors.lineHi,
                        backgroundColor: theme.colors.panel,
                      }}
                    >
                      <Text size={12.5}>{words.outcome(o.code) ?? o.code}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ))}
        </View>
      </InfoSection>

      <InfoSection id={id("appeal")} kicker={kicker("appeal")} title={t("titles.appeal")}>
        <FactList items={APPEAL_FACTS.map((k) => ({ key: k, text: appealText[k] }))} />
      </InfoSection>

      <Text size={12.5} tone="muted" lineHeight={19}>
        {t("numbers")}
      </Text>
    </InfoPage>
  );
}
