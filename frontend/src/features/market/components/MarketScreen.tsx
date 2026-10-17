"use client";

import { useSearchParams } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ProductPhoto } from "@/components/brand";
import { Presence, TabInk } from "@/components/motion";
import { Button, Icon, toast } from "@/components/ui";
import { AppPage } from "@/features/shell";
import { Link, useRouter } from "@/i18n";
import { useMe } from "@/lib/api/hooks";
import { groupGovernorates } from "@/lib/governorates";
import { formatDinars } from "@/lib/money";
import { ROUTES, storeHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  clearGovernorate,
  getBasket,
  getGovernorate,
  getProducts,
  getRecent,
  getReference,
  getStoreReference,
  recordViews,
  getSide,
  saveSearch,
  search,
  searchByPhoto,
  type SearchOut,
  type Side,
  setGovernorate,
  type Card,
  type CatalogueReference,
  type ListQuery,
} from "../api";
import styles from "../market.module.css";
import {
  activeChips,
  chipsOf,
  NO_FILTERS,
  priceOf,
  SIGNED_IN_SORTS,
  SORTS,
  toggleCompare,
  type FilterState,
  type Sort,
  type UnderstoodChip,
} from "../rules";
import { BasketPanel } from "./BasketPanel";
import { CompareTable, CompareTray } from "./Compare";
import { ActiveFilters, FilterPanel, type StoreType } from "./FilterPanel";
import { labelsOf } from "./labels";
import { FeedCard, GridCard, PriceTag } from "./MarketCard";
import { ProductWindow } from "./ProductWindow";
import { SearchPanel } from "./SearchPanel";
import { OrderBox, StoreTodoBox } from "./SideBoxes";
import { initialsOf } from "./StoreLine";

// The examples under the search, in the reader's language (`market.samples.*`): searches the
// Marché reads (a price, a size, a colour, Derja) and that find something in the demo.
const SAMPLES = ["dress", "jacket", "linen", "perfume"] as const;
const BUY_FACTS = ["cod", "trace", "level"] as const;
const VIEWS = ["disputes", "communities", "market"] as const;
const GOV_KEY = "tl_market_gov";
const CATEGORIES_SHOWN = 4;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic"];

type Governorate = { code: string; name: { fr: string; ar: string; en: string } };
type PhotoState =
  { state: "busy" } | { state: "failed" } | { state: "done"; n: number; best: Card | null };

/**
 * The Marché (docs/design/home-desktop.dc.html, feed = market; build map section 6): neutral sorts,
 * the search that turns words into filters (with its answers while typing), "Arrivés récemment" by
 * date, feed or grid, "Voir plus" (never endless), the filter panel and its removable chips, the
 * reader's governorate for the totals (kept on the account too), "Comparer" (three products, facts
 * side by side), the photo search (a button, a paste or a drop). `?p=<id>` opens a product's window.
 */
