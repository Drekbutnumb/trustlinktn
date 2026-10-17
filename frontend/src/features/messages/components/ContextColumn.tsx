"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { formatDinars } from "@/lib/money";
import {
  dashboardHref,
  orderHref,
  productHref,
  ROUTES,
  storeHref,
  storeOrderHref,
} from "@/lib/routes";
import { parseTunisianPhone } from "@/lib/scan";
import { cn } from "@/lib/utils";

import { showContact, type ConversationStream } from "../api";
import { RAIL, RULES } from "../data";
import { initials, otherName, railOf, stepState } from "../rules";
import { kindColor } from "./ConversationList";
import { nodeStyle } from "./ConversationView";
import { partyTint, VerifiedTag } from "./marks";
import styles from "./Messages.module.css";

type Conv = ConversationStream["conversation"];

/** A section's mono key (drawing `.dp-k`) and a context card (drawing `.sp-box`). */
const LABEL = "m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase";
const CARD = "relative rounded-xl border border-line bg-bg px-[17px] py-[15px]";

/** Which order state stands for each step of the rail (the dates of the slip). */
const STEP_STATUS: Record<(typeof RAIL)[number], string> = {
  placed: "pending_confirmation",
  confirmed: "confirmed",
  shipped: "shipped",
  arrived: "delivered",
  received: "received",
};

/**
 * The context column (drawing: the order slip or the product, the other side's facts, who sees
 * what). A buyer sees the store's tag and facts; a store sees the buyer's record only inside a
 * confirmed order (logged), and the buyer's phone and address masked until "Afficher" (logged,
 * shown to the buyer). A question stays anonymous.
 */
export function ContextColumn({
  conversation,
  isStore,
}: {
  conversation: Conv | null;
  isStore: boolean;
}) {
  const t = useTranslations("messages");
  const side = conversation?.side ?? (isStore ? "store" : "buyer");
  return (
    <aside className={styles.ctx} aria-label={t("ctx.aria")} data-testid="conversation-context">
      {conversation?.order ? <OrderSlip conv={conversation} /> : null}
      {conversation && !conversation.order && conversation.product ? (
        <ProductCard conv={conversation} />
      ) : null}
      {conversation ? <Party conv={conversation} /> : null}
      <section className="px-1 pt-0.5 pb-1.5">
        <p className={LABEL}>{t("rules.k")}</p>
        {RULES.map((r) => (
          <div
            key={r.key}
            className="mt-[9px] flex gap-[9px] text-[12.5px] leading-[1.45] text-muted"
          >
            <Icon name={r.icon} size={13} className="mt-0.5 shrink-0" />
            <span>
              {r.key === "only"
                ? t(
                    conversation
                      ? side === "store"
                        ? "rules.onlyStore"
                        : "rules.onlyBuyer"
                      : "rules.onlyNone",
                  )
                : t(`rules.${r.key}`)}
            </span>
          </div>
        ))}
      </section>
    </aside>
  );
}

/** A line of the slip. `ltr`: a number read left to right on /ar too (isolated, still at the end). */
function Kv({ k, v, mono, ltr }: { k: string; v: string; mono?: boolean; ltr?: boolean }) {
  return (
    <div className="flex items-baseline gap-2.5 border-t border-line2 py-1.5 text-[13px]">
      <span className="shrink-0 text-muted">{k}</span>
      <strong className={cn("min-w-0 flex-1 text-end font-bold", mono && "font-mono")}>
        {ltr ? <bdi dir="ltr">{v}</bdi> : v}
      </strong>
    </div>
  );
}

