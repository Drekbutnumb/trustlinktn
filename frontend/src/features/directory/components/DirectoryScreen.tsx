"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";

import { tintOf } from "@/components/brand";
import { TabInk } from "@/components/motion";
import { Button, EmptyState, Icon, LoadMore, Spinner, useCursorPagination } from "@/components/ui";
import { AppPage } from "@/features/shell";
import { Link, useRouter, useFormatter } from "@/i18n";
import { asTier, useReference } from "@/lib/api";
import type { CSSVarStyle } from "@/lib/css-vars";
import { useLookupWords } from "@/lib/lookups";
import { ROUTES } from "@/lib/routes";
import { TIER_LOOK } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import {
  listCommunities,
  listDirectory,
  type DirectoryCard,
  type DirectoryCommunity,
} from "../api";
import { HOW, KINDS, NATIVE_PLATFORM, PAGE_SIZE, SEARCH_DELAY_MS, SORTS, type Kind } from "../data";
import { useStorePages } from "../hooks";
import {
  filterKey,
  filtersOf,
  handleOf,
  hrefOf,
  initialsOf,
  isFiltered,
  nameOf,
  NO_FILTERS,
  searchOf,
  tagOf,
  type Filters,
} from "../rules";
import styles from "./Directory.module.css";

/** The drawing's small label (".dp-k"): mono, spaced capitals. */
const KICKER = "m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase";
const SELECT =
  "h-10 min-w-0 rounded-md border border-line bg-input px-2.5 text-[13.5px] text-text focus:border-text";

/**
 * The directory of verified stores (`/stores`; decisions "The holes' product decisions"): the
 * stores whose owner published a trust card (opt-in), both kinds side by side with their tag
 * ("Vérifiée", "Vérifiée sur TrustLinkTN"), the same order rules for both. No drawing of its own:
 * the app frame, the Marché's neutral sort tabs, cards in the look of the store page's hero. The
 * filters live in the URL (a filtered list is a link). Never ranked by claims, never "recommended";
 * people are never listed.
 */
export function DirectoryScreen() {
  const t = useTranslations("directory");
  const params = useSearchParams();
  const router = useRouter();
  const filters = useMemo(() => filtersOf(params), [params]);
  const go = useCallback(
    (next: Filters) => router.replace(`${ROUTES.stores}${searchOf(next)}`, { scroll: false }),
    [router],
  );

  const fetchPage = useCallback(
    async (cursor: string | null, signal: AbortSignal) => {
      const page = await listDirectory(filters, cursor, PAGE_SIZE, signal);
      return { items: page.items, next_cursor: page.next_cursor ?? null };
    },
    [filters],
  );
  const list = useCursorPagination<DirectoryCard>(fetchPage, {
    key: filterKey(filters),
    getKey: (c) => c.profile_id,
  });
  // a card knows its store page (page_slug); only an older answer without it is looked up
  const looked = useStorePages(list.items.filter((c) => !c.page_slug).map((c) => c.profile_id));
  const pages = useMemo(() => {
    const known = new Map(looked);
    for (const c of list.items) {
      if (c.page_slug) known.set(c.profile_id, { slug: c.page_slug, name: c.page_name ?? null });
    }
    return known;
  }, [looked, list.items]);

  return (
    <AppPage title={t("title")} aside={<DirectorySide />}>
      <p className="m-0 mt-4 max-w-[680px] text-[14.5px] leading-[1.55] text-muted">{t("intro")}</p>
      <FilterBar filters={filters} onChange={go} />

      <div className="mt-5 flex flex-col gap-4" data-testid="directory">
        {list.status === "idle" || list.status === "loading" ? (
          <div className="flex justify-center py-10">
            <Spinner size={22} aria-label={t("loading")} className="text-muted" />
          </div>
        ) : list.status === "error" && list.items.length === 0 ? (
          <EmptyState
            align="start"
            title={t("error")}
            action={
              <Button variant="outline" size="sm" onClick={() => void list.reload()}>
                {t("retry")}
              </Button>
            }
          />
        ) : list.items.length === 0 ? (
          <EmptyState
            icon={<Icon name="storefront" size={20} />}
            title={isFiltered(filters) ? t("empty.filtered") : t("empty.none")}
            text={t("empty.text")}
            action={
              <>
                {isFiltered(filters) ? (
                  <Button variant="outline" size="sm" onClick={() => go(NO_FILTERS)}>
                    {t("filters.clear")}
                  </Button>
                ) : null}
                <Button asChild variant="ghost" size="sm">
                  <Link href={ROUTES.check}>{t("empty.check")} ›</Link>
                </Button>
              </>
            }
            data-testid="directory-empty"
          />
        ) : (
          <ul className="m-0 grid list-none grid-cols-2 gap-3.5 p-0 max-[900px]:grid-cols-1">
            {list.items.map((card) => (
              <li key={card.profile_id} className="min-w-0">
                <StoreCard card={card} page={pages.get(card.profile_id)} />
              </li>
            ))}
          </ul>
        )}
        <LoadMore
          pagination={list}
          label={t("more")}
          loadingLabel={t("loading")}
          endLabel={list.items.length > 0 ? t("end") : undefined}
          errorLabel={t("moreError")}
          retryLabel={t("retry")}
        />
      </div>
    </AppPage>
  );
}

