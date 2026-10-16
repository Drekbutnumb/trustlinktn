"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

import { ProductPhoto } from "@/components/brand";
import { usePresence } from "@/components/motion";
import { Button, Icon, useDismiss, WindowBackdrop } from "@/components/ui";
import { Link, useRouter } from "@/i18n";
import { ApiError } from "@/lib/api";
import { segmentsText, toSegments } from "@/lib/masked-text";
import { formatDinars, totalOf } from "@/lib/money";
import { checkoutHref, disputeHref, ROUTES, scanReportHref, storeHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  followStore,
  getProduct,
  getStoreDisputes,
  getStorePage,
  openQuestion,
  putBasketLine,
  saveProduct,
  setAlert,
  type Product,
  recordViews,
  type StoreDispute,
} from "../api";
import styles from "../market.module.css";
import { neighbours, sizeGuideOf } from "../rules";
import { AsPicturedMeter } from "./AsPictured";
import { communityShareHref, copyProductLink } from "./CardMenu";
import type { Labels } from "./labels";
import { initials, PriceTag } from "./MarketCard";
import { ReportPicker } from "./Report";
import { LevelDot, StoreName, useLevelName, VerifiedTick } from "./StoreLine";
import { Thread } from "./Thread";

/** How many of the store's public disputes the window lists (the store page has them all). */
const DISPUTES_SHOWN = 3;
const BAR_BUTTON =
  "grid size-8 shrink-0 place-items-center rounded-md border border-line bg-transparent text-text disabled:opacity-40";
const MENU =
  "absolute end-0 top-10 z-30 flex w-64 tl-popover tl-origin-top-end flex-col rounded-lg border border-line-hi bg-bg p-1.5 shadow-lg";
const MENU_ITEM =
  "flex min-h-9 w-full items-center rounded-md border-0 bg-transparent px-2.5 py-1.5 text-start text-[13.5px] font-semibold text-text no-underline hover:bg-panel2";

const PROMISES = ["cod", "kept", "returns"] as const;

