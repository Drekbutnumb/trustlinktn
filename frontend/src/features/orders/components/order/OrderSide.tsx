"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { PriceTag } from "@/components/brand";
import { Icon, Mono } from "@/components/ui";
import { OrderProofs } from "@/features/proofs";
import { Link } from "@/i18n";
import { type Tier } from "@/lib/api";
import { formatDinars } from "@/lib/money";
import { profileHref, storeHref } from "@/lib/routes";
import { parseTunisianPhone } from "@/lib/scan";
import { tierLook } from "@/lib/tiers";

import { contact, getStoreFacts, type StoreFacts } from "../../api";
import { storeFactLines, type ContactField } from "../../flow";
import { claimFromOrder } from "../../rules";
import { Kicker, MyReceipt, OrderNote, StoreReceipt } from "../extras";
import { useStamp } from "../parts";
import { initials, type OrderDeps } from "./types";

export function useStoreFacts(slug: string | null): StoreFacts | null {
  const [got, setGot] = useState<{ slug: string; facts: StoreFacts } | null>(null);
  useEffect(() => {
    if (!slug) return;
    const c = new AbortController();
    getStoreFacts(slug, c.signal).then(
      (facts) => setGot({ slug, facts }),
      () => undefined,
    );
    return () => c.abort();
  }, [slug]);
  return slug && got?.slug === slug ? got.facts : null;
}

