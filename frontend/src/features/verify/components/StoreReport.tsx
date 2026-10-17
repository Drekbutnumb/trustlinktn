"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";

import { Dialog, DialogContent, DialogTitle, Icon } from "@/components/ui";
import { useTicketWindow } from "@/features/shell";
import { Link, useFormatter } from "@/i18n";
import { api, TIERS, unwrap, useMe, type StoreLookup, type Tier } from "@/lib/api";
import { signInHref } from "@/lib/auth/guard";
import { useLookupWords } from "@/lib/lookups";
import { addReceiptHref, disputeHref, ROUTES, storeHref } from "@/lib/routes";
import { TIER_LOOK } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import { CLAIM_STATUSES, RECEIPT_CRITERIA } from "../data";
import { timelineInOrder } from "../timeline";
import styles from "../verify.module.css";
import { ListingFrom } from "./ListingLink";
import { ReceiptWindow } from "./ReceiptWindow";
import { ShareCard } from "./ShareCard";
import { StoreHome } from "./StoreHome";

/**
 * A store's report (drawing "3 · the report: the page itself"): the state of the evidence and why,
 * the timeline, the reviewed reports (each public one opens its thread) and their counts by type,
 * status and outcome, identity and the store's answers, photos, orders and ratings — never mixed
 * into one score. Facts only; it never says "arnaque". The sticky bar files a claim or adds a proof
 * of purchase (`receiptOnOpen`: the window opens at once, from `?receipt=1`). A pasted listing whose
 * public page names its seller (`resolved_from`) says so on top ("Annonce de …"): the report, the
 * share card and the receipt are then about the seller's own page.
 */
