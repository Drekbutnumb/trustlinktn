"use client";

import { useTranslations } from "next-intl";

import { Button, Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { disputeHref, ROUTES } from "@/lib/routes";

import type { Filed } from "../api";
import { SENT_STEPS, type PrivateSet } from "../data";
import { Rule } from "./parts";

type Lines = (key: string, values: Record<string, string | number>) => string;

/**
 * The window after `201` (drawing state "sent"): the case number (or "privée"), where the claim
 * stands now as the answer says it, what happens next, "Voir le litige" and "Fermer".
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
  // the lines come from data arrays (data.ts): their keys are checked by __tests__/start.test.ts
  const tx = t as unknown as Lines;
  const set = isPrivate ? "private" : "public";
  const online = filed.public_state !== null && filed.public_state !== undefined;
  const values = {
    party: tc(`party.${party}`),
    who: privateSet,
    days,
    online: online ? "yes" : "no",
  };
  return (
    <div
      className="flex min-h-0 flex-1 tl-up flex-col items-center justify-center gap-3.5 overflow-y-auto p-8 text-center"
      data-testid="claim-sent"
      role="status"
    >
      <span
        aria-hidden
        className="grid size-[72px] tl-pop place-items-center rounded-full border-2 border-green text-green"
      >
        <Icon name="check" size={34} strokeWidth={2.4} />
      </span>
      <div className="font-mono text-[11px] font-semibold tracking-[0.12em] text-green">
        {filed.case_number
          ? t("kCase", { case: filed.case_number })
          : isPrivate
            ? t("kPrivate")
            : t("k")}
      </div>
      <h2 className="m-0 font-display text-[30px] font-bold tracking-[-0.02em]">
        {isPrivate ? t("titlePrivate") : online ? t("titleOnline") : t("titleChecking")}
      </h2>
      <div className="mt-1.5 w-full max-w-[520px]">
        <Rule tone="muted">{t("nextK")}</Rule>
      </div>
      <ul className="m-0 flex max-w-[520px] list-none flex-col gap-2 p-0 text-start">
        {SENT_STEPS[set].map((s) => (
          <li
            key={s.key}
            className="flex items-start gap-2.5 text-[14px] leading-[1.5] text-text-soft"
          >
            <span
              aria-hidden
              className={
                s.tone === "green"
                  ? "mt-[7px] size-2 shrink-0 rounded-full bg-green"
                  : "mt-[7px] size-2 shrink-0 rounded-full bg-line-hi"
              }
            />
            <span>
              <strong className="text-text">{tx(`steps.${set}.${s.key}.k`, values)}</strong>{" "}
              {tx(`steps.${set}.${s.key}.v`, values)}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-2.5 flex flex-wrap justify-center gap-2.5">
        <Button asChild size="lg">
          <Link href={disputeHref(filed.id)} data-testid="claim-open-dispute">
            {t("open")}
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href={ROUTES.disputes}>{t("close")}</Link>
        </Button>
      </div>
    </div>
  );
}
