"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { FramePart, STILL_PARTS, TAB_INK_NAME } from "@/components/motion";
import { Icon } from "@/components/ui";
import { useGuide } from "@/features/guide";
import { Link, useRouter } from "@/i18n";
import { api, unwrap, type Tier } from "@/lib/api";
import { dashboardHref, storeHref, storeOrderHref } from "@/lib/routes";
import { tierLook } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import {
  DASH_SUB_HREF,
  DASH_SUBS,
  initialsOf,
  searchActive,
  TINT_VAR,
  visibleTabs,
  type DashTabId,
} from "./data";

/**
 * The frame of every "Ma boutique" tab (drawing dashboard-desktop): the search bar (an order by its
 * reference, a product by name or hashtag; Ctrl K), the tabs in their colour groups, the tab's job
 * line and its sections. The tab's own content goes in `children`.
 */
export function DashboardFrame({
  tab,
  sub,
  onSub,
  children,
}: {
  tab: DashTabId;
  /** The section shown (tabs with sections only). */
  sub?: string | null;
  onSub?: (sub: string) => void;
  children?: React.ReactNode;
}) {
  const t = useTranslations("shell.dashboard");
  const tabs = visibleTabs();
  const current = tabs.find((x) => x.id === tab);
  const tint = TINT_VAR[current?.tint ?? "red"];
  const subs = DASH_SUBS[tab] ?? [];
  const head = useHead();
  const counts: Partial<Record<DashTabId, number>> = head
    ? { today: head.today, orders: head.orders, inbox: head.messages, reputation: head.reputation }
    : {};
  return (
    <div className="flex flex-col gap-4" style={{ "--tint": tint } as React.CSSProperties}>
      {/* the toolbar and the tabs stay still from tab to tab; the underline glides to the new tab */}
      <FramePart name={STILL_PARTS.toolbar}>
        <div className="flex flex-wrap items-center gap-2">
          <StoreSearch />
          <Link
            href={`${dashboardHref("products")}?product=new`}
            className="inline-flex h-10 items-center rounded-lg border border-line-hi px-3.5 text-[13px] font-bold text-text no-underline hover:bg-panel2"
            data-testid="dashboard-new-product"
          >
            {t("newProduct")}
          </Link>
          <Link
            href={`${dashboardHref("orders")}?new=1`}
            className="inline-flex h-10 items-center rounded-lg border border-line-hi px-3.5 text-[13px] font-bold text-text no-underline hover:bg-panel2"
            data-testid="dashboard-new-order"
          >
            {t("newOrder")}
          </Link>
        </div>
      </FramePart>
      <FramePart name={STILL_PARTS.subNav}>
        <nav
          aria-label={t("tabsAria")}
          className="flex [scrollbar-width:none] items-stretch gap-px overflow-x-auto border-b border-line2"
          data-testid="dashboard-tabs"
        >
          {tabs.map((x) => (
            <span key={x.id} className="flex items-stretch">
              {x.sep ? (
                <span aria-hidden className="mx-1 h-[18px] w-px self-center bg-line" />
              ) : null}
              <Link
                href={x.href}
                aria-current={x.id === tab ? "page" : undefined}
                className={cn(
                  "relative inline-flex h-[42px] items-center gap-1.5 px-2 text-[13px] whitespace-nowrap no-underline",
                  x.id === tab ? "font-bold text-text" : "font-semibold text-muted hover:text-text",
                )}
                style={{ "--tc": TINT_VAR[x.tint] } as React.CSSProperties}
                data-testid={`dashboard-tab-${x.id}`}
              >
                <Icon
                  name={x.icon}
                  size={14}
                  className={x.id === tab ? "text-(--tc)" : undefined}
                />
                {t(`tabs.${x.id}`)}
                {counts[x.id] ? (
                  <span
                    className={cn(
                      "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 font-mono text-[10.5px] font-bold",
                      HOT.has(x.id) ? "bg-red text-on-red" : "bg-panel2 text-text",
                    )}
                    data-testid={`dashboard-count-${x.id}`}
                  >
                    {counts[x.id]}
                  </span>
                ) : null}
                {x.id === tab ? (
                  <FramePart name={TAB_INK_NAME}>
                    <span
                      aria-hidden
                      className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-(--tc)"
                    />
                  </FramePart>
                ) : null}
              </Link>
            </span>
          ))}
        </nav>
      </FramePart>
      <div className="flex min-h-[38px] flex-wrap items-center gap-3">
        <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-(--tint)" />
        <span className="text-[14px] text-muted">
          <strong className="text-text">{t(`jobs.${tab}.title`)}</strong> {t(`jobs.${tab}.text`)}
        </span>
        <span className="flex-1" />
        {subs.length ? (
          <div
            role="group"
            aria-label={t("subsAria")}
            className="inline-flex gap-0.5 rounded-lg border border-line bg-input p-[3px]"
          >
            {subs.map((s) =>
              DASH_SUB_HREF[tab]?.[s] ? (
                <Link
                  key={s}
                  href={DASH_SUB_HREF[tab]![s]!}
                  aria-current={s === sub ? "page" : undefined}
                  className={cn(
                    "inline-flex h-[30px] items-center rounded-md px-3 text-[12.5px] font-bold whitespace-nowrap no-underline",
                    s === sub
                      ? "bg-panel text-text shadow-[inset_0_-2px_0_var(--tint)]"
                      : "text-muted hover:text-text",
                  )}
                  data-testid={`dashboard-sub-${s}`}
                >
                  {t(`subs.${tab}.${s}` as "subs.delivery.zones")}
                </Link>
              ) : (
                <button
                  key={s}
                  type="button"
                  aria-pressed={s === sub}
                  onClick={() => onSub?.(s)}
                  className={cn(
                    "h-[30px] rounded-md border-0 px-3 text-[12.5px] font-bold whitespace-nowrap",
                    s === sub
                      ? "bg-panel text-text shadow-[inset_0_-2px_0_var(--tint)]"
                      : "bg-transparent text-muted hover:text-text",
                  )}
                  data-testid={`dashboard-sub-${s}`}
                >
                  {t(`subs.${tab}.${s}` as "subs.delivery.zones")}
                </button>
              ),
            )}
          </div>
        ) : null}
      </div>
      {children}
    </div>
  );
}

