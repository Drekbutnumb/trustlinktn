"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { Chip, EmptyState, Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";

import {
  claimRows,
  isKnownClaimStatus,
  shortId,
  storeLapsed,
  storeLinks,
  type Account,
  type AccountStore,
} from "../data";
import { Bar, SectionLabel } from "./parts";

/**
 * "Faits": the account's claims by status (as reporter), what is reported about its number, the
 * stores it holds with their links, the appeals of its sanctions waiting in the queue.
 */
export function FactsPart({
  account,
  appealIds,
}: {
  account: Account;
  /** Sanction id -> open appeal id (from the appeals queue). */
  appealIds: Record<string, string>;
}) {
  const t = useTranslations("modUsers.factsPart");
  const rows = claimRows(account.claims_filed);
  const max = Math.max(0, ...rows.map((r) => r.n));
  const appeals = Object.entries(appealIds);
  return (
    <div className="grid items-start gap-4 xl:grid-cols-2" data-testid="part-facts">
      <section className="rounded-xl border border-line bg-panel p-4" aria-labelledby="claims-k">
        <SectionLabel id="claims-k" icon="claims" count={rows.reduce((a, r) => a + r.n, 0)}>
          {t("claims")}
        </SectionLabel>
        {rows.length === 0 ? (
          <p className="m-0 mt-3 text-[13px] text-muted">{t("noClaims")}</p>
        ) : (
          <ul
            className="m-0 mt-3 flex list-none flex-col gap-2.5 p-0"
            data-testid="claims-by-status"
          >
            {rows.map((r) => (
              <li key={r.status} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1">
                <span className="truncate text-[13px] text-text">
                  {isKnownClaimStatus(r.status)
                    ? t(`status.${r.status}` as "status.submitted")
                    : r.status}
                </span>
                <span className="font-mono text-[12.5px] font-bold">{r.n}</span>
                <span className="col-span-2">
                  <Bar value={r.n} max={max} />
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="m-0 mt-3 border-t border-line2 pt-3 text-[12.5px] text-muted">
          {t("against", { n: account.claims_against })}
        </p>
      </section>

      <section className="rounded-xl border border-line bg-panel p-4" aria-labelledby="stores-k">
        <SectionLabel id="stores-k" icon="storefront" count={account.stores.length}>
          {t("stores")}
        </SectionLabel>
        {account.stores.length === 0 ? (
          <p className="m-0 mt-3 text-[13px] text-muted">{t("noStores")}</p>
        ) : (
          <ul className="m-0 mt-2 list-none divide-y divide-line2 p-0" data-testid="account-stores">
            {account.stores.map((s) => (
              <StoreRow key={s.url} store={s} />
            ))}
          </ul>
        )}
      </section>

      <section
        className="rounded-xl border border-line bg-panel p-4 xl:col-span-2"
        aria-labelledby="appeals-k"
      >
        <SectionLabel id="appeals-k" icon="scale" count={appeals.length}>
          {t("appeals")}
        </SectionLabel>
        {appeals.length === 0 ? (
          <EmptyState size="sm" align="start" className="mt-3" title={t("noAppeals")} />
        ) : (
          <ul className="m-0 mt-2 flex list-none flex-col gap-1.5 p-0">
            {appeals.map(([sanctionId, appealId]) => (
              <li key={appealId}>
                <Link
                  href={moderationHref("appeals", appealId)}
                  className="flex items-center gap-2 rounded-md border border-line bg-panel2 px-3 py-2 text-[13px] font-bold text-text no-underline hover:border-line-hi"
                >
                  <Icon name="scale" size={14} className="text-(--tint)" />
                  {t("appealOf", { id: shortId(sanctionId) })}
                  <span className="flex-1" />
                  <Icon name="chevronRight" size={14} className="rtl:rotate-180" />
                </Link>
              </li>
            ))}
          </ul>
        )}
        <p className="m-0 mt-2 text-[12px] text-muted">{t("appealsNote")}</p>
      </section>
    </div>
  );
}

function StoreRow({ store }: { store: AccountStore }) {
  const t = useTranslations("modUsers.factsPart");
  const format = useFormatter();
  const [now] = useState(() => Date.now());
  const links = storeLinks(store);
  const lapsed = storeLapsed(store, now);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5">
      <span className="min-w-0 flex-1">
        <strong className="block text-[13.5px] capitalize">{store.platform}</strong>
        <span className="block truncate font-mono text-[11.5px] text-muted" dir="ltr">
          {store.handle ?? store.url}
        </span>
      </span>
      <Chip variant={lapsed ? "warn" : "green"}>
        {store.verification_kind === "native" ? t("verifiedHere") : t("verified")}
      </Chip>
      <span className="w-full text-[12px] text-muted">
        {store.valid_until === null
          ? t("noExpiry")
          : lapsed
            ? t("lapsed", {
                at: format.dateTime(new Date(store.valid_until), { dateStyle: "medium" }),
              })
            : t("validUntil", {
                at: format.dateTime(new Date(store.valid_until), { dateStyle: "medium" }),
              })}
      </span>
      <span className="flex w-full flex-wrap gap-3 text-[12.5px]">
        {links.page ? (
          <Link href={links.page} className="font-bold text-text">
            {t("storePage")} ›
          </Link>
        ) : null}
        {links.check ? (
          <Link href={links.check} className="font-bold text-text">
            {t("check")} ›
          </Link>
        ) : null}
        {links.external ? (
          <a
            href={links.external}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="inline-flex items-center gap-1 font-bold text-text"
          >
            {t("external")}
            <Icon name="link" size={12} />
          </a>
        ) : null}
      </span>
    </li>
  );
}
