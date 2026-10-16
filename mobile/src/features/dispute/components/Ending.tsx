/**
 * How the dispute ended (website `EndingBlock`, drawing "the ending"): a seal, the outcome as a
 * fact ("Résolu : remboursement", "Réponse avec des preuves contraires"), the moderator's written
 * reason, four facts, and for a party the appeal (once, another moderator decides). And the thread
 * card's footer line (website `ThreadFooter`).
 */
import { View } from "react-native";

import { Button, Icon, Text } from "@/components/ui";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { END_TOKEN } from "../data";
import { partyOf, withAlpha } from "../logic";
import { useOutcomeWords } from "../words";
import { daysBetween, factOf, flatProofs, turnsOf } from "../web/rules";
import type { ThreadView } from "../web/types";
import { Facts, K, StatusChip } from "./bits";

export function EndingBlock({
  view,
  asPublic,
  onAppeal,
}: {
  view: ThreadView;
  asPublic: boolean;
  onAppeal: (() => void) | null;
}) {
  const t = useTranslations("dispute");
  const format = useFormatter();
  const words = useOutcomeWords();
  const theme = useTheme();
  const c = theme.colors;
  const ending = view.ending;
  if (!ending) return null;

  const toneKey = END_TOKEN[ending.kind];
  const tone = c[toneKey];
  const day = (iso: string | null) =>
    iso ? format.dateTime(new Date(iso), { day: "2-digit", month: "2-digit" }) : "—";
  const outcome = words(ending.outcome);
  const party = partyOf(view.viewer) && !asPublic;
  const proofs = flatProofs(view);
  const sidesGave = new Set(proofs.map((p) => p.side)).size;

  const facts: [string, string][] =
    ending.kind === "resolved"
      ? [
          [t("ending.facts.filed"), day(view.createdAt)],
          [t("ending.facts.agreed"), day(ending.at)],
          [
            t("ending.facts.duration"),
            t("ending.days", { n: daysBetween(view.createdAt, ending.at ?? view.createdAt) }),
          ],
          [
            t("ending.facts.proofs"),
            t("ending.proofCount", { n: proofs.length, both: sidesGave > 1 ? "yes" : "no" }),
          ],
        ]
      : [
          [t("ending.facts.filed"), day(view.createdAt)],
          [t("ending.facts.decided"), day(ending.at)],
          [t("ending.facts.turns"), String(turnsOf(view))],
          [
            t("ending.facts.appeal"),
            ending.appealed
              ? t("ending.appealFiled")
              : ending.appealUntil
                ? t("ending.appealUntil", {
                    date: format.dateTime(new Date(ending.appealUntil), {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                    }),
                  })
                : "—",
          ],
        ];

  const foot =
    ending.kind === "resolved"
      ? t("ending.foot.resolved")
      : ending.appealed
        ? t("ending.foot.appealed")
        : t("ending.foot.decided");

  return (
    <View
      testID="dispute-ending"
      accessibilityLabel={t("ending.aria")}
      style={{
        marginTop: 2,
        paddingHorizontal: 16,
        paddingTop: 18,
        paddingBottom: 14,
        gap: 12,
        borderRadius: theme.radii.xl,
        borderWidth: 1,
        borderColor: withAlpha(tone, 0.5),
        backgroundColor: c.input,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          position: "absolute",
          top: 0,
          start: 24,
          end: 24,
          height: 2,
          backgroundColor: tone,
          opacity: 0.7,
        }}
      />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <View
          style={{
            width: 56,
            height: 56,
            borderRadius: 28,
            borderWidth: 2,
            borderColor: tone,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon
            name={ending.kind === "resolved" ? "check" : "scale"}
            size={26}
            tone={toneKey}
            strokeWidth={2.4}
          />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <K tone={toneKey}>
            {ending.kind === "resolved"
              ? t("ending.k.resolved", { date: day(ending.at) })
              : t("ending.k.decided", { date: day(ending.at) })}
          </K>
          <Text face="display" weight={700} size={22} lineHeight={26}>
            {ending.kind === "resolved" ? t("ending.resolvedTitle", { outcome }) : outcome}
          </Text>
        </View>
      </View>
      <Text size={14} tone="textSoft">
        {ending.kind === "resolved" ? t("ending.sub.resolved") : t("ending.sub.decided")}
      </Text>
      {ending.kind === "decided" && ending.reason ? (
        <View
          style={{
            borderStartWidth: 2,
            borderStartColor: tone,
            paddingStart: 12,
            paddingVertical: 4,
          }}
        >
          <Text size={13.5} tone="muted">
            <Text size={13.5} weight={700}>
              {t("ending.reason")}{" "}
            </Text>
            {ending.reason}
          </Text>
        </View>
      ) : null}
      <Facts items={facts} />
      {party ? (
        <View style={{ gap: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.line2 }}>
          <Text size={13} tone="muted">
            {foot}
          </Text>
          {ending.kind === "decided" && ending.canAppeal && !ending.appealed && onAppeal ? (
            <Button
              testID="dispute-appeal"
              label={t("ending.appeal")}
              variant="outline"
              onPress={onAppeal}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** Where the dispute stands, the one fact that matters now, and the case number with the version shown. */
export function ThreadFooter({ view, asPublic }: { view: ThreadView; asPublic: boolean }) {
  const t = useTranslations("dispute");
  const words = useOutcomeWords();
  const theme = useTheme();
  const fact = factOf(view);
  const party = partyOf(view.viewer);
  const outcome = words(view.ending?.outcome ?? "other");
  const days = view.ending?.at ? daysBetween(view.createdAt, view.ending.at) : 0;
  return (
    <View
      testID="dispute-footer"
      style={{
        marginTop: 14,
        paddingTop: 12,
        gap: 8,
        borderTopWidth: 1,
        borderTopColor: theme.colors.line2,
      }}
    >
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <StatusChip status={view.status} />
        <Text size={12.5} tone="muted" style={{ flexShrink: 1 }}>
          {t(`fact.${fact}`, { outcome, days })}
        </Text>
      </View>
      {view.caseNumber ? (
        <Text face="mono" size={11.5} tone="faint">
          {view.caseNumber}
          {asPublic || !party ? t("fact.metaPublic") : t("fact.metaOriginals")}
        </Text>
      ) : null}
    </View>
  );
}