export function MarketScreen() {
  const t = useTranslations("market");
  const home = useTranslations("market.views");
  const locale = useLocale();
  const format = useFormatter();
  const router = useRouter();
  const params = useSearchParams();
  const { me } = useMe();
  const signedIn = me !== null;
  // the search last saved from here ("Enregistrer la recherche", "Me prévenir quand ça arrive")
  const [savedAsked, setSavedAsked] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const [ref, setRef] = useState<CatalogueReference | null>(null);
  const [governorates, setGovernorates] = useState<Governorate[]>([]);
  const [storeTypes, setStoreTypes] = useState<StoreType[]>([]);
  const [gov, setGov] = useState("");
  const [sort, setSort] = useState<Sort>("newest");
  const [category, setCategory] = useState("");
  const [filters, setFilters] = useState<FilterState>(NO_FILTERS);
  const [layout, setLayout] = useState<"feed" | "grid">("feed");
  // A hashtag clicked on a product page arrives as ?q=<hashtag>.
  const [q, setQ] = useState(() => params.get("q") ?? "");
  const [asked, setAsked] = useState(() => params.get("q") ?? "");
  const [focused, setFocused] = useState(false);
  const [chips, setChips] = useState<UnderstoodChip[]>([]);
  const [stores, setStores] = useState<SearchOut["stores"]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  // "Chercher avec une photo": the results replace the list until the next search or filter
  const [photo, setPhoto] = useState<PhotoState | null>(null);
  const [dropping, setDropping] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState("");
  const [recent, setRecent] = useState<Card[]>([]);
  const [panelOpen, setPanelOpen] = useState(false);
  const [basketOpen, setBasketOpen] = useState(false);
  const [basketCount, setBasketCount] = useState(0);
  const [basketRound, setBasketRound] = useState(0);
  const [allCats, setAllCats] = useState(false);
  const [compare, setCompare] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const open = params.get("p");

  useEffect(() => {
    const c = new AbortController();
    getReference(c.signal).then(setRef, () => undefined);
    getStoreReference(c.signal).then(
      (r) => {
        setGovernorates(r.governorates as Governorate[]);
        setStoreTypes(r.store_types as StoreType[]);
        // The governorate chosen earlier on this device (the account keeps it too).
        try {
          const saved = window.localStorage.getItem(GOV_KEY);
          if (saved) setGov(saved);
        } catch {
          /* storage blocked: no totals until one is chosen */
        }
      },
      () => undefined,
    );
    return () => c.abort();
  }, []);

  // Signed in with nothing on this device: the governorate kept on the account.
  useEffect(() => {
    if (!signedIn) return;
    let local: string | null = null;
    try {
      local = window.localStorage.getItem(GOV_KEY);
    } catch {
      local = null;
    }
    if (local !== null) return;
    const c = new AbortController();
    getGovernorate(c.signal).then(
      (code) => {
        if (!code) return;
        setGov(code);
        try {
          window.localStorage.setItem(GOV_KEY, code);
        } catch {
          /* private window: the choice lasts this visit */
        }
      },
      () => undefined,
    );
    return () => c.abort();
  }, [signedIn]);

  const labels = useMemo(() => labelsOf(ref, locale), [ref, locale]);
  const query: ListQuery = useMemo(
    () => ({
      sort,
      category: category || undefined,
      condition: filters.condition || undefined,
      type: filters.type || undefined,
      store_type: filters.storeType || undefined,
      size: filters.size || undefined,
      colour: filters.colour || undefined,
      in_stock: filters.inStock || undefined,
      price_min: priceOf(filters.priceMin),
      price_max: priceOf(filters.priceMax),
      option: filters.options.length ? filters.options : undefined,
      fact: filters.facts.length ? filters.facts : undefined,
      delivers: gov && (filters.delivers || filters.fast) ? true : undefined,
      fast: gov && filters.fast ? true : undefined,
      governorate: gov || undefined,
    }),
    [sort, category, filters, gov],
  );
  const key = JSON.stringify([query, asked]);

  useEffect(() => {
    const c = new AbortController();
    const run = asked
      ? search(asked, query, c.signal).then((out) => {
          setChips(chipsOf(out.understood));
          setStores(out.stores);
          return out.products;
        })
      : getProducts(query, c.signal).then((page) => {
          setStores([]);
          return page;
        });
    run.then(
      (page) => {
        setPhoto(null);
        setCards(page.items);
        setCursor(page.next_cursor ?? null);
        setLoadedKey(key);
        recordViews({
          place: asked ? "market_search" : "market_feed",
          product_ids: page.items.map((card) => card.id),
          governorate: query.governorate ?? null,
        });
      },
      () => setLoadedKey(key),
    );
    return () => c.abort();
  }, [query, asked, key]);

  useEffect(() => {
    if (!signedIn) return;
    const c = new AbortController();
    getBasket(gov || null, c.signal).then(
      (b) => setBasketCount(b.count),
      () => undefined,
    );
    return () => c.abort();
  }, [signedIn, gov, basketRound]);

  useEffect(() => {
    const c = new AbortController();
    getRecent(gov || null, c.signal).then(
      (r) => setRecent(r.items),
      () => undefined,
    );
    return () => c.abort();
  }, [gov]);

  const more = async () => {
    if (!cursor) return;
    const page = asked
      ? (await search(asked, { ...query, cursor }).catch(() => null))?.products
      : await getProducts({ ...query, cursor }).catch(() => null);
    if (!page) return;
    setCards((prev) => [...prev, ...page.items]);
    setCursor(page.next_cursor ?? null);
  };

  const pickGov = async (code: string) => {
    setGov(code);
    try {
      if (code) window.localStorage.setItem(GOV_KEY, code);
      else window.localStorage.removeItem(GOV_KEY);
    } catch {
      /* private window: the choice lasts this visit */
    }
    if (!signedIn) return;
    // the empty choice: the account forgets it too
    await (code ? setGovernorate(code) : clearGovernorate()).catch(() => undefined);
  };

  const openProduct = useCallback(
    (id: string, focus?: "thread") => {
      const sp = new URLSearchParams(params.toString());
      sp.set("p", id);
      if (focus) sp.set("focus", focus);
      else sp.delete("focus");
      router.push(`${ROUTES.market}?${sp.toString()}`, { scroll: false });
    },
    [params, router],
  );
  const closeProduct = useCallback(() => {
    router.push(ROUTES.market, { scroll: false });
  }, [router]);

  const ago = useCallback(
    (at: string) => {
      const min = Math.max(0, Math.floor((now - Date.parse(at)) / 60_000));
      if (min < 60) return t("ago.minutes", { n: Math.max(1, min) });
      if (min < 1440) return t("ago.hours", { n: Math.floor(min / 60) });
      if (min < 7 * 1440) return t("ago.days", { n: Math.floor(min / 1440) });
      return format.dateTime(new Date(at), { day: "numeric", month: "short" });
    },
    [now, t, format],
  );

  /** "Chercher avec une photo": a file from the button, a paste or a drop. */
  const findByPhoto = useCallback(async (file: File) => {
    if (!IMAGE_TYPES.includes(file.type)) {
      setPhoto({ state: "failed" });
      return;
    }
    setPhoto({ state: "busy" });
    try {
      const out = await searchByPhoto(file);
      setCards(out.items.map((m) => m.product));
      setCursor(null);
      setStores([]);
      setPhoto({ state: "done", n: out.items.length, best: out.items[0]?.product ?? null });
    } catch {
      setPhoto({ state: "failed" });
    }
  }, []);

  const resetAll = () => {
    setCategory("");
    setFilters(NO_FILTERS);
    setQ("");
    setAsked("");
    setChips([]);
  };

  /** "Enregistrer la recherche" / "Me prévenir quand ça arrive": the words and the filters. */
  const saveThis = async () => {
    const stamp = key;
    await saveSearch({
      q: asked || undefined,
      category: query.category,
      price_min: query.price_min,
      price_max: query.price_max,
      governorate: query.governorate,
      condition: query.condition,
      type: query.type,
      size: query.size,
      colour: query.colour,
      store_type: query.store_type,
      in_stock: query.in_stock,
      option: query.option,
      fact: query.fact,
    }).then(
      () => setSavedAsked(stamp),
      () => undefined,
    );
  };
  const nFilters = activeChips(filters).length;
  const canSave = signedIn && (!!asked || !!category || nFilters > 0);

  // Four categories in sight (drawing), the others behind "Toutes les catégories"; a chosen one stays.
  const allCategories = ref?.categories ?? [];
  const categories = allCats
    ? allCategories
    : allCategories.filter((c, i) => i < CATEGORIES_SHOWN || c.code === category);
  const govName = (code: string) => {
    const g = governorates.find((x) => x.code === code);
    return g ? (g.name[locale as "fr" | "ar" | "en"] ?? g.name.fr) : code;
  };
  const picked = compare.map((id) => cards.find((c) => c.id === id)).filter((c): c is Card => !!c);
  const shownIds = useMemo(() => cards.map((c) => c.id), [cards]);
  const shopTags = chips.filter((c) => c.kind === "hashtag").map((c) => `#${c.value}`);

  return (
    <AppPage
      title={t("homeTitle")}
      titleExtra={
        <span
          role="group"
          aria-label={home("aria")}
          className="inline-flex rounded-md border border-line bg-panel p-[3px]"
        >
          {VIEWS.map((v) => (
            <Link
              key={v}
              href={
                v === "market"
                  ? ROUTES.market
                  : v === "communities"
                    ? `${ROUTES.home}?feed=community`
                    : ROUTES.home
              }
              aria-current={v === "market" ? "page" : undefined}
              className={cn(
                "inline-flex h-9 items-center rounded-sm px-3 text-[14px] font-bold no-underline",
                v === "market"
                  ? "bg-panel2 text-text shadow-[inset_0_0_0_1px_var(--line-hi)]"
                  : "text-muted",
              )}
            >
              {home(v)}
            </Link>
          ))}
        </span>
      }
      aside={
        <>
          {signedIn ? (
            <div className="mb-5 flex flex-col gap-3">
              {me?.verified_store ? <StoreTodoBox /> : null}
              <OrderBox />
            </div>
          ) : null}
          <BuyFacts />
          {signedIn ? <SideLists onOpen={(id) => openProduct(id)} /> : null}
        </>
      }
    >
      <div className="flex flex-col gap-4" data-testid="market" data-guide="market">
        <div
          role="group"
          aria-label={t("sortAria")}
          className="relative flex gap-4 border-b border-line2"
        >
          {SORTS.filter((s) => signedIn || !SIGNED_IN_SORTS.includes(s)).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={sort === s}
              onClick={() => setSort(s)}
              className={cn(
                "-mb-px h-10 border-0 border-b-2 border-transparent bg-transparent px-1 text-[14px] font-bold",
                sort === s ? "text-text" : "text-muted",
              )}
            >
              {t(`sorts.${s}`)}
            </button>
          ))}
          <TabInk className="h-0.5 bg-red" />
        </div>

        <div className={styles.searchWrap}>
          <form
            className={cn(styles.searchBox, dropping && styles.dropping)}
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              setAsked(q.trim());
              setFocused(false);
              if (!q.trim()) {
                setChips([]);
                setStores([]);
              }
            }}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes("Files")) {
                e.preventDefault();
                setDropping(true);
              }
            }}
            onDragLeave={() => setDropping(false)}
            onDrop={(e) => {
              const file = e.dataTransfer.files?.[0];
              setDropping(false);
              if (!file) return;
              e.preventDefault(); // the browser would open the picture in place of the page
              void findByPhoto(file);
            }}
          >
            <Icon name="search" size={16} className="text-muted" />
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setFocused(true);
              }}
              onFocus={() => setFocused(true)}
              onBlur={() => window.setTimeout(() => setFocused(false), 150)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setFocused(false);
                  e.currentTarget.blur();
                }
              }}
              onPaste={(e) => {
                const file = Array.from(e.clipboardData.files ?? []).find((f) =>
                  f.type.startsWith("image/"),
                );
                if (!file) return;
                e.preventDefault();
                void findByPhoto(file);
              }}
              placeholder={t(`samples.${SAMPLES[0]}`)}
              aria-label={t("searchAria")}
              role="combobox"
              aria-expanded={focused}
              aria-controls="market-search-panel"
              aria-autocomplete="list"
              data-testid="market-search"
            />
            <Button type="submit" variant="secondary" disabled={!q.trim() && !asked}>
              {t("search")}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={photo?.state === "busy"}
              onClick={() => photoInput.current?.click()}
              aria-label={t("photo.aria")}
              title={t("photo.dropHint")}
              data-testid="market-photo"
            >
              <Icon name="image" size={15} /> {t("photo.button")}
            </Button>
            <input
              ref={photoInput}
              type="file"
              accept={IMAGE_TYPES.join(",")}
              hidden
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) await findByPhoto(file);
              }}
            />
          </form>
          {focused ? (
            <div onMouseDown={(e) => e.preventDefault()}>
              <SearchPanel
                id="market-search-panel"
                q={q}
                query={query}
                signedIn={signedIn}
                labels={labels}
                onPick={(words) => {
                  setQ(words);
                  setAsked(words);
                  setFocused(false);
                }}
                onOpen={(id) => {
                  setFocused(false);
                  openProduct(id);
                }}
              />
            </div>
          ) : null}
        </div>
        {photo !== null ? (
          <div
            className="flex flex-wrap items-center gap-3 rounded-lg border border-line-hi bg-panel px-3 py-2.5"
            data-testid="photo-results"
          >
            <Icon name="image" size={16} className="text-muted" />
            <div className="min-w-0 flex-1 text-[13px]">
              <p className="m-0 font-bold">
                {photo.state === "busy"
                  ? t("photo.busy")
                  : photo.state === "failed"
                    ? t("photo.failed")
                    : t("photo.found", { n: photo.n })}
              </p>
              {photo.state === "done" && photo.best ? (
                <p className="m-0 mt-0.5 text-[12.5px] text-muted" data-testid="photo-owner">
                  {photo.best.originals
                    ? t("photo.original", { store: photo.best.store.name })
                    : t("photo.same", { store: photo.best.store.name })}{" "}
                  {photo.best.store.slug ? (
                    <Link href={storeHref(photo.best.store.slug)} className="font-bold text-text">
                      {t("photo.where")}
                    </Link>
                  ) : null}
                </p>
              ) : null}
            </div>
            {photo.state !== "busy" ? (
              <button
                type="button"
                className="border-0 bg-transparent p-0 text-[13px] font-bold text-text underline"
                onClick={() => {
                  setPhoto(null);
                  setLoadedKey("");
                  getProducts(query).then(
                    (page) => {
                      setCards(page.items);
                      setCursor(page.next_cursor ?? null);
                      setLoadedKey(key);
                    },
                    () => undefined,
                  );
                }}
              >
                {t("photo.clear")}
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
          {chips.length > 0 ? (
            <>
              <span>{t("understood")}</span>
              {chips.map((c) => (
                <span
                  key={`${c.kind}-${c.value}`}
                  className={styles.chip}
                  data-testid="understood-chip"
                >
                  {c.kind === "hashtag"
                    ? `#${c.value}`
                    : t(`chips.${c.kind}`, {
                        value: c.kind === "category" ? labels.category(c.value) : c.value,
                      })}
                </span>
              ))}
              <button
                type="button"
                className="border-0 bg-transparent text-[12.5px] font-bold text-text underline"
                onClick={() => {
                  setQ("");
                  setAsked("");
                  setChips([]);
                  setStores([]);
                }}
              >
                {t("clear")}
              </button>
            </>
          ) : (
            <>
              <span>{t("try")}</span>
              {SAMPLES.map((k) => {
                const s = t(`samples.${k}`);
                return (
                  <button
                    key={k}
                    type="button"
                    className="rounded-xs border border-line bg-panel px-2 py-0.5 font-mono text-[12px] text-text"
                    onClick={() => {
                      setQ(s);
                      setAsked(s);
                    }}
                  >
                    <bdi>{s}</bdi>
                  </button>
                );
              })}
            </>
          )}
          <span className="flex-1" />
          {canSave && (asked || nFilters > 0) ? (
            <button
              type="button"
              className="inline-flex items-center gap-1 border-0 bg-transparent text-[12.5px] font-bold text-text"
              aria-pressed={savedAsked === key}
              disabled={savedAsked === key}
              data-testid="save-search"
              onClick={() => void saveThis()}
            >
              <Icon name="bookmark" size={13} />
              {savedAsked === key ? t("searchSaved") : t("saveSearch")}
            </button>
          ) : null}
          <button
            type="button"
            aria-expanded={panelOpen}
            onClick={() => setPanelOpen(!panelOpen)}
            className={styles.chip}
            data-testid="filters-button"
          >
            <Icon name="sliders" size={14} />{" "}
            {nFilters ? t("filtersN", { n: nFilters }) : t("filters")}
          </button>
        </div>
        {panelOpen ? (
          <FilterPanel
            value={filters}
            onChange={setFilters}
            category={category}
            reference={ref}
            storeTypes={storeTypes}
            labels={labels}
            hasGovernorate={!!gov}
          />
        ) : null}

        {recent.length > 0 ? (
          <section aria-labelledby="recent-title">
            <div className="mb-2 flex items-baseline gap-2">
              <h2
                id="recent-title"
                className="m-0 font-mono text-[11.5px] tracking-[0.12em] text-muted uppercase"
              >
                {t("recent")}
              </h2>
              <span className="flex-1" />
              <span className="text-[12px] text-muted">{t("recentNote")}</span>
            </div>
            <div className={styles.strip}>
              {recent.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={styles.tile}
                  onClick={() => openProduct(r.id)}
                  aria-label={r.name}
                >
                  <span className={styles.tilePhoto}>
                    <ProductPhoto
                      url={r.photos[0]?.thumb_url ?? r.photos[0]?.url}
                      seed={r.id + 0}
                      category={r.category_code}
                      className={styles.tileImage}
                    />
                    <PriceTag
                      price={r.price}
                      promo={r.promo_price}
                      size="sm"
                      className={styles.tileTag}
                    />
                    <span className={styles.age}>{r.published_at ? ago(r.published_at) : ""}</span>
                  </span>
                  <span className="block px-2 py-1.5 text-[12px]">
                    <strong className="block truncate">{r.store.name}</strong>
                    {/* its own direction: a Latin name is cut at its end, not its start, on /ar */}
                    <span dir="auto" className="block truncate text-muted">
                      {r.name} · {formatDinars(r.promo_price ?? r.price, locale)} {t("dt")}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <h2 className="m-0 font-display text-[18px]">
            {asked ? t("titleSearch") : t(`title.${sort}`)}{" "}
            <span
              className="font-mono text-[12px] font-normal text-muted"
              data-testid="market-count"
            >
              {/* a page is 24 cards: while "Voir plus" has more, the count says so */}
              {cursor ? t("countMore", { n: cards.length }) : t("count", { n: cards.length })}
            </span>
          </h2>
          <span className="flex-1" />
          <div
            role="group"
            aria-label={t("layoutAria")}
            className="inline-flex rounded-md border border-line p-[3px]"
          >
            {(["feed", "grid"] as const).map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={layout === l}
                onClick={() => setLayout(l)}
                className={cn(
                  "h-8 rounded-sm border-0 px-3 text-[13px] font-bold",
                  layout === l ? "bg-panel2 text-text" : "bg-transparent text-muted",
                )}
              >
                {t(`layout.${l}`)}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={styles.chip}
            aria-pressed={category === ""}
            onClick={() => setCategory("")}
          >
            {t("all")}
          </button>
          {categories.map((c) => (
            <button
              key={c.code}
              type="button"
              className={styles.chip}
              aria-pressed={category === c.code}
              onClick={() => {
                setCategory(category === c.code ? "" : c.code);
                // the rows of another category do not apply any more
                setFilters((f) => ({ ...f, type: "", options: [], facts: [] }));
              }}
            >
              {labels.category(c.code)}
            </button>
          ))}
          {allCategories.length > CATEGORIES_SHOWN ? (
            <button
              type="button"
              className={styles.chip}
              aria-expanded={allCats}
              onClick={() => setAllCats(!allCats)}
            >
              {allCats ? t("fewerCategories") : t("allCategories", { n: allCategories.length })}
            </button>
          ) : null}
          <span className="flex-1" />
          {signedIn ? (
            <button
              type="button"
              className={styles.chip}
              onClick={() => setBasketOpen(true)}
              data-testid="basket-button"
            >
              <Icon name="bag" size={14} /> {t("basketButton")}
              {basketCount > 0 ? (
                <span className="grid min-w-5 place-items-center rounded-full bg-red px-1 font-mono text-[11px] text-on-red">
                  {basketCount}
                </span>
              ) : null}
            </button>
          ) : null}
          <label className="inline-flex items-center gap-2 text-[13px] font-bold">
            <Icon name="mapPin" size={14} />
            {t("deliveredTo")}
            <select
              value={gov}
              onChange={(e) => void pickGov(e.target.value)}
              className="h-9 rounded-md border border-line bg-input px-2 text-[13px] text-text"
              data-testid="market-governorate"
            >
              <option value="">{t("pickGov")}</option>
              {groupGovernorates(governorates).map((g) => (
                <optgroup key={g.key} label={t(`regions.${g.key}`)}>
                  {g.rows.map((r) => (
                    <option key={r.code} value={r.code}>
                      {govName(r.code)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        </div>
        <ActiveFilters
          value={filters}
          onChange={setFilters}
          labels={labels}
          storeTypes={storeTypes}
          reference={ref}
          onClearAll={() => setFilters(NO_FILTERS)}
        />

        {stores.length > 0 ? (
          <div
            className="flex flex-wrap items-center gap-2.5 rounded-xl border border-dashed border-line-hi px-3.5 py-2.5"
            data-testid="search-stores"
          >
            <span className="font-mono text-[10.5px] font-semibold tracking-[0.12em] text-muted uppercase">
              {shopTags.length ? t("storesWith", { tags: shopTags.join(" ") }) : t("storesRow")}
            </span>
            {stores.map((s) =>
              s.slug ? (
                <Link
                  key={s.profile_id}
                  href={storeHref(s.slug)}
                  className="inline-flex h-10 items-center gap-2 rounded-full border border-line ps-1.5 pe-3 text-text no-underline"
                >
                  <span className="grid size-7 place-items-center rounded-full bg-panel2 font-display text-[10px] font-bold">
                    {initialsOf(s.name)}
                  </span>
                  <span className="text-[13.5px] font-bold">{s.name}</span>
                </Link>
              ) : null,
            )}
          </div>
        ) : null}

        {loadedKey !== key ? null : cards.length === 0 ? (
          <div
            className="rounded-lg border border-dashed border-line p-6 text-center"
            data-testid="market-empty"
          >
            <p className="m-0 font-bold">{t("empty.title")}</p>
            <p className="m-0 mt-1 text-[13.5px] text-muted">{t("empty.text")}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <Button variant="secondary" onClick={resetAll}>
                {t("empty.all")}
              </Button>
              {canSave ? (
                <Button
                  variant="secondary"
                  aria-pressed={savedAsked === key}
                  disabled={savedAsked === key}
                  onClick={() => void saveThis()}
                  data-testid="empty-alert"
                >
                  <Icon name="bell" size={14} />
                  {savedAsked === key ? t("empty.alertOn") : t("empty.alert")}
                </Button>
              ) : null}
            </div>
          </div>
        ) : layout === "feed" ? (
          <div className="flex flex-col gap-5">
            {cards.map((c) => (
              <FeedCard
                key={c.id}
                card={c}
                labels={labels}
                signedIn={signedIn}
                onOpen={openProduct}
                ago={ago}
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-3 max-[900px]:grid-cols-2">
            {cards.map((c) => (
              <GridCard
                key={c.id}
                card={c}
                labels={labels}
                signedIn={signedIn}
                onOpen={openProduct}
                ago={ago}
                compare={{
                  on: compare.includes(c.id),
                  toggle: () => {
                    const next = toggleCompare(compare, c.id);
                    if (next.full) toast({ title: t("compare.full") });
                    setCompare(next.ids);
                  },
                }}
              />
            ))}
          </div>
        )}
        {cursor ? (
          <div className="flex justify-center">
            <Button variant="secondary" onClick={() => void more()} data-testid="market-more">
              {t("more")}
            </Button>
          </div>
        ) : null}
      </div>
      {layout === "grid" ? (
        <CompareTray
          cards={picked}
          onRemove={(id) => setCompare((ids) => ids.filter((x) => x !== id))}
          onClear={() => setCompare([])}
          onOpen={() => setCompareOpen(true)}
        />
      ) : null}
      <Presence when={compareOpen && picked.length > 1}>
        {() => (
        <CompareTable
          cards={picked}
          labels={labels}
          onClose={() => setCompareOpen(false)}
          onOpen={(id) => {
            setCompareOpen(false);
            openProduct(id);
          }}
        />
        )}
      </Presence>
      <Presence when={open || null}>
        {(id) => (
        <ProductWindow
          id={id}
          governorate={gov || null}
          labels={labels}
          signedIn={signedIn}
          focus={params.get("focus") === "thread" ? "thread" : null}
          onClose={closeProduct}
          onOpen={openProduct}
          onBasket={() => setBasketRound((n) => n + 1)}
          onHashtag={(tag) => {
            closeProduct();
            setQ(tag);
            setAsked(tag);
          }}
          govName={govName}
          list={shownIds}
        />
        )}
      </Presence>
      <Presence when={basketOpen}>
        {() => (
        <BasketPanel
          governorate={gov || null}
          labels={labels}
          onClose={() => setBasketOpen(false)}
          onChange={setBasketCount}
          onOpenProduct={(id) => {
            setBasketOpen(false);
            openProduct(id);
          }}
        />
        )}
      </Presence>
    </AppPage>
  );
}

/** "Acheter ici, c'est": the three facts of the drawing's right column. */
function BuyFacts() {
  const t = useTranslations("market.buy");
  return (
    <section aria-labelledby="buy-title" className="flex flex-col gap-3">
      <h2
        id="buy-title"
        className="m-0 font-mono text-[11px] tracking-[0.12em] text-muted uppercase"
      >
        {t("k")}
      </h2>
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0 text-[13px] leading-[1.45]">
        {BUY_FACTS.map((k) => (
          <li key={k}>
            <strong>{t(`${k}.b`)}</strong> <span className="text-text-soft">{t(`${k}.text`)}</span>
          </li>
        ))}
      </ul>
      {/* every verified store that chose to be listed, both kinds side by side */}
      <Link
        href={ROUTES.stores}
        className="text-[13px] font-bold text-text no-underline hover:underline"
        data-testid="market-directory"
      >
        {t("directory")} ›
      </Link>
    </section>
  );
}

/** The drawing's right column, signed in: my questions to stores, what I opened lately, and the
 * ways to my saved things and saved searches. */
function SideLists({ onOpen }: { onOpen: (id: string) => void }) {
  const t = useTranslations("market");
  const locale = useLocale();
  const [side, setSide] = useState<Side | null>(null);
  useEffect(() => {
    const c = new AbortController();
    getSide(c.signal).then(setSide, () => undefined);
    return () => c.abort();
  }, []);
  const K = "m-0 mb-1.5 font-mono text-[11px] tracking-[0.12em] text-muted uppercase";
  return (
    <div className="mt-6 flex flex-col gap-5" data-testid="market-side">
      {side && side.questions.length ? (
        <section>
          <h2 className={K}>{t("side.questions")}</h2>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[13px]">
            {side.questions.map((q) => (
              <li key={q.product.id + q.asked_at}>
                <button
                  type="button"
                  onClick={() => onOpen(q.product.id)}
                  className="w-full border-0 bg-transparent p-0 text-start text-text"
                >
                  <strong className="block truncate">{q.product.name}</strong>
                  <span className={cn("text-[12px]", q.answered ? "text-green" : "text-muted")}>
                    {q.product.store.name} · {q.answered ? t("side.answered") : t("side.waiting")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {side && side.recent.length ? (
        <section>
          <h2 className={K}>{t("side.recent")}</h2>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {side.recent.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => onOpen(p.id)}
                  className="flex w-full items-center gap-2.5 border-0 bg-transparent p-0 text-start text-text"
                >
                  <span className="relative size-10 shrink-0 overflow-hidden rounded-sm">
                    <ProductPhoto
                      url={p.photos[0]?.url ?? null}
                      seed={p.id}
                      category={p.category_code}
                    />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[13px] font-bold">{p.name}</span>
                  <span className="font-mono text-[12px]">
                    {formatDinars(p.promo_price ?? p.price, locale)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="flex flex-col gap-1 text-[13px]">
        <Link href={ROUTES.saved} className="font-bold text-text no-underline">
          {t("side.saved")} ›
        </Link>
        <Link href={`${ROUTES.saved}?kind=search`} className="font-bold text-text no-underline">
          {t("side.searches")} ›
        </Link>
      </section>
    </div>
  );
}
