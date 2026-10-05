"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";

import { Button, Icon, Skeleton } from "@/components/ui";
import { Link } from "@/i18n";
import { useMe } from "@/lib/api";
import { cn } from "@/lib/utils";

import { cardOf, type CardLabels } from "../adapters";
import { getFeed, type DisputeCard } from "../api";
import { CLAIM_KINDS, PLATFORMS } from "../data";
import styles from "../home.module.css";
import { groupByDay } from "../rules";
import type { FeedCard as Card, FeedTab, PlatformFilter } from "../types";
import { FeedCard, type CardActions } from "./FeedCard";
import type { FeedFilter } from "./LitigesSide";

type Load = { status: "loading" } | { status: "error" } | { status: "ready" };

/**
 * The public disputes (drawing "public disputes"): title and count, "Réclamation ▾", the platform
 * chips, then the cards grouped by day (AUJOURD'HUI, HIER, CETTE SEMAINE, a date), newest move first.
 * Sorted by time only: nothing is ranked or recommended.
 */
export function DisputesFeed({
  tab,
  labels,
  actions,
  followedStores,
  filter,
  onCards,
}: {
  tab: FeedTab;
  labels: CardLabels;
  actions: CardActions;
  followedStores: ReadonlySet<string>;
  /** The reading guide's filter (state and edge), applied to the loaded cards. */
  filter: FeedFilter;
  /** The loaded cards, for the reading guide's counts. */
  onCards: (cards: Card[]) => void;
}) {
  const t = useTranslations("home.feed");
  const [platform, setPlatform] = useState<PlatformFilter>("all");
  const [attempt, setAttempt] = useState(0);
  // The loaded page belongs to one query; another query (tab, platform) is "loading" until it lands.
  const key = `${tab}|${platform}|${attempt}`;
  const [page, setPage] = useState<{
    key: string;
    status: "ready" | "error";
    items: DisputeCard[];
    next: string | null;
  } | null>(null);
  const [more, setMore] = useState(false);
  const [now] = useState(() => new Date());

  useEffect(() => {
    const controller = new AbortController();
    getFeed(tab, platform, null, controller.signal).then(
      (p) => setPage({ key, status: "ready", items: p.items, next: p.next }),
      () => {
        if (!controller.signal.aborted) setPage({ key, status: "error", items: [], next: null });
      },
    );
    return () => controller.abort();
  }, [key, tab, platform]);

  const load: Load = page?.key !== key ? { status: "loading" } : { status: page.status };
  const items = useMemo(() => (page?.key === key ? page.items : []), [page, key]);
  const next = page?.key === key ? page.next : null;

  const loadMore = async () => {
    if (!next) return;
    setMore(true);
    try {
      const p = await getFeed(tab, platform, next);
      setPage((prev) =>
        prev && prev.key === key
          ? { ...prev, items: [...prev.items, ...p.items], next: p.next }
          : prev,
      );
    } finally {
      setMore(false);
    }
  };

  const cards = useMemo(
    () =>
      items.map((c) =>
        cardOf(
          c,
          labels,
          (n, p) => `/api/v1/public/disputes/${encodeURIComponent(n)}/evidence/${p}`,
        ),
      ),
    [items, labels],
  );
  useEffect(() => onCards(cards), [cards, onCards]);
  const shown = useMemo(
    () =>
      cards.filter(
        (c) =>
          (!filter.state || c.state === filter.state) &&
          (!filter.status ||
            c.status === filter.status ||
            (filter.status === "disputed" && c.status === "decided")),
      ),
    [cards, filter],
  );
  const groups = useMemo(() => groupByDay(shown, (c) => c.at, now), [shown, now]);

  return (
    <section aria-labelledby="feed-title" className="mt-7">
      <div className="relative z-[6] flex items-center justify-between gap-3 border-b border-line2 pb-2.5">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h2
            id="feed-title"
            className="m-0 truncate font-display text-[19px] font-bold tracking-[-0.01em]"
          >
            {t("title", { tab: t(`tabs.${tab}`) })}
          </h2>
          <span className="font-mono text-[12px] whitespace-nowrap text-faint">
            {load.status === "loading" ? t("loading") : t("count", { n: cards.length })}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className={cn(styles.chip, "gap-1.5")} title={t("maskedTitle")}>
            <Icon name="eyeOff" size={12} strokeWidth={2.4} />
            {t("masked")}
          </span>
          <ClaimPicker />
        </div>
      </div>

      <div role="group" aria-label={t("platformsAria")} className="mt-3.5 flex flex-wrap gap-2">
        {PLATFORMS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={platform === p}
            className={styles.pill}
            onClick={() => setPlatform(p)}
          >
            {t(`platforms.${p}`)}
          </button>
        ))}
      </div>

      {load.status === "loading" ? (
        <div
          role="status"
          aria-busy="true"
          aria-label={t("loading")}
          className="mt-5 flex flex-col gap-3.5"
        >
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[260px] rounded-xl" />
          ))}
        </div>
      ) : load.status === "error" ? (
        <div className="mt-6 flex items-center gap-3 text-[14px] text-muted">
          {t("error")}
          <Button variant="secondary" size="sm" onClick={() => setAttempt((n) => n + 1)}>
            {t("retry")}
          </Button>
        </div>
      ) : cards.length === 0 ? (
        <p className="mt-6 text-[14px] text-muted">{t("empty")}</p>
      ) : (
        <div data-testid="disputes-feed">
          {groups.map((g) => (
            <div key={g.key}>
              <div className={styles.day}>
                <span aria-hidden="true" className="size-2 rounded-full border border-line-hi" />
                <h3 className={cn(styles.k, "m-0 text-[11px] text-text")}>
                  <DayLabel dayKey={g.key} />
                </h3>
                <span className="font-mono text-[11.5px] text-faint">
                  {t("count", { n: g.items.length })}
                </span>
                <span className={styles.dayRule} />
              </div>
              <div className="flex flex-col gap-3.5">
                {g.items.map((card) => (
                  <FeedCard
                    key={card.caseNumber}
                    card={card}
                    now={now}
                    followed={
                      card.target.profileId ? followedStores.has(card.target.profileId) : false
                    }
                    actions={actions}
                  />
                ))}
              </div>
            </div>
          ))}
          {next ? (
            <div className="mt-5 flex justify-center">
              <Button
                variant="secondary"
                disabled={more}
                onClick={() => void loadMore().catch(() => undefined)}
              >
                {t("more")}
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

function DayLabel({ dayKey }: { dayKey: string }) {
  const t = useTranslations("home.feed.day");
  const format = useFormatter();
  if (dayKey.startsWith("date:")) {
    return (
      <>
        {format.dateTime(new Date(`${dayKey.slice(5)}T12:00:00Z`), {
          weekday: "long",
          day: "numeric",
          month: "long",
        })}
      </>
    );
  }
  return <>{t(dayKey as "today" | "yesterday" | "week")}</>;
}

/** "Réclamation ▾": who the claim is about, each to the claim window (drawing `claimKinds`). */
function ClaimPicker() {
  const t = useTranslations("home.claim");
  const { me } = useMe();
  const [open, setOpen] = useState(false);
  const store = me?.verified_store ?? false;
  const kinds = CLAIM_KINDS.filter((k) => !k.storeOnly || store);

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-9 items-center gap-[7px] rounded-full border border-line-hi bg-transparent ps-1.5 pe-2.5 text-[13px] font-bold text-text"
      >
        <span className="flex size-6 items-center justify-center rounded-full border-[1.5px] border-red-text text-red-text">
          <Icon name="plus" size={13} strokeWidth={2.6} />
        </span>
        {store ? t("buttonStore") : t("button")}
        <Icon name="chevronDown" size={14} strokeWidth={2.4} className="text-muted" />
      </button>
      {open ? (
        <div
          role="menu"
          aria-label={t("menuAria")}
          className={cn(styles.menu, "top-[42px] w-[316px]")}
        >
          <div className={cn(styles.k, "px-2.5 pt-[7px] pb-[5px]")}>{t("about")}</div>
          {kinds.map((k) => (
            <Link
              key={k.key}
              role="menuitem"
              href={k.href}
              className={cn(styles.menuItem, "min-h-[50px] items-start py-1.5")}
              onClick={() => setOpen(false)}
            >
              <Icon name={k.icon} size={16} strokeWidth={2.2} className="mt-1 text-muted" />
              <span className="flex flex-col">
                <span>{t(`kinds.${k.key}.label`)}</span>
                <span className="text-[12px] font-medium text-muted">
                  {t(`kinds.${k.key}.sub`)}
                </span>
              </span>
            </Link>
          ))}
          <div className="border-t border-line2 px-2.5 pt-2 pb-1.5 text-[12px] leading-[1.45] text-muted">
            {t("foot")}
          </div>
        </div>
      ) : null}
    </div>
  );
}
