/**
 * The lists the basket and the ordering steps read: the 24 governorates and the names of the product
 * options (colour and size values), fetched once per session and shared.
 */
import { createResource, useResource } from "@/lib/api";

import { getCatalogueReference, getStoreReference } from "./checkout/api";

export type Names = { fr: string; ar: string; en: string };
export interface Gov {
  code: string;
  name: Names;
}
export interface Refs {
  govs: Gov[];
  /** "<axis>:<value>" -> its name. */
  values: Map<string, Names>;
  /** "<axis>" -> its name ("Couleur", "Pointure"). */
  axes: Map<string, Names>;
}

const refsResource = createResource<Refs>(async () => {
  const [stores, cat] = await Promise.all([getStoreReference(), getCatalogueReference()]);
  const values = new Map<string, Names>();
  const axes = new Map<string, Names>();
  for (const a of cat.option_axes) {
    axes.set(a.code, a.name as Names);
    for (const v of a.values) values.set(`${a.code}:${v.code}`, v.name as Names);
  }
  return { govs: stores.governorates as Gov[], values, axes };
});

/** The lists, once loaded (null before). */
export function useRefs(): Refs | null {
  return useResource(refsResource).data;
}

/** A name in the reader's language, else French, else the code. */
export function nameIn(n: Names | undefined, locale: string, code: string): string {
  return n ? (n[locale as keyof Names] ?? n.fr) : code;
}
