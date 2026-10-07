"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { ProductPhoto } from "@/components/brand";
import { Button, Icon } from "@/components/ui";
import { Link, useRouter } from "@/i18n";
import { ApiError } from "@/lib/api";
import { formatDinars, totalOf } from "@/lib/money";
import { checkoutHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  getProduct,
  openQuestion,
  putBasketLine,
  saveProduct,
  setAlert,
  type Product,
  recordViews,
} from "../api";
import styles from "../market.module.css";
import type { Labels } from "./labels";
import { initials, PriceTag } from "./MarketCard";
import { Thread } from "./Thread";

const PROMISES = ["cod", "kept", "returns"] as const;

/**
 * A product's window (drawing home-desktop, the product window): photos on black with their
 * thumbnails, then the store, the price on its tag and its history, options that know the stock,
 * the delivery to the reader's governorate and the total for the delivery person, the description,
 * hashtags (a click searches), the sheet, the thread, the store's other products. As a window over
 * the Marché (`?p=<id>`, Esc closes, ← → photos) or as a page (`/products/<id>`).
 */
export function ProductWindow({
  id,
  governorate,
  labels,
  signedIn,
  focus,
  onClose,
  onOpen,
  onHashtag,
  govName,
  page = false,
  onBasket,
}: {
  id: string;
  governorate: string | null;
  labels: Labels;
  signedIn: boolean;
  focus: "thread" | null;
  onClose: () => void;
  onOpen: (id: string) => void;
  onHashtag?: (tag: string) => void;
  govName: (code: string) => string;
  page?: boolean;
  /** The basket changed (the Marché refreshes its count). */
  onBasket?: () => void;
}) {
  const t = useTranslations("market.window");
  const locale = useLocale();
  const format = useFormatter();
  const [product, setProduct] = useState<Product | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [photo, setPhoto] = useState(0);
  const [saved, setSaved] = useState(false);
  const [alert, setAlertOn] = useState(false);
  const [copied, setCopied] = useState(false);
  // The options chosen here go to the basket; what is left empty is chosen on the ordering page.
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [inBasket, setInBasket] = useState(false);
  const [basketError, setBasketError] = useState<string | null>(null);
  // a paused or closed store: its products stay visible, nobody can order (ACC-8)
  const orderable = (product as { orderable?: boolean } | null)?.orderable !== false;
  const router = useRouter();
  const errorWords = useTranslations("errors.codes");
  /** A value can be chosen when a cell with it, and with what is already chosen on the other
   * axes, is in stock (a colour in stock in M only leaves M). */
  const available = (axis: string, code: string): boolean => {
    const cells = (product?.variants ?? []) as {
      options: Record<string, string>;
      in_stock: boolean;
    }[];
    if (cells.length === 0) return true;
    return cells.some(
      (c) =>
        c.in_stock &&
        c.options[axis] === code &&
        Object.entries(chosen).every(([a, v]) => a === axis || c.options[a] === v),
    );
  };
  const threadRef = useRef<HTMLDivElement | null>(null);
  const loadedFor = useRef<string | null>(null);

  useEffect(() => {
    const c = new AbortController();
    getProduct(id, governorate, c.signal).then(
      (p) => {
        setProduct(p);
        if (!p.viewer.is_owner && loadedFor.current !== p.id) {
          recordViews({ place: "product_window", opened_id: p.id, governorate });
        }
        setSaved(p.viewer.saved);
        setAlertOn(p.viewer.alert);
        if (loadedFor.current !== p.id) setPhoto(0);
        loadedFor.current = p.id;
        if (focus === "thread")
          window.setTimeout(() => threadRef.current?.scrollIntoView({ block: "start" }), 50);
      },
      (e: unknown) => {
        if (!c.signal.aborted) setFailed(e instanceof ApiError ? e.code : "error");
      },
    );
    return () => c.abort();
  }, [id, governorate, focus]);

  useEffect(() => {
    if (page) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      const n = product?.photos.length ?? 0;
      if (n > 1 && e.key === "ArrowRight") setPhoto((i) => (i + 1) % n);
      if (n > 1 && e.key === "ArrowLeft") setPhoto((i) => (i - 1 + n) % n);
    };
    window.addEventListener("keydown", onKey);
    // The page behind stays still while the window is open.
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = before;
    };
  }, [page, onClose, product]);

  // The price history, oldest first; a drop is said in green (drawing "↓ 99 → 89 DT").
  const history = [...(product?.price_history ?? [])].sort(
    (x, y) => Date.parse(x.at) - Date.parse(y.at),
  );
  const dropped =
    history.length > 1 && Number(history[history.length - 1].price) < Number(history[0].price);

  const body = (
    <div
      className={cn(styles.windowPanel, page && styles.windowPage)}
      role={page ? undefined : "dialog"}
      aria-modal={page ? undefined : true}
      aria-label={product?.name ?? t("loading")}
      data-testid="product-window"
      onClick={(e) => e.stopPropagation()}
    >
      {failed ? (
        <p className="m-0 p-6 text-muted" data-testid="product-missing">
          {failed === "product_not_found" ? t("missing") : t("failed")}
        </p>
      ) : !product ? (
        <p className="m-0 p-6 text-muted">{t("loading")}</p>
      ) : (
        <>
          <div className={styles.stage}>
            <div className="flex flex-col gap-2 overflow-y-auto">
              {(product.photos.length ? product.photos : [null]).map((p, i) => (
                <button
                  key={p?.id ?? "none"}
                  type="button"
                  className={styles.thumb}
                  aria-current={photo === i}
                  aria-label={t("photoN", { n: i + 1 })}
                  onClick={() => setPhoto(i)}
                >
                  <ProductPhoto
                    url={p?.thumb_url ?? p?.url}
                    seed={product.id + i}
                    category={product.category_code}
                  />
                </button>
              ))}
            </div>
            <div className={styles.bigPhoto}>
              <div className={styles.bigPhotoFrame}>
                <ProductPhoto
                  url={product.photos[photo]?.url}
                  seed={product.id + photo}
                  category={product.category_code}
                  fit="contain"
                  dim={product.sold_out}
                />
              </div>
              <span className="font-mono text-[12px] text-on-photo">
                {Math.min(photo + 1, Math.max(1, product.photos.length))} /{" "}
                {Math.max(1, product.photos.length)}
              </span>
            </div>
          </div>
          <div className={styles.info}>
            <div className="flex items-center gap-1 border-b border-line px-3 py-2">
              <button
                type="button"
                className="h-8 rounded-md border-0 bg-transparent px-2 font-mono text-[12px] text-muted"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      `${window.location.origin}/products/${product.id}`,
                    );
                    setCopied(true);
                  } catch {
                    setCopied(false);
                  }
                }}
              >
                {copied ? t("copied") : t("copy")}
              </button>
              <span className="flex-1" />
              {signedIn ? (
                <button
                  type="button"
                  aria-pressed={saved}
                  aria-label={saved ? t("saved") : t("save")}
                  className={cn(
                    "grid size-8 place-items-center rounded-md border-0 bg-transparent",
                    saved ? "text-red" : "text-text",
                  )}
                  onClick={async () => {
                    setSaved(!saved);
                    await saveProduct(product.id, !saved).catch(() => setSaved(saved));
                  }}
                >
                  <Icon name="bookmark" size={16} />
                </button>
              ) : null}
              {!page ? (
                <button
                  type="button"
                  aria-label={t("close")}
                  className="grid size-8 place-items-center rounded-md border-0 bg-transparent text-text"
                  onClick={onClose}
                >
                  <Icon name="close" size={16} />
                </button>
              ) : null}
            </div>
            <div className={styles.infoScroll}>
              <div className="flex items-center gap-2.5">
                <span className="grid size-9 place-items-center rounded-full bg-panel2 text-[12px] font-bold">
                  {initials(product.store.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <strong className="block truncate text-[14px]">{product.store.name}</strong>
                  <span className="block text-[12px] text-muted">
                    {product.store.verification_kind === "native"
                      ? t("verifiedHere")
                      : t("verified")}
                  </span>
                </span>
              </div>
              <h2 className="m-0 mt-3 font-display text-[23px] leading-[1.2]">{product.name}</h2>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <PriceTag price={product.price} promo={product.promo_price} />
                {product.promo_price ? (
                  <span className="font-mono text-[12.5px] text-muted line-through">
                    {formatDinars(product.price, locale)}
                  </span>
                ) : null}
                {history.length > 1 ? (
                  <span
                    className={cn(
                      "rounded-xs border px-2 py-0.5 font-mono text-[11.5px]",
                      dropped ? "border-ok-line text-green" : "border-line text-text-soft",
                    )}
                    data-testid="price-history"
                  >
                    {dropped ? "↓ " : ""}
                    {t("history", {
                      prices: history.map((h) => formatDinars(h.price, locale)).join(" → "),
                    })}
                  </span>
                ) : null}
              </div>
              <p className="mt-2 mb-0 text-[12.5px] text-muted">
                {labels.category(product.category_code)} ·{" "}
                {labels.condition(product.condition_code)}
                {product.warranty_months
                  ? ` · ${t("warranty", { n: product.warranty_months })}`
                  : ""}
              </p>

              {product.axes.map((axis) => (
                <div key={axis.code} className="mt-3" data-testid={`axis-${axis.code}`}>
                  <p className="m-0 mb-1.5 font-mono text-[11px] tracking-[0.1em] text-muted uppercase">
                    {labels.axis(axis.code)}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {axis.values.map((v) => {
                      const on = chosen[axis.code] === v.code;
                      const pick = () => {
                        setInBasket(false);
                        setChosen((c) => ({ ...c, [axis.code]: v.code }));
                      };
                      return axis.code === "colour" ? (
                        <button
                          key={v.code}
                          type="button"
                          disabled={!available(axis.code, v.code)}
                          aria-pressed={on}
                          onClick={pick}
                          className={cn(
                            styles.dot,
                            "cursor-pointer p-0",
                            on && "outline-2 outline-offset-2 outline-text",
                          )}
                          style={{
                            background: v.hex ?? undefined,
                            opacity: available(axis.code, v.code) ? 1 : 0.35,
                          }}
                          title={labels.value(axis.code, v.code)}
                          aria-label={labels.value(axis.code, v.code)}
                        />
                      ) : (
                        <button
                          key={v.code}
                          type="button"
                          disabled={!available(axis.code, v.code)}
                          aria-pressed={on}
                          onClick={pick}
                          className={cn(
                            styles.size,
                            "cursor-pointer bg-transparent text-text",
                            on && "border-text bg-text text-bg",
                          )}
                          data-out={!available(axis.code, v.code)}
                        >
                          {labels.value(axis.code, v.code)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              {product.sold_out && signedIn ? (
                <Button
                  variant="secondary"
                  className="mt-3"
                  aria-pressed={alert}
                  onClick={async () => {
                    setAlertOn(!alert);
                    await setAlert(product.id, !alert).catch(() => setAlertOn(alert));
                  }}
                  data-testid="product-alert"
                >
                  <Icon name="bell" size={14} /> {alert ? t("alertOn") : t("alert")}
                </Button>
              ) : null}

              <div
                className="mt-4 rounded-lg border border-line p-3"
                data-testid="product-delivery"
              >
                {product.delivery ? (
                  product.delivery.delivered ? (
                    <>
                      <p className="m-0 flex items-center gap-2 text-[13px]">
                        <Icon name="truck" size={14} />
                        {t("deliveredTo", { gov: govName(product.delivery.governorate) })}
                        <span className="flex-1" />
                        <span className="font-mono text-[12.5px]">
                          {t("delay", {
                            n: product.delivery.delay_days ?? 0,
                            fee: formatDinars(product.delivery.fee, locale),
                          })}
                        </span>
                      </p>
                      <p className="m-0 mt-2 border-t border-line2 pt-2 text-[13px]">
                        {t("toCourier")}{" "}
                        <strong className="font-mono text-[18px]">
                          {formatDinars(
                            totalOf(product.promo_price ?? product.price, product.delivery.fee),
                            locale,
                          )}{" "}
                          {t("dt")}
                        </strong>
                      </p>
                    </>
                  ) : (
                    <p className="m-0 text-[13px] text-muted">
                      {t("notDelivered", { gov: govName(product.delivery.governorate) })}
                    </p>
                  )
                ) : (
                  <p className="m-0 text-[13px] text-muted">{t("pickGov")}</p>
                )}
                {product.terms ? (
                  <p
                    className="m-0 mt-2 border-t border-line2 pt-2 text-[12.5px] text-muted"
                    data-testid="product-terms"
                  >
                    {[
                      product.terms.preparation.hours == null
                        ? t("terms.madeToOrder")
                        : t("terms.prepared", { h: product.terms.preparation.hours }),
                      product.terms.free_delivery ? t("terms.free") : null,
                      product.terms.exchange
                        ? t("terms.exchange", { n: product.terms.exchange_days })
                        : null,
                      product.terms.shop_pickup ? t("terms.pickup") : null,
                      product.terms.own_delivery ? t("terms.own") : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                ) : null}
              </div>
              <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0 text-[12.5px] text-text-soft">
                {PROMISES.map((k) => (
                  <li key={k} className="flex items-center gap-1.5">
                    <Icon name="check" size={12} className="text-green" /> {t(`promises.${k}`)}
                  </li>
                ))}
              </ul>

              {product.description ? (
                <>
                  <h3 className="m-0 mt-4 font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
                    {t("description")}
                  </h3>
                  <p className="mt-1.5 mb-0 text-[14px] leading-[1.6] whitespace-pre-line">
                    {product.description}
                  </p>
                </>
              ) : null}
              {product.hashtags.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {product.hashtags.map((h) => (
                    <button
                      key={h}
                      type="button"
                      className="h-7 rounded-xs border border-line bg-transparent px-2 font-mono text-[12px] font-bold text-text"
                      onClick={() => onHashtag?.(h)}
                    >
                      #{h}
                    </button>
                  ))}
                  <span className="text-[11.5px] text-muted">{t("hashtagHint")}</span>
                </div>
              ) : null}
              {product.facts.length + product.extra_lines.length > 0 ? (
                <dl className="m-0 mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13px]">
                  {[...product.facts, ...product.extra_lines].map((f, i) => (
                    <div key={i} className="flex justify-between gap-2 border-b border-line2 pb-1">
                      <dt className="text-muted">{f.label}</dt>
                      <dd className="m-0 text-end font-bold">{f.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}

              <div ref={threadRef} className="mt-5">
                <Thread
                  productId={product.id}
                  signedIn={signedIn}
                  isOwner={product.viewer.is_owner}
                  publicQuestions={
                    (product as { public_questions?: boolean }).public_questions !== false
                  }
                />
              </div>

              {product.others.length > 0 ? (
                <section className="mt-5" aria-labelledby="others-title">
                  <h3
                    id="others-title"
                    className="m-0 font-mono text-[11px] tracking-[0.12em] text-muted uppercase"
                  >
                    {t("others", { store: product.store.name })}
                  </h3>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {product.others.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => onOpen(o.id)}
                        className="overflow-hidden rounded-md border border-line bg-panel p-0 text-start text-text"
                      >
                        <span className="block h-20">
                          <ProductPhoto
                            url={o.photos[0]?.thumb_url}
                            seed={o.id + 0}
                            className="size-full"
                          />
                        </span>
                        <span className="block truncate px-2 py-1 text-[12px] font-bold">
                          {o.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              ) : null}
              {product.published_at ? (
                <p className="mt-4 mb-0 text-[11.5px] text-muted">
                  {t("published", {
                    date: format.dateTime(new Date(product.published_at), {
                      day: "numeric",
                      month: "short",
                    }),
                  })}
                </p>
              ) : null}
            </div>
            {basketError ? (
              <p className="m-0 border-t border-line px-4 pt-2 text-[12.5px] text-red" role="alert">
                {basketError && errorWords.has(basketError as never)
                  ? errorWords(basketError as never)
                  : t("basketFailed")}
              </p>
            ) : null}
            <div className="flex items-center gap-2 border-t border-line px-4 py-3">
              <span className="text-[12px] text-muted">
                {t("toCourierShort")}
                <strong className="block font-mono text-[17px] text-text">
                  {formatDinars(
                    totalOf(
                      product.promo_price ?? product.price,
                      product.delivery?.delivered ? product.delivery.fee : null,
                    ),
                    locale,
                  )}{" "}
                  {t("dt")}
                </strong>
              </span>
              <span className="flex-1" />
              <Button
                variant="secondary"
                aria-label={t("ask")}
                onClick={() =>
                  threadRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
                }
              >
                <Icon name="message" size={14} />
              </Button>
              {signedIn && !product.viewer.is_owner ? (
                <Button
                  variant="secondary"
                  data-testid="ask-store"
                  onClick={async () => {
                    setBasketError(null);
                    try {
                      const c = await openQuestion(product.id);
                      router.push(`${ROUTES.messages}?c=${(c as { id: string }).id}`);
                    } catch (e) {
                      setBasketError(e instanceof ApiError ? e.code : "error");
                    }
                  }}
                >
                  <Icon name="chat" size={14} /> {t("askStore")}
                </Button>
              ) : null}
              {product.viewer.is_owner || product.sold_out ? null : !orderable ? (
                <span
                  className="text-[12.5px] font-bold text-warn-text"
                  data-testid="not-orderable"
                >
                  {t("notOrderable")}
                </span>
              ) : signedIn ? (
                <>
                  <Button
                    variant="secondary"
                    aria-pressed={inBasket}
                    data-testid="add-to-basket"
                    onClick={async () => {
                      setBasketError(null);
                      try {
                        await putBasketLine(product.id, chosen, 1);
                        setInBasket(true);
                        onBasket?.();
                      } catch (e) {
                        setBasketError(e instanceof ApiError ? e.code : "error");
                      }
                    }}
                  >
                    <Icon name="bag" size={14} /> {inBasket ? t("inBasket") : t("addToBasket")}
                  </Button>
                  <Button
                    data-testid="order-now"
                    onClick={async () => {
                      setBasketError(null);
                      // The tab opens with the click itself (a tab opened after a wait is blocked),
                      // then goes to the ordering page once the basket has the product.
                      const tab = window.open("", "_blank");
                      try {
                        await putBasketLine(product.id, chosen, 1);
                        setInBasket(true);
                        onBasket?.();
                        const href = checkoutHref(product.store.profile_id);
                        if (tab) {
                          tab.opener = null;
                          tab.location.href = href;
                        } else window.location.href = href;
                      } catch (e) {
                        tab?.close();
                        setBasketError(e instanceof ApiError ? e.code : "error");
                      }
                    }}
                  >
                    {t("order")}
                  </Button>
                </>
              ) : (
                <Link
                  href={ROUTES.signIn}
                  className="inline-flex h-10 items-center rounded-md bg-red px-4 font-bold text-on-red no-underline"
                >
                  {t("signInToOrder")}
                </Link>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );

  if (page) return body;
  return (
    <div className={styles.window} onClick={onClose}>
      {body}
    </div>
  );
}