export function OrderSide({
  deps,
  store,
  facts,
  tierLabel,
  buyerName,
  shown,
  onShown,
  onWrite,
}: {
  deps: OrderDeps;
  store: boolean;
  facts: StoreFacts | null;
  tierLabel: string | null;
  buyerName: string;
  shown: Partial<Record<ContactField, string>>;
  onShown: (field: ContactField, value: string) => void;
  onWrite: () => void;
}) {
  const t = useTranslations("orders");
  const locale = useLocale();
  const stamp = useStamp();
  const { o, view, busy, act } = deps;
  const total = formatDinars(o.total, locale);
  return (
    <div className="flex flex-col gap-[18px]">
      <section
        className="relative rounded-lg border border-line bg-panel ps-[17px] pe-3.5 pt-[13px] pb-3"
        style={{ boxShadow: "inset 3px 0 0 var(--red)" }}
      >
        <h2 className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-red-text uppercase">
          {t(store ? "one.toCollect" : "toCourier")}
        </h2>
        <div className="mt-2 flex items-center gap-2">
          <PriceTag amount={total} unit={t("dt")} />
          <span className="text-[12.5px] text-muted">{t("one.atDelivery")}</span>
        </div>
        <dl className="m-0 mt-0.5 text-[13px]">
          <div className="mt-2 flex justify-between gap-2.5">
            <dt className="text-muted">{t(view.oneProduct ? "one.product" : "one.products")}</dt>
            <dd className="m-0 font-mono font-semibold">
              {formatDinars(view.subtotal, locale)} {t("dt")}
            </dd>
          </div>
          <div className="mt-2 flex justify-between gap-2.5">
            <dt className="text-muted">{t("one.delivery")}</dt>
            <dd className="m-0 font-mono font-semibold">
              {formatDinars(o.fee ?? 0, locale)} {t("dt")}
            </dd>
          </div>
        </dl>
        <p className="m-0 mt-2.5 border-t border-line2 pt-[9px] text-[12px] leading-[1.45] text-faint">
          {t("one.noMoneyHere")}
        </p>
      </section>

      {store ? (
        <section className="px-1" data-testid="buyer-side">
          <Kicker>{t("one.buyerK")}</Kicker>
          {o.buyer?.nickname ? (
            <Link
              href={`${profileHref(o.buyer.nickname)}?order=${encodeURIComponent(o.id)}`}
              className="mt-2.5 block text-[14px] font-bold text-text no-underline hover:underline"
              data-testid="buyer-profile-link"
            >
              @{o.buyer.nickname}
            </Link>
          ) : (
            <strong className="mt-2.5 block text-[14px]" data-testid="buyer-book">
              {buyerName}
            </strong>
          )}
          {o.buyer_record ? (
            <dl className="m-0 mt-1 text-[13px]">
              {(
                [
                  ["record.received", o.buyer_record.orders_received],
                  ["record.returned", o.buyer_record.orders_returned],
                  ["record.notPickedUp", o.buyer_record.not_picked_up],
                ] as const
              ).map(([k, v]) => (
                <div
                  key={k}
                  className="flex justify-between gap-2.5 border-b border-line2 py-[7px]"
                >
                  <dt className="text-muted">{t(k)}</dt>
                  <dd className="m-0 font-bold">{v}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="m-0 mt-[9px] text-[12.5px] leading-normal text-muted">
              {t("record.afterConfirm")}
            </p>
          )}
          <div className="mt-[18px]">
            <Kicker>{t("one.toDeliver")}</Kicker>
          </div>
          {(["phone", "address"] as const).map((f) => (
            <div key={f} className="mt-[9px] flex items-center gap-2.5 text-[13px]">
              <Icon name={f === "phone" ? "phone" : "mapPin"} size={15} className="text-muted" />
              {shown[f] ? (
                f === "phone" ? (
                  <Mono className="text-[12.5px]" data-testid="contact-phone">
                    {parseTunisianPhone(shown.phone ?? "")?.display ?? shown.phone}
                  </Mono>
                ) : (
                  <span className="font-mono text-[12.5px]" data-testid="contact-address">
                    {shown.address}
                  </span>
                )
              ) : (
                <button
                  type="button"
                  disabled={!o.contact_open}
                  className="border-0 bg-transparent p-0 text-[13px] font-bold text-text underline disabled:text-muted disabled:no-underline"
                  onClick={() =>
                    void act(async () => {
                      const out = await contact(o.id, f);
                      onShown(f, String((out as { value?: string }).value ?? ""));
                    })
                  }
                >
                  {t(`one.show.${f}`)}
                </button>
              )}
            </div>
          ))}
          <p className="m-0 mt-[9px] text-[12px] leading-normal text-faint">
            {t("one.contactNote")}
          </p>
          {["confirmed", "shipped", "delivered"].includes(o.status) ? (
            <div className="mt-[18px]">
              <StoreReceipt orderId={o.id} number={o.receipt_number ?? null} />
            </div>
          ) : null}
          <div className="mt-[18px]">
            <OrderNote key={o.id} orderId={o.id} note={o.note ?? null} />
          </div>
        </section>
      ) : (
        <>
          <section className="px-1" data-testid="store-side">
            <Kicker>{t("one.storeK")}</Kicker>
            <div className="mt-2.5 flex items-center gap-2.5">
              <span
                aria-hidden
                className="grid size-[34px] shrink-0 place-items-center rounded-tile bg-avatar font-display text-[11px] font-bold text-avatar-text"
              >
                {initials(o.store?.name ?? "")}
              </span>
              <div className="min-w-0 flex-1">
                <strong className="block truncate text-[14px]">
                  {o.store?.slug ? (
                    <Link
                      href={storeHref(o.store.slug)}
                      className="text-text no-underline hover:underline"
                    >
                      {o.store?.name}
                    </Link>
                  ) : (
                    o.store?.name
                  )}
                </strong>
                {facts ? (
                  <span className="flex items-center gap-1.5 text-[12.5px] text-muted">
                    <span
                      aria-hidden
                      className="size-[7px] rounded-full"
                      style={{ background: `var(${tierLook(facts.evidence_state as Tier).color})` }}
                    />
                    {tierLabel}
                  </span>
                ) : null}
              </div>
            </div>
            {facts ? <StoreFactsLines facts={facts} /> : null}
          </section>
          <section className="px-1" data-testid="my-data">
            <Kicker>{t("one.myDataK")}</Kicker>
            {(["phone", "address"] as const).map((f) => (
              <p key={f} className="m-0 mt-[9px] flex items-center gap-2.5">
                <Icon name={f === "phone" ? "phone" : "mapPin"} size={15} className="text-muted" />
                <span className="font-mono text-[12.5px]">
                  {f === "phone"
                    ? t("one.yourPhone")
                    : o.delivery?.city
                      ? t("one.yourAddressIn", { city: o.delivery.city })
                      : t("one.yourAddress")}
                </span>
              </p>
            ))}
            <p className="m-0 mt-[9px] text-[12px] leading-normal text-faint">
              {t("one.myDataText", { store: o.store?.name ?? "" })}
            </p>
            {(o.contact_views ?? []).length > 0 ? (
              <ul className="m-0 mt-1.5 list-none p-0 text-[12px] text-faint">
                {(o.contact_views ?? []).map((v, i) => {
                  const at = stamp(v.at);
                  return (
                    <li key={i}>
                      {t(`one.viewed.${v.field as "phone"}`)} · {at.day} · {at.time}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>
          {o.receipt_number ? (
            <MyReceipt orderId={o.id} number={o.receipt_number} store={o.store?.name ?? ""} />
          ) : null}
        </>
      )}

      <OrderProofs orderId={o.id} side={store ? "store" : "buyer"} status={o.status} />

      <section className="px-1">
        <Kicker>{t("one.problemK")}</Kicker>
        <p className="m-0 mt-[9px] text-[12.5px] leading-normal text-muted">
          {t(store ? "one.problemStore" : "one.problemBuyer")}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] font-bold">
          <button
            type="button"
            disabled={busy}
            onClick={onWrite}
            className="h-8 border-0 bg-transparent p-0 font-bold text-text hover:underline"
          >
            {t("talk.write")}
          </button>
          <Link
            href={claimFromOrder(o.id, store ? "buyer" : "store")}
            className="text-text hover:underline"
            data-testid="order-open-dispute"
          >
            {t("one.openDispute")} ›
          </Link>
        </div>
      </section>
    </div>
  );
}

function StoreFactsLines({ facts }: { facts: StoreFacts }) {
  const t = useTranslations("orders.one.facts");
  const lines = storeFactLines(facts);
  const rows: [string, string][] = [
    [t("finished"), String(lines.finished)],
    [
      t("reply"),
      lines.reply.unit === "none" ? t("none") : t(lines.reply.unit, { n: lines.reply.n }),
    ],
    [
      t("pictured"),
      lines.pictured
        ? t("outOf", { yes: lines.pictured.yes, n: lines.pictured.answered })
        : t("none"),
    ],
  ];
  return (
    <dl className="m-0 mt-1 text-[13px]" data-testid="store-facts">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-2.5 border-b border-line2 py-[7px]">
          <dt className="text-muted">{k}</dt>
          <dd className="m-0 text-end font-bold">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
