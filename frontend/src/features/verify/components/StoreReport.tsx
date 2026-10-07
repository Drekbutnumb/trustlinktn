"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";

import { Dialog, DialogContent, DialogTitle, Icon } from "@/components/ui";
import { useTicketWindow } from "@/features/shell";
import { Link } from "@/i18n";
import { api, TIERS, unwrap, useMe, type StoreLookup, type Tier } from "@/lib/api";
import { useLookupWords } from "@/lib/lookups";
import { disputeHref, ROUTES, scanReportHref } from "@/lib/routes";
import { TIER_LOOK } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import styles from "../verify.module.css";

/**
 * A store's report (drawing "3 · the report: the page itself"): the state of the evidence and why,
 * the timeline, the reviewed reports (each public one opens its thread), identity and answers, photos,
 * orders and ratings — never mixed into one score. Facts only; it never says "arnaque".
 */
export function StoreReport({ result, input }: { result: StoreLookup; input: string }) {
  const { openTicket } = useTicketWindow();
  const t = useTranslations("verify.report");
  const tiers = useTranslations("tiers");
  const lookups = useLookupWords();
  const format = useFormatter();
  const { isSignedIn } = useMe();
  const [why, setWhy] = useState(false);
  const [copied, setCopied] = useState(false);
  const extra = result;
  const [followed, setFollowed] = useState(false);
  const side = result.claims_by_buyers;
  const store = result.store;
  const tier = side.tier as Tier;
  const look = TIER_LOOK[tier];
  const reviewed = side.reviewed_total;
  const under = side.under_review + side.under_final_review;
  const answered = store?.answered ?? 0;
  const settled = store?.settled ?? 0;
  const name = store?.name ?? store?.current_handle ?? result.display;
  const initials = name.replace(/^@/, "").slice(0, 2).toUpperCase();
  const month = (iso: string) => format.dateTime(new Date(iso), { month: "long", year: "numeric" });
  const share = scanReportHref(input);

  const brief: string[] = [
    reviewed > 0 ? t("brief.reports", { n: reviewed, under }) : t("brief.none"),
    store?.owner_verified
      ? t("brief.owner", { since: store.verified_since ? month(store.verified_since) : "—" })
      : t("brief.notOwner"),
    ...(reviewed > 0 ? [t("brief.answers", { answered, n: reviewed, settled })] : []),
    ...(result.photos && result.photos.also_on_other_stores > 0
      ? [t("brief.photos", { n: result.photos.also_on_other_stores })]
      : []),
    ...(result.commerce && result.commerce.orders_delivered_confirmed > 0
      ? [t("brief.orders", { n: result.commerce.orders_delivered_confirmed })]
      : []),
  ];

  return (
    <section aria-labelledby="rp-title" className="mt-6" data-testid="store-report">
      {/* header */}
      <header className={styles.reportHead}>
        <span aria-hidden="true" className={styles.mark}>
          {initials}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="rp-title" className="m-0 font-display text-[24px] font-bold tracking-[-0.02em]">
              {name}
            </h2>
            {store?.owner_verified ? (
              <span className={cn(styles.chip, "gap-1.5 border-ok-line text-green")}>
                <Icon name="verify" size={13} strokeWidth={2.4} />
                {t("ownerVerified")}
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 font-mono text-[12.5px] text-muted">
            {result.display}
            {store?.first_seen ? ` · ${t("seen", { date: month(store.first_seen) })}` : ""}
          </div>
        </div>
        {isSignedIn && store?.owner_verified && store.profile_id ? (
          <button
            type="button"
            aria-pressed={followed}
            className={styles.ghost}
            onClick={async () => {
              const next = !followed;
              setFollowed(next);
              const params = { path: { profile_id: store.profile_id! } };
              await unwrap(
                next
                  ? api.PUT("/api/v1/stores/{profile_id}/follow", { params })
                  : api.DELETE("/api/v1/stores/{profile_id}/follow", { params }),
              ).catch(() => setFollowed(!next));
            }}
          >
            <Icon name={followed ? "check" : "plus"} size={14} strokeWidth={2.4} />
            {followed ? t("followed") : t("follow")}
          </button>
        ) : null}
        <button
          type="button"
          className={styles.ghost}
          onClick={async () => {
            const code = await unwrap(
              api.POST("/api/v1/lookup/store/share", { body: { q: input } }),
            ).catch(() => null);
            const link = code?.url ?? window.location.origin + share;
            await navigator.clipboard?.writeText(link).catch(() => undefined);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1600);
          }}
        >
          <Icon name="share" size={14} strokeWidth={2.2} />
          {copied ? t("copied") : t("share")}
        </button>
        {isSignedIn ? (
          <button
            type="button"
            className={styles.ghost}
            onClick={() => openTicket({ subject: "idea" })}
            data-testid="report-error"
          >
            <Icon name="flag" size={14} strokeWidth={2.2} />
            {t("reportError")}
          </button>
        ) : null}
      </header>

      {/* a · the state of the evidence, and why */}
      <Block id="rp-niveau" k={t("briefK")} sub="Bel mokhtasar">
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {brief.map((line) => (
            <li key={line} className="flex gap-2 text-[14.5px] leading-[1.5]">
              <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-text" />
              {line}
            </li>
          ))}
        </ul>
        <div className="mt-3.5 flex flex-wrap items-center gap-2.5 border-t border-line2 pt-3.5">
          <strong className="text-[14px]">{t("youDecide")}</strong>
          <span
            className={cn(
              "inline-flex h-8 items-center rounded-sm px-3 text-[13px] font-bold",
              look.chipClassName,
            )}
            data-testid="report-tier"
          >
            {tiers(`${tier}.label`)}
          </span>
          <span className="text-[13.5px] text-text-soft">{t(`tierText.${tier}`)}</span>
          <button
            type="button"
            aria-expanded={why}
            onClick={() => setWhy((w) => !w)}
            className={styles.link}
          >
            {why ? t("whyClose") : t("why")}
          </button>
        </div>
        {why ? (
          <div className="mt-3 rounded-md border border-line px-3.5 py-3">
            <div className={styles.k}>{t("ruleK")}</div>
            <p className="mt-1 mb-0 text-[13.5px] leading-[1.55]">{t(`rule.${tier}`)}</p>
            <div className="mt-3 flex gap-1" aria-hidden="true">
              {TIERS.map((code) => (
                <span
                  key={code}
                  className={cn("h-1.5 flex-1 rounded-bar", code === tier ? "" : "opacity-25")}
                  style={{ background: `var(${TIER_LOOK[code].color})` }}
                  title={tiers(`${code}.label`)}
                />
              ))}
            </div>
          </div>
        ) : null}
        {extra.since_last_check && extra.since_last_check.changes.length > 0 ? (
          <p className="mt-3 mb-0 text-[13.5px] text-text-soft">
            <strong>
              {t("since", {
                date: format.dateTime(new Date(extra.since_last_check.checked_at), {
                  day: "numeric",
                  month: "short",
                }),
              })}
            </strong>{" "}
            {extra.since_last_check.changes
              .map((c) => t(`change.${c.kind}`, { n: c.n }))
              .join(" · ")}
          </p>
        ) : null}
      </Block>

      {/* b · timeline */}
      {extra.timeline && extra.timeline.length > 0 ? (
        <Block id="rp-chrono" k={t("timelineK")}>
          <ol className="m-0 flex list-none flex-col gap-2 p-0">
            {extra.timeline.map((e, i) => (
              <li key={i} className="flex items-baseline gap-3 text-[13.5px]">
                <span className="w-28 shrink-0 font-mono text-[12px] text-muted">
                  {month(e.at)}
                </span>
                <span>{t(`timeline.${e.kind}`, { ...e.values })}</span>
              </li>
            ))}
          </ol>
        </Block>
      ) : null}

      {/* c · the reports */}
      <Block id="rp-signalements" k={t("reportsK")} sub="Chkoun 9al chnowa ?">
        <div className="grid grid-cols-4 gap-2 max-[640px]:grid-cols-2">
          <Tile v={String(reviewed)} l={t("tiles.reviewed", { n: reviewed })} />
          <Tile v={String(under)} l={t("tiles.under")} />
          <Tile v={reviewed > 0 ? `${answered}/${reviewed}` : "—"} l={t("tiles.answers")} />
          <Tile v={String(settled)} l={t("tiles.settled")} />
        </div>
        {extra.reports && extra.reports.length > 0 ? (
          <ul className="m-0 mt-3 flex list-none flex-col gap-1.5 p-0">
            {extra.reports.map((r, i) => {
              const locked = r.state === "under_review" || !r.case_number;
              const row = (
                <>
                  <span className="min-w-0 flex-1">
                    <strong className="block text-[14px]">
                      {r.type ? (lookups.type(r.type) ?? r.type) : t("untyped")}
                    </strong>
                    <span className="text-[12.5px] text-muted">{t(`rowState.${r.state}`)}</span>
                  </span>
                  <span className="font-mono text-[12px] text-faint">
                    {format.dateTime(new Date(`${r.month}-15T12:00:00Z`), {
                      month: "short",
                      year: "numeric",
                    })}
                  </span>
                  <span className="text-[12.5px] font-bold whitespace-nowrap">
                    {locked ? t("locked") : `${t("open")} ›`}
                  </span>
                </>
              );
              return (
                <li key={i}>
                  {locked ? (
                    <span className={cn(styles.row, "opacity-70")}>{row}</span>
                  ) : (
                    <Link
                      href={disputeHref(r.case_number!)}
                      className={cn(styles.row, "text-text no-underline")}
                    >
                      {row}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        ) : reviewed === 0 && under === 0 ? (
          <p className="mt-3 mb-0 text-[13.5px] text-muted">{t("noReports")}</p>
        ) : null}
        <p className="mt-3 mb-0 text-[12.5px] leading-[1.5] text-muted">{t("reportsNote")}</p>
      </Block>

      {/* d · identity + answers */}
      {store ? (
        <Block id="rp-identite" k={t("identityK")} sub="Esm el boutique tbaddel ?">
          <dl className="m-0 grid grid-cols-[minmax(0,180px)_1fr] gap-x-4 gap-y-2 text-[13.5px]">
            <dt className="text-muted">{t("identity.handle")}</dt>
            <dd className="m-0 font-mono">{store.current_handle ?? result.display}</dd>
            <dt className="text-muted">{t("identity.previous")}</dt>
            <dd className="m-0">
              {store.previous_handles.length > 0
                ? store.previous_handles.map((h) => `@${h}`).join(", ")
                : t("identity.none")}
            </dd>
            <dt className="text-muted">{t("identity.phone")}</dt>
            <dd className="m-0">{store.business_phone ? t("identity.phoneConfirmed") : "—"}</dd>
            <dt className="text-muted">{t("identity.owner")}</dt>
            <dd className="m-0">
              {store.owner_verified
                ? t("identity.ownerSince", {
                    since: store.verified_since ? month(store.verified_since) : "—",
                  })
                : t("identity.ownerNot")}
            </dd>
            <dt className="text-muted">{t("identity.answered")}</dt>
            <dd className="m-0">{reviewed > 0 ? `${answered}/${reviewed}` : "—"}</dd>
            <dt className="text-muted">{t("identity.settled")}</dt>
            <dd className="m-0">{settled}</dd>
          </dl>
        </Block>
      ) : null}

      {/* e · photos */}
      {result.photos ? <Photos photos={result.photos} /> : null}

      {/* f · orders and ratings */}
      {result.commerce ? (
        <Block id="rp-commandes" k={t("ordersK")} sub="Chkoun chra w wsel ?">
          <div className="grid grid-cols-3 gap-2 max-[640px]:grid-cols-2">
            <Tile
              v={String(result.commerce.orders_delivered_confirmed)}
              l={t("orders.confirmed")}
            />
            <Tile v={String(result.commerce.distinct_buyers)} l={t("orders.buyers")} />
            <Tile v={String(result.commerce.ratings.count)} l={t("orders.ratings")} />
          </div>
          <p className="mt-3 mb-0 text-[12.5px] text-muted">{t("ordersNote")}</p>
        </Block>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line2 pt-4 text-[13px] text-muted">
        <span className="flex-1">{t("footer")}</span>
      </div>

      {/* sticky actions while reading */}
      <div className={styles.sticky}>
        <span className="min-w-0 flex-1 truncate text-[13px] text-muted">{t("actionsLine")}</span>
        <Link
          href={isSignedIn ? `${ROUTES.newClaim}?about=store` : `${ROUTES.signIn}`}
          className={cn(styles.go, "no-underline")}
        >
          {t("file")}
        </Link>
      </div>
    </section>
  );
}

function Block({
  id,
  k,
  sub,
  children,
}: {
  id: string;
  k: string;
  sub?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={styles.block}>
      <div className="mb-3 flex items-baseline gap-2.5">
        <h3 id={id} className={cn(styles.k, "m-0")}>
          {k}
        </h3>
        {sub ? (
          <span lang="aeb" className="text-[12px] text-faint italic">
            {sub}
          </span>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function Tile({ v, l }: { v: string; l: string }) {
  return (
    <div className="rounded-md border border-line px-3 py-2.5">
      <b className="block font-display text-[20px]">{v}</b>
      <span className="text-[12px] text-muted">{l}</span>
    </div>
  );
}

/** Photos: indexed, also elsewhere, originals; examples side by side (the only window). */
function Photos({ photos }: { photos: NonNullable<StoreLookup["photos"]> }) {
  const t = useTranslations("verify.report.photos");
  const [open, setOpen] = useState<number | null>(null);
  const example = open !== null ? photos.examples[open] : null;
  return (
    <section aria-labelledby="rp-photos" className={styles.block}>
      <div className="mb-3 flex items-baseline gap-2.5">
        <h3 id="rp-photos" className={cn(styles.k, "m-0")}>
          {t("k")}
        </h3>
        <span lang="aeb" className="text-[12px] text-faint italic">
          Taswira mte3hom wala mta3 ghirhom ?
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2 max-[640px]:grid-cols-2">
        <Tile v={String(photos.photos_indexed)} l={t("indexed")} />
        <Tile v={String(photos.also_on_other_stores)} l={t("elsewhere")} />
        <Tile v={String(photos.originals_registered)} l={t("originals")} />
      </div>
      {photos.examples.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2.5">
          {photos.examples.map((ex, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setOpen(i)}
              aria-label={t("compare")}
              className="flex items-center gap-1 rounded-tile border border-line bg-panel2 p-1.5"
            >
              {ex.photo_url ? (
                // Photo thumbnails served by the API: next/image can't optimise them.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={ex.photo_url} alt="" className="size-16 rounded-sm object-cover" />
              ) : null}
              <Icon name="arrowRight" size={13} strokeWidth={2.4} className="text-muted" />
              {ex.other_photo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={ex.other_photo_url} alt="" className="size-16 rounded-sm object-cover" />
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
      <Dialog open={example !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent size="lg" closeLabel={t("close")}>
          <div className="p-4">
            <DialogTitle className="m-0 font-display text-[17px]">{t("compareTitle")}</DialogTitle>
            {example ? (
              <div className="mt-3 grid grid-cols-2 gap-3">
                {[example.photo_url, example.other_photo_url].map((src, i) => (
                  <figure key={i} className="m-0">
                    {src ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={src}
                        alt=""
                        className="w-full rounded-md border border-line object-contain"
                      />
                    ) : null}
                    <figcaption className="mt-1.5 text-[12.5px] text-muted">
                      {i === 0
                        ? t("thisStore")
                        : (example.other_store?.handle ?? example.other_store?.url ?? "")}
                    </figcaption>
                  </figure>
                ))}
              </div>
            ) : null}
            <p className="mt-3 mb-0 text-[12.5px] text-muted">
              {example ? t(`match.${example.match}`) : ""}
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