function OrderSlip({ conv }: { conv: Conv }) {
  const t = useTranslations("messages");
  const locale = useLocale();
  const format = useFormatter();
  const o = conv.order!;
  const store = conv.side === "store";
  const step = railOf(o.status, false);
  const [contact, setContact] = useState<{ phone?: string; address?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const line = o.lines?.[0];
  const options = line ? Object.values(line.options ?? {}).join(" · ") : "";
  const dt = t("dt");
  const at: Record<string, string> = {};
  for (const s of o.steps ?? []) at[s.status] = s.at;
  const reveal = async () => {
    setBusy(true);
    try {
      const [phone, address] = await Promise.all([
        showContact(o.id, "phone"),
        showContact(o.id, "address"),
      ]);
      setContact({
        phone: String((phone as { value?: string }).value ?? ""),
        address: String((address as { value?: string }).value ?? ""),
      });
    } catch {
      setContact(null);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      className="relative rounded-xl border border-line-hi bg-bg px-4 pt-[15px] pb-4"
      style={kindColor("order")}
      data-testid="conversation-order"
    >
      <div className="flex items-center gap-2">
        <p className={cn(LABEL, "flex-1")}>{t("ctx.order")}</p>
        {step >= 0 ? (
          <span
            className={cn(
              styles.stamp,
              "rounded-sm border-2 border-(--kc) px-2.5 pt-1.5 pb-[5px] font-mono text-[10.5px] leading-[1.25] font-bold tracking-[0.1em] text-(--kc) uppercase",
            )}
          >
            {t(`rail.${RAIL[step]}`)}
          </span>
        ) : null}
      </div>
      <div className="mt-1.5 mb-2 font-mono text-[18px] font-semibold">{o.reference}</div>
      <Kv
        k={t("ctx.article")}
        v={`${line?.name ?? "—"}${(o.lines?.length ?? 0) > 1 ? ` + ${(o.lines?.length ?? 1) - 1}` : ""}`}
      />
      <Kv k={t("ctx.option")} v={options || "—"} />
      <Kv k={t("ctx.price")} v={`${formatDinars(o.subtotal, locale)} ${dt}`} />
      <Kv
        k={t("ctx.delivery")}
        v={`${formatDinars(o.fee ?? 0, locale)} ${dt}${o.delivery?.city || o.delivery?.governorate ? ` · ${o.delivery?.city ?? o.delivery?.governorate}` : ""}`}
      />
      <Kv k={t("ctx.total")} v={`${formatDinars(o.total, locale)} ${dt}`} mono />
      {store && !conv.closed ? (
        <>
          <div className={styles.perf} aria-hidden />
          <p className={LABEL}>{t("ctx.contactK")}</p>
          {/* "+216 23 510 102", grouped like the order page's, left to right on /ar */}
          <Kv
            k={t("ctx.phone")}
            v={
              contact?.phone
                ? (parseTunisianPhone(contact.phone)?.display ?? contact.phone)
                : "+216 •• ••• •••"
            }
            mono
            ltr
          />
          <Kv k={t("ctx.address")} v={contact?.address || "••••••"} />
          <div className="mt-2 flex items-center gap-2">
            {contact ? null : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void reveal()}
                className="h-[30px] rounded-sm border border-line bg-transparent px-3 text-[12.5px] font-bold text-text"
                data-testid="conversation-contact"
              >
                {t("ctx.show")}
              </button>
            )}
            <span className="flex-1 text-[11px] leading-[1.35] text-faint">
              {t(contact ? "ctx.shownNote" : "ctx.showNote")}
            </span>
          </div>
        </>
      ) : null}
      <div className={styles.perf} aria-hidden />
      {RAIL.map((s, i) => {
        const st = stepState(step, i);
        const when = at[STEP_STATUS[s]];
        return (
          <div key={s} className="flex items-center gap-2.5 py-1 text-[13px]">
            <i aria-hidden className="size-2.5 shrink-0 rounded-full" style={nodeStyle(st)} />
            <span
              className={cn("flex-1", st ? "text-text" : "text-faint", st === 1 && "font-bold")}
            >
              {t(`rail.${s}`)}
            </span>
            <span className="font-mono text-[11px] text-faint">
              {when
                ? `${format.dateTime(new Date(when), { day: "2-digit", month: "2-digit" })} · ${format.dateTime(new Date(when), { hour: "2-digit", minute: "2-digit" })}`
                : "—"}
            </span>
          </div>
        );
      })}
      <div className="mt-3 grid gap-2">
        <Link
          href={store ? storeOrderHref(o.id) : orderHref(o.id)}
          className="inline-flex h-9 items-center justify-center rounded-pill border border-line text-[12px] font-bold text-text no-underline hover:border-line-hi"
        >
          {t(store && o.status === "pending_confirmation" ? "ctx.confirmOrder" : "ctx.seeOrder")}
        </Link>
        <Link
          href={`${ROUTES.newClaim}?about=${store ? "buyer" : "store"}`}
          className="inline-flex h-9 items-center justify-center rounded-pill border border-line text-[12px] font-bold text-muted no-underline hover:border-line-hi hover:text-text"
        >
          {t("composer.openDispute")}
        </Link>
      </div>
    </section>
  );
}

