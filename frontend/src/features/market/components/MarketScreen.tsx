"use client";

import { useSearchParams } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ProductPhoto } from "@/components/brand";
import { Button, Icon } from "@/components/ui";
import { AppPage } from "@/features/shell";
import { Link, useRouter } from "@/i18n";
import { useMe } from "@/lib/api/hooks";
import { groupGovernorates } from "@/lib/governorates";
import { formatDinars } from "@/lib/money";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  getBasket,
  getProducts,
  getRecent,
  getReference,
  getStoreReference,
  recordViews,
  getSide,
  saveSearch,
  search,
  searchByPhoto,
  type Side,
  setGovernorate,
  type Card,
  type CatalogueReference,
  type ListQuery,
} from "../api";
import styles from "../market.module.css";
import { chipsOf, SIGNED_IN_SORTS, SORTS, type Sort, type UnderstoodChip } from "../rules";
import { BasketPanel } from "./BasketPanel";
import { labelsOf } from "./labels";
import { FeedCard, GridCard, PriceTag } from "./MarketCard";
import { ProductWindow } from "./ProductWindow";

const SAMPLES = ["robe lin moins de 100 taille M", "sabbat 42", "sac en paille", "kattan blanc"];
const BUY_FACTS = ["cod", "trace", "level"] as const;
const VIEWS = ["disputes", "communities", "market"] as const;
const CONDITIONS = ["new", "used", "refurbished"] as const;
const GOV_KEY = "tl_market_gov";
const CATEGORIES_SHOWN = 4;

type Governorate = { code: string; name: { fr: string; ar: string; en: string } };

