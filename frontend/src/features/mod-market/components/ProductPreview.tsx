"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { PriceTag } from "@/components/brand";
import { Chip, Mono, Skeleton } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { ApiError } from "@/lib/api";
import { formatDinars } from "@/lib/money";
import { productHref } from "@/lib/routes";

import { getMarketProduct, type MarketProduct } from "../api";
import { CaseLink, ErrorLine, Section, useErrorText } from "./parts";
import { PhotoGallery } from "./PhotoGallery";
import { StoreCard } from "./StoreCard";
import { useCatalogue } from "./useCatalogue";

type Loaded = { id: string; product: MarketProduct | null; error: unknown };

/**
 * The reported product as the Marché shows it to a buyer (`GET /market/products/{id}`): photos,
 * price, the store with its link and its tier, the sheet. A product the Marché no longer shows
 * (removed, paused, a store not open) says so, with the names the report gave.
 */
export function ProductPreview({
  productId,
  name,
  storeName,
}: {
  productId: string;
  name: string;
  storeName: string;
}) {
  const t = useTranslations("modMarket.product");
  const errorText = useErrorText();
  const [state, setState] = useState<Loaded | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    getMarketProduct(productId, c.signal).then(
      (product) => setState({ id: productId, product, error: null }),
      (error: unknown) => {
        if (!c.signal.aborted) setState({ id: productId, product: null, error });
      },
    );
    return () => c.abort();
  }, [productId, round]);
  const loaded = state?.id === productId ? state : null;
  const gone = loaded?.error instanceof ApiError && loaded.error.code === "product_not_found";
  return (
    <Section
      title={t("title")}
      testId="case-product"
      aside={
        loaded?.product ? (
          <CaseLink href={productHref(productId)} icon="tag" testId="case-product-link">
            {t("open")}
          </CaseLink>
        ) : null
      }
    >
      {!loaded ? (
        <div className="grid gap-4 @md:grid-cols-[200px_minmax(0,1fr)]" aria-hidden>
          <Skeleton className="aspect-square rounded-tile" />
          <div className="flex flex-col gap-2.5">
            <Skeleton className="h-9 w-2/3" />
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-20 w-full" />
          </div>
        </div>
      ) : loaded.product ? (
        <Body product={loaded.product} />
      ) : gone ? (
        <p className="m-0 text-[13.5px] text-muted" data-testid="case-product-gone">
          {t("gone", { name, store: storeName })}
        </p>
      ) : (
        <ErrorLine text={errorText(loaded.error)} onRetry={() => setRound((n) => n + 1)} />
      )}
    </Section>
  );
}

function Body({ product }: { product: MarketProduct }) {
  const t = useTranslations("modMarket.product");
  const locale = useLocale();
  const format = useFormatter();
  const names = useCatalogue();
  const history = product.price_history;
  const price = formatDinars(product.promo_price ?? product.price, locale);
  return (
    <div className="grid gap-4 @md:grid-cols-[200px_minmax(0,1fr)]">
      <PhotoGallery photos={product.photos} seed={product.id} category={product.category_code} />
      <div className="flex min-w-0 flex-col gap-3">
        <StoreCard
          name={product.store.name}
          slug={product.store.slug}
          verification={product.store.verification_kind}
          tier={product.store.tier}
          facts={[
            t("ordersConfirmed", { n: product.store.numbers.orders_confirmed }),
            t("buyers", { n: product.store.numbers.buyers }),
            t("ratings", { n: product.store.numbers.ratings_count }),
          ]}
        />
        <div>
          <h4 className="m-0 font-display text-[20px] leading-[1.25] font-bold">{product.name}</h4>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <PriceTag amount={price} unit={t("dt")} label={t("priceAria", { price })} size="sm" />
            {product.promo_price ? (
              <span className="font-mono text-[12.5px] text-muted line-through">
                {formatDinars(product.price, locale)}
              </span>
            ) : null}
            {history.length > 1 ? (
              <span className="rounded-xs border border-line px-2 py-0.5 font-mono text-[11.5px] text-text-soft">
                {history
                  .slice()
                  .reverse()
                  .map((h) => formatDinars(h.price, locale))
                  .join(" → ")}
              </span>
            ) : null}
            {product.sold_out ? <Chip variant="faint">{t("soldOut")}</Chip> : null}
          </div>
          <p className="m-0 mt-2 text-[12.5px] text-muted">
            {names.category(product.category_code)}
            {product.type_code ? ` · ${names.type(product.type_code)}` : ""}
            {" · "}
            {names.condition(product.condition_code)}
            {product.warranty_months ? ` · ${t("warranty", { n: product.warranty_months })}` : ""}
          </p>
        </div>
        {product.facts.length || product.extra_lines.length ? (
          <dl className="m-0 grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-4 gap-y-1 border-t border-line2 pt-2.5 text-[12.5px]">
            {[...product.facts, ...product.extra_lines].map((f, i) => (
              <div key={i} className="contents">
                <dt className="text-muted">{f.label}</dt>
                <dd className="m-0 text-text">{f.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {product.description ? (
          <p className="m-0 line-clamp-4 text-[13px] leading-relaxed text-text-soft">
            {product.description}
          </p>
        ) : null}
        {product.hashtags.length ? (
          <p className="m-0 flex flex-wrap gap-1.5">
            {product.hashtags.map((h) => (
              <Chip key={h} variant="neutral">
                #{h}
              </Chip>
            ))}
          </p>
        ) : null}
        <p className="m-0 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-muted">
          {product.published_at ? (
            <span>
              {t("published")}{" "}
              <Mono>
                {format.dateTime(new Date(product.published_at), { dateStyle: "medium" })}
              </Mono>
            </span>
          ) : null}
          <span>{t("comments", { n: product.comments })}</span>
          <span>{product.orderable ? t("orderable") : t("notOrderable")}</span>
        </p>
      </div>
    </div>
  );
}
