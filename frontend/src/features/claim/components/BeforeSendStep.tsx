"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import { NEXTS, SEES, type PrivateSet } from "../data";
import { Rule, Step } from "./parts";

type Lines = (key: string, values: Record<string, string | number>) => string;

/**
 * Part 4 · "Avant d'envoyer": who will see what, what happens next (both follow who the claim is
 * about), and "J'ai compris qui verra quoi", which sending waits for.
 */
export function BeforeSendStep({
  isPrivate,
  privateSet,
  party,
  days,
  consent,
  onConsent,
}: {
  isPrivate: boolean;
  privateSet: PrivateSet;
  /** "store" | "company": how the public lines name the other side. */
  party: "store" | "company";
  /** The other side's days to answer. */
  days: number;
  consent: boolean;
  onConsent: (on: boolean) => void;
}) {
  const t = useTranslations("claim");
  // the lines come from data arrays (data.ts): their keys are checked by __tests__/start.test.ts
  const tx = t as unknown as Lines;
  const set = isPrivate ? "private" : "public";
  const values = { party: t(`party.${party}`), who: privateSet, days };
  return (
    <Step
      n={4}
      title={t("before.title")}
      done={consent}
      summary={consent ? t("before.done") : t("before.todo")}
    >
      <div className="flex flex-col gap-2.5" data-testid="claim-before">
        <Rule>{t("before.seesK")}</Rule>
        <ul className="m-0 flex list-none flex-col rounded-lg border border-line2 p-0">
          {SEES[set].map((row, i) => (
            <li
              key={row.key}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5",
                i > 0 && "border-t border-line2",
              )}
            >
              <span
                aria-hidden
                className="grid size-[30px] shrink-0 place-items-center rounded-pill border border-line text-muted"
              >
                <Icon name={row.icon} size={15} strokeWidth={2.2} />
              </span>
              <span className="text-[13.5px] leading-[1.45]">
                <strong>{tx(`sees.${set}.${row.key}.k`, values)}</strong>{" "}
                <span className="text-muted">{tx(`sees.${set}.${row.key}.v`, values)}</span>
              </span>
            </li>
          ))}
        </ul>
        <Rule>{t("before.nextK")}</Rule>
        <ol className="m-0 flex list-none flex-col rounded-lg border border-line2 p-0">
          {NEXTS[set].map((key, i) => (
            <li
              key={key}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5",
                i > 0 && "border-t border-line2",
              )}
            >
              <span
                aria-hidden
                className="grid size-[22px] shrink-0 place-items-center rounded-full border border-line-hi font-mono text-[11px] font-semibold text-muted"
              >
                {i + 1}
              </span>
              <span className="text-[13.5px] leading-[1.45]">
                <strong>{tx(`nexts.${set}.${key}.k`, values)}</strong>{" "}
                <span className="text-muted">{tx(`nexts.${set}.${key}.v`, values)}</span>
              </span>
            </li>
          ))}
        </ol>
        <button
          type="button"
          role="checkbox"
          aria-checked={consent}
          onClick={() => onConsent(!consent)}
          className="flex min-h-[46px] items-center gap-3 rounded-tile border border-line-hi bg-transparent px-3 text-start text-[14px] font-bold text-text hover:bg-panel2"
          data-testid="claim-consent"
        >
          <span
            aria-hidden
            className={cn(
              "grid size-5 shrink-0 place-items-center rounded-xs",
              consent ? "bg-green text-bg" : "border-[1.5px] border-line-hi",
            )}
          >
            {consent ? <Icon name="check" size={13} strokeWidth={3.4} /> : null}
          </span>
          {t("before.consent")}
        </button>
      </div>
    </Step>
  );
}
