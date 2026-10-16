"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { cn } from "@/lib/utils";

import { STATUS_TONE } from "../data";
import styles from "../dispute.module.css";
import type { StatusKey } from "../types";

/** Another public dispute of the same store (`GET /public/stores/{slug}/disputes`). */
export interface OtherDispute {
  href: string;
  title: string;
  status: StatusKey;
  /** "sept. 2026 · réglé en 3 jours", already written by the page. */
  when: string;
}

/**
 * What a reader who is not a party sees under the thread (drawing "a reader who is not a party"):
 * no comments — a dispute is told with evidence — so the same problem is a claim of one's own; and
 * the store's other public disputes with its public level.
 */
export function OutsideReader({
  fileHref,
  others,
  level,
  reportHref,
  storeHref = null,
}: {
  fileHref: string;
  others: OtherDispute[];
  /** The store's public level words ("Résolu à l'amiable"), or null when unknown. */
  level: string | null;
  reportHref: string | null;
  /** The store's page here (`/stores/<slug>`), when it has one. */
  storeHref?: string | null;
}) {
  const t = useTranslations("dispute");

  return (
    <section
      className={cn(styles.rise, "mt-3.5 grid grid-cols-2 gap-3 max-[760px]:grid-cols-1")}
      data-testid="dispute-outside"
    >
      <div
        className="relative rounded-lg border border-line bg-panel px-[18px] py-4"
        style={{ boxShadow: "inset 3px 0 0 var(--red)" }}
      >
        <span className={styles.k}>{t("outside.sameK")}</span>
        <p className="mt-1.5 mb-0 text-[14px] leading-[1.55] text-text-soft">{t("outside.same")}</p>
        <Link
          href={fileHref}
          className={cn(
            styles.go,
            "mt-3 inline-flex h-[38px] items-center rounded-md px-3.5 font-display text-[14px] font-bold no-underline",
          )}
        >
          {t("outside.file")}
        </Link>
      </div>
      <div className="relative rounded-lg border border-line bg-panel px-[18px] pt-4 pb-2.5">
        <span className={styles.k}>{t("outside.othersK")}</span>
        {others.length === 0 ? (
          <p className="mt-2 mb-0 text-[13px] text-muted">{t("outside.none")}</p>
        ) : (
          others.map((o) => (
            <Link
              key={o.href}
              href={o.href}
              className="-mx-2 mt-2 flex flex-col gap-1 rounded-md p-2 text-text no-underline hover:bg-panel2"
            >
              <span className="text-[13.5px] leading-[1.35] font-bold">{o.title}</span>
              <span className="flex items-center gap-[7px] text-[12px] text-muted">
                <span
                  aria-hidden="true"
                  className="size-[7px] rounded-full"
                  style={{ background: STATUS_TONE[o.status] }}
                />
                <strong className="text-text">{t(`band.status.${o.status}`)}</strong>
                <span aria-hidden="true">·</span>
                {o.when}
              </span>
            </Link>
          ))
        )}
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-line2 pt-2">
          <span className="text-[12.5px] text-muted" data-testid="dispute-outside-level">
            {level ? t("outside.level", { level }) : null}
          </span>
          <span className="flex-1" />
          {storeHref ? (
            <Link
              href={storeHref}
              className="inline-flex h-[30px] shrink-0 items-center gap-1 rounded-sm border border-transparent ps-2.5 pe-1.5 text-[13px] font-semibold whitespace-nowrap text-muted no-underline hover:border-line hover:bg-panel2 hover:text-text rtl:[&_svg]:-scale-x-100"
              data-testid="dispute-outside-store"
            >
              {t("outside.page")}
              <Icon name="chevronRight" size={13} strokeWidth={2.6} />
            </Link>
          ) : null}
          {reportHref ? (
            <Link
              href={reportHref}
              className="inline-flex h-[30px] shrink-0 items-center gap-1 rounded-sm border border-transparent ps-2.5 pe-1.5 text-[13px] font-semibold whitespace-nowrap text-muted no-underline hover:border-line hover:bg-panel2 hover:text-text rtl:[&_svg]:-scale-x-100"
            >
              {t("outside.report")}
              <Icon name="chevronRight" size={13} strokeWidth={2.6} />
            </Link>
          ) : null}
        </div>
      </div>
    </section>
  );
}
