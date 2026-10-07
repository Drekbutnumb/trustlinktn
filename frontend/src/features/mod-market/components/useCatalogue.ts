"use client";

import { useLocale } from "next-intl";
import { useEffect, useMemo, useState } from "react";

import { getCatalogue, type Catalogue } from "../api";

// One request for the whole visit: the catalogue's names change with a deploy, not with a decision.
let asked: Promise<Catalogue> | null = null;

function load(): Promise<Catalogue> {
  asked ??= getCatalogue().catch((e: unknown) => {
    asked = null;
    throw e;
  });
  return asked;
}

type Named = { code: string; name: { fr: string; ar: string; en: string } };

/** Names of the catalogue's codes in the reader's language (a code it doesn't know reads as itself). */
export interface CatalogueNames {
  ready: boolean;
  category: (code: string) => string;
  type: (code: string | null | undefined) => string | null;
  condition: (code: string) => string;
  /** Sensitive categories are checked by a moderator before they go online. */
  sensitive: (code: string) => boolean;
  /** What the Marché never sells (the moderator's reminder). */
  forbidden: string[];
}

export function useCatalogue(): CatalogueNames {
  const locale = useLocale() as "fr" | "ar" | "en";
  const [cat, setCat] = useState<Catalogue | null>(null);
  useEffect(() => {
    let live = true;
    load().then(
      (c) => {
        if (live) setCat(c);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  return useMemo(() => {
    const pick = (rows: readonly Named[] | undefined, code: string) => {
      const row = rows?.find((r) => r.code === code);
      return row ? (row.name[locale] ?? row.name.fr) : code;
    };
    return {
      ready: cat !== null,
      category: (code) => pick(cat?.categories as Named[] | undefined, code),
      type: (code) => (code ? pick(cat?.types as Named[] | undefined, code) : null),
      condition: (code) => pick(cat?.conditions as Named[] | undefined, code),
      sensitive: (code) => !!cat?.categories.find((c) => c.code === code)?.sensitive,
      forbidden: (cat?.forbidden ?? []).map((f) => (f as Named).name[locale] ?? f.code),
    };
  }, [cat, locale]);
}