function ProductCard({ conv }: { conv: Conv }) {
  const t = useTranslations("messages");
  const locale = useLocale();
  const p = conv.product!;
  const store = conv.side === "store";
  return (
    <section className={CARD} style={kindColor(conv.kind)} data-testid="conversation-product">
      <p className={LABEL}>{t("ctx.product")}</p>
      <div className="mt-2.5 grid grid-cols-[68px_minmax(0,1fr)] items-center gap-3">
        <span className="h-[68px] overflow-hidden rounded-strip">
          <ProductPhoto
            url={p.photo?.thumb_url}
            seed={p.id}
            category={null}
            className="size-full"
          />
        </span>
        <span className="min-w-0">
          <span className="block text-[15px] leading-[1.3] font-bold">{p.name}</span>
          <PriceTag
            amount={formatDinars(p.price, locale)}
            unit={t("dt")}
            size="sm"
            className="mt-[7px]"
          />
        </span>
      </div>
      <p className="m-0 mt-2.5 text-[12.5px] leading-normal text-muted">
        {t(p.in_stock ? "ctx.inStock" : "ctx.soldOut")}
      </p>
      <div className="mt-3 flex gap-2">
        {store ? (
          <Link
            href={`${dashboardHref("products")}?product=${p.id}`}
            className="inline-flex h-10 flex-1 items-center justify-center rounded-md border border-line text-[13px] font-bold text-text no-underline"
          >
            {t("ctx.openSheet")}
          </Link>
        ) : (
          <>
            {p.in_stock && p.published !== false ? (
              <Link
                href={productHref(p.id)}
                className="inline-flex h-10 flex-1 items-center justify-center rounded-md bg-red font-display text-[14px] font-bold text-on-red no-underline"
              >
                {t("ctx.orderIt")}
              </Link>
            ) : null}
            <Link
              href={`${ROUTES.market}?p=${p.id}`}
              className="inline-flex h-10 flex-1 items-center justify-center rounded-md border border-line text-[13px] font-bold text-text no-underline"
            >
              {t("ctx.seeProduct")}
            </Link>
          </>
        )}
      </div>
    </section>
  );
}

function Party({ conv }: { conv: Conv }) {
  const t = useTranslations("messages");
  const store = conv.side === "store";
  const name = otherName(conv.other) ?? t("buyerAnon");
  if (!store) {
    const f = conv.store_facts;
    const kind = conv.other.verification_kind;
    return (
      <section className={CARD} data-testid="conversation-party">
        <p className={LABEL}>{t("ctx.store")}</p>
        <div className="mt-2.5 flex items-center gap-[11px]">
          <span
            className={cn(
              styles.logo,
              "grid size-[42px] shrink-0 place-items-center rounded-tile font-display text-[14px] font-bold text-avatar-text",
            )}
            style={partyTint(conv.other)}
            aria-hidden
          >
            {initials(name)}
          </span>
          <span className="min-w-0">
            <span className="block text-[15px] font-bold">{name}</span>
            <span className="block text-[12px] text-muted">{t("ctx.onMarket")}</span>
          </span>
        </div>
        {kind ? <VerifiedTag kind={kind} className="mt-[9px] h-6 text-[11.5px]" /> : null}
        <div className="mt-[9px]">
          <Kv
            k={t("ctx.replies")}
            v={
              f?.reply_hours != null
                ? t("ctx.repliesV", { h: Math.max(1, Math.round(f.reply_hours)) })
                : "—"
            }
          />
          <Kv k={t("ctx.finished")} v={String(f?.orders_finished ?? 0)} />
        </div>
        {conv.other.slug ? (
          <Link
            href={storeHref(conv.other.slug)}
            className="-ms-2.5 mt-2 inline-flex h-[30px] items-center gap-1 rounded-sm border border-transparent ps-2.5 pe-1.5 text-[13px] font-semibold text-muted no-underline hover:border-line hover:bg-panel2 hover:text-text"
          >
            {t("ctx.seePage")}
            <span aria-hidden className="text-[17px] leading-none">
              ›
            </span>
          </Link>
        ) : null}
      </section>
    );
  }
  const r = conv.buyer_record as {
    orders_received?: number;
    orders_returned?: number;
    not_picked_up?: number;
  } | null;
  return (
    <section className={CARD} data-testid="conversation-party">
      <p className={LABEL}>{t("ctx.buyer")}</p>
      <div className="mt-2.5 flex items-center gap-[11px]">
        <span className="grid size-[42px] shrink-0 place-items-center rounded-full border border-line-hi bg-panel2 font-display text-[15px] font-bold">
          {initials(name)}
        </span>
        <span className="block min-w-0 text-[15px] font-bold">{name}</span>
      </div>
      {r ? (
        <>
          <div className="mt-[9px]">
            <Kv k={t("ctx.received")} v={String(r.orders_received ?? 0)} mono />
            <Kv k={t("ctx.returned")} v={String(r.orders_returned ?? 0)} mono />
            <Kv k={t("ctx.notPickedUp")} v={String(r.not_picked_up ?? 0)} mono />
          </div>
          <div className="mt-[9px] rounded-sm border border-dashed border-line-hi px-[9px] py-1.5 font-mono text-[10px] tracking-[0.06em] text-faint uppercase">
            {t("ctx.mark", { ref: conv.order?.reference ?? "" })}
          </div>
        </>
      ) : (
        <div className="mt-2.5 flex gap-[9px] rounded-tile border-[1.5px] border-dashed border-line-hi px-[11px] py-2.5 text-[12.5px] leading-[1.45] text-muted">
          <Icon name="padlock" size={14} className="mt-px shrink-0" />
          <span>{t(conv.order ? "ctx.lockOrder" : "ctx.lockAsk")}</span>
        </div>
      )}
    </section>
  );
}