/**
 * The Marché (docs/design/home-desktop.dc.html, feed = market; build map section 6): neutral sorts,
 * the search that turns words into filters, "Arrivés récemment" by date, feed or grid, "Voir plus"
 * (never endless), the reader's governorate for the totals. `?p=<id>` opens a product's window.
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
  // the search last saved from here ("Enregistrer la recherche"), so its button shows it is done
  const [savedAsked, setSavedAsked] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const [ref, setRef] = useState<CatalogueReference | null>(null);
  const [governorates, setGovernorates] = useState<Governorate[]>([]);
  const [gov, setGov] = useState("");
  const [sort, setSort] = useState<Sort>("newest");
  const [category, setCategory] = useState("");
  const [condition, setCondition] = useState("");
  const [inStock, setInStock] = useState(false);
  const [priceMax, setPriceMax] = useState("");
  const [layout, setLayout] = useState<"feed" | "grid">("feed");
  // A hashtag clicked on a product page arrives as ?q=<hashtag>.
  const [q, setQ] = useState(() => params.get("q") ?? "");
  const [asked, setAsked] = useState(() => params.get("q") ?? "");
  const [chips, setChips] = useState<UnderstoodChip[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  // "Chercher avec une photo": the results replace the list until the next search or filter
  const [photo, setPhoto] = useState<"busy" | number | "failed" | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState("");
  const [recent, setRecent] = useState<Card[]>([]);
  const [filters, setFilters] = useState(false);
  const [basketOpen, setBasketOpen] = useState(false);
  const [basketCount, setBasketCount] = useState(0);
  const [basketRound, setBasketRound] = useState(0);
  const [allCats, setAllCats] = useState(false);
  const open = params.get("p");

  useEffect(() => {
    const c = new AbortController();
    getReference(c.signal).then(setRef, () => undefined);
    getStoreReference(c.signal).then(
      (r) => {
        setGovernorates(r.governorates as Governorate[]);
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

  const labels = useMemo(() => labelsOf(ref, locale), [ref, locale]);
  const query: ListQuery = useMemo(
    () => ({
      sort,
      category: category || undefined,
      condition: condition || undefined,
      in_stock: inStock || undefined,
      price_max: priceMax ? Number(priceMax) : undefined,
      governorate: gov || undefined,
    }),
    [sort, category, condition, inStock, priceMax, gov],
  );
  const key = JSON.stringify([query, asked]);

  useEffect(() => {
    const c = new AbortController();
    const run = asked
      ? search(asked, query, c.signal).then((out) => {
          setChips(chipsOf(out.understood));
          return out.products;
        })
      : getProducts(query, c.signal);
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
      window.localStorage.setItem(GOV_KEY, code);
    } catch {
      /* private window: the choice lasts this visit */
    }
    if (signedIn && code) await setGovernorate(code).catch(() => undefined);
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

  // Four categories in sight (drawing), the others behind "Toutes les catégories"; a chosen one stays.
  const allCategories = ref?.categories ?? [];
  const categories = allCats
    ? allCategories
    : allCategories.filter((c, i) => i < CATEGORIES_SHOWN || c.code === category);
  const govName = (code: string) => {
    const g = governorates.find((x) => x.code === code);
    return g ? (g.name[locale as "fr" | "ar" | "en"] ?? g.name.fr) : code;
  };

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
          <BuyFacts />
          {signedIn ? <SideLists onOpen={(id) => openProduct(id)} /> : null}
        </>
      }
    >
      <div className="flex flex-col gap-4" data-testid="market">
        <div role="group" aria-label={t("sortAria")} className="flex gap-4 border-b border-line2">
          {SORTS.filter((s) => signedIn || !SIGNED_IN_SORTS.includes(s)).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={sort === s}
              onClick={() => setSort(s)}
              className={cn(
                "-mb-px h-10 border-0 border-b-2 bg-transparent px-1 text-[14px] font-bold",
                sort === s ? "border-red text-text" : "border-transparent text-muted",
              )}
            >
              {t(`sorts.${s}`)}
            </button>
          ))}
        </div>

        <form
          className={styles.searchBox}
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            setAsked(q.trim());
            if (!q.trim()) setChips([]);
          }}
        >
          <Icon name="search" size={16} className="text-muted" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={SAMPLES[0]}
            aria-label={t("searchAria")}
            data-testid="market-search"
          />
          <Button type="submit" variant="secondary" disabled={!q.trim() && !asked}>
            {t("search")}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={photo === "busy"}
            onClick={() => photoInput.current?.click()}
            aria-label={t("photo.aria")}
            data-testid="market-photo"
          >
            <Icon name="image" size={15} /> {t("photo.button")}
          </Button>
          <input
            ref={photoInput}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic"
            hidden
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              setPhoto("busy");
              try {
                const out = await searchByPhoto(file);
                setCards(out.items.map((m) => m.product));
                setCursor(null);
                setPhoto(out.items.length);
              } catch {
                setPhoto("failed");
              }
            }}
          />
        </form>
        {photo !== null ? (
          <p
            className="m-0 flex flex-wrap items-center gap-2 text-[13px]"
            data-testid="photo-results"
          >
            <Icon name="image" size={14} className="text-muted" />
            {photo === "busy"
              ? t("photo.busy")
              : photo === "failed"
                ? t("photo.failed")
                : t("photo.found", { n: photo })}
            {photo !== "busy" ? (
              <button
                type="button"
                className="border-0 bg-transparent p-0 font-bold text-text underline"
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
          </p>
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
                }}
              >
                {t("clear")}
              </button>
              {signedIn && asked ? (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 border-0 bg-transparent text-[12.5px] font-bold text-text"
                  aria-pressed={savedAsked === asked}
                  disabled={savedAsked === asked}
                  data-testid="save-search"
                  onClick={() =>
                    void saveSearch({
                      q: asked,
                      category: query.category,
                      price_max: query.price_max,
                      governorate: query.governorate,
                    }).then(
                      () => setSavedAsked(asked),
                      () => undefined,
                    )
                  }
                >
                  <Icon name="bookmark" size={13} />
                  {savedAsked === asked ? t("searchSaved") : t("saveSearch")}
                </button>
              ) : null}
            </>
          ) : (
            <>
              <span>{t("try")}</span>
              {SAMPLES.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="rounded-xs border border-line bg-panel px-2 py-0.5 font-mono text-[12px] text-text"
                  onClick={() => {
                    setQ(s);
                    setAsked(s);
                  }}
                >
                  {s}
                </button>
              ))}
            </>
          )}
          <span className="flex-1" />
          <button
            type="button"
            aria-expanded={filters}
            onClick={() => setFilters(!filters)}
            className={styles.chip}
          >
            <Icon name="sliders" size={14} /> {t("filters")}
          </button>
        </div>
        {filters ? (
          <div
            className="flex flex-wrap items-end gap-3 rounded-lg border border-line bg-panel p-3"
            data-testid="market-filters"
          >
            <div role="group" aria-label={t("condition")} className="flex gap-1.5">
              {CONDITIONS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={styles.chip}
                  aria-pressed={condition === c}
                  onClick={() => setCondition(condition === c ? "" : c)}
                >
                  {labels.condition(c)}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-[13px]">
              {t("priceMax")}
              <input
                type="number"
                min={0}
                value={priceMax}
                onChange={(e) => setPriceMax(e.target.value)}
                className="h-9 w-24 rounded-md border border-line bg-input px-2 font-mono text-text"
              />
              {t("dt")}
            </label>
            <button
              type="button"
              className={styles.chip}
              aria-pressed={inStock}
              onClick={() => setInStock(!inStock)}
            >
              {t("inStock")}
            </button>
          </div>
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
                    <span className="block truncate text-muted">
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
            <span className="font-mono text-[12px] font-normal text-muted">
              {t("count", { n: cards.length })}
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
              onClick={() => setCategory(category === c.code ? "" : c.code)}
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

        {loadedKey !== key ? null : cards.length === 0 ? (
          <div
            className="rounded-lg border border-dashed border-line p-6 text-center"
            data-testid="market-empty"
          >
            <p className="m-0 font-bold">{t("empty.title")}</p>
            <p className="m-0 mt-1 text-[13.5px] text-muted">{t("empty.text")}</p>
            <Button
              variant="secondary"
              className="mt-3"
              onClick={() => {
                setCategory("");
                setCondition("");
                setInStock(false);
                setPriceMax("");
                setQ("");
                setAsked("");
                setChips([]);
              }}
            >
              {t("empty.all")}
            </Button>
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
              />
            ))}
          </div>
        )}
        {cursor ? (
          <div className="flex justify-center">
            <Button variant="secondary" onClick={() => void more()}>
              {t("more")}
            </Button>
          </div>
        ) : null}
      </div>
      {open ? (
        <ProductWindow
          id={open}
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
        />
      ) : null}
      {basketOpen ? (
        <BasketPanel
          governorate={gov || null}
          labels={labels}
          onClose={() => setBasketOpen(false)}
          onChange={setBasketCount}
        />
      ) : null}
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
