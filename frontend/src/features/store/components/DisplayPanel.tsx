"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Icon } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

import { saveDisplay, storeProducts, type StorePage } from "../api";
import { BLOCKS, PINS_MAX, TINTS, type Block } from "../data";
import { blockOrder, moveBlock, togglePin } from "../rules";
import { ProductCard } from "./ProductCard";

type Any = Record<string, unknown>;
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Any) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const list = (v: unknown) => (Array.isArray(v) ? (v as Any[]) : []);

/**
 * "Affichage de la page" (drawing store-desktop, the owner's display panel): the tint, the blocks
 * of the showcase in order (up / down / hide), "À la une" (5 products at most). The facts record
 * is not here: the store can never touch it. Every change saves at once.
 */
export function DisplayPanel({ page, onSaved }: { page: StorePage; onSaved: () => void }) {
  const t = useTranslations("store.display");
  const errors = useTranslations("errors.codes");
  const p = page as unknown as Any;
  const names = Object.fromEntries(list(p.categories).map((c) => [str(c.code), c.name]));
  const [tint, setTint] = useState(str(p.tint_code) || "sable");
  const [order, setOrder] = useState<Block[]>(blockOrder(list(obj(p.showcase).blocks).map(String)));
  const [hidden, setHidden] = useState<Block[]>([]);
  const [pins, setPins] = useState<string[]>(list(obj(p.showcase).pinned).map((x) => str(x.id)));
  const [products, setProducts] = useState<Any[]>([]);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    const c = new AbortController();
    storeProducts(str(p.slug), { sort: "new" }, c.signal).then(
      (r) => setProducts(list((r as Any).items)),
      () => undefined,
    );
    return () => c.abort();
  }, [p.slug]);

  const save = async (body: Parameters<typeof saveDisplay>[0]) => {
    setNote(null);
    try {
      await saveDisplay(body);
      setNote(t("saved"));
      onSaved();
    } catch (e) {
      setNote(
        e instanceof ApiError && errors.has(e.code as never)
          ? errors(e.code as never)
          : t("failed"),
      );
    }
  };
  const visible = (o: Block[], h: Block[]) => o.filter((b) => !h.includes(b));

  return (
    <section
      className="rounded-xl border border-dashed border-line-hi bg-panel p-4"
      data-testid="store-display"
    >
      <div className="flex items-center gap-2">
        <p className="m-0 flex-1 font-mono text-[10.5px] tracking-[0.12em] text-red-text uppercase">
          {t("k")}
        </p>
        <span className="text-[12px] text-muted" role="status">
          {note ?? t("note")}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-5 max-[900px]:grid-cols-1">
        <div className="flex flex-col gap-4">
          <div>
            <p className="m-0 mb-1.5 font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
              {t("tint")}
            </p>
            <div className="flex gap-2" role="radiogroup" aria-label={t("tint")}>
              {TINTS.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={tint === k}
                  aria-label={k}
                  onClick={() => {
                    setTint(k);
                    void save({ tint_code: k });
                  }}
                  className={cn(
                    "size-[26px] rounded-full border-2 p-0",
                    tint === k
                      ? "border-text shadow-[inset_0_0_0_2px_var(--bg)]"
                      : "border-transparent",
                  )}
                  style={{
                    background: `linear-gradient(135deg, var(--tint-${k}), var(--tint-${k}-deep))`,
                  }}
                />
              ))}
            </div>
          </div>
          <div>
            <p className="m-0 mb-1.5 font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
              {t("blocks")}
            </p>
            <ol className="m-0 list-none p-0">
              {order.map((b, i) => (
                <li
                  key={b}
                  className="flex items-center gap-2 border-t border-line2 py-1.5 first:border-t-0"
                >
                  <span
                    className={cn(
                      "flex-1 text-[13px] font-bold",
                      hidden.includes(b) && "text-faint line-through",
                    )}
                  >
                    {t(`blockNames.${b}`)}
                  </span>
                  <button
                    type="button"
                    aria-label={t("up")}
                    disabled={i === 0}
                    onClick={() => {
                      const next = moveBlock(order, b, -1);
                      setOrder(next);
                      void save({ showcase_blocks: visible(next, hidden) });
                    }}
                    className="grid size-7 place-items-center rounded-sm border border-line bg-transparent text-text disabled:opacity-40"
                  >
                    <Icon name="chevronUpDown" size={12} />
                  </button>
                  <button
                    type="button"
                    aria-pressed={!hidden.includes(b)}
                    aria-label={t(hidden.includes(b) ? "show" : "hide")}
                    onClick={() => {
                      const h = hidden.includes(b) ? hidden.filter((x) => x !== b) : [...hidden, b];
                      setHidden(h);
                      void save({ showcase_blocks: visible(order, h) });
                    }}
                    className="grid size-7 place-items-center rounded-sm border border-line bg-transparent text-text"
                  >
                    <Icon name={hidden.includes(b) ? "eyeOff" : "eye"} size={12} />
                  </button>
                </li>
              ))}
            </ol>
            <p className="m-0 mt-1 text-[11px] text-faint">
              {t("blocksNote", { n: BLOCKS.length })}
            </p>
          </div>
        </div>
        <div>
          <p className="m-0 mb-1.5 font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
            {t("pins", { n: pins.length, max: PINS_MAX })}
          </p>
          <div className="grid max-h-[320px] grid-cols-3 gap-2 overflow-y-auto pe-1 max-[560px]:grid-cols-2">
            {products.map((it) => (
              <ProductCard
                key={str(it.id)}
                names={names}
                p={it}
                pinned={pins.includes(str(it.id))}
                onPin={() => {
                  const next = togglePin(pins, str(it.id));
                  setPins(next);
                  void save({ pinned_product_ids: next });
                }}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
