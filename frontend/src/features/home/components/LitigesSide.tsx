"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { useCounters, useMe } from "@/lib/api";
import { ANCHORS, ROUTES, scanReportHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { followStore, getSuggestedStores, type StoreCard, getClaimCounts } from "../api";
import { EDGE, STATE_LOOK } from "../data";
import styles from "../home.module.css";
import type { CardStatus, FeedCard, PublicState } from "../types";

export interface FeedFilter {
  state: PublicState | null;
  status: CardStatus | null;
}

const STATES: readonly PublicState[] = ["unverified", "final_review", "verified"];
const EDGES = ["unanswered", "awaiting", "disputed", "resolved"] as const;

/**
 * The Litiges view's right column (drawing "Litiges view"): what is due, where the reader stands,
 * how to read a dispute (a click filters the feed), the stores the reader follows, the platform's
 * week. Parts that need the reader appear only when signed in.
 */
export function LitigesSide({
  cards,
  filter,
  onFilter,
  extra,
}: {
  cards: readonly FeedCard[];
  filter: FeedFilter;
  onFilter: (filter: FeedFilter) => void;
  /** Sections fed by the home's own endpoints (agenda, store news, week), placed by the screen. */
  extra?: { agenda?: ReactNode; news?: ReactNode; week?: ReactNode };
}) {
  const { isSignedIn } = useMe();
  return (
    <div className="flex flex-col" data-testid="litiges-side">
      {extra?.agenda}
      {isSignedIn ? <Mine /> : null}
      <ReadingGuide cards={cards} filter={filter} onFilter={onFilter} />
      {extra?.news}
      <Suggested />
      {extra?.week}
      <FooterLinks />
    </div>
  );
}

export function SideSection({
  id,
  title,
  action,
  children,
  raised = false,
}: {
  id: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
  /** The column's one raised strip (drawing: what is due comes first, as a card). */
  raised?: boolean;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn(
        styles.side,
        raised && "mb-3 rounded-xl border border-line bg-panel px-4 pt-4 pb-3",
      )}
    >
      <div className="mb-3 flex items-center gap-2.5">
        <h2 id={id} className={cn(styles.k, "m-0")}>
          {title}
        </h2>
        <span className={styles.dayRule} />
        {action}
      </div>
      {children}
    </section>
  );
}

/** The four numbers of "MES LITIGES" (drawing home-desktop), each with its count of the API. */
const MINE_TILES = [
  ["toAnswer", "to_answer"],
  ["open", "open"],
  ["finished", "finished"],
  ["drafts", "drafts"],
] as const;

/** "MES LITIGES": what waits for the reader (the full list is the Mes litiges page). */
function Mine() {
  const t = useTranslations("home.side.mine");
  const { counters } = useCounters();
  const n = counters?.disputes_to_answer ?? 0;
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    const c = new AbortController();
    getClaimCounts(c.signal).then(
      (r) => setCounts(r as unknown as Record<string, number>),
      () => undefined,
    );
    return () => c.abort();
  }, []);
  return (
    <SideSection
      id="side-mine"
      title={t("title")}
      action={
        <Link
          href={ROUTES.disputes}
          className="text-[13px] font-bold whitespace-nowrap text-text no-underline"
        >
          {t("all")} ›
        </Link>
      }
    >
      {counts ? (
        // the four numbers, as drawn: à vous, en cours, terminés, brouillons
        <Link
          href={ROUTES.disputes}
          className="grid grid-cols-4 overflow-hidden rounded-tile border border-line text-text no-underline hover:border-line-hi"
          data-testid="side-mine-counts"
        >
          {MINE_TILES.map(([k, key]) => (
            <span key={k} className="border-e border-line2 px-2.5 py-2.5 last:border-e-0">
              <span
                className={cn(
                  "block font-display text-[20px] font-bold",
                  k === "toAnswer" && counts[key] > 0 && "text-red-text",
                )}
              >
                {counts[key]}
              </span>
              <span className="text-[11.5px] text-muted">{t(`tiles.${k}`)}</span>
            </span>
          ))}
        </Link>
      ) : (
        <Link
          href={ROUTES.disputes}
          className="flex items-baseline gap-2 rounded-tile border border-line px-3.5 py-3 text-text no-underline hover:border-line-hi"
        >
          <span className={cn("font-display text-[24px] font-bold", n > 0 && "text-red-text")}>
            {n}
          </span>
          <span className="text-[13px] text-muted">{t("toAnswer", { n })}</span>
        </Link>
      )}
    </SideSection>
  );
}