/**
 * A product's window (drawing home-desktop, the product window): photos on black with their
 * thumbnails, then the store, the price on its tag and its history, options that know the stock,
 * the delivery to the reader's governorate and the total for the delivery person, the description,
 * hashtags (a click searches), the sheet, the size guide, the thread, the store's other products.
 * As a window over the Marché (`?p=<id>`, Esc closes, ← → the previous / next product of the shown
 * list, decision "Marché v2") or as a page (`/products/<id>`). The top bar also shares (a community,
 * the link) and reports the product; the gallery has "Les acheteurs": what was announced next to
 * what buyers received (their checked photos).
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
  list,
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
  /** The ids of the products shown behind the window, in their order (previous / next). */
  list?: readonly string[];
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
  // the gallery: the store's photos, or what buyers received ("Les acheteurs")
  const [gallery, setGallery] = useState<"shop" | "buyers">("shop");
  const [shareOpen, setShareOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reported, setReported] = useState(false);
  const shareRef = useRef<HTMLDivElement | null>(null);
  const reportRef = useRef<HTMLDivElement | null>(null);
  const closeShare = useCallback(() => setShareOpen(false), []);
  const closeReport = useCallback(() => setReportOpen(false), []);
  useDismiss(shareOpen, closeShare, shareRef);
  useDismiss(reportOpen, closeReport, reportRef);
  const shareMenu = usePresence(shareOpen);
  const reportMenu = usePresence(reportOpen);
  // the store behind it: whether I follow it, its pages elsewhere ("Son rapport complet"), its
  // public disputes (public reads of its page)
  const [follows, setFollows] = useState<boolean | null>(null);
  const [reportUrl, setReportUrl] = useState<string | null>(null);
  const [disputes, setDisputes] = useState<StoreDispute[] | null>(null);
  const level = useLevelName();
  const near = neighbours(list ?? [], id);
  const slug = product?.store.slug ?? null;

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
        if (loadedFor.current !== p.id) {
          setPhoto(0);
          setGallery("shop");
          setChosen({});
          setInBasket(false);
          setReported(false);
          setCopied(false);
        }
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
    if (!slug) return;
    const c = new AbortController();
    getStorePage(slug, c.signal).then(
      (s) => {
        setFollows(s.viewer.follows);
        const url = s.verification.accounts[0]?.url ?? null;
        setReportUrl(url);
      },
      () => undefined,
    );
    getStoreDisputes(slug, DISPUTES_SHOWN, c.signal).then(
      (d) => setDisputes(d.items),
      () => setDisputes([]),
    );
    return () => c.abort();
  }, [slug]);

  useEffect(() => {
    if (page) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      const typing =
        e.target instanceof HTMLElement &&
        (e.target.closest("input, textarea, select") || e.target.isContentEditable);
      if (typing) return;
      // ← → walk the products of the list behind (the photos have their own buttons)
      if (e.key === "ArrowRight" && near.next) onOpen(near.next);
      if (e.key === "ArrowLeft" && near.prev) onOpen(near.prev);
    };
    window.addEventListener("keydown", onKey);
    // The page behind stays still while the window is open.
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = before;
    };
  }, [page, onClose, onOpen, near.next, near.prev]);

  const shopPhotos = product?.photos.length ?? 0;
  const buyerPhotos = product?.buyer_photos ?? [];
  const nShown = gallery === "shop" ? Math.max(1, shopPhotos) : Math.max(1, buyerPhotos.length);
  const stepPhoto = (by: number) => setPhoto((i) => (i + by + nShown) % nShown);
  const guide = sizeGuideOf(product?.size_guide);
  const shoes = (product?.axes ?? []).some((a) => a.code === "size_shoes");
  /** The photo's own fact (where else it was seen, a fact, never a verdict), or the store's
   * registered originals. */
  const photoFact = (facts: Product["photos"][number]["facts"] | undefined, originals: boolean) => {
    const name = (m: { handle?: string | null; url: string }) =>
      m.handle ? `@${m.handle}` : m.url;
    if (facts?.registered_original_of)
      return t("gallery.factOriginalOf", { store: name(facts.registered_original_of) });
    if (facts?.seen_earlier_on)
      return t("gallery.factSeenEarlier", { store: name(facts.seen_earlier_on) });
    return originals ? t("gallery.factShop") : "";
  };

  // The price history, oldest first; a drop is said in green (drawing "↓ 99 → 89 DT").
  const history = [...(product?.price_history ?? [])].sort(
    (x, y) => Date.parse(x.at) - Date.parse(y.at),
  );
  const dropped =
    history.length > 1 && Number(history[history.length - 1].price) < Number(history[0].price);

  const body = (
    <div
      className={cn(styles.windowPanel, page ? styles.windowPage : "relative tl-win")}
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
              {gallery === "shop"
                ? (product.photos.length ? product.photos : [null]).map((p, i) => (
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
                  ))
                : buyerPhotos.map((b, i) => (
                    <button
                      key={b.url}
                      type="button"
                      className={styles.thumb}
                      aria-current={photo === i}
                      aria-label={t("gallery.buyerN", { n: i + 1, total: buyerPhotos.length })}
                      onClick={() => setPhoto(i)}
                    >
                      <ProductPhoto url={b.thumb_url ?? b.url} seed={product.id + "b" + i} />
                    </button>
                  ))}
            </div>
            <div className={styles.bigPhoto}>
              <div
                role="group"
                aria-label={t("gallery.aria")}
                className="flex gap-1 self-start rounded-lg bg-on-photo/10 p-[3px]"
              >
                {(["shop", "buyers"] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    aria-pressed={gallery === g}
                    onClick={() => {
                      setGallery(g);
                      setPhoto(0);
                    }}
                    className={cn(
                      "h-7 rounded-md border-0 px-2.5 text-[12px] font-bold",
                      gallery === g ? "bg-on-photo text-mask" : "bg-transparent text-on-photo/75",
                    )}
                    data-testid={`gallery-${g}`}
                  >
                    {t(`gallery.${g}`, {
                      n: g === "shop" ? product.photos.length : buyerPhotos.length,
                    })}
                  </button>
                ))}
              </div>
              <div className={cn(styles.bigPhotoFrame, "relative")}>
                {gallery === "shop" ? (
                  <ProductPhoto
                    url={product.photos[photo]?.url}
                    seed={product.id + photo}
                    category={product.category_code}
                    fit="contain"
                    dim={product.sold_out}
                  />
                ) : buyerPhotos.length ? (
                  <div className="grid size-full grid-cols-2 gap-2.5" data-testid="buyer-photos">
                    <span className="relative block overflow-hidden rounded-md">
                      <ProductPhoto
                        url={product.photos[0]?.url}
                        seed={product.id + 0}
                        category={product.category_code}
                        fit="contain"
                        className="size-full"
                      />
                      <span className={cn(styles.chipOnPhoto, "absolute start-2.5 top-2.5")}>
                        {t("gallery.announced")}
                      </span>
                    </span>
                    <span className="relative block overflow-hidden rounded-md">
                      <ProductPhoto
                        url={buyerPhotos[photo]?.url}
                        seed={product.id + "b" + photo}
                        fit="contain"
                        className="size-full"
                      />
                      <span className={cn(styles.chipOnPhoto, "absolute start-2.5 top-2.5")}>
                        {t("gallery.received")}
                      </span>
                      <span
                        className={cn(
                          styles.chipOnPhoto,
                          "absolute inset-x-2.5 bottom-2.5 h-auto min-h-7 py-1 whitespace-normal",
                        )}
                      >
                        {[
                          buyerPhotos[photo]?.author ? `@${buyerPhotos[photo].author}` : null,
                          buyerPhotos[photo]?.received_on
                            ? format.dateTime(
                                new Date(`${buyerPhotos[photo].received_on}T12:00:00`),
                                { day: "2-digit", month: "2-digit" },
                              )
                            : null,
                          buyerPhotos[photo]?.as_described === false
                            ? t("gallery.notAsDescribed")
                            : buyerPhotos[photo]?.as_described
                              ? t("gallery.asDescribed")
                              : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                  </div>
                ) : (
                  <p className="m-0 grid size-full place-items-center text-[13px] text-on-photo/75">
                    {t("gallery.noBuyer")}
                  </p>
                )}
                {nShown > 1 ? (
                  <>
                    <button
                      type="button"
                      aria-label={t("prevPhoto")}
                      onClick={() => stepPhoto(-1)}
                      className={cn(styles.chipOnPhoto, styles.photoArrow, "start-3")}
                    >
                      <Icon name="arrowLeft" size={16} strokeWidth={2.6} />
                    </button>
                    <button
                      type="button"
                      aria-label={t("nextPhoto")}
                      onClick={() => stepPhoto(1)}
                      className={cn(styles.chipOnPhoto, styles.photoArrow, "end-3")}
                    >
                      <Icon name="arrowRight" size={16} strokeWidth={2.6} />
                    </button>
                  </>
                ) : null}
              </div>
              <span className="flex items-center gap-3 font-mono text-[12px] text-on-photo">
                <span>
                  {gallery === "shop"
                    ? `${Math.min(photo + 1, nShown)} / ${nShown}`
                    : buyerPhotos.length
                      ? t("gallery.buyerN", { n: photo + 1, total: buyerPhotos.length })
                      : ""}
                </span>
                <span className="flex-1" />
                <span
                  className="truncate font-sans text-[11.5px] text-on-photo/80"
                  data-testid="photo-fact"
                >
                  {gallery === "buyers"
                    ? buyerPhotos.length
                      ? t("gallery.factBuyer")
                      : ""
                    : photoFact(product.photos[photo]?.facts, product.originals ?? false)}
                </span>
              </span>
            </div>
          </div>
          <div className={styles.info}>
            <div className="flex items-center gap-1 border-b border-line px-3 py-2">
              <button
                type="button"
                className="h-8 rounded-md border-0 bg-transparent px-2 font-mono text-[12px] text-muted"
                onClick={async () => setCopied(await copyProductLink(product.id))}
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
              <div ref={shareRef} className="relative">
                <button
                  type="button"
                  aria-expanded={shareOpen}
                  aria-haspopup="menu"
                  aria-label={t("share")}
                  title={t("share")}
                  onClick={() => setShareOpen(!shareOpen)}
                  className={BAR_BUTTON}
                  data-testid="product-share"
                >
                  <Icon name="share" size={15} />
                </button>
                {shareMenu.mounted ? (
                  <div {...shareMenu.props} role="menu" className={MENU}>
                    <Link
                      role="menuitem"
                      href={communityShareHref(product.id)}
                      className={MENU_ITEM}
                      onClick={() => setShareOpen(false)}
                    >
                      {t("shareCommunity")}
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      className={MENU_ITEM}
                      onClick={async () => {
                        setCopied(await copyProductLink(product.id));
                        setShareOpen(false);
                      }}
                    >
                      {t("copy")}
                    </button>
                  </div>
                ) : null}
              </div>
              {signedIn && !product.viewer.is_owner ? (
                <div ref={reportRef} className="relative">
                  <button
                    type="button"
                    aria-pressed={reported}
                    aria-expanded={reportOpen}
                    aria-label={t("report")}
                    title={t("report")}
                    disabled={reported}
                    onClick={() => setReportOpen(!reportOpen)}
                    className={cn(BAR_BUTTON, reported && "text-muted")}
                    data-testid="product-report"
                  >
                    <Icon name="flag" size={15} />
                  </button>
                  {reportMenu.mounted ? (
                    <div {...reportMenu.props} role="menu" className={MENU}>
                      <ReportPicker
                        targetType="product"
                        targetId={product.id}
                        onCancel={() => setReportOpen(false)}
                        onDone={() => {
                          setReportOpen(false);
                          setReported(true);
                        }}
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}
              {!page && near.total > 1 ? (
                <>
                  <span className="ps-1 font-mono text-[11.5px] whitespace-nowrap text-muted">
                    {t("pos", { pos: near.pos, total: near.total })}
                  </span>
                  <button
                    type="button"
                    aria-label={t("prev")}
                    title={t("prevKey")}
                    disabled={!near.prev}
                    onClick={() => near.prev && onOpen(near.prev)}
                    className={BAR_BUTTON}
                    data-testid="product-prev"
                  >
                    <Icon name="arrowLeft" size={15} />
                  </button>
                  <button
                    type="button"
                    aria-label={t("next")}
                    title={t("nextKey")}
                    disabled={!near.next}
                    onClick={() => near.next && onOpen(near.next)}
                    className={BAR_BUTTON}
                    data-testid="product-next"
                  >
                    <Icon name="arrowRight" size={15} />
                  </button>
                </>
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
              <div className="flex items-center gap-2.5" data-testid="window-store">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-panel2 text-[12px] font-bold">
                  {initials(product.store.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-1.5 text-[14px] font-bold">
                    <StoreName store={product.store} onNavigate={page ? undefined : onClose} />
                    <VerifiedTick
                      kind={product.store.verification_kind}
                      size={14}
                      className="text-red-text"
                    />
                  </span>
                  <span className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted">
                    <LevelDot tier={product.store.tier} />
                    <span className="truncate">
                      {[
                        level(product.store.tier),
                        t("storeNumbers", {
                          orders: product.store.numbers.orders_confirmed,
                          buyers: product.store.numbers.buyers,
                          ratings: product.store.numbers.ratings_count,
                        }),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                </span>
                {signedIn && !product.viewer.is_owner ? (
                  <button
                    type="button"
                    aria-pressed={!!follows}
                    onClick={async () => {
                      const next = !follows;
                      setFollows(next);
                      await followStore(product.store.profile_id, next).catch(() =>
                        setFollows(!next),
                      );
                    }}
                    className={cn(
                      "h-8 shrink-0 rounded-full border bg-transparent px-3 text-[12.5px] font-bold",
                      follows ? "border-line text-muted" : "border-line-hi text-text",
                    )}
                    data-testid="window-follow"
                  >
                    {follows ? t("followed") : t("follow")}
                  </button>
                ) : null}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
                {reportUrl ? (
                  <Link href={scanReportHref(reportUrl)} className="font-bold text-text">
                    {t("storeReport")}
                  </Link>
                ) : slug ? (
                  <Link href={storeHref(slug)} className="font-bold text-text">
                    {t("storePage")}
                  </Link>
                ) : null}
                {disputes && disputes.length === 0 ? (
                  <span className="text-muted">{t("storeNoDisputes")}</span>
                ) : null}
              </div>
              {disputes && disputes.length ? (
                <ul
                  className="m-0 mt-1.5 flex list-none flex-col gap-1 p-0"
                  data-testid="window-disputes"
                >
                  <li className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
                    {t("storeDisputes")}
                  </li>
                  {disputes.map((d) => (
                    <li key={d.case_number}>
                      <Link
                        href={disputeHref(d.case_number)}
                        className="block truncate text-[12.5px] text-text"
                      >
                        <span className="font-mono text-muted">{d.case_number}</span>{" "}
                        {d.title.withheld ? "" : segmentsText(toSegments(d.title))}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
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
              <div className="mt-2">
                <AsPicturedMeter
                  data={product.as_pictured}
                  size="md"
                  why="link"
                  onBuyers={() => {
                    setGallery("buyers");
                    setPhoto(0);
                  }}
                  buyersLabel={buyerPhotos.length ? t("buyersLink") : t("buyersNone")}
                />
              </div>
              {reported ? (
                <p className="m-0 mt-2 text-[12.5px] text-muted" role="status">
                  {t("reported")}
                </p>
              ) : null}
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
                  {/* the store's own words keep their direction (French on the Arabic page) */}
                  <p
                    dir="auto"
                    className="mt-1.5 mb-0 text-[14px] leading-[1.6] whitespace-pre-line"
                  >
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

              {product.free_option && product.free_option.values.length ? (
                <p className="m-0 mt-3 text-[13px]" data-testid="free-option">
                  <span className="text-muted">{product.free_option.name} :</span>{" "}
                  <strong>{product.free_option.values.join(" · ")}</strong>
                </p>
              ) : null}
              {guide ? (
                <section className="mt-5" aria-labelledby="guide-title" data-testid="size-guide">
                  <h3
                    id="guide-title"
                    className="m-0 font-mono text-[11px] tracking-[0.12em] text-muted uppercase"
                  >
                    {shoes ? t("guide.shoes") : t("guide.title")}
                  </h3>
                  <div className="mt-2 overflow-x-auto rounded-md border border-line2">
                    <table className="w-full border-collapse font-mono text-[12px]">
                      <thead>
                        <tr className="bg-panel2">
                          {guide.columns.map((c, i) => (
                            <th
                              key={i}
                              scope="col"
                              className={cn(
                                "px-2.5 py-2 text-start font-semibold",
                                i === 0 && "font-sans text-muted",
                              )}
                            >
                              {c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {guide.rows.map((r, ri) => (
                          <tr key={ri} className="border-t border-line2">
                            {r.map((c, ci) => (
                              <td
                                key={ci}
                                className={cn(
                                  "px-2.5 py-2",
                                  ci === 0 && "font-sans font-semibold text-muted",
                                  ci > 0 &&
                                    Object.values(chosen).includes(c.toLowerCase()) &&
                                    "text-red-text",
                                )}
                              >
                                {c}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {guide.unit ? (
                    <p className="m-0 mt-1.5 text-[12px] text-muted">
                      {t("guide.note", { unit: guide.unit })}
                    </p>
                  ) : null}
                </section>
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
            {/* Two rows: the total and the questions, then the order buttons at full width (one
                row overflowed the side column: "Commander" fell outside the window). */}
            <div className="flex flex-col gap-2.5 border-t border-line px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="shrink-0 text-[12px] text-muted">
                  {t("toCourierShort")}
                  <strong className="block font-mono text-[17px] whitespace-nowrap text-text">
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
              </div>
              {product.viewer.is_owner || product.sold_out ? null : !orderable ? (
                <span
                  className="text-[12.5px] font-bold text-warn-text"
                  data-testid="not-orderable"
                >
                  {t("notOrderable")}
                </span>
              ) : signedIn ? (
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="secondary"
                    className="w-full justify-center"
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
                    className="w-full justify-center"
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
                </div>
              ) : (
                <Link
                  href={ROUTES.signIn}
                  className="inline-flex h-10 w-full items-center justify-center rounded-md bg-red px-4 font-bold text-on-red no-underline"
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
      <WindowBackdrop className="bg-mask/70" />
      {body}
    </div>
  );
}