/** The tabs whose number asks for action now (red), as drawn. */
const HOT = new Set<DashTabId>(["today", "reputation"]);

type Head = {
  today: number;
  orders: number;
  messages: number;
  reputation: number;
  store: { name: string; slug: string | null; tier: string };
  /** born on TrustLinkTN (verified by its number and e-mail): its shield says so, never plain */
  native: boolean;
};

// One call for the chip and the tab numbers of a page (both ask within a few seconds).
let asked: { at: number; head: Promise<Head> } | null = null;
const FRESH_MS = 10_000;

function loadHead(): Promise<Head> {
  if (!asked || Date.now() - asked.at > FRESH_MS) {
    asked = {
      at: Date.now(),
      head: Promise.all([
        unwrap(api.GET("/api/v1/me/store/tab-counts")),
        // how the store is verified (a page elsewhere, or born here): the chip's shield
        unwrap(api.GET("/api/v1/me/store/settings")).then(
          (s) => s.verification_kind === "native",
          () => false,
        ),
      ]).then(([h, native]) => ({ ...(h as Omit<Head, "native">), native })),
    };
    asked.head.catch(() => {
      asked = null;
    });
  }
  return asked.head;
}

/** The store chip and the numbers on the tabs. */
function useHead(): Head | null {
  const [head, setHead] = useState<Head | null>(null);
  useEffect(() => {
    let alive = true;
    loadHead().then(
      (h) => alive && setHead(h),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, []);
  return head;
}

/** The store chip for the title row of every "Ma boutique" tab (AppPage `titleExtra`). */
export function DashboardStoreChip() {
  const head = useHead();
  return head ? <StoreChip head={head} /> : null;
}

/** "Chic Store ✓ · Résolu à l'amiable" and "Voir comme un acheteur" (drawing dashboard-desktop). */
function StoreChip({ head }: { head: Head }) {
  const t = useTranslations("shell.dashboard");
  const guide = useGuide();
  const tiers = useTranslations("tiers");
  const code = head.store.tier as Tier;
  return (
    <div className="flex flex-wrap items-center gap-3" data-testid="dashboard-store">
      <span className="inline-flex h-8 items-center gap-2 rounded-full border border-line bg-panel ps-1 pe-3 text-[13px]">
        <span className="grid size-6 place-items-center rounded-full bg-panel2 font-mono text-[10px] font-bold">
          {initialsOf(head.store.name)}
        </span>
        <strong>{head.store.name}</strong>
        <span
          role="img"
          aria-label={t(head.native ? "verifiedHere" : "verified")}
          title={t(head.native ? "verifiedHere" : "verified")}
          className="inline-flex"
          data-testid="dashboard-store-shield"
        >
          <Icon name="verify" size={13} className="text-red-text" />
        </span>
        <span
          aria-hidden
          className="size-[7px] rounded-full"
          style={{ background: `var(${tierLook(code).color})` }}
        />
        <span className="text-[12.5px] text-muted">
          {tiers(`${code}.label` as "resolved.label")}
        </span>
      </span>
      {head.store.slug ? (
        <Link href={storeHref(head.store.slug)} className="text-[13px] font-bold text-text">
          {t("seeAsBuyer")} ›
        </Link>
      ) : null}
      {/* the guide "Premiers pas": the store's essentials, then its chapter "Ma boutique" */}
      <button
        type="button"
        onClick={() => guide.beginStoreTour()}
        disabled={guide.active}
        className="inline-flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-[13px] font-bold text-text disabled:opacity-60"
        data-testid="dashboard-tour-open"
      >
        <Icon name="flag" size={13} />
        {t("tour.open")}
      </button>
    </div>
  );
}

type Found = {
  orders: { id: string; reference: string; status: string; first_product_name?: string | null }[];
  products: { id: string; name: string; status: string }[];
};

/** "Chercher dans ma boutique": an order by its reference, a product by name or hashtag. */
function StoreSearch() {
  const t = useTranslations("shell.dashboard");
  const router = useRouter();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [open, setOpen] = useState(false);
  // the result the arrows highlight (Enter opens it; with none, Enter opens the first)
  const [active, setActive] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);

  // Ctrl K (or Cmd K) jumps to the search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (q.trim().length < 2) return;
    const c = new AbortController();
    const id = window.setTimeout(() => {
      unwrap(
        api.GET("/api/v1/me/store/search", {
          params: { query: { q: q.trim() } },
          signal: c.signal,
        }),
      ).then(
        (r) => {
          setFound(r as unknown as Found);
          setActive(null);
        },
        () => undefined,
      );
    }, 200);
    return () => {
      window.clearTimeout(id);
      c.abort();
    };
  }, [q]);

  const shown = q.trim().length >= 2 ? found : null;
  const empty = shown && shown.orders.length + shown.products.length === 0;
  // the results in their order on screen: orders, then products
  const hrefs = shown
    ? [
        ...shown.orders.map((o) => storeOrderHref(o.id)),
        ...shown.products.map(
          (p) => `${dashboardHref("products")}?product=${encodeURIComponent(p.id)}`,
        ),
      ]
    : [];
  const listId = "dashboard-search-results";
  const optionId = (i: number) => `dashboard-search-option-${i}`;
  const go = (i: number) => {
    const href = hrefs[i];
    if (!href) return;
    setOpen(false);
    input.current?.blur();
    router.push(href);
  };
  return (
    <div className="relative max-w-[520px] min-w-[240px] flex-1" data-testid="dashboard-search">
      <label className="flex h-10 items-center gap-2 rounded-lg border border-line bg-input px-3 text-muted focus-within:border-line-hi">
        <Icon name="search" size={15} />
        <input
          ref={input}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(null);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
            else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setOpen(true);
              const at = searchActive(active, hrefs.length, e.key === "ArrowDown" ? "down" : "up");
              setActive(at);
              if (at !== null)
                document.getElementById(optionId(at))?.scrollIntoView({ block: "nearest" });
            } else if (e.key === "Enter" && hrefs.length) {
              e.preventDefault();
              go(active ?? 0);
            }
          }}
          placeholder={t("searchPh")}
          aria-label={t("searchAria")}
          role="combobox"
          aria-expanded={open && !!shown}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && active !== null ? optionId(active) : undefined}
          autoComplete="off"
          className="h-full min-w-0 flex-1 border-0 bg-transparent text-[13.5px] text-text outline-none"
        />
        <kbd className="rounded-tag border border-line px-1.5 font-mono text-[10px]">Ctrl K</kbd>
      </label>
      {open && shown ? (
        <div
          role="listbox"
          id={listId}
          aria-label={t("results")}
          className="absolute inset-x-0 top-[calc(100%+6px)] z-40 max-h-[360px] tl-popover overflow-auto rounded-xl border border-line-hi bg-bg p-1.5 shadow-lg tl-origin-top"
        >
          {empty ? (
            <p className="m-0 px-2.5 py-3 text-[13px] text-muted">{t("searchNone")}</p>
          ) : null}
          {shown.orders.length ? (
            <p className="m-0 px-2.5 pt-2 pb-1 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {t("foundOrders")}
            </p>
          ) : null}
          {shown.orders.map((o, i) => (
            <Link
              key={o.id}
              id={optionId(i)}
              href={storeOrderHref(o.id)}
              role="option"
              aria-selected={active === i}
              className={cn(
                "flex h-[38px] items-center gap-2.5 rounded-md px-2.5 text-[13.5px] text-text no-underline hover:bg-panel2",
                active === i && "bg-panel2",
              )}
            >
              <Icon name="orders" size={15} className="text-muted" />
              <span className="font-mono">{o.reference}</span>
              <span className="min-w-0 flex-1 truncate text-muted">
                {o.first_product_name ?? ""}
              </span>
            </Link>
          ))}
          {shown.products.length ? (
            <p className="m-0 px-2.5 pt-2 pb-1 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {t("foundProducts")}
            </p>
          ) : null}
          {shown.products.map((p, j) => {
            const i = shown.orders.length + j;
            return (
              <Link
                key={p.id}
                id={optionId(i)}
                href={hrefs[i]!}
                role="option"
                aria-selected={active === i}
                className={cn(
                  "flex h-[38px] items-center gap-2.5 rounded-md px-2.5 text-[13.5px] text-text no-underline hover:bg-panel2",
                  active === i && "bg-panel2",
                )}
              >
                <Icon name="tag" size={15} className="text-muted" />
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
              </Link>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
