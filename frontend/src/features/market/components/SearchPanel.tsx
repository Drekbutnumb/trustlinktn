"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { ProductPhoto } from "@/components/brand";
import { Icon, Kbd } from "@/components/ui";
import { Link } from "@/i18n";
import { formatDinars } from "@/lib/money";
import { storeHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { getSavedSearches, search, type ListQuery, type SavedSearch, type SearchOut } from "../api";
import styles from "../market.module.css";
import { chipsOf } from "../rules";
import type { Labels } from "./labels";
import { initialsOf, LevelDot } from "./StoreLine";

/** Words shorter than this wait (one letter finds everything). */
const MIN_CHARS = 2;
const DEBOUNCE_MS = 450;
const PRODUCTS_SHOWN = 4;

/**
 * The answers of the search box while typing (drawing home-desktop, the Marché search): COMPRIS
 * (what the words become: a price, a size…), PRODUITS and BOUTIQUES; empty and focused, VOS
 * RECHERCHES (the saved ones). The answers while typing are never logged for the stores' demand
 * (`typeahead`). Enter shows everything, Escape closes.
 */
export function SearchPanel({
  id,
  q,
  query,
  signedIn,
  labels,
  onPick,
  onOpen,
}: {
  id: string;
  q: string;
  query: ListQuery;
  signedIn: boolean;
  labels: Labels;
  /** A saved search: its words go into the box and run. */
  onPick: (words: string) => void;
  onOpen: (productId: string) => void;
}) {
  const t = useTranslations("market.panel");
  const tm = useTranslations("market");
  const locale = useLocale();
  const words = q.trim();
  const [out, setOut] = useState<{ for: string; data: SearchOut } | null>(null);
  const [saved, setSaved] = useState<SavedSearch[] | null>(null);

  useEffect(() => {
    if (words.length < MIN_CHARS) return;
    const c = new AbortController();
    const timer = window.setTimeout(() => {
      search(words, { ...query, limit: PRODUCTS_SHOWN, cursor: null }, c.signal, true).then(
        (data) => setOut({ for: words, data }),
        () => undefined,
      );
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      c.abort();
    };
  }, [words, query]);

  useEffect(() => {
    if (!signedIn) return;
    const c = new AbortController();
    getSavedSearches(c.signal).then(
      (r) => setSaved(r.items),
      () => setSaved([]),
    );
    return () => c.abort();
  }, [signedIn]);

  const idle = words.length < MIN_CHARS;
  const data = !idle && out?.for === words ? out.data : null;
  const chips = data ? chipsOf(data.understood) : [];
  const products = data?.products.items ?? [];
  const stores = data?.stores ?? [];
  const K = "m-0 px-3.5 pt-2.5 pb-1 font-mono text-[11px] tracking-[0.12em] text-muted uppercase";

  return (
    <div
      id={id}
      role="listbox"
      aria-label={tm("searchAria")}
      className={cn(styles.drop, "tl-popover tl-origin-top")}
      data-testid="search-panel"
    >
      {chips.length ? (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-line2 px-3.5 py-2 text-[12px] text-muted">
          <span className="font-mono text-[11px] tracking-[0.12em] text-red-text uppercase">
            {t("understood")}
          </span>
          {chips.map((c) => (
            <span key={`${c.kind}-${c.value}`} className={`${styles.chip} h-[22px]`}>
              {c.kind === "hashtag"
                ? `#${c.value}`
                : tm(`chips.${c.kind}`, {
                    value: c.kind === "category" ? labels.category(c.value) : c.value,
                  })}
            </span>
          ))}
        </div>
      ) : null}
      {idle && signedIn && saved && saved.length ? (
        <>
          <p className={K}>{t("searches")}</p>
          {saved.slice(0, 5).map((s) => (
            <button
              key={s.id}
              type="button"
              role="option"
              aria-selected={false}
              className={styles.dropRow}
              onClick={() => onPick(s.query.q ?? s.name ?? "")}
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-md border border-line2 bg-input text-red-text">
                <Icon name="bell" size={15} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-mono text-[13px] font-semibold">
                  {s.name ?? s.query.q}
                </span>
                <span className="block text-[12px] text-muted">
                  {s.alert_new ? t("savedAlert") : t("saved")}
                </span>
              </span>
            </button>
          ))}
        </>
      ) : null}
      {products.length ? (
        <>
          <p className={K}>{t("products", { n: products.length })}</p>
          {products.map((p) => (
            <button
              key={p.id}
              type="button"
              role="option"
              aria-selected={false}
              className={styles.dropRow}
              onClick={() => onOpen(p.id)}
            >
              <span className={styles.dropThumb}>
                <ProductPhoto
                  url={p.photos[0]?.thumb_url ?? p.photos[0]?.url}
                  seed={p.id + 0}
                  category={p.category_code}
                />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-bold">{p.name}</span>
                <span className="flex items-center gap-1.5 text-[12px] text-muted">
                  <LevelDot tier={p.store.tier} />
                  <span className="truncate">{p.store.name}</span>
                </span>
              </span>
              <span className="font-mono text-[13px] font-bold">
                {formatDinars(p.promo_price ?? p.price, locale)} {tm("dt")}
              </span>
            </button>
          ))}
        </>
      ) : null}
      {stores.length ? (
        <>
          <p className={`${K} border-t border-line2`}>{t("stores")}</p>
          {stores.map((s) =>
            s.slug ? (
              <Link key={s.profile_id} href={storeHref(s.slug)} className={styles.dropRow}>
                <span className="grid size-8 shrink-0 place-items-center rounded-md bg-panel2 font-display text-[11px] font-bold">
                  {initialsOf(s.name)}
                </span>
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-bold">{s.name}</span>
              </Link>
            ) : null,
          )}
        </>
      ) : null}
      {data && !products.length && !stores.length ? (
        <p className="m-0 px-3.5 py-3 text-[13px] text-muted">{t("empty")}</p>
      ) : null}
      <div className="flex flex-wrap gap-3.5 border-t border-line2 px-3.5 py-2 text-[11.5px] text-muted">
        <span>{t("hint")}</span>
        <span>
          <Kbd>{t("enter")}</Kbd> {t("enterText")}
        </span>
        <span>
          <Kbd>{t("esc")}</Kbd> {t("escText")}
        </span>
      </div>
    </div>
  );
}
