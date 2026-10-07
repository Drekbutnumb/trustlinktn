"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";

import { Avatar, Mono } from "@/components/ui";
import { Link } from "@/i18n";
import { storeHref } from "@/lib/routes";

import { getStorePage, storeSlug, type StorePage } from "../api";
import { initials, platformName, storeState } from "../data";
import { TierChip, When } from "./parts";

/**
 * A store as the Marché shows it: its name (a link to its page when it has one), how it was
 * verified ("Vérifiée" by a code elsewhere, "Vérifiée sur TrustLinkTN" when born here), its
 * evidence tier and its public numbers.
 */
export function StoreCard({
  name,
  slug,
  verification,
  tier,
  facts,
  extra,
}: {
  name: string;
  slug: string | null | undefined;
  verification: "social" | "native" | null | undefined;
  tier: string | null | undefined;
  facts?: readonly ReactNode[];
  extra?: ReactNode;
}) {
  const t = useTranslations("modMarket.store");
  return (
    <div className="flex min-w-0 items-start gap-3" data-testid="store-card">
      <Avatar size="md">{initials(name)}</Avatar>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {slug ? (
            <Link
              href={storeHref(slug)}
              className="truncate text-[14.5px] font-bold text-text no-underline hover:underline"
              data-testid="store-link"
            >
              {name}
            </Link>
          ) : (
            <strong className="truncate text-[14.5px]">{name}</strong>
          )}
          <TierChip tier={tier} />
        </div>
        <p className="m-0 mt-0.5 text-[12.5px] text-muted">
          {verification === "native"
            ? t("verifiedHere")
            : verification === "social"
              ? t("verified")
              : t("notVerified")}
          {facts?.length
            ? facts.map((f, i) => (
                <span key={i}>
                  {" · "}
                  {f}
                </span>
              ))
            : null}
        </p>
        {extra}
      </div>
    </div>
  );
}

/**
 * The store of a product in review: the review only gives its profile, so its short name and its
 * page are asked (public calls); a store without a page shows what the review gives.
 */
export function ReviewStore({
  store,
}: {
  store: {
    profile_id: string;
    platform: string;
    handle?: string | null;
    url: string;
    name?: string | null;
  };
}) {
  const t = useTranslations("modMarket.store");
  const [page, setPage] = useState<{ id: string; page: StorePage | null } | null>(null);
  useEffect(() => {
    const c = new AbortController();
    storeSlug(store.profile_id, c.signal)
      .then((s) => getStorePage(s.slug, c.signal))
      .then(
        (p) => setPage({ id: store.profile_id, page: p }),
        () => {
          if (!c.signal.aborted) setPage({ id: store.profile_id, page: null });
        },
      );
    return () => c.abort();
  }, [store.profile_id]);
  const p = page?.id === store.profile_id ? page.page : null;
  const name = p?.name ?? store.name ?? store.handle ?? store.url;
  return (
    <div className="flex flex-col gap-3">
      <StoreCard
        name={name}
        slug={p?.slug}
        verification={p?.verification.kind ?? null}
        tier={p?.facts.evidence_state}
        facts={
          p
            ? [
                t("products", { n: p.counts.products }),
                t("disputes", { n: p.counts.disputes }),
                t("reviews", { n: p.counts.reviews }),
              ]
            : []
        }
      />
      <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[12.5px]">
        <dt className="text-muted">{t("elsewhere")}</dt>
        <dd className="m-0 min-w-0">
          <a
            href={store.url}
            target="_blank"
            rel="noreferrer noopener"
            className="font-bold text-text"
          >
            {platformName(store.platform)}
            {store.handle ? (
              <>
                {" "}
                <Mono>@{store.handle}</Mono>
              </>
            ) : null}
          </a>
        </dd>
        {p ? (
          <>
            <dt className="text-muted">{t("record")}</dt>
            <dd className="m-0">
              <Mono className="text-[12px]">{p.facts.record_number}</Mono>
            </dd>
            <dt className="text-muted">{t("since")}</dt>
            <dd className="m-0">
              <When at={p.verification.verified_at} />
            </dd>
            <dt className="text-muted">{t("status")}</dt>
            <dd className="m-0">{t(`states.${storeState(p.status)}` as "states.open")}</dd>
          </>
        ) : page ? (
          <>
            <dt className="text-muted">{t("page")}</dt>
            <dd className="m-0 text-muted">{t("noPage")}</dd>
          </>
        ) : null}
      </dl>
    </div>
  );
}