/** Search, platform, community, then the three neutral orders. */
function FilterBar({ filters, onChange }: { filters: Filters; onChange: (f: Filters) => void }) {
  const t = useTranslations("directory");
  const { data: reference } = useReference();
  const words = useLookupWords();
  const [communities, setCommunities] = useState<DirectoryCommunity[]>([]);
  const [q, setQ] = useState(filters.q);
  // the URL's search as last seen here, and what the box sent that has not arrived yet
  const [seen, setSeen] = useState(filters.q);
  const [pending, setPending] = useState<string | null>(null);
  // the URL changed by itself (back, forward, a link, "Effacer"): the box follows it; the box's own
  // change arriving never overwrites what is being typed meanwhile
  if (seen !== filters.q) {
    setSeen(filters.q);
    if (filters.q === pending) setPending(null);
    else setQ(filters.q);
  }

  useEffect(() => {
    const c = new AbortController();
    void listCommunities(c.signal).then((list) => {
      if (!c.signal.aborted) setCommunities(list);
    });
    return () => c.abort();
  }, []);

  // the list follows the box a little after typing stops
  useEffect(() => {
    if (q.trim() === filters.q.trim()) return;
    const timer = window.setTimeout(() => {
      setPending(q.trim());
      onChange({ ...filters, q });
    }, SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [q, filters, onChange]);

  const platforms = useMemo(() => {
    const rows = (reference?.platforms ?? []).map((p) => ({ code: p.code, fallback: p.name }));
    if (reference && !rows.some((p) => p.code === NATIVE_PLATFORM))
      rows.push({ code: NATIVE_PLATFORM, fallback: "TrustLinkTN" });
    return rows;
  }, [reference]);

  return (
    <div className="mt-5 flex flex-col gap-3" data-testid="directory-filters">
      <div className="flex flex-wrap items-center gap-2.5">
        <label className="relative min-w-[220px] flex-1">
          <span className="sr-only">{t("filters.searchLabel")}</span>
          <Icon
            name="search"
            size={15}
            className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            type="search"
            value={q}
            maxLength={128}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("filters.search")}
            className="h-10 w-full rounded-md border border-line bg-input ps-9 pe-3 text-[14px] text-text outline-none placeholder:text-faint focus:border-text"
            data-testid="directory-search"
          />
        </label>
        <label className="flex min-w-0 items-center">
          <span className="sr-only">{t("filters.platformLabel")}</span>
          <select
            value={filters.platform ?? ""}
            onChange={(e) => onChange({ ...filters, platform: e.target.value || null })}
            className={SELECT}
            data-testid="directory-platform"
          >
            <option value="">{t("filters.allPlatforms")}</option>
            {platforms.map((p) => (
              <option key={p.code} value={p.code}>
                {p.code === NATIVE_PLATFORM
                  ? t("filters.native")
                  : words.named("platforms", p.code, p.fallback)}
              </option>
            ))}
          </select>
        </label>
        {communities.length ? (
          <label className="flex min-w-0 items-center">
            <span className="sr-only">{t("filters.communityLabel")}</span>
            <select
              value={filters.community ?? ""}
              onChange={(e) => onChange({ ...filters, community: e.target.value || null })}
              className={SELECT}
              data-testid="directory-community"
            >
              <option value="">{t("filters.allCommunities")}</option>
              {communities.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {isFiltered(filters) ? (
          <Button
            variant="subtle"
            size="sm"
            onClick={() => onChange({ ...NO_FILTERS, sort: filters.sort })}
          >
            {t("filters.clear")}
          </Button>
        ) : null}
      </div>
      <div
        role="group"
        aria-label={t("sortAria")}
        className="relative flex flex-wrap items-end gap-x-4 border-b border-line2"
      >
        {SORTS.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={filters.sort === s}
            onClick={() => onChange({ ...filters, sort: s })}
            className={cn(
              "-mb-px h-10 border-0 border-b-2 border-transparent bg-transparent px-1 text-[14px] font-bold",
              filters.sort === s ? "text-text" : "text-muted hover:text-text",
            )}
            data-testid={`directory-sort-${s}`}
          >
            {t(`sorts.${s}`)}
          </button>
        ))}
        <span className="ms-auto pb-2.5 text-[12px] text-faint">{t("sortNote")}</span>
        <TabInk className="h-0.5 bg-red" />
      </div>
    </div>
  );
}

/** One store: its mark, name and tag, where it is, its facts as they are; the card opens its page. */
function StoreCard({
  card,
  page,
}: {
  card: DirectoryCard;
  /** Its page on TrustLinkTN: `undefined` while asking, `null` when it has none. */
  page: { slug: string; name: string | null } | null | undefined;
}) {
  const t = useTranslations("directory.card");
  const tiers = useTranslations("tiers");
  const format = useFormatter();
  const words = useLookupWords();
  const kind = tagOf(card);
  const name = nameOf(card, page);
  const handle = handleOf(card);
  const tint = tintOf(card.profile_id);
  const tier = asTier(card.facts.claims_tier);
  const ratings = card.facts.ratings;
  const platform =
    card.platform === NATIVE_PLATFORM
      ? t("bornHere")
      : words.named(
          "platforms",
          card.platform,
          words.ref?.platforms.find((p) => p.code === card.platform)?.name,
        );
  // the pages it proved elsewhere (a store born here with its Instagram, say): named on the card
  const linked = (
    (card as { accounts?: { platform: string; handle: string | null; url: string }[] }).accounts ??
    []
  ).filter((a) => a.platform !== card.platform);
  const since = card.verified_since
    ? format.dateTime(new Date(card.verified_since), { month: "long", year: "numeric" })
    : null;
  const logo: CSSVarStyle = {
    "--tl-a": `var(--tint-${tint})`,
    "--tl-b": `var(--tint-${tint}-deep)`,
  };

  return (
    <article
      className={cn(
        styles.card,
        "flex h-full flex-col gap-3 rounded-xl border border-line bg-panel p-4",
      )}
      data-testid="directory-store"
      data-kind={kind ?? "none"}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className={cn(
            styles.logo,
            "grid size-12 shrink-0 place-items-center rounded-tile font-display text-[15px] font-bold text-avatar-text",
          )}
          style={logo}
        >
          {initialsOf(name)}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="m-0 truncate font-display text-[18px] leading-tight font-bold tracking-[-0.01em]">
            <Link
              href={hrefOf(card, page?.slug)}
              className={cn(styles.stretch, "text-text no-underline")}
              data-testid="directory-store-link"
            >
              {name}
            </Link>
          </h2>
          <p className="m-0 mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12.5px] text-muted">
            <span dir="ltr" className="font-mono text-[12px]">
              {handle}
            </span>
            <span aria-hidden>·</span>
            <span>{platform}</span>
            {linked.map((a) => (
              <span
                key={a.url}
                className="inline-flex items-center gap-1.5"
                data-testid="directory-linked"
              >
                <span aria-hidden>·</span>
                {words.named(
                  "platforms",
                  a.platform,
                  words.ref?.platforms.find((p) => p.code === a.platform)?.name,
                )}{" "}
                ✓
              </span>
            ))}
            {since ? (
              <>
                <span aria-hidden>·</span>
                <span>{t("since", { date: since })}</span>
              </>
            ) : null}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {kind ? <KindTag kind={kind} /> : null}
        {card.viewer.is_owner ? (
          <span className="inline-flex h-7 items-center rounded-full border border-line px-2.5 text-[12px] font-bold text-muted">
            {t("mine")}
          </span>
        ) : card.viewer.following ? (
          <span className="inline-flex h-7 items-center gap-1 rounded-full border border-line px-2.5 text-[12px] font-bold text-muted">
            <Icon name="check" size={12} strokeWidth={2.6} />
            {t("following")}
          </span>
        ) : null}
      </div>

      <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line2 pt-3 text-[13px]">
        <div className="col-span-2 flex flex-wrap items-center gap-2">
          <dt className="sr-only">{t("claimsK")}</dt>
          <dd className="m-0 flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex h-6 items-center rounded-full px-2.5 font-mono text-[11px] font-bold",
                TIER_LOOK[tier].chipClassName,
              )}
              data-testid="directory-tier"
            >
              {tiers(`${tier}.label`)}
            </span>
            <span className="text-muted">
              {t("claims", { reviewed: card.facts.claims_reviewed })}
              {card.facts.claims_under_review > 0
                ? ` · ${t("underReview", { n: card.facts.claims_under_review })}`
                : ""}
            </span>
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11.5px] text-faint">{t("ordersK")}</dt>
          <dd className="m-0 font-semibold">
            {t("orders", { n: card.facts.orders_delivered_confirmed })}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11.5px] text-faint">{t("ratingsK")}</dt>
          <dd className="m-0 font-semibold">
            {ratings.count > 0 && ratings.average != null
              ? t("ratings", {
                  average: format.number(ratings.average, {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1,
                  }),
                  n: ratings.count,
                })
              : t("noRatings")}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11.5px] text-faint">{t("followersK")}</dt>
          <dd className="m-0 font-semibold">{t("followers", { n: card.followers })}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11.5px] text-faint">{t("postsK")}</dt>
          <dd className="m-0 font-semibold">{t("posts", { n: card.posts })}</dd>
        </div>
      </dl>

      {card.communities.length ? (
        <p className="m-0 flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
          <span>{t("postsIn")}</span>
          {card.communities.map((c) => (
            <span
              key={c.community.id}
              className="inline-flex h-6 items-center rounded-full border border-line px-2 text-[12px] text-text"
            >
              {c.community.name}
            </span>
          ))}
        </p>
      ) : null}

      <span
        aria-hidden
        className="mt-auto inline-flex items-center gap-1 text-[13px] font-bold text-text"
      >
        {page === null ? t("openReport") : t("open")}
        <Icon name="chevronRight" size={13} strokeWidth={2.4} className="rtl:-scale-x-100" />
      </span>
    </article>
  );
}