export function StoreReport({
  result,
  input,
  receiptOnOpen = false,
}: {
  result: StoreLookup;
  input: string;
  receiptOnOpen?: boolean;
}) {
  const { openTicket } = useTicketWindow();
  const t = useTranslations("verify.report");
  const tiers = useTranslations("tiers");
  const statuses = useTranslations("verify.statuses");
  const lookups = useLookupWords();
  const format = useFormatter();
  const { isSignedIn } = useMe();
  const [why, setWhy] = useState(false);
  const [receipt, setReceipt] = useState<"auto" | "open" | "closed">("auto");
  const extra = result;
  // The reader's own state comes with the report (signed in): "Suivi" when she already follows the
  // store; what she changed here wins for this store until the next report.
  const [picked, setPicked] = useState<{ id: string; on: boolean } | null>(null);
  const side = result.claims_by_buyers;
  const store = result.store;
  const followed =
    picked && picked.id === store?.profile_id ? picked.on : (result.viewer?.following ?? false);
  const tier = side.tier as Tier;
  const look = TIER_LOOK[tier];
  const reviewed = side.reviewed_total;
  const under = side.under_review + side.under_final_review;
  const answered = store?.answered ?? 0;
  const settled = store?.settled ?? 0;
  const resolved = result.resolved_from ?? null;
  // A listing: the seller's own page is what is shared, rated and reported.
  const storeLink = resolved?.seller_url ?? input;
  const name = store?.name ?? resolved?.seller_name ?? store?.current_handle ?? result.display;
  const initials = name.replace(/^@/, "").slice(0, 2).toUpperCase();
  const month = (iso: string) => format.dateTime(new Date(iso), { month: "long", year: "numeric" });
  const photosElsewhere = result.photos?.also_on_other_stores ?? 0;
  const ordersConfirmed = result.commerce?.orders_delivered_confirmed ?? 0;

  // "Ajouter une preuve d'achat" asked from elsewhere (the console, a sign-in) opens once signed
  // in, until the reader closes it.
  const receiptOpen = receipt === "open" || (receipt === "auto" && receiptOnOpen && isSignedIn);

  const brief: string[] = [
    reviewed > 0
      ? t("brief.reports", { n: reviewed, under })
      : under > 0
        ? t("brief.pending", { under, final: side.under_final_review })
        : t("brief.none"),
    store?.owner_verified
      ? t("brief.owner", { since: store.verified_since ? month(store.verified_since) : "—" })
      : t("brief.notOwner"),
    ...(reviewed > 0 ? [t("brief.answers", { answered, n: reviewed, settled })] : []),
    ...(photosElsewhere > 0 ? [t("brief.photos", { n: photosElsewhere })] : []),
    ...(ordersConfirmed > 0 ? [t("brief.orders", { n: ordersConfirmed })] : []),
  ];

  // The share card's facts: what the report counts, never a person.
  const shareFacts = [
    t("shareFacts.reviewed", { n: reviewed }),
    ...(reviewed > 0 ? [t("shareFacts.answers", { answered, n: reviewed })] : []),
    ...(photosElsewhere > 0 ? [t("shareFacts.photos", { n: photosElsewhere })] : []),
    ...(ordersConfirmed > 0 ? [t("shareFacts.orders", { n: ordersConfirmed })] : []),
  ].join(" · ");

  const statusName = (code: string) =>
    (CLAIM_STATUSES as readonly string[]).includes(code)
      ? statuses(code as (typeof CLAIM_STATUSES)[number])
      : code.replace(/_/g, " ");
  const counts = [
    ...countsOf(side.by_type).map(([code, n]) => ({
      key: `type-${code}`,
      n,
      label: code === "unclassified" ? t("untyped") : (lookups.type(code) ?? code),
    })),
    ...countsOf(side.by_status).map(([code, n]) => ({
      key: `status-${code}`,
      n,
      label: statusName(code),
    })),
    ...countsOf(side.by_outcome).map(([code, n]) => ({
      key: `outcome-${code}`,
      n,
      label: lookups.outcome(code) ?? code.replace(/_/g, " "),
    })),
  ];

  return (
    <section aria-labelledby="rp-title" className="mt-6" data-testid="store-report">
      {resolved ? <ListingFrom from={resolved} seller={name} /> : null}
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
          {store?.owner_verified && store.profile_id ? (
            <StoreHome profileId={store.profile_id} />
          ) : null}
        </div>
        {isSignedIn && store?.owner_verified && store.profile_id ? (
          <button
            type="button"
            aria-pressed={followed}
            className={styles.ghost}
            onClick={async () => {
              const next = !followed;
              const id = store.profile_id!;
              setPicked({ id, on: next });
              const params = { path: { profile_id: id } };
              await unwrap(
                next
                  ? api.PUT("/api/v1/stores/{profile_id}/follow", { params })
                  : api.DELETE("/api/v1/stores/{profile_id}/follow", { params }),
              ).catch(() => setPicked({ id, on: !next }));
            }}
          >
            <Icon name={followed ? "check" : "plus"} size={14} strokeWidth={2.4} />
            {followed ? t("followed") : t("follow")}
          </button>
        ) : null}
        <ShareCard
          input={storeLink}
          initials={initials}
          name={name}
          level={tiers(`${tier}.label`)}
          facts={shareFacts}
        />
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
      <Block id="rp-niveau" k={t("briefK")} sub={t("briefSub")}>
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
            {timelineInOrder(extra.timeline).map((e, i) => (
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
        {counts.length > 0 ? (
          <ul
            aria-label={t("countsAria")}
            className="m-0 mt-2.5 flex list-none flex-wrap gap-1.5 p-0"
            data-testid="report-counts"
          >
            {counts.map((c) => (
              <li key={c.key} className={styles.count}>
                {t("countLine", { n: c.n, label: c.label })}
              </li>
            ))}
          </ul>
        ) : null}
        <p className="mt-3 mb-0 text-[12.5px] leading-[1.5] text-muted">{t("reportsNote")}</p>
      </Block>

      {/* d · identity + the store's answers */}
      {store ? (
        <section
          aria-labelledby="rp-identite"
          className={cn(styles.block, "grid grid-cols-2 gap-5 max-[760px]:grid-cols-1")}
        >
          <div>
            <BlockHead id="rp-identite" k={t("identityK")} sub="Esm el boutique tbaddel ?" />
            <dl className="m-0 grid grid-cols-[minmax(0,160px)_1fr] gap-x-4 gap-y-2 text-[13.5px]">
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
            </dl>
          </div>
          <div data-testid="report-answers">
            <BlockHead id="rp-reponses" k={t("answersK")} sub="Jewbet wala la ?" />
            <div className="flex flex-col gap-2.5">
              <BarRow
                k={t("identity.answered")}
                v={reviewed > 0 ? `${answered}/${reviewed}` : "—"}
                ratio={reviewed > 0 ? answered / reviewed : 0}
                color={answered > 0 ? "var(--green)" : "var(--faint)"}
              />
              <BarRow
                k={t("identity.settled")}
                v={reviewed > 0 ? String(settled) : "—"}
                ratio={reviewed > 0 ? settled / reviewed : 0}
                color="var(--green)"
              />
            </div>
            <p className="mt-2.5 mb-0 text-[12px] leading-[1.5] text-faint">{t("answersNote")}</p>
          </div>
        </section>
      ) : null}

      {/* e · photos */}
      {result.photos ? <Photos photos={result.photos} /> : null}

      {/* f · orders and ratings */}
      {result.commerce ? (
        <Commerce commerce={result.commerce} profileId={store?.profile_id} />
      ) : null}

      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line2 pt-4 text-[13px] text-muted">
        <span className="flex-1">{t("footer")}</span>
      </div>

      {/* sticky actions while reading: the sentence on top, both actions under it */}
      <div className={cn(styles.sticky, styles.stickyCol)}>
        <span className="text-[13px] leading-[1.45] text-text-soft">{t("actionsLine")}</span>
        <span className="flex flex-wrap gap-2">
          <Link
            href={isSignedIn ? `${ROUTES.newClaim}?about=store` : `${ROUTES.signIn}`}
            className={cn(styles.go, "no-underline")}
          >
            {t("file")}
          </Link>
          {isSignedIn ? (
            <button
              type="button"
              className={styles.ghost}
              onClick={() => setReceipt("open")}
              data-testid="add-receipt"
            >
              <Icon name="picture" size={14} strokeWidth={2.2} />
              {t("addReceipt")}
            </button>
          ) : (
            <Link
              href={signInHref(addReceiptHref(storeLink))}
              className={cn(styles.ghost, "no-underline")}
              data-testid="add-receipt"
            >
              <Icon name="picture" size={14} strokeWidth={2.2} />
              {t("addReceipt")}
            </Link>
          )}
        </span>
      </div>
      <ReceiptWindow
        open={receiptOpen}
        onOpenChange={(next) => setReceipt(next ? "open" : "closed")}
        input={storeLink}
        storeName={name}
        known={!!store?.profile_id}
      />
    </section>
  );
}

/** A count map's non-zero entries, the biggest first. */
function countsOf(map: Record<string, number> | undefined): [string, number][] {
  return Object.entries(map ?? {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
}

function BlockHead({ id, k, sub }: { id: string; k: string; sub?: string }) {
  return (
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
      <BlockHead id={id} k={k} sub={sub} />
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

/** A label, a bar for the share it stands for, the value (drawing: "RÉPONSES DE LA BOUTIQUE"). */
function BarRow({ k, v, ratio, color }: { k: string; v: string; ratio: number; color: string }) {
  return (
    <div className="flex items-center gap-2.5 text-[13.5px]">
      <span className="min-w-[130px] text-muted">{k}</span>
      <span className={cn(styles.bar, "flex-1")} aria-hidden="true">
        <span
          style={{
            width: `${Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%`,
            background: color,
          }}
        />
      </span>
      <span className="min-w-9 text-end font-mono font-semibold">{v}</span>
    </div>
  );
}

/** Orders and ratings (drawing block f): confirmed orders, buyers, ratings by criterion, "Voir les avis". */
function Commerce({
  commerce,
  profileId,
}: {
  commerce: NonNullable<StoreLookup["commerce"]>;
  profileId: string | null | undefined;
}) {
  const t = useTranslations("verify.report");
  const criteria = useTranslations("verify.criteria");
  const format = useFormatter();
  const [slug, setSlug] = useState<string | null>(null);
  const averages = commerce.ratings.averages;

  // Its page shows the reviews: only a store with a page (verified, open) has a short name.
  useEffect(() => {
    if (!profileId || commerce.ratings.count === 0) return;
    let alive = true;
    unwrap(
      api.GET("/api/v1/public/stores/by-profile/{profile_id}", {
        params: { path: { profile_id: profileId } },
      }),
    ).then(
      (out) => alive && setSlug(out.slug),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [profileId, commerce.ratings.count]);

  return (
    <section aria-labelledby="rp-commandes" className={styles.block}>
      <div className="flex items-baseline justify-between gap-3">
        <BlockHead id="rp-commandes" k={t("ordersK")} sub="Chkoun chra w wsel ?" />
        {slug ? (
          <Link
            href={storeHref(slug)}
            className={cn(styles.quietLink, "shrink-0")}
            data-testid="see-reviews"
          >
            {t("seeReviews")} ›
          </Link>
        ) : null}
      </div>
      <div className="grid grid-cols-3 gap-2 max-[640px]:grid-cols-2">
        <Tile v={String(commerce.orders_delivered_confirmed)} l={t("orders.confirmed")} />
        <Tile v={String(commerce.distinct_buyers)} l={t("orders.buyers")} />
        <Tile v={String(commerce.ratings.count)} l={t("orders.ratings")} />
      </div>
      {averages ? (
        <div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-2 max-[640px]:grid-cols-1">
          {RECEIPT_CRITERIA.filter((c) => typeof averages[c] === "number").map((c) => (
            <BarRow
              key={c}
              k={criteria(c)}
              v={format.number(averages[c], { maximumFractionDigits: 1 })}
              ratio={averages[c] / 5}
              color="var(--text)"
            />
          ))}
        </div>
      ) : null}
      <p className="mt-3 mb-0 text-[12.5px] text-muted">{t("ordersNote")}</p>
    </section>
  );
}

/** Photos: indexed, also elsewhere, originals; examples side by side (the only window). */
function Photos({ photos }: { photos: NonNullable<StoreLookup["photos"]> }) {
  const t = useTranslations("verify.report.photos");
  const [open, setOpen] = useState<number | null>(null);
  const example = open !== null ? photos.examples[open] : null;
  const indexed = photos.photos_indexed;
  const elsewhere = photos.also_on_other_stores;
  const originals = photos.originals_registered;
  // The summary lines (drawing: "4 photos sur 12 vues sur d'autres boutiques").
  const [line, sub] =
    elsewhere > 0
      ? [t("line.elsewhere", { n: elsewhere, of: indexed }), t("sub.elsewhere")]
      : originals > 0
        ? [t("line.originals", { of: indexed, originals }), t("sub.originals")]
        : indexed > 0
          ? [t("line.indexed", { n: indexed }), t("sub.indexed")]
          : [t("line.none"), t("sub.indexed")];
  return (
    <section aria-labelledby="rp-photos" className={styles.block}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="flex items-baseline gap-2.5">
          <h3 id="rp-photos" className={cn(styles.k, "m-0")}>
            {t("k")}
          </h3>
          <span lang="aeb" className="text-[12px] text-faint italic">
            Taswira mte3hom wala mta3 ghirhom ?
          </span>
        </span>
        <span className="text-[12px] text-faint">
          {originals > 0 ? t("note.originals") : t("note.index")}
        </span>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="photos-line">
        <span className="text-[15px] font-bold">{line}</span>
        <span className="text-[12.5px] text-muted">{sub}</span>
      </div>
      <div className="grid grid-cols-3 gap-2 max-[640px]:grid-cols-2">
        <Tile v={String(indexed)} l={t("indexed")} />
        <Tile v={String(elsewhere)} l={t("elsewhere")} />
        <Tile v={String(originals)} l={t("originals")} />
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
            <p className="mt-1.5 mb-0 text-[12px] text-faint">{t("notCopy")}</p>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
