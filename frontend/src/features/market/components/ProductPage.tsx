"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";

import { AppPage } from "@/features/shell";
import { useRouter } from "@/i18n";
import { useMe } from "@/lib/api/hooks";
import { productHref, ROUTES } from "@/lib/routes";

import { getReference, getStoreReference, type CatalogueReference } from "../api";
import { labelsOf } from "./labels";
import { ProductWindow } from "./ProductWindow";

type Governorate = { code: string; name: { fr: string; ar: string; en: string } };

/** One product as a page of its own (a shared link, `/products/<id>`): the same window, in place. */
export function ProductPage({ id }: { id: string }) {
  const t = useTranslations("market.window");
  const locale = useLocale();
  const router = useRouter();
  const { me } = useMe();
  const [ref, setRef] = useState<CatalogueReference | null>(null);
  const [governorates, setGovernorates] = useState<Governorate[]>([]);
  const [gov, setGov] = useState<string | null>(null);

  useEffect(() => {
    const c = new AbortController();
    getReference(c.signal).then(setRef, () => undefined);
    getStoreReference(c.signal).then(
      (r) => {
        setGovernorates(r.governorates as Governorate[]);
        try {
          setGov(window.localStorage.getItem("tl_market_gov"));
        } catch {
          setGov(null);
        }
      },
      () => undefined,
    );
    return () => c.abort();
  }, []);

  const labels = useMemo(() => labelsOf(ref, locale), [ref, locale]);
  const govName = (code: string) => {
    const g = governorates.find((x) => x.code === code);
    return g ? (g.name[locale as "fr" | "ar" | "en"] ?? g.name.fr) : code;
  };

  return (
    <AppPage title={t("pageTitle")}>
      <ProductWindow
        id={id}
        governorate={gov}
        labels={labels}
        signedIn={me !== null}
        focus={null}
        onClose={() => router.push(ROUTES.market)}
        onOpen={(other) => router.push(productHref(other))}
        onHashtag={(tag) => router.push(`${ROUTES.market}?q=${encodeURIComponent(tag)}`)}
        govName={govName}
        page
      />
    </AppPage>
  );
}
