"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { useReference } from "@/lib/api";
import { useLookupWords } from "@/lib/lookups";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  APPEAL_FACTS,
  FILE_FACTS,
  OUTCOME_GROUPS,
  PUBLIC_STATES,
  RULE_SECTIONS,
  TURN_FACTS,
} from "../data";
import { disputeNumbers, known, outcomesBySetter } from "../rules";
import { FactList, InfoPage, InfoSection } from "./parts";

const id = (section: string) => `rules-${section}`;

/**
 * "Règles des litiges" (`/rules`, the footer of the drawings home, orders and post): how a dispute
 * goes, as facts. Every deadline and threshold is read from `GET /reference` (settings an admin
 * can change), the outcomes and their words from its `claim_outcomes`; until it answers, a rule is
 * said without its number.
 */
export function RulesScreen() {
  const t = useTranslations("info.rules");
  const info = useTranslations("info");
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
        <Link
          href={ROUTES.newClaim}
          className="mt-3 inline-block text-[13.5px] font-bold text-text"
        >
          {t("file.go")} ›
        </Link>
      </InfoSection>

      <InfoSection id={id("public")} kicker={kicker("public")} title={t("titles.public")}>
        <p className="m-0 mt-2 text-[14px] leading-[1.55] text-text-soft">{t("public.intro")}</p>
        <ol className="m-0 mt-3 flex list-none flex-col gap-2.5 p-0" data-testid="rules-states">
          {PUBLIC_STATES.map((s) => (
            <li
              key={s.key}
              className={cn("rounded-strip border bg-input px-3.5 py-2.5", s.border)}
              data-state={s.key}
            >
              <span className={cn("flex items-center gap-2 text-[14px] font-bold", s.text)}>
                <Icon name={s.icon} size={15} strokeWidth={2.3} />
                {t(`public.states.${s.key}.k`)}
              </span>
              <span className="mt-1 block text-[13.5px] leading-[1.5] text-text-soft">
                {stateText[s.key]}
              </span>
            </li>
          ))}
        </ol>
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
        <p className="m-0 mt-2 text-[14px] leading-[1.55] text-text-soft">{t("end.intro")}</p>
        <div className="mt-3 grid gap-3" data-testid="rules-outcomes">
          {OUTCOME_GROUPS.map((g) => (
            <div key={g} className="rounded-strip border border-line bg-input px-3.5 py-3">
              <p className="m-0 text-[14px] font-bold">{t(`end.groups.${g}.k`)}</p>
              <p className="m-0 mt-0.5 text-[13px] leading-[1.5] text-muted">
                {t(`end.groups.${g}.v`)}
              </p>
              {outcomes[g].length ? (
                <ul className="m-0 mt-2 flex list-none flex-wrap gap-1.5 p-0">
                  {outcomes[g].map((o) => (
                    <li
                      key={o.code}
                      title={words.description("outcomes", o.code) ?? undefined}
                      className="inline-flex min-h-7 items-center rounded-full border border-line-hi bg-panel px-2.5 text-[12.5px] text-text"
                    >
                      {words.outcome(o.code) ?? o.code}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ))}
        </div>
      </InfoSection>

      <InfoSection id={id("appeal")} kicker={kicker("appeal")} title={t("titles.appeal")}>
        <FactList items={APPEAL_FACTS.map((k) => ({ key: k, text: appealText[k] }))} />
      </InfoSection>

      <p className="m-0 px-1 text-[12.5px] leading-[1.5] text-muted">{t("numbers")}</p>
    </InfoPage>
  );
}
