"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";

import { Chip, Icon } from "@/components/ui";
import { apiErrorText, FullDate } from "@/features/mod-stores";
import { Link } from "@/i18n";
import { moderationHref, storeHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import type { CheckNumbers, Flag, Revocation } from "../api";
import { ERROR_CODES, known, ratioOf, STATUS_DOT } from "../data";

/** A status as a neutral outline with its text and a 6 px dot (as on the other staff pages). */
const OUTLINE_CHIP = "border-line-hi bg-transparent text-text";

/** An API error in words: the app's `errors.codes`, then this page's own, else a general line. */
export function useErrorText() {
  const t = useTranslations("modBuyerReports");
  const codes = useTranslations("errors.codes");
  return useCallback(
    (e: unknown) =>
      apiErrorText(
        e,
        [
          (c) => (codes.has(c as never) ? codes(c as never) : null),
          (c) => {
            const k = known(ERROR_CODES, c);
            return k ? t(`errors.${k}`) : null;
          },
        ],
        t("errors.generic"),
        t("errors.network"),
      ),
    [t, codes],
  );
}

export function FlagStatusChip({ status }: { status: Flag["status"] }) {
  const t = useTranslations("modBuyerReports.statuses");
  return (
    <Chip
      variant="neutral"
      dot
      dotClassName={STATUS_DOT[status] ?? "bg-muted"}
      className={OUTLINE_CHIP}
      data-testid="flag-status"
    >
      {t(status)}
    </Chip>
  );
}

/** The checks of an account against its orders over the window, as tiles. */
export function NumbersStrip({
  n,
  over,
  testId,
}: {
  n: CheckNumbers;
  /** The scan's rule holds (the ratio tile turns red). */
  over?: boolean;
  testId?: string;
}) {
  const t = useTranslations("modBuyerReports.numbers");
  const tiles = [
    { id: "checks", value: n.checks, sub: t("checksSub", { days: n.window_days }) },
    { id: "numbers", value: n.numbers, sub: t("numbersSub") },
    { id: "orders", value: n.orders, sub: t("ordersSub", { days: n.window_days }) },
    { id: "ratio", value: `×${ratioOf(n)}`, sub: t("ratioSub") },
  ] as const;
  return (
    <dl
      className="m-0 grid grid-cols-4 gap-px overflow-hidden rounded-xl border border-line2 bg-line2 max-[760px]:grid-cols-2"
      data-testid={testId ?? "check-numbers"}
    >
      {tiles.map((x) => (
        <div key={x.id} className="min-w-0 bg-input px-4 py-3.5" data-testid={`tile-${x.id}`}>
          <dt className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t(x.id)}
          </dt>
          <dd
            className={cn(
              "m-0 mt-1 font-display text-[24px] leading-none font-bold",
              x.id === "ratio" && over ? "text-red-text" : "text-text",
            )}
          >
            {x.value}
          </dd>
          <p className="m-0 mt-1.5 text-[11.5px] leading-snug text-muted">{x.sub}</p>
        </div>
      ))}
    </dl>
  );
}

/** Who checked: the account (its staff page) and the store it ran then (its public page). */
export function WhoChecked({ account, store }: { account: Flag["account"]; store: Flag["store"] }) {
  const t = useTranslations("modBuyerReports");
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13.5px]">
      <span className="inline-flex items-center gap-1.5">
        <Icon name="user" size={14} className="text-muted" />
        {account ? (
          <Link
            href={moderationHref("users", account.id)}
            className="font-bold text-text underline-offset-2 hover:underline"
            data-testid="checked-by"
          >
            {account.nickname ?? t("noNickname")}
          </Link>
        ) : (
          <span className="text-muted">{t("noAccount")}</span>
        )}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Icon name="storefront" size={14} className="text-muted" />
        {store ? (
          store.slug ? (
            <Link
              href={storeHref(store.slug)}
              className="font-bold text-text underline-offset-2 hover:underline"
              data-testid="checked-store"
            >
              {store.name}
            </Link>
          ) : (
            <strong data-testid="checked-store">{store.name}</strong>
          )
        ) : (
          <span className="text-muted">{t("noStore")}</span>
        )}
        {store?.verification_kind ? (
          <Chip variant="green">
            {store.verification_kind === "native" ? t("verifiedHere") : t("verified")}
          </Chip>
        ) : null}
      </span>
    </div>
  );
}

/** The account's buyer reports are revoked now: since when, until when, why. */
export function RevocationLine({ r }: { r: Revocation }) {
  const t = useTranslations("modBuyerReports.revocation");
  return (
    <div
      className="flex flex-col gap-1 rounded-tile border border-line bg-panel2 px-3.5 py-2.5 text-[13px] leading-snug"
      data-testid="revocation"
    >
      <p className="m-0 flex flex-wrap items-center gap-1.5 font-bold text-text">
        <Icon name="lock" size={14} />
        {t("title")}
        <span className="font-normal text-muted">
          {t("since")} <FullDate at={r.since} />
        </span>
        <span className="font-normal text-muted">
          {r.until ? (
            <>
              {t("until")} <FullDate at={r.until} />
            </>
          ) : (
            t("untilBack")
          )}
        </span>
      </p>
      <p className="m-0 text-text-soft">{r.reason}</p>
    </div>
  );
}
