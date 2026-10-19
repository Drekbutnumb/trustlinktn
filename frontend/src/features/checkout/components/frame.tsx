"use client";

import { useTranslations } from "next-intl";

import { LogoMark } from "@/components/brand";
import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { type Tier } from "@/lib/api";
import { orderHref, ROUTES, storeHref } from "@/lib/routes";
import { TIER_LOOK } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import type { PlacedOrder } from "../api";
import { NEXT_STEPS } from "../data";
import { confirmedAtOnce, stepReady, STEPS, type CheckoutState, type Step } from "../rules";

export function StoreLink({ store }: { store: { name: string; slug?: string | null } }) {
  const t = useTranslations("checkout");
  if (!store.slug) return <span>{store.name}</span>;
  return (
    <Link
      href={storeHref(store.slug)}
      target="_blank"
      rel="noopener noreferrer"
      title={t("storePage")}
      className="text-inherit underline decoration-line-hi underline-offset-[3px]"
    >
      {store.name}
    </Link>
  );
}

export function LevelDot({ tier }: { tier: string | null }) {
  const tiers = useTranslations("tiers");
  if (!tier || !(tier in TIER_LOOK)) return null;
  const label = tiers(`${tier as Tier}.label`);
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="inline-block size-[7px] shrink-0 rounded-full"
      style={{ background: `var(${TIER_LOOK[tier as Tier].color})` }}
    />
  );
}

export function Dots() {
  return (
    <span
      className="block h-3 w-28 rounded-full border-b border-dotted border-line-hi"
      aria-hidden
    />
  );
}

export function Bare({
  children,
  onClose,
  step,
  done = false,
  state,
  t,
}: {
  children?: React.ReactNode;
  onClose: () => void;
  step: Step | null;
  done?: boolean;
  state?: CheckoutState;
  t: ReturnType<typeof useTranslations<"checkout">>;
}) {
  return (
    <div className="min-h-dvh bg-bg">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto flex h-14 w-[min(1100px,100%)] items-center gap-4 px-4">
          <LogoMark />
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 border-0 bg-transparent text-[13px] font-bold text-text"
          >
            <Icon name="arrowLeft" size={14} /> {t("back")}
          </button>
          <ol
            className="m-0 flex flex-1 list-none items-center justify-center gap-3 p-0 max-[860px]:hidden"
            aria-label={t("stepsAria")}
          >
            {STEPS.map((s, i) => {
              const ready = done || (state ? stepReady(s, state) : false);
              return (
                <li
                  key={s}
                  className={cn(
                    "inline-flex items-center gap-1.5 text-[12.5px] font-bold",
                    s === step ? "text-text" : ready ? "text-text-soft" : "text-muted",
                  )}
                  aria-current={s === step ? "step" : undefined}
                >
                  <span
                    className={cn(
                      "grid size-5 place-items-center rounded-full border text-[10.5px]",
                      ready
                        ? "border-text bg-text text-bg"
                        : s === step
                          ? "border-red text-red"
                          : "border-line-hi",
                    )}
                  >
                    {ready ? <Icon name="check" size={10} strokeWidth={3} /> : i + 1}
                  </span>
                  {t(`steps.${s}.short`)}
                </li>
              );
            })}
          </ol>
          <span className="rounded-full border border-line px-3 py-1 text-[11.5px] font-bold text-text-soft max-[640px]:hidden">
            {t("payAtDelivery")}
          </span>
        </div>
      </header>
      {children}
    </div>
  );
}

export function Done({
  store,
  placed,
  dayWord,
  t,
}: {
  store: string;
  placed: PlacedOrder;
  dayWord: string;
  t: ReturnType<typeof useTranslations<"checkout">>;
}) {
  const confirmed = confirmedAtOnce(placed.status);
  const current = confirmed ? 1 : 0;
  return (
    <div data-testid="checkout-done" data-confirmed={confirmed ? "" : undefined}>
      <p className="m-0 font-mono text-[11px] tracking-[0.12em] text-green uppercase">
        {t("done.k")}
      </p>
      <h2 className="m-0 mt-1 font-display text-[22px]">
        {t(confirmed ? "done.titleConfirmed" : "done.title", { store })}
      </h2>
      <p className="m-0 mt-1 text-[13.5px] text-muted">
        {t(confirmed ? "done.textConfirmed" : "done.text", { store })}
      </p>
      <ol className="m-0 mt-4 flex flex-col gap-2 p-0 ps-0">
        {NEXT_STEPS.map((k, i) => (
          <li key={k} className="flex gap-2 text-[13px]">
            <span
              className={cn(
                "grid size-6 shrink-0 place-items-center rounded-full border text-[11px]",
                i < current
                  ? "border-text bg-text text-bg"
                  : i === current
                    ? "border-red text-red"
                    : "border-line-hi",
              )}
            >
              {i < current ? <Icon name="check" size={12} strokeWidth={3} /> : i + 1}
            </span>
            <span>
              <strong className="block">{t(`done.next.${k}.b`, { store })}</strong>
              <span className="text-muted">
                {i < current
                  ? t("done.next.confirms.textDone")
                  : t(`done.next.${k}.text`, { day: dayWord })}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <p className="m-0 mt-4 rounded-md border border-warn-text/50 bg-warn-bg px-3 py-2 text-[12.5px]">
        {t("done.phone", { day: dayWord, store })}
      </p>
      <div className="mt-4 flex gap-2">
        <Link
          href={orderHref(placed.id)}
          className="inline-flex h-10 items-center rounded-md bg-red px-4 font-bold text-on-red no-underline"
          data-testid="follow-order"
        >
          {t("done.follow")}
        </Link>
        <Link
          href={ROUTES.market}
          className="inline-flex h-10 items-center rounded-md border border-line px-4 font-bold text-text no-underline"
        >
          {t("backToMarket")}
        </Link>
      </div>
    </div>
  );
}
