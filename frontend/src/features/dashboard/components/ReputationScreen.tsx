"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";

import { Button, Icon, type IconName } from "@/components/ui";
import { DashboardFrame } from "@/features/shell";
import { Link } from "@/i18n";
import type { Tier } from "@/lib/api";
import { formatNumber } from "@/lib/money";
import { disputeHref, storeHref } from "@/lib/routes";
import { tierLook } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import {
  getReputation,
  getStoreSettings,
  replyToReview,
  type Reputation,
  reputationReviews,
  reputationReviewsMore,
} from "../api";
import { REVIEW_FILTERS, REVIEW_SORTS } from "../data";
import { disputeStanding as standingOf } from "../tools";
import { useSub } from "../useSub";
import { StoreGate } from "./StoreGate";
import { TrustCardBlock } from "./TrustCardBlock";

/**
 * "Ma boutique › Réputation" (drawing dashboard-desktop, tab reputation; build map DSH-9): what the
 * public sees (the evidence-state tier, never a score), the last six months as facts, the disputes
 * about the store, the reviews and their answers, the trust cards. Nothing here can hide a fact.
 */
export function ReputationScreen() {
  return (
    <StoreGate>
      <ReputationTab />
    </StoreGate>
  );
}

function ReputationTab() {
  const { sub, setSub } = useSub("reputation");
  const [rep, setRep] = useState<Reputation | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    getReputation(c.signal).then(setRep, () => undefined);
    return () => c.abort();
  }, [round]);
  return (
    <DashboardFrame tab="reputation" sub={sub} onSub={setSub}>
      <div data-testid="reputation-tab" data-guide="reputation">
        {sub === "public" ? (
          <PublicView rep={rep} />
        ) : sub === "disputes" ? (
          <Disputes rep={rep} />
        ) : sub === "reviews" ? (
          <Reviews rep={rep} onDone={() => setRound((n) => n + 1)} />
        ) : (
          <TrustCardBlock rep={rep} onChange={() => setRound((n) => n + 1)} />
        )}
      </div>
    </DashboardFrame>
  );
}