/** "LIRE UN LITIGE": the three states and the four edges; a click filters the feed. */
function ReadingGuide({
  cards,
  filter,
  onFilter,
}: {
  cards: readonly FeedCard[];
  filter: FeedFilter;
  onFilter: (filter: FeedFilter) => void;
}) {
  const t = useTranslations("home.side.guide");
  const card = useTranslations("home.card");
  const on = filter.state !== null || filter.status !== null;
  return (
    <SideSection
      id="side-guide"
      title={t("title")}
      action={
        on ? (
          <button
            type="button"
            className="bg-transparent p-0 text-[12.5px] font-bold text-text"
            onClick={() => onFilter({ state: null, status: null })}
          >
            {t("clear")}
          </button>
        ) : null
      }
    >
      <div className="flex flex-col gap-2.5">
        {STATES.map((s) => {
          const look = STATE_LOOK[s];
          return (
            <button
              key={s}
              type="button"
              aria-pressed={filter.state === s}
              onClick={() => onFilter({ ...filter, state: filter.state === s ? null : s })}
              className="flex flex-col items-start gap-1 rounded-md border-0 bg-transparent p-0 text-start text-text"
            >
              <span className="flex w-full items-center gap-2">
                <span
                  className={cn(
                    styles.badge,
                    "h-7 text-[12px]",
                    look.text,
                    filter.state === s && "bg-panel2",
                  )}
                  data-border={look.border}
                >
                  <Icon name={look.icon} size={12} strokeWidth={2.4} />
                  {card(`state.${s}`)}
                </span>
                <span className="flex-1" />
                <span className="font-mono text-[12.5px] font-bold">
                  {cards.filter((c) => c.state === s).length}
                </span>
              </span>
              <span className="text-[12.5px] text-muted">{card(`stateTitle.${s}`)}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {EDGES.map((e) => (
          <button
            key={e}
            type="button"
            aria-pressed={filter.status === e}
            onClick={() => onFilter({ ...filter, status: filter.status === e ? null : e })}
            className={cn(
              styles.chip,
              "h-8 cursor-pointer gap-2 bg-transparent text-[12.5px] text-text",
              filter.status === e && "border-text",
            )}
          >
            <span
              aria-hidden="true"
              className="h-3.5 w-[3px] rounded-bar"
              style={{ background: EDGE[e] }}
            />
            {t(`edges.${e}`)}
          </button>
        ))}
      </div>
      <p className="mt-3 mb-0 text-[12.5px] leading-[1.5] text-muted">{t("note")}</p>
    </SideSection>
  );
}

/** Verified stores to follow (the opt-in directory; never a ranking, never paid). */
function Suggested() {
  const t = useTranslations("home.side.suggested");
  const { isSignedIn } = useMe();
  const [stores, setStores] = useState<StoreCard[]>([]);
  const [followed, setFollowed] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    const controller = new AbortController();
    getSuggestedStores(controller.signal).then(setStores, () => undefined);
    return () => controller.abort();
  }, []);

  if (stores.length === 0) return null;
  return (
    <SideSection id="side-suggested" title={t("title")}>
      <div className="flex flex-wrap gap-2">
        {stores.slice(0, 6).map((s) =>
          isSignedIn ? (
            <button
              key={s.profile_id}
              type="button"
              aria-pressed={followed.has(s.profile_id)}
              className={cn(
                styles.chip,
                "h-8 cursor-pointer gap-1.5 bg-transparent text-[12.5px] text-text",
              )}
              onClick={async () => {
                const next = !followed.has(s.profile_id);
                setFollowed((prev) => {
                  const copy = new Set(prev);
                  if (next) copy.add(s.profile_id);
                  else copy.delete(s.profile_id);
                  return copy;
                });
                await followStore(s.profile_id, next).catch(() => undefined);
              }}
            >
              {s.display_name}
              <span className="text-muted">{followed.has(s.profile_id) ? "✓" : "+"}</span>
            </button>
          ) : (
            <Link
              key={s.profile_id}
              href={scanReportHref(s.url)}
              className={cn(styles.chip, "h-8 text-[12.5px] text-text no-underline")}
            >
              {s.display_name}
            </Link>
          ),
        )}
      </div>
      <p className="mt-2.5 mb-0 text-[12px] text-faint">{t("note")}</p>
    </SideSection>
  );
}

function FooterLinks() {
  const t = useTranslations("home.side.footer");
  return (
    <p className="mt-5 mb-0 text-[12px] leading-[1.6] text-faint">
      <Link href={{ pathname: ROUTES.landing, hash: ANCHORS.verify }} className="text-faint">
        {t("how")}
      </Link>
      <br />
      {t("copy")}
    </p>
  );
}
