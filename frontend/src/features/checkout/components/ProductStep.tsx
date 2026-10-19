"use client";

import { useLocale, useTranslations } from "next-intl";

import { ProductPhoto } from "@/components/brand";
import { Icon } from "@/components/ui";
import { formatDinars } from "@/lib/money";
import { cn } from "@/lib/utils";

import { addToBasket, patchLine, removeLine, type StoreProduct } from "../api";
import { addableProducts } from "../flow";
import type { Axis, CheckoutCtx } from "./types";

export function ProductStep({
  c,
  axes,
  addOpen,
  onAddOpen,
  others,
  fail,
  clearError,
  reload,
}: {
  c: CheckoutCtx;
  axes: Record<string, Axis[]>;
  addOpen: boolean;
  onAddOpen: (open: boolean) => void;
  others: StoreProduct[] | null;
  fail: (e: unknown) => void;
  clearError: () => void;
  reload: () => Promise<unknown>;
}) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const { group, name, value } = c;
  const addable = (list: StoreProduct[]) =>
    addableProducts(
      list,
      group.lines.map((l) => l.product.id),
    );
  return (
    <div className="flex flex-col gap-3">
      {group.lines.map((l) => (
        <div key={l.id} className="flex gap-3 rounded-lg border border-line bg-bg p-3">
          <span className="size-16 shrink-0 overflow-hidden rounded-md">
            <ProductPhoto
              url={l.product.photo?.thumb_url}
              seed={l.product.id}
              category={l.product.category_code}
              className="size-full"
            />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-start gap-2">
              <strong className="flex-1 text-[14px]">{l.product.name}</strong>
              <span className="font-mono text-[13px]">
                {formatDinars(l.line_total, locale)} {t("dt")}
              </span>
              <button
                type="button"
                aria-label={t("removeLine")}
                className="border-0 bg-transparent text-muted"
                onClick={async () => {
                  await removeLine(l.id).catch(fail);
                  await reload();
                }}
              >
                <Icon name="close" size={14} />
              </button>
            </div>
            {(axes[l.product.id] ?? []).map((axis) => (
              <div
                key={axis.code}
                className="mt-2 flex flex-wrap items-center gap-1.5 text-[12.5px]"
              >
                <span
                  className={cn(
                    "w-16",
                    l.missing_options.includes(axis.code) ? "text-warn-text" : "text-muted",
                  )}
                >
                  {name(undefined, axis.code === "colour" ? t("colour") : t("size"))}
                </span>
                {axis.values.map((v) => {
                  const on = (l.options as Record<string, string> | null)?.[axis.code] === v.code;
                  return (
                    <button
                      key={v.code}
                      type="button"
                      disabled={!v.in_stock}
                      aria-pressed={on}
                      title={value(axis.code, v.code)}
                      onClick={async () => {
                        await patchLine(l.id, {
                          options: {
                            ...((l.options ?? {}) as Record<string, string>),
                            [axis.code]: v.code,
                          },
                        }).catch(fail);
                        await reload();
                      }}
                      className={cn(
                        axis.code === "colour"
                          ? "size-7 rounded-full border-2 p-0"
                          : "h-7 min-w-8 rounded-sm border px-2 font-mono text-[12px]",
                        on ? "border-text" : "border-line",
                        !v.in_stock && "line-through opacity-40",
                      )}
                      style={
                        axis.code === "colour" ? { background: v.hex ?? undefined } : undefined
                      }
                    >
                      {axis.code === "colour" ? (
                        <span className="sr-only">{value(axis.code, v.code)}</span>
                      ) : (
                        value(axis.code, v.code)
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
            <div className="mt-2 flex items-center gap-2 text-[12.5px]">
              <span className="w-16 text-muted">{t("quantity")}</span>
              <button
                type="button"
                aria-label={t("less")}
                className="size-7 rounded-sm border border-line bg-transparent text-text"
                disabled={l.quantity <= 1}
                onClick={async () => {
                  await patchLine(l.id, { quantity: l.quantity - 1 }).catch(fail);
                  await reload();
                }}
              >
                −
              </button>
              <span className="w-6 text-center font-mono">{l.quantity}</span>
              <button
                type="button"
                aria-label={t("more")}
                className="size-7 rounded-sm border border-line bg-transparent text-text"
                onClick={async () => {
                  await patchLine(l.id, { quantity: l.quantity + 1 }).catch(fail);
                  await reload();
                }}
              >
                +
              </button>
              {!l.in_stock ? <span className="text-red">{t("outOfStock")}</span> : null}
            </div>
          </div>
        </div>
      ))}
      <div>
        <button
          type="button"
          aria-expanded={addOpen}
          onClick={() => onAddOpen(!addOpen)}
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-dashed border-line-hi bg-transparent px-3 text-[13px] font-bold text-text"
          data-testid="checkout-add-other"
        >
          <Icon name="plus" size={14} strokeWidth={2.4} />
          {t("addOther", { store: group.store.name })}
        </button>
        {addOpen ? (
          <div
            className="mt-2 flex flex-col rounded-lg border border-line bg-bg p-1.5"
            data-testid="checkout-others"
          >
            {others === null ? null : addable(others).length === 0 ? (
              <p className="m-0 px-2 py-1.5 text-[12.5px] text-muted">
                {t("addNone", { store: group.store.name })}
              </p>
            ) : (
              addable(others).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="flex w-full items-center gap-2.5 rounded-md border-0 bg-transparent px-2 py-1.5 text-start text-text hover:bg-panel2"
                  onClick={async () => {
                    clearError();
                    try {
                      await addToBasket(p.id);
                      onAddOpen(false);
                      c.dispatch({ type: "open", step: "product" });
                      await reload();
                    } catch (e) {
                      fail(e);
                    }
                  }}
                >
                  <span className="size-9 shrink-0 overflow-hidden rounded-md">
                    <ProductPhoto
                      url={p.photos[0]?.thumb_url ?? p.photos[0]?.url}
                      seed={p.id}
                      category={p.category_code}
                      className="size-full"
                    />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-bold">{p.name}</span>
                  <span className="font-mono text-[13px] font-bold">
                    {formatDinars(p.promo_price ?? p.price, locale)} {t("dt")}
                  </span>
                </button>
              ))
            )}
          </div>
        ) : null}
      </div>
      <p className="m-0 text-[12px] text-muted">{t("oneStore")}</p>
    </div>
  );
}
