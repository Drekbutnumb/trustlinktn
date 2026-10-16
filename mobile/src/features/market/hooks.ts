/**
 * What the Marché and the product screen share: the catalogue (`GET /reference/catalogue`) and the
 * governorates and store types (`GET /reference/stores`), loaded once per session; the reader's
 * governorate ("Livré à", kept on the phone and on the account); the basket's count.
 */
import { useCallback, useEffect, useMemo, useState } from "react";

import { createResource, useResource } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { getItem, removeItem, setItem } from "@/lib/storage";

import {
  clearGovernorate,
  getBasket,
  getGovernorate,
  getReference,
  getStoreReference,
  setGovernorate,
  type CatalogueReference,
} from "./api";
import { GOV_KEY } from "./data";
import { labelsOf, type Labels } from "./web/components/labels";

type Names = { fr: string; ar: string; en: string };
export type Governorate = { code: string; name: Names };
export type StoreType = { code: string; name: Names };

const catalogueResource = createResource(() => getReference());
const storesResource = createResource(() => getStoreReference());

export interface MarketReference {
  labels: Labels;
  /** The catalogue itself (types, option axes, sheet fields, conditions) for the filters. */
  reference: CatalogueReference | null;
  governorates: Governorate[];
  storeTypes: StoreType[];
  govName: (code: string) => string;
  /** A name of a lookup row in the reader's language (the code when it has none). */
  nameOf: (n: Names | null | undefined, code: string) => string;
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
  const storeTypes = useMemo(() => (stores.data?.store_types ?? []) as StoreType[], [stores.data]);
  const nameOf = useCallback(
    (n: Names | null | undefined, code: string) => (n ? (n[locale as keyof Names] ?? n.fr) : code),
    [locale],
  );
  const govName = useCallback(
    (code: string) => nameOf(governorates.find((x) => x.code === code)?.name, code),
    [governorates, nameOf],
  );
  const reloadCatalogue = catalogue.reload;
  const reloadStores = stores.reload;
  const failed = catalogue.status === "error" || stores.status === "error";
  const reload = useCallback(() => {
    if (!failed) return;
    reloadCatalogue().catch(() => undefined);
    reloadStores().catch(() => undefined);
  }, [failed, reloadCatalogue, reloadStores]);
  return {
    labels,
    reference: catalogue.data ?? null,
    governorates,
    storeTypes,
    govName,
    nameOf,
    categories: catalogue.data?.categories ?? [],
    reload,
  };
}

/**
 * "Livré à": the governorate chosen on this phone (the website keeps it in the browser), else the
 * one the account chose on another device (read once, only when the phone has none); a new choice
 * goes to both, and the empty choice makes both forget it.
 */
export function useGovernorate(signedIn: boolean) {
  const [gov, setGov] = useState<string>(() => getItem(GOV_KEY) ?? "");

  useEffect(() => {
    if (!signedIn || getItem(GOV_KEY) !== null) return;
    const c = new AbortController();
    getGovernorate(c.signal).then(
      (code) => {
        if (!code || getItem(GOV_KEY) !== null) return;
        setItem(GOV_KEY, code);
        setGov(code);
      },
      () => undefined,
    );
    return () => c.abort();
  }, [signedIn]);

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
      if (!signedIn) return;
      await (code ? setGovernorate(code) : clearGovernorate()).catch(() => undefined);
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
