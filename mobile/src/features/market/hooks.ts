/**
 * What the Marché and the product screen share: the catalogue's names (`GET /reference/catalogue`)
 * and the governorates (`GET /reference/stores`), loaded once per session; the reader's governorate
 * ("Livré à", kept on the phone and on the account); the basket's count.
 */
import { useCallback, useEffect, useMemo, useState } from "react";

import { createResource, useResource } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { getItem, removeItem, setItem } from "@/lib/storage";

import {
  getBasket,
  getMyGovernorate,
  getReference,
  getStoreReference,
  setGovernorate,
} from "./api";
import { GOV_KEY } from "./data";
import { labelsOf, type Labels } from "./web/components/labels";

export type Governorate = { code: string; name: { fr: string; ar: string; en: string } };

const catalogueResource = createResource(() => getReference());
const storesResource = createResource(() => getStoreReference());

export interface MarketReference {
  labels: Labels;
  governorates: Governorate[];
  govName: (code: string) => string;
  /** The catalogue's categories, in the reference's order. */
  categories: { code: string }[];
  /** Fetch again (pull to refresh after a failed load). */
  reload: () => void;
}

export function useMarketReference(): MarketReference {
  const locale = useLocale();
  const catalogue = useResource(catalogueResource);
  const stores = useResource(storesResource);
  const labels = useMemo(() => labelsOf(catalogue.data ?? null, locale), [catalogue.data, locale]);
  const governorates = useMemo(
    () => (stores.data?.governorates ?? []) as Governorate[],
    [stores.data],
  );
  const govName = useCallback(
    (code: string) => {
      const g = governorates.find((x) => x.code === code);
      return g ? (g.name[locale as "fr" | "ar" | "en"] ?? g.name.fr) : code;
    },
    [governorates, locale],
  );
  const reloadCatalogue = catalogue.reload;
  const reloadStores = stores.reload;
  const failed = catalogue.status === "error" || stores.status === "error";
  const reload = useCallback(() => {
    if (!failed) return;
    reloadCatalogue().catch(() => undefined);
    reloadStores().catch(() => undefined);
  }, [failed, reloadCatalogue, reloadStores]);
  return { labels, governorates, govName, categories: catalogue.data?.categories ?? [], reload };
}

/**
 * "Livré à": the governorate chosen on this phone (the website keeps it in the browser), else the
 * one the account chose on another device; a new choice goes to both.
 */
export function useGovernorate(signedIn: boolean) {
  const [gov, setGov] = useState<string>(() => getItem(GOV_KEY) ?? "");

  useEffect(() => {
    if (gov || !signedIn) return;
    const c = new AbortController();
    getMyGovernorate(c.signal).then(
      (code) => {
        if (!code) return;
        setItem(GOV_KEY, code);
        setGov(code);
      },
      () => undefined,
    );
    return () => c.abort();
  }, [gov, signedIn]);

  /** Read again what another screen chose (the product screen has its own "Livré à"). */
  const sync = useCallback(() => {
    const stored = getItem(GOV_KEY) ?? "";
    setGov((prev) => (prev === stored ? prev : stored));
  }, []);

  const pick = useCallback(
    async (code: string) => {
      setGov(code);
      if (code) setItem(GOV_KEY, code);
      else removeItem(GOV_KEY);
      if (signedIn && code) await setGovernorate(code).catch(() => undefined);
    },
    [signedIn],
  );

  return { gov, pick, sync };
}

/** The basket's count (the badge on the basket button); `refresh()` after a change elsewhere. */
export function useBasketCount(signedIn: boolean, gov: string) {
  const [count, setCount] = useState(0);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!signedIn) return;
    const c = new AbortController();
    getBasket(gov || null, c.signal).then(
      (b) => setCount(b.count),
      () => undefined,
    );
    return () => c.abort();
  }, [signedIn, gov, round]);
  const refresh = useCallback(() => setRound((n) => n + 1), []);
  return { count: signedIn ? count : 0, setCount, refresh };
}
