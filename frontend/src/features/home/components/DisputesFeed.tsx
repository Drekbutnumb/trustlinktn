"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";

import { usePrefersReducedMotion, usePresence } from "@/components/motion";
import { Button, Icon, Kbd, Skeleton } from "@/components/ui";
import { Link, useFormatter } from "@/i18n";
import { useMe } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { cardOf, type CardLabels } from "../adapters";
import { getFeed, type DisputeCard } from "../api";
import { CLAIM_KINDS, PLATFORMS } from "../data";
import { countNewer, getNewestDraft } from "../feed-api";
import styles from "../home.module.css";
import { FEED_KEYS, NEW_POLL_MS } from "../litiges-data";
import { draftDay, isTyping, newestOf, walk } from "../litiges-rules";
import litiges from "../litiges.module.css";
import { groupByDay } from "../rules";
import type { FeedCard as Card, FeedTab, PlatformFilter } from "../types";
import { FeedCard, type CardActions } from "./FeedCard";
import type { FeedFilter } from "./LitigesSide";

type Load = { status: "loading" } | { status: "error" } | { status: "ready" };

/**
 * The public disputes (drawing "public disputes"): title and count, "Réclamation ▾", the platform
 * chips, then the cards grouped by day (AUJOURD'HUI, HIER, CETTE SEMAINE, a date), newest move first.
 * Sorted by time only: nothing is ranked or recommended. J / K walk the cards, O opens the one in the
 * viewfinder, Esc lets go; newer disputes are counted while the page is shown ("N nouveaux litiges").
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
  const reduced = usePrefersReducedMotion();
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
  // the card in the viewfinder (J / K) and the one opened ("Voir plus", O): one at a time
  const [cur, setCur] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  // newer disputes counted for the query on screen
  const [fresh, setFresh] = useState<{ key: string; n: number } | null>(null);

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

  // "N nouveaux litiges": the first page read again now and then, while the page is shown
  useEffect(() => {
    if (load.status !== "ready") return;
    const shown = {
      cases: new Set(items.map((c) => c.case_number)),
      newest: newestOf(items.map((c) => ({ at: c.activity_at }))),
    };
    let controller: AbortController | null = null;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      controller?.abort();
      controller = new AbortController();
      countNewer(tab, platform, shown, controller.signal).then(
        (n) => setFresh({ key, n }),
        () => undefined,
      );
    }, NEW_POLL_MS);
    return () => {
      window.clearInterval(timer);
      controller?.abort();
    };
  }, [load.status, items, tab, platform, key]);
  const newCount = fresh?.key === key ? fresh.n : 0;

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
  const ids = useMemo(() => groups.flatMap((g) => g.items.map((c) => c.caseNumber)), [groups]);
  const current = cur !== null && ids.includes(cur) ? cur : null;
  const opened = openId !== null && ids.includes(openId) ? openId : null;

  // J / K walk the disputes, O opens the one in the viewfinder, Esc lets go (drawing `onDocKey`)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event) || document.querySelector('[role="dialog"]')) return;
      const k = event.key.toLowerCase();
      if (k === FEED_KEYS.next || k === FEED_KEYS.previous) {
        const target = walk(ids, current, k === FEED_KEYS.next ? 1 : -1);
        if (!target) return;
        event.preventDefault();
        setCur(target);
        if (opened && opened !== target) setOpenId(null);
        document
          .getElementById(`d-${target}`)
          ?.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
      } else if (k === FEED_KEYS.open && current) {
        event.preventDefault();
        setOpenId(opened === current ? null : current);
      } else if (event.key === "Escape" && (current || opened)) {
        setCur(null);
        setOpenId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ids, current, opened, reduced]);

  const seeNew = () => {
    setAttempt((n) => n + 1);
    setCur(null);
    setOpenId(null);
    document
      .getElementById("feed-title")
      ?.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
  };

  return (
    <section aria-labelledby="feed-title" className="mt-7" data-guide="feed">
      <div className="relative z-[6] flex items-center justify-between gap-3 border-b border-line2 pb-2.5">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h2
            id="feed-title"
            className="m-0 scroll-mt-[70px] truncate font-display text-[19px] font-bold tracking-[-0.01em]"
          >
            {t(`titles.${tab}`)}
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
        <>
          {newCount > 0 ? <NewPill n={newCount} onClick={seeNew} /> : null}
          <p className="mt-6 text-[14px] text-muted">{t("empty")}</p>
        </>
      ) : (
        <div className="tl-loaded" data-testid="disputes-feed">
          {newCount > 0 ? <NewPill n={newCount} onClick={seeNew} /> : null}
          {groups.map((g, gi) => (
            // "Pour vous" is not in date order: the same day can come back as a later group
            <div key={`${g.key}:${gi}`}>
              <div className={styles.day}>
                <span aria-hidden="true" className="size-2 rounded-full border border-line-hi" />
                <h3 className={cn(styles.k, "m-0 text-[11px] text-text")}>
                  <DayLabel dayKey={g.key} />
                </h3>
                <span className="font-mono text-[11.5px] text-faint">
                  {t("count", { n: g.items.length })}
                </span>
                <span className={styles.dayRule} />
                {gi === 0 ? (
                  <span aria-hidden="true" className={cn(litiges.keys, "max-[900px]:hidden")}>
                    <Kbd>J</Kbd>
                    <Kbd>K</Kbd>
                    {t("keys.walk")}
                    <Kbd className="ms-1.5">O</Kbd>
                    {t("keys.open")}
                  </span>
                ) : null}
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
                    current={current === card.caseNumber}
                    expanded={opened === card.caseNumber}
                    onExpand={(open) => {
                      setOpenId(open ? card.caseNumber : null);
                      setCur(card.caseNumber);
                    }}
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

/** "3 nouveaux litiges" (drawing `hasNewPill`): a click shows them. */
function NewPill({ n, onClick }: { n: number; onClick: () => void }) {
  const t = useTranslations("home.feed");
  return (
    <div className="mt-4 flex justify-center" aria-live="polite">
      <button type="button" className={litiges.newPill} onClick={onClick} data-testid="feed-new">
        <Icon name="arrowRight" size={14} strokeWidth={2.6} className="-rotate-90 text-red-text" />
        {t("newer", { n })}
      </button>
    </div>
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

/**
 * "Réclamation ▾": who the claim is about, each to the claim window (drawing `claimKinds`), and her
 * newest draft to take up again (drawing `claimHasDraft`).
 */
function ClaimPicker() {
  const t = useTranslations("home.claim");
  const format = useFormatter();
  const { me, isSignedIn } = useMe();
  const [open, setOpen] = useState(false);
  // undefined: not asked yet; null: no draft
  const [draft, setDraft] = useState<
    { id: string; savedAt: string; when: ReturnType<typeof draftDay> } | null | undefined
  >(undefined);
  const store = me?.verified_store ?? false;
  const kinds = CLAIM_KINDS.filter((k) => !k.storeOnly || store);
  const menu = usePresence(open);

  const toggle = () => {
    if (!open && draft === undefined && isSignedIn) {
      getNewestDraft().then(
        (d) => setDraft(d ? { ...d, when: draftDay(d.savedAt, new Date()) } : null),
        () => setDraft(null),
      );
    }
    setOpen((o) => !o);
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={toggle}
        className="inline-flex h-9 items-center gap-[7px] rounded-full border border-line-hi bg-transparent ps-1.5 pe-2.5 text-[13px] font-bold text-text"
      >
        <span className="flex size-6 items-center justify-center rounded-full border-[1.5px] border-red-text text-red-text">
          <Icon name="plus" size={13} strokeWidth={2.6} />
        </span>
        {store ? t("buttonStore") : t("button")}
        <Icon name="chevronDown" size={14} strokeWidth={2.4} className="text-muted" />
      </button>
      {menu.mounted ? (
        <div
          {...menu.props}
          role="menu"
          aria-label={t("menuAria")}
          className={cn(styles.menu, "top-[42px] w-[316px] tl-popover tl-origin-top-end")}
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
          {draft ? (
            <Link
              role="menuitem"
              href={`${ROUTES.newClaim}?draft=${encodeURIComponent(draft.id)}`}
              className={cn(styles.menuItem, "mt-1 rounded-none border-t border-line2 text-[13px]")}
              onClick={() => setOpen(false)}
              data-testid="claim-draft"
            >
              <span aria-hidden="true" className="size-[7px] shrink-0 rounded-full bg-amber" />
              {draft.when === "date"
                ? t("draftOn", {
                    date: format.dateTime(new Date(draft.savedAt), {
                      day: "numeric",
                      month: "short",
                    }),
                  })
                : t("draft", { when: draft.when })}
            </Link>
          ) : null}
          <div className="border-t border-line2 px-2.5 pt-2 pb-1.5 text-[12px] leading-[1.45] text-muted">
            {t("foot")}
          </div>
        </div>
      ) : null}
    </div>
  );
}
