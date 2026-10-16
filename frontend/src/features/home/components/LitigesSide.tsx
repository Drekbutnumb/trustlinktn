"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";

import { Icon } from "@/components/ui";
import { FactLinks } from "@/features/info";
import { Link } from "@/i18n";
import { useCounters, useMe } from "@/lib/api";
import { ANCHORS, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { getClaimCounts } from "../api";
import { EDGE, STATE_LOOK } from "../data";
import styles from "../home.module.css";
import type { CardStatus, FeedCard, PublicState } from "../types";

export interface FeedFilter {
  state: PublicState | null;
  status: CardStatus | null;
}

const STATES: readonly PublicState[] = ["unverified", "final_review", "verified"];

/** The reading guide's badges (drawing `lgStates`): the border says the state. */
const BADGE_BORDER = {
  ok: "border-ok-line",
  warn: "border-warn-text",
  dashed: "border-dashed border-line-hi",
} as const;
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
  guide,
}: {
  id: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
  /** The guide lights this section up (`data-guide`, docs/contracts/guide.md). */
  guide?: string;
  /** The column's one raised card (drawing: what is due comes first, red title, no rule). */
  raised?: boolean;
}) {
  return (
    <section
      aria-labelledby={id}
      className={raised ? styles.sideCard : styles.side}
      data-guide={guide}
    >
      <div className={cn("flex items-center", raised ? "gap-2" : "gap-2.5")}>
        <h2 id={id} className={cn(styles.k, "m-0")}>
          {title}
        </h2>
        <span className={raised ? "flex-1" : styles.dayRule} />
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
          className="inline-flex h-[30px] items-center gap-1 rounded-sm ps-2.5 pe-1.5 text-[13px] font-semibold whitespace-nowrap text-muted no-underline hover:bg-panel2 hover:text-text"
        >
          {t("all")}
          <Icon name="chevronRight" size={13} strokeWidth={2.4} className="rtl:-scale-x-100" />
        </Link>
      }
    >
      {counts ? (
        // the four numbers, as drawn: à vous, en cours, terminés, brouillons
        <Link
          href={ROUTES.disputes}
          className="mt-2 grid grid-cols-4 overflow-hidden rounded-strip border border-line bg-input text-text no-underline hover:border-line-hi"
          data-testid="side-mine-counts"
        >
          {MINE_TILES.map(([k, key]) => (
            <span
              key={k}
              className="block border-e border-line2 ps-[11px] pe-1.5 pt-2.5 pb-[9px] last:border-e-0"
            >
              <span
                className={cn(
                  "block font-display text-[21px] font-bold tracking-[-0.02em]",
                  k === "toAnswer" && counts[key] > 0 && "text-red-text",
                )}
              >
                {counts[key]}
              </span>
              <span className="mt-0.5 block text-[11px] text-muted">
                {t(`tiles.${k}`, { n: counts[key] })}
              </span>
            </span>
          ))}
        </Link>
      ) : (
        <Link
          href={ROUTES.disputes}
          className="mt-2 flex items-baseline gap-2 rounded-strip border border-line bg-input px-3.5 py-3 text-text no-underline hover:border-line-hi"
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
      guide="states"
      title={t("title")}
      action={
        on ? (
          <button
            type="button"
            className="inline-flex h-[30px] items-center rounded-sm border-0 bg-transparent px-2.5 text-[13px] font-semibold text-muted hover:bg-panel2 hover:text-text"
            onClick={() => onFilter({ state: null, status: null })}
          >
            {t("clear")}
          </button>
        ) : null
      }
    >
      <div className="-mx-2 mt-1.5 flex flex-col">
        {STATES.map((s) => {
          const look = STATE_LOOK[s];
          const on = filter.state === s;
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              onClick={() => onFilter({ ...filter, state: on ? null : s })}
              className={cn(
                "block w-full rounded-tile border-0 bg-transparent p-2 text-start text-text hover:bg-panel2",
                on && "bg-panel2 shadow-[inset_0_0_0_1px_var(--line-hi)]",
              )}
            >
              <span className="flex w-full items-center gap-2">
                <span
                  className={cn(
                    "inline-flex h-6 items-center gap-[5px] rounded-[7px] border px-2 text-[11.5px] font-bold whitespace-nowrap",
                    BADGE_BORDER[look.border],
                    s === "unverified" ? "text-muted" : "text-text",
                  )}
                >
                  <Icon name={look.icon} size={12} strokeWidth={2.6} className={look.text} />
                  {t(`states.${s}`)}
                </span>
                <span className="flex-1" />
                <span className="font-mono text-[12.5px] font-semibold">
                  {cards.filter((c) => c.state === s).length}
                </span>
              </span>
              <span className="mt-1 block text-[12px] leading-[1.4] text-muted">
                {card(`stateTitle.${s}`)}
              </span>
            </button>
          );
        })}
      </div>
      <div role="group" aria-label={t("title")} className="mt-2 flex flex-wrap gap-1.5">
        {EDGES.map((e) => {
          const on = filter.status === e;
          return (
            <button
              key={e}
              type="button"
              aria-pressed={on}
              onClick={() => onFilter({ ...filter, status: on ? null : e })}
              className={cn(
                "inline-flex h-7 cursor-pointer items-center gap-[7px] rounded-sm border border-line bg-transparent ps-2 pe-2.5 text-[12px] font-bold text-muted hover:text-text",
                on && "border-line-hi bg-panel2 text-text",
              )}
            >
              <span
                aria-hidden="true"
                className="h-3.5 w-[3px] rounded-bar"
                style={{ background: EDGE[e] }}
              />
              {t(`edges.${e}`)}
            </button>
          );
        })}
      </div>
      <p className="mt-[9px] mb-0 text-[11.5px] leading-[1.5] text-faint">{t("note")}</p>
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
      {" · "}
      {/* the drawing's footer: Règles des litiges · Confidentialité · Aide */}
      <FactLinks />
      <br />
      {t("copy")}
    </p>
  );
}