/** The tag of the store page's hero: "Vérifiée" on a filled chip, born here on a dashed one. */
function KindTag({ kind }: { kind: Kind }) {
  const t = useTranslations("directory.kinds");
  const native = kind === "native";
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full ps-2 pe-2.5 text-[12.5px] font-bold whitespace-nowrap text-text",
        native ? "border-[1.5px] border-dashed border-line-hi" : "border border-line-hi bg-panel2",
      )}
      data-testid="directory-tag"
    >
      <Icon
        name={native ? "rings" : "shieldCheck"}
        size={14}
        strokeWidth={2.4}
        className={native ? "text-text" : "text-red-text"}
      />
      {t(`${kind}.tag`)}
    </span>
  );
}

/** The right column: how the list is made, what the two tags mean, where a store not listed is. */
function DirectorySide() {
  const t = useTranslations("directory.side");
  const kinds = useTranslations("directory.kinds");
  return (
    <>
      <section aria-labelledby="directory-how" className="px-1">
        <h2 id="directory-how" className={KICKER}>
          {t("howK")}
        </h2>
        <ul className="m-0 mt-2.5 flex list-none flex-col gap-2.5 p-0">
          {HOW.map((h) => (
            <li key={h.key} className="flex gap-2.5 text-[13px] leading-[1.45]">
              <Icon name={h.icon} size={15} className="mt-0.5 shrink-0 text-muted" />
              <span className="text-text-soft">{t(`how.${h.key}`)}</span>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="directory-kinds" className="px-1">
        <h2 id="directory-kinds" className={KICKER}>
          {t("kindsK")}
        </h2>
        <ul className="m-0 mt-2.5 flex list-none flex-col gap-3 p-0">
          {KINDS.map((k) => (
            <li key={k} className="flex flex-col items-start gap-1.5">
              <KindTag kind={k} />
              <span className="text-[12.5px] leading-[1.45] text-muted">{kinds(`${k}.text`)}</span>
            </li>
          ))}
        </ul>
        <p className="m-0 mt-3 text-[12.5px] leading-[1.45] text-muted">{t("same")}</p>
      </section>
      <section className="rounded-lg border border-line bg-panel2 px-4 py-3.5">
        <p className="m-0 text-[13px] font-bold">{t("absentK")}</p>
        <p className="m-0 mt-1 text-[12.5px] leading-[1.45] text-muted">{t("absent")}</p>
        <Link href={ROUTES.check} className="mt-2 inline-block text-[13px] font-bold text-text">
          {t("check")} ›
        </Link>
      </section>
    </>
  );
}
