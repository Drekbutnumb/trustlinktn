"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { Link, useFormatter } from "@/i18n";
import type { StoreLookup } from "@/lib/api";
import { signInHref } from "@/lib/auth/guard";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import styles from "../verify.module.css";

/** `resolved_from`: the pasted link was a listing whose public page names its seller. */
export type ResolvedFrom = NonNullable<StoreLookup["resolved_from"]>;
/** `unresolved`: why a listing or a share link was not matched to a store. */
export type UnresolvedWhy = NonNullable<StoreLookup["unresolved"]>;

/**
 * "Annonce de <seller>", above the report: the pasted link was a marketplace listing (or a share
 * link) whose public page names its seller, and the report under it is that seller's page.
 */
export function ListingFrom({ from, seller }: { from: ResolvedFrom; seller: string }) {
  const t = useTranslations("verify.listing");
  const format = useFormatter();
  const date = format.dateTime(new Date(from.found_at), { day: "numeric", month: "long" });
  return (
    <p
      className="m-0 mb-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[14px]"
      data-testid="report-listing"
    >
      <Icon name="link" size={14} strokeWidth={2.2} aria-hidden="true" className="self-center" />
      <strong>{t("from", { seller })}</strong>
      <span className="text-[13px] text-muted">{t("how", { platform: from.platform, date })}</span>
    </p>
  );
}

/**
 * A listing or a share link that could not be matched to a store, worded as a fact (why), with
 * what to do instead: paste the seller's page, or send a screenshot.
 */
export function LinkUnresolved({
  why,
  signedIn,
  onPastePage,
}: {
  why: UnresolvedWhy | null;
  signedIn: boolean;
  onPastePage: () => void;
}) {
  const t = useTranslations("verify");
  const reason = why?.reason ?? "short_link";
  const text =
    why && reason !== "short_link"
      ? t(`unresolvedWhy.${reason}`, { platform: why.platform })
      : t("unresolved");
  const claim = `${ROUTES.newClaim}?about=store`;
  return (
    <div
      className={cn(styles.block, "flex items-start gap-3")}
      role="status"
      data-testid="verify-unresolved"
      data-reason={reason}
    >
      <span aria-hidden="true" className={styles.unresolvedIcon}>
        <Icon name="link" size={16} strokeWidth={2.2} />
      </span>
      <div className="min-w-0 flex-1">
        <strong className="text-[15px]">
          {why?.listing ? t("unresolvedListingTitle") : t("unresolvedTitle")}
        </strong>
        <p className="mt-1 mb-0 text-[13.5px] leading-[1.55] text-muted">{text}</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <button type="button" className={cn(styles.ghost, styles.ghostHi)} onClick={onPastePage}>
            <Icon name="clipboard" size={14} strokeWidth={2.2} />
            {t("pastePage")}
          </button>
          <Link
            href={signedIn ? claim : signInHref(claim)}
            className={cn(styles.ghost, styles.ghostMuted, "no-underline")}
          >
            <Icon name="picture" size={14} strokeWidth={2.2} />
            {t("sendShot")}
          </Link>
        </div>
      </div>
    </div>
  );
}
