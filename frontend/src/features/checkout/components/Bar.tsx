"use client";

import { useLocale, useTranslations } from "next-intl";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { usePresence } from "@/components/motion";
import { Button, Icon, WindowBackdrop } from "@/components/ui";
import { formatDinars } from "@/lib/money";

import { articleCount } from "../flow";
import { ADDRESS_MIN } from "../rules";
import type { CheckoutCtx } from "./types";

export function Bar({
  c,
  busy,
  onConfirm,
}: {
  c: CheckoutCtx;
  busy: boolean;
  onConfirm: () => void;
}) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const { group, view, dispatch } = c;
  const { total, missing, blocked, step, next } = view;
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg">
      <div className="mx-auto flex w-[min(1100px,100%)] items-center gap-3 px-4 py-3">
        <span className="size-10 overflow-hidden rounded-md">
          <ProductPhoto
            url={group.lines[0]?.product.photo?.thumb_url}
            seed={group.lines[0]?.product.id ?? "x"}
            category={group.lines[0]?.product.category_code}
            className="size-full"
          />
        </span>
        <span className="min-w-0 flex-1 text-[13px]">
          <strong className="block truncate">
            {t("bar.items", { n: articleCount(group), store: group.store.name })}
          </strong>
          <span className="text-muted">{t("bar.toCourier")}</span>
        </span>
        <PriceTag amount={total !== null ? formatDinars(total, locale) : "—"} unit={t("dt")} />
        {missing && !blocked ? (
          <span
            className="max-w-[200px] text-[12px] leading-snug text-muted max-[640px]:hidden"
            data-testid="checkout-missing"
          >
            {t(`missing.${missing}`, { min: ADDRESS_MIN })}
          </span>
        ) : null}
        {step === "confirm" ? (
          <Button
            onClick={onConfirm}
            disabled={!view.canConfirm || busy || blocked}
            data-testid="checkout-confirm"
          >
            {t("confirm")} <Icon name="arrowRight" size={14} />
          </Button>
        ) : (
          <Button
            onClick={() => dispatch({ type: "open", step: next })}
            disabled={!view.canContinue || blocked}
            data-testid="checkout-next"
          >
            {next ? t("continue", { step: t(`steps.${next}.short`) }) : t("confirm")}{" "}
            <Icon name="arrowRight" size={14} />
          </Button>
        )}
      </div>
    </div>
  );
}

export function LeaveDialog({
  open,
  onLeave,
  onStay,
}: {
  open: boolean;
  onLeave: () => void;
  onStay: () => void;
}) {
  const t = useTranslations("checkout");
  const leaveAsk = usePresence(open);
  if (!leaveAsk.mounted) return null;
  return (
    <div
      {...leaveAsk.props}
      className="fixed inset-0 z-50 grid place-items-center p-4"
      role="dialog"
      aria-modal
      aria-label={t("leave.title")}
    >
      <WindowBackdrop className="bg-mask/70" />
      <div className="relative w-[min(420px,100%)] rounded-xl border border-line-hi bg-bg p-5 tl-win">
        <p className="m-0 font-display text-[18px] font-bold">{t("leave.title")}</p>
        <p className="m-0 mt-1 text-[13.5px] text-muted">{t("leave.text")}</p>
        <div className="mt-4 flex gap-2">
          <Button variant="secondary" onClick={onLeave}>
            {t("leave.throw")}
          </Button>
          <Button onClick={onStay}>{t("leave.stay")}</Button>
        </div>
      </div>
    </div>
  );
}
