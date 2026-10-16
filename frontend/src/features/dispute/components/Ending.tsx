"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import { STATUS_TONE } from "../data";
import styles from "../dispute.module.css";
import { daysBetween, factOf, flatProofs, turnsOf } from "../rules";
import type { ThreadView } from "../types";
import { useOutcomeWords } from "./Thread";

/** A finished dispute's colour: settled by both sides (green) or decided by a moderator (blue). */
const END_TONE = { resolved: "var(--green)", decided: "var(--blue)" } as const;

/**
 * The block that closes the thread (drawing "the ending"): a seal, how it ended as a fact
 * ("Résolu : remboursement", "Réponse avec des preuves contraires"), the moderator's written reason,
 * four facts, and for a party the appeal (once, another moderator decides).
 */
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
  const ending = view.ending;
  if (!ending) return null;

  const tone = END_TONE[ending.kind];
  const day = (iso: string | null) =>
    iso ? format.dateTime(new Date(iso), { day: "2-digit", month: "2-digit" }) : "—";
  const outcome = words(ending.outcome);
  const party = (view.viewer === "reporter" || view.viewer === "store") && !asPublic;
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
    <section
      aria-label={t("ending.aria")}
      data-testid="dispute-ending"
      className={cn(
        styles.rise,
        "relative mt-0.5 overflow-hidden rounded-xl bg-input px-6 pt-[22px] pb-4",
      )}
      style={{ border: `1px solid color-mix(in srgb, ${tone} 50%, transparent)` }}
    >
      <span
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-0.5"
        style={{ background: `linear-gradient(90deg, transparent, ${tone}, transparent)` }}
      />
      <div className="flex items-center gap-[18px]">
        <span
          aria-hidden="true"
          className={cn(
            styles.seal,
            "box-border flex size-16 shrink-0 items-center justify-center rounded-full",
          )}
          style={{ border: `2px solid ${tone}`, color: tone }}
        >
          <Icon
            name={ending.kind === "resolved" ? "check" : "scale"}
            size={30}
            strokeWidth={2.4}
            className={ending.kind === "resolved" ? styles.draw : undefined}
          />
        </span>
        <div className="min-w-0">
          <div className={styles.k} style={{ color: tone }}>
            {ending.kind === "resolved"
              ? t("ending.k.resolved", { date: day(ending.at) })
              : t("ending.k.decided", { date: day(ending.at) })}
          </div>
          <div className="mt-[3px] font-display text-[30px] leading-[1.12] font-bold tracking-[-0.02em] max-[640px]:text-[23px]">
            {ending.kind === "resolved" ? t("ending.resolvedTitle", { outcome }) : outcome}
          </div>
          <p className="mt-1.5 mb-0 max-w-[680px] text-[14.5px] leading-[1.55] text-text-soft">
            {ending.kind === "resolved" ? t("ending.sub.resolved") : t("ending.sub.decided")}
          </p>
        </div>
      </div>
      {ending.kind === "decided" && ending.reason ? (
        <p
          className="mt-3.5 mb-0 py-1 ps-3 text-[13.5px] leading-[1.55] text-muted"
          style={{ borderInlineStart: `2px solid ${tone}` }}
        >
          <strong className="text-text">{t("ending.reason")} </strong>
          {ending.reason}
        </p>
      ) : null}
      <div className="mt-4 grid grid-cols-4 border-t border-line2 max-[640px]:grid-cols-2">
        {facts.map(([k, v]) => (
          <div key={k} className={cn(styles.cell, "pt-3")}>
            <div className={styles.k}>{k}</div>
            <div className={styles.val}>{v}</div>
          </div>
        ))}
      </div>
      {party ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-line2 pt-3 text-[13px] text-muted">
          <span>{foot}</span>
          <span className="flex-1" />
          {ending.kind === "decided" && ending.canAppeal && !ending.appealed && onAppeal ? (
            <button
              type="button"
              onClick={onAppeal}
              className={cn(
                styles.ghost,
                "inline-flex h-9 items-center rounded-md border border-line-hi px-3.5 text-[13.5px] font-bold whitespace-nowrap text-text",
              )}
            >
              {t("ending.appeal")}
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/**
 * The thread card's footer (drawing): where the dispute stands, the one fact that matters now,
 * and the case number with which version is shown.
 */
export function ThreadFooter({ view, asPublic }: { view: ThreadView; asPublic: boolean }) {
  const t = useTranslations("dispute");
  const words = useOutcomeWords();
  const fact = factOf(view);
  const party = view.viewer === "reporter" || view.viewer === "store";
  const outcome = words(view.ending?.outcome ?? "other");
  const days = view.ending?.at ? daysBetween(view.createdAt, view.ending.at) : 0;

  return (
    <footer className="mt-3.5 flex flex-wrap items-center gap-2.5 border-t border-line2 pt-3.5">
      <span className="inline-flex h-7 items-center gap-[7px] rounded-sm border border-line px-2.5 text-[12.5px] font-bold">
        <span
          aria-hidden="true"
          className="size-[7px] rounded-full"
          style={{ background: STATUS_TONE[view.status] }}
        />
        {t(`band.status.${view.status}`)}
      </span>
      <span aria-hidden="true" className={styles.vr} />
      <span className="text-[12.5px] text-muted">{t(`fact.${fact}`, { outcome, days })}</span>
      <span className="flex-1" />
      {view.caseNumber ? (
        <>
          <span aria-hidden="true" className={styles.vr} />
          <span className="font-mono text-[11.5px] text-faint">
            {view.caseNumber}
            {asPublic || !party ? t("fact.metaPublic") : t("fact.metaOriginals")}
          </span>
        </>
      ) : null}
    </footer>
  );
}