function PublicView({ rep }: { rep: Reputation | null }) {
  const t = useTranslations("dashboard.reputation");
  const locale = useLocale();
  const tiers = useTranslations("tiers");
  const format = useFormatter();
  const [slug, setSlug] = useState<string | null>(null);
  useEffect(() => {
    const c = new AbortController();
    getStoreSettings(c.signal).then(
      (s) => setSlug(((s as { slug?: string | null }).slug ?? null) || null),
      () => undefined,
    );
    return () => c.abort();
  }, []);
  const raw = rep?.public?.tier;
  const code = (typeof raw === "string" ? raw : (raw as { code?: string } | null)?.code) as
    Tier | undefined;
  const f = (rep?.public?.facts ?? {}) as Facts;
  const disputes = f.disputes ?? { public: 0, answered: 0, resolved: 0 };
  const open = Math.max(0, disputes.public - disputes.resolved);
  const months = rep?.months ?? [];
  const facts: { icon: IconName; k: string; v: string }[] = [
    { icon: "orders", k: t("facts.finished"), v: String(f.orders?.finished_total ?? 0) },
    {
      icon: "picture",
      k: t("facts.pictured"),
      v: f.as_pictured?.answered
        ? t("facts.outOf", { yes: f.as_pictured.yes, all: f.as_pictured.answered })
        : "—",
    },
    {
      icon: "clock",
      k: t("facts.replies"),
      v: f.reply_hours != null ? t("facts.hours", { h: Math.round(f.reply_hours) }) : "—",
    },
    {
      icon: "truck",
      k: t("facts.delivery"),
      v:
        f.delivery_days_median != null
          ? t("facts.days", { n: formatNumber(f.delivery_days_median, locale) })
          : "—",
    },
    {
      icon: "star",
      k: t("facts.ratings"),
      v: f.ratings?.count
        ? t("facts.ratingsV", {
            avg: formatNumber(f.ratings.average ?? 0, locale),
            n: f.ratings.count,
          })
        : "—",
    },
    {
      icon: "claims",
      k: t("facts.disputes"),
      v: t("facts.disputesV", { resolved: disputes.resolved, open }),
    },
  ];
  return (
    <section className="flex flex-col gap-4" data-testid="reputation-public">
      <div className="rounded-xl border border-line bg-panel px-6 py-[22px]">
        <div className="flex items-center gap-[26px] max-[640px]:flex-col max-[640px]:items-start">
          <span
            aria-hidden
            className="flex size-[132px] shrink-0 -rotate-6 items-center justify-center rounded-full border-2 border-current text-center shadow-[inset_0_0_0_5px_var(--paper),inset_0_0_0_6px_color-mix(in_srgb,currentColor_55%,transparent)]"
            style={code ? { color: `var(${tierLook(code).color})` } : undefined}
          >
            <span>
              <Icon name="check" size={26} strokeWidth={2.6} className="mx-auto block" />
              <span className="mt-1 block max-w-[96px] font-mono text-[9px] leading-[1.35] font-bold tracking-[0.12em] uppercase">
                {code ? tiers(`${code}.label` as "resolved.label") : ""}
              </span>
            </span>
          </span>
          <div className="min-w-0 flex-1">
            <p className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-(--tint) uppercase">
              {t("tierLead")}
            </p>
            <p className="m-0 mt-[7px] font-display text-[30px] leading-[1.12] font-bold tracking-[-0.025em]">
              {code ? tiers(`${code}.label` as "resolved.label") : "—"}
            </p>
            <p className="m-0 mt-[7px] text-[13.5px] leading-[1.55] text-muted">
              {t("tierSay", { n: disputes.public, resolved: disputes.resolved, open })}
            </p>
            {slug ? (
              <Link
                href={storeHref(slug)}
                className="mt-1.5 inline-flex h-[30px] items-center rounded-sm text-[13px] font-semibold text-muted hover:text-text"
              >
                {t("seePage")} ›
              </Link>
            ) : null}
          </div>
        </div>
        <div className="mt-[22px]">
          <p className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase">
            {t("months")}
          </p>
          <ol className="m-0 mt-[9px] flex list-none gap-[3px] p-0">
            {months.map((m, i) => {
              const state =
                m.disputes_opened > m.disputes_resolved
                  ? "open"
                  : m.orders_finished || m.disputes_resolved
                    ? "clear"
                    : "quiet";
              return (
                <li
                  key={m.month}
                  className="min-w-0 flex-1"
                  data-testid="reputation-month"
                  data-state={state}
                >
                  <span
                    className={cn(
                      "block h-3.5",
                      i === 0
                        ? "rounded-s-[7px] rounded-e-[2px]"
                        : i === months.length - 1
                          ? "rounded-s-[2px] rounded-e-[7px]"
                          : "rounded-[2px]",
                      state === "open"
                        ? "bg-warn-text"
                        : state === "clear"
                          ? "bg-green"
                          : "bg-line-hi",
                    )}
                    title={t("monthTip", {
                      finished: m.orders_finished,
                      opened: m.disputes_opened,
                      resolved: m.disputes_resolved,
                    })}
                  />
                  <span className="mt-[5px] block font-mono text-[10px] text-faint">
                    {format.dateTime(new Date(`${m.month}-15`), { month: "short" })}
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="m-0 mt-2 flex flex-wrap gap-3.5 text-[11.5px] text-muted">
            {(["quiet", "open", "clear"] as const).map((k) => (
              <span key={k} className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden
                  className={cn(
                    "h-2 w-3.5 rounded-bar",
                    k === "open" ? "bg-warn-text" : k === "clear" ? "bg-green" : "bg-line-hi",
                  )}
                />
                {t(`legend.${k}`)}
              </span>
            ))}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4 max-[900px]:grid-cols-1">
        <section
          className="rounded-xl border border-line bg-panel px-[18px] py-4"
          data-testid="reputation-facts"
        >
          <CardHead>{t("factsK")}</CardHead>
          <ul className="m-0 list-none p-0">
            {facts.map((x) => (
              <li
                key={x.k}
                className="flex items-center gap-2.5 border-b border-line2 py-[9px] text-[13px]"
              >
                <Icon name={x.icon} size={14} strokeWidth={2.4} className="text-muted" />
                <span className="flex-1">{x.k}</span>
                <strong>{x.v}</strong>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-xl border border-line bg-panel px-[18px] py-4">
          <CardHead>{t("counts.k")}</CardHead>
          <ul className="m-0 list-none p-0">
            {(["answer", "resolve", "never"] as const).map((k) => (
              <li key={k} className="flex items-start gap-2.5 border-b border-line2 py-[9px]">
                <Icon
                  name={k === "never" ? "close" : "check"}
                  size={14}
                  strokeWidth={2.6}
                  className={k === "never" ? "mt-0.5 text-muted" : "mt-0.5 text-green"}
                />
                <span className="flex-1 text-[12.5px] leading-normal text-muted">
                  <strong className="block text-[13px] text-text">{t(`counts.${k}.k`)}</strong>
                  {t(`counts.${k}.sub`)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <p className="m-0 text-[12px] text-muted">{t("never")}</p>
    </section>
  );
}

/** A card's head as drawn: the tab's dot, the mono kicker, a rule fading out. */
function CardHead({ children }: { children: ReactNode }) {
  return (
    <div className="mb-0.5 flex items-center gap-2.5">
      <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-(--tint)" />
      <h2 className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase">
        {children}
      </h2>
      <span aria-hidden className="h-px flex-1 bg-linear-to-r from-line to-transparent" />
    </div>
  );
}

type Facts = {
  orders?: { finished_total: number };
  as_pictured?: { yes: number; answered: number };
  reply_hours?: number | null;
  delivery_days_median?: number | null;
  ratings?: { average: number | null; count: number };
  disputes?: { public: number; answered: number; resolved: number };
};

function Disputes({ rep }: { rep: Reputation | null }) {
  const t = useTranslations("dashboard.reputation");
  const format = useFormatter();
  const rows = rep?.disputes ?? [];
  return (
    <section data-testid="reputation-disputes">
      {rep && rows.length === 0 ? (
        <p className="m-0 text-[13.5px] text-muted">{t("noDisputes")}</p>
      ) : null}
      <ul className="m-0 list-none divide-y divide-line2 overflow-hidden rounded-xl border border-line bg-panel p-0">
        {rows.map((d) => (
          <li
            key={d.claim_id}
            className="flex flex-wrap items-center gap-3 px-4 py-3 text-[13.5px]"
          >
            <Link href={disputeHref(d.claim_id)} className="min-w-0 flex-1 font-bold text-text">
              {d.case_number ? (
                <span className="me-2 font-mono text-muted">{d.case_number}</span>
              ) : null}
              {textOf(d.title)}
            </Link>
            <span
              className={cn(
                "text-[12px]",
                standingOf(d) === "toAnswer"
                  ? "font-bold text-warn-text"
                  : standingOf(d) === "open"
                    ? "text-muted"
                    : "text-green",
              )}
              data-testid="reputation-dispute-standing"
              data-standing={standingOf(d)}
            >
              {t(`standing.${standingOf(d)}`)}
            </span>
            {d.deadline && d.to_answer ? (
              <span className="font-mono text-[11.5px] text-muted">
                {format.dateTime(new Date(d.deadline), {
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Reviews({ rep, onDone }: { rep: Reputation | null; onDone: () => void }) {
  const t = useTranslations("dashboard.reputation");
  const tm = useTranslations("dashboard.paging");
  const [filter, setFilter] = useState<(typeof REVIEW_FILTERS)[number]>("all");
  const [sort, setSort] = useState<(typeof REVIEW_SORTS)[number]>("newest");
  const [page, setPage] = useState<Awaited<ReturnType<typeof reputationReviews>> | null>(null);
  useEffect(() => {
    const c = new AbortController();
    reputationReviews({ filter, sort }, c.signal).then(setPage, () => setPage(null));
    return () => c.abort();
  }, [filter, sort, rep]);
  const rows = page?.items ?? rep?.reviews ?? [];
  // "Voir plus": the next page of the same filter and sort, added under the first one
  const more = async () => {
    if (!page?.next_cursor) return;
    const next = await reputationReviewsMore({ filter, sort, cursor: page.next_cursor }).catch(
      () => null,
    );
    if (next)
      setPage((p) =>
        p ? { ...p, items: [...p.items, ...next.items], next_cursor: next.next_cursor } : next,
      );
  };
  return (
    <section data-testid="reputation-reviews">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {REVIEW_FILTERS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={filter === k}
            onClick={() => setFilter(k)}
            className={
              filter === k
                ? "h-8 rounded-full border border-text bg-text px-3 text-[12.5px] font-bold text-bg"
                : "h-8 rounded-full border border-line bg-transparent px-3 text-[12.5px] font-bold text-text"
            }
          >
            {t(`filters.${k}`)}{" "}
            <span className="font-mono text-[10.5px] opacity-70">{page?.counts[k] ?? ""}</span>
          </button>
        ))}
        <span className="flex-1" />
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as (typeof REVIEW_SORTS)[number])}
          aria-label={t("sortAria")}
          className="h-8 rounded-md border border-line bg-input px-2 text-[12.5px] text-text"
        >
          {REVIEW_SORTS.map((k) => (
            <option key={k} value={k}>
              {t(`sorts.${k}`)}
            </option>
          ))}
        </select>
      </div>
      {rep && rows.length === 0 ? (
        <p className="m-0 text-[13.5px] text-muted">{t("noReviews")}</p>
      ) : null}
      <ul className="m-0 list-none divide-y divide-line2 overflow-hidden rounded-xl border border-line bg-panel p-0">
        {rows.map((r) => (
          <ReviewRow key={r.rating_id} r={r} onDone={onDone} />
        ))}
      </ul>
      {page?.next_cursor ? (
        <div className="mt-3 flex justify-center">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void more()}
            data-testid="reviews-more"
          >
            {tm("more")}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function ReviewRow({ r, onDone }: { r: Reputation["reviews"][number]; onDone: () => void }) {
  const t = useTranslations("dashboard.reputation");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <li className="flex flex-col gap-2 px-4 py-3 text-[13.5px]" data-testid="reputation-review">
      <div className="flex items-center gap-2">
        {r.order_reference ? (
          <span className="font-mono text-[12px] text-muted">{r.order_reference}</span>
        ) : null}
        <span className="flex-1" />
        <span
          className={r.replied ? "text-[12px] text-green" : "text-[12px] font-bold text-warn-text"}
        >
          {r.replied ? t("replied") : t("toReply")}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        <span
          className="inline-flex gap-0.5 text-warn-text"
          aria-label={t("starsOf", { n: r.stars })}
        >
          {[1, 2, 3, 4, 5].map((i) => (
            <Icon key={i} name="star" size={12} className={i <= r.stars ? "" : "opacity-25"} />
          ))}
        </span>
        {r.shape === "review" && typeof r.as_described === "boolean" ? (
          <span className={r.as_described ? "font-bold text-green" : "font-bold text-warn-text"}>
            {r.as_described ? t("asDescribed.yes") : t("asDescribed.no")}
          </span>
        ) : null}
        {r.useful_count ? (
          <span className="text-muted">{t("usefulN", { n: r.useful_count })}</span>
        ) : null}
      </div>
      {r.photos.length ? (
        <div className="flex gap-2">
          {r.photos.map((ph) => (
            // checked by a moderator before it shows (presigned storage URL)
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={ph.url}
              src={ph.thumb_url ?? ph.url}
              alt=""
              className="size-16 rounded-md border border-line object-cover"
            />
          ))}
        </div>
      ) : null}
      {r.text ? (
        <p className="m-0">« {r.text} »</p>
      ) : (r as { text_hidden?: boolean }).text_hidden ? (
        <p className="m-0 text-muted italic">{t("hiddenText")}</p>
      ) : null}
      {r.replied && r.reply_text ? (
        <p className="m-0 border-s-2 border-line-hi ps-3 text-muted">{r.reply_text}</p>
      ) : null}
      {!r.replied ? (
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            setBusy(true);
            await replyToReview(r.rating_id, draft.trim()).then(onDone, () => setBusy(false));
          }}
        >
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t("replyPh")}
            aria-label={t("replyPh")}
            className="h-9 min-w-0 flex-1 rounded-md border border-line bg-input px-3 text-[13px] text-text"
          />
          <Button type="submit" size="sm" disabled={!draft.trim() || busy}>
            {t("reply")}
          </Button>
        </form>
      ) : null}
    </li>
  );
}

/** A masked public title ({text, masks}) or a plain string. */
function textOf(v: unknown): string {
  if (typeof v === "string") return v;
  const o = (v ?? {}) as { text?: unknown };
  return typeof o.text === "string" ? o.text : "";
}
