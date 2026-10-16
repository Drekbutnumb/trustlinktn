"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { ProductPhoto } from "@/components/brand";
import { Button, Icon } from "@/components/ui";
import { formatDinars } from "@/lib/money";
import { cn } from "@/lib/utils";

import {
  draftText,
  productEvents,
  removePhoto,
  reorderPhotos,
  type Product,
  type ProductEvents,
} from "../api";
import {
  addGuideColumn,
  addGuideRow,
  addValue,
  dropGuideColumn,
  dropGuideRow,
  freeCells,
  guideReady,
  movePhoto,
  setGuideCell,
  startGuide,
  type Guide,
  type Line,
} from "../tools";

/**
 * The product window's extras (holes 2026-10-16; drawing dashboard-desktop, product window): the
 * photos in order (cover, drag), the note for a used item, the history, the size guide, the free
 * option of a general product, the store's own lines, the assistant's draft. Each part saves
 * through the window's own savers; nothing here publishes.
 */

const K = "mb-1.5 block font-mono text-[11px] tracking-[0.12em] text-muted uppercase";
const INPUT = "h-10 w-full rounded-md border border-line bg-input px-3 text-[14px] text-text";
const SMALL =
  "h-7 rounded-md border border-line bg-transparent px-2 text-[12px] font-bold text-text";

type Photo = Product["photos"][number];

/* ---- the photos: cover, order, remove ---- */

export function PhotoTiles({
  productId,
  photos,
  slots,
  onProduct,
  onFail,
  onFiles,
}: {
  productId: string | null;
  photos: Photo[];
  slots: number;
  onProduct: (p: Product) => void;
  onFail: (e: unknown) => void;
  onFiles: (files: FileList | null) => void;
}) {
  const t = useTranslations("catalogue.editor");
  const tx = useTranslations("catalogue.editor.extras");
  const [dragging, setDragging] = useState<string | null>(null);
  const ids = photos.map((p) => p.id);

  const order = async (next: string[]) => {
    if (!productId || next.join() === ids.join()) return;
    try {
      onProduct(await reorderPhotos(productId, next));
    } catch (e) {
      onFail(e);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-end gap-2.5" data-testid="photo-tiles">
        {Array.from({ length: slots }, (_, i) => photos[i] ?? null).map((p, i) =>
          p ? (
            <div
              key={p.id}
              draggable
              onDragStart={(e) => {
                setDragging(p.id);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragEnd={() => setDragging(null)}
              onDragOver={(e) => {
                if (dragging) e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragging && dragging !== p.id) void order(movePhoto(ids, dragging, i));
                setDragging(null);
              }}
              className={cn("flex w-28 flex-col gap-1", dragging === p.id ? "opacity-50" : "")}
              data-testid="photo-tile"
            >
              <span className="relative block h-36 w-28 cursor-grab overflow-hidden rounded-md border border-line">
                <ProductPhoto url={p.thumb_url ?? p.url} seed={p.id} className="size-full" />
                {i === 0 ? (
                  <span className="absolute top-1.5 left-1.5 rounded-xs bg-mask/70 px-1.5 font-mono text-[10px] text-on-photo uppercase">
                    {t("cover")}
                  </span>
                ) : null}
                <button
                  type="button"
                  title={t("removePhoto")}
                  aria-label={t("removePhoto")}
                  onClick={async () => {
                    if (!productId) return;
                    try {
                      onProduct(await removePhoto(productId, p.id));
                    } catch (e) {
                      onFail(e);
                    }
                  }}
                  className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full border-0 bg-mask/70 p-0 text-on-photo"
                >
                  <Icon name="close" size={11} />
                </button>
              </span>
              {i > 0 ? (
                <button
                  type="button"
                  className={cn(SMALL, "w-full px-1 text-[11px]")}
                  aria-label={tx("coverAria", { n: i + 1 })}
                  onClick={() => void order(movePhoto(ids, p.id, 0))}
                  data-testid="photo-cover"
                >
                  {tx("cover")}
                </button>
              ) : null}
            </div>
          ) : (
            <label
              key={`empty-${i}`}
              className="grid h-36 w-28 cursor-pointer place-items-center rounded-md border border-dashed border-line-hi text-[22px] text-muted"
            >
              +<span className="sr-only">{t("addPhoto")}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                data-testid="photo-input"
                onChange={(e) => {
                  onFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
          ),
        )}
      </div>
      {photos.length > 1 ? (
        <p className="m-0 mt-2 text-[12px] text-muted">{tx("dragHint")}</p>
      ) : null}
    </>
  );
}

export function UsedNote() {
  const tx = useTranslations("catalogue.editor.extras.used");
  return (
    <p
      className="m-0 mt-3 flex gap-2.5 rounded-lg border border-warn-text bg-bg px-3 py-2.5 text-[13px] leading-normal"
      data-testid="used-note"
    >
      <Icon name="picture" size={15} className="mt-0.5 shrink-0 text-warn-text" />
      <span>
        <strong>{tx("b")}</strong> {tx("text")}
      </span>
    </p>
  );
}

/* ---- the history ---- */

const EVENT_KINDS = [
  "added",
  "submitted",
  "published",
  "price_changed",
  "promo_started",
  "promo_ended",
  "sold_out",
  "back_in_stock",
  "paused",
  "resumed",
  "removed",
  "approved",
  "refused",
] as const;

export function HistoryPanel({ productId }: { productId: string }) {
  const tx = useTranslations("catalogue.editor.extras.history");
  const format = useFormatter();
  const locale = useLocale();
  const [page, setPage] = useState<ProductEvents | null>(null);
  useEffect(() => {
    const c = new AbortController();
    productEvents(productId, null, c.signal).then(setPage, () =>
      setPage({ items: [], next_cursor: null }),
    );
    return () => c.abort();
  }, [productId]);
  const more = async () => {
    if (!page?.next_cursor) return;
    const next = await productEvents(productId, page.next_cursor).catch(() => null);
    if (next) setPage({ items: [...page.items, ...next.items], next_cursor: next.next_cursor });
  };
  if (!page) return null;
  return (
    <section data-testid="product-history">
      <span className={K}>{tx("k")}</span>
      {page.items.length === 0 ? (
        <p className="m-0 text-[13px] text-muted">{tx("none")}</p>
      ) : (
        <ol className="m-0 list-none divide-y divide-line2 p-0 text-[13px]">
          {page.items.map((e) => {
            const d = (e.data ?? {}) as { old?: string; new?: string; reason?: string };
            const kind = (EVENT_KINDS as readonly string[]).includes(e.kind)
              ? (e.kind as (typeof EVENT_KINDS)[number])
              : null;
            return (
              <li key={e.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2">
                <span className="w-32 shrink-0 font-mono text-[11.5px] text-muted">
                  {format.dateTime(new Date(e.created_at), {
                    day: "2-digit",
                    month: "2-digit",
                    year: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
                <span className="min-w-0 flex-1">
                  {kind
                    ? tx(`kinds.${kind}`, {
                        old: d.old != null ? formatDinars(d.old, locale) : "—",
                        new: d.new != null ? formatDinars(d.new, locale) : "—",
                      })
                    : e.kind}
                  {d.reason ? (
                    <span className="block text-[12px] text-muted">
                      {tx("reason", { reason: d.reason })}
                    </span>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {page.next_cursor ? (
        <Button size="sm" variant="secondary" className="mt-2" onClick={() => void more()}>
          {tx("more")}
        </Button>
      ) : null}
    </section>
  );
}

/* ---- the size guide ---- */

export function SizeGuideEditor({
  value,
  sizes,
  onChange,
}: {
  value: Guide | null;
  sizes: string[];
  onChange: (guide: Guide | null) => void;
}) {
  const tx = useTranslations("catalogue.editor.extras.guide");
  const [guide, setGuide] = useState<Guide | null>(value);
  const edit = (next: Guide) => {
    setGuide(next);
    if (guideReady(next)) onChange(next);
  };
  const on = guide !== null;
  return (
    <div className="mt-4 border-t border-line2 pt-3" data-testid="size-guide">
      <label className="flex cursor-pointer items-start gap-3">
        <span className="min-w-0 flex-1">
          <strong className="block text-[13.5px]">{tx("k")}</strong>
          <span className="text-[12.5px] text-muted">{tx("sub")}</span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={tx("k")}
          onClick={() => {
            if (on) {
              setGuide(null);
              onChange(null);
            } else
              edit(startGuide([tx("col0"), tx("col1"), tx("col2"), tx("col3")], sizes, tx("unit")));
          }}
          className={cn(
            "relative h-6 w-10 shrink-0 rounded-full border border-line-hi",
            on ? "bg-green" : "bg-panel2",
          )}
          data-testid="size-guide-switch"
        >
          <span
            className={cn(
              "absolute top-[2px] size-[18px] rounded-full bg-text transition-[inset-inline-start] duration-normal",
              on ? "start-[18px]" : "start-[2px]",
            )}
          />
        </button>
      </label>
      {guide ? (
        <div className="mt-2 overflow-x-auto rounded-lg border border-line bg-bg p-2.5">
          <table className="border-collapse font-mono text-[12px]">
            <thead>
              <tr>
                {guide.columns.map((c, ci) => (
                  <th key={ci} className="p-0.5 text-start font-normal">
                    <span className="flex items-center gap-0.5">
                      <input
                        value={c}
                        onChange={(e) => edit(setGuideCell(guide, -1, ci, e.target.value))}
                        aria-label={tx("columnAria", { n: ci + 1 })}
                        className="h-8 w-24 rounded-sm border border-line bg-input px-1.5 font-bold text-text"
                      />
                      {ci > 0 && guide.columns.length > 2 ? (
                        <button
                          type="button"
                          aria-label={tx("dropColumn", { n: ci + 1 })}
                          onClick={() => edit(dropGuideColumn(guide, ci))}
                          className="grid size-6 place-items-center border-0 bg-transparent p-0 text-muted"
                        >
                          <Icon name="close" size={10} />
                        </button>
                      ) : null}
                    </span>
                  </th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {guide.rows.map((r, ri) => (
                <tr key={ri}>
                  {r.map((cell, ci) => (
                    <td key={ci} className="p-0.5">
                      <input
                        value={cell}
                        onChange={(e) => edit(setGuideCell(guide, ri, ci, e.target.value))}
                        aria-label={tx("cellAria", { row: ri + 1, col: ci + 1 })}
                        className={cn(
                          "h-8 w-24 rounded-sm border border-line bg-input px-1.5 text-text",
                          ci === 0 && "font-bold",
                        )}
                      />
                    </td>
                  ))}
                  <td className="p-0.5">
                    <button
                      type="button"
                      aria-label={tx("dropRow", { n: ri + 1 })}
                      onClick={() => edit(dropGuideRow(guide, ri))}
                      className="grid size-6 place-items-center border-0 bg-transparent p-0 text-muted"
                    >
                      <Icon name="close" size={10} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" className={SMALL} onClick={() => edit(addGuideRow(guide))}>
              {tx("addRow")}
            </button>
            <button
              type="button"
              className={SMALL}
              onClick={() => edit(addGuideColumn(guide, tx("newColumn")))}
            >
              {tx("addColumn")}
            </button>
            <span className="flex-1" />
            <input
              value={guide.unit ?? ""}
              onChange={(e) => edit({ ...guide, unit: e.target.value.slice(0, 8) || null })}
              aria-label={tx("unitAria")}
              className="h-7 w-16 rounded-sm border border-line bg-input px-1.5 font-mono text-[12px] text-text"
            />
          </div>
          {!guideReady(guide) ? (
            <p className="m-0 mt-1.5 text-[11.5px] text-warn-text">{tx("notReady")}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/* ---- the free option of a general product ---- */

type Free = { name: string; values: string[] };
type Cell = { options: Record<string, string>; stock: number };

export function FreeOptionEditor({
  value,
  cells,
  onOption,
  onCells,
}: {
  value: Free | null;
  cells: Cell[];
  onOption: (next: Free | null) => void;
  onCells: (next: Cell[]) => void;
}) {
  const tx = useTranslations("catalogue.editor.extras.free");
  const [name, setName] = useState(value?.name ?? "");
  const [values, setValues] = useState<string[]>(value?.values ?? []);
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(value !== null);
  const send = (n: string, v: string[]) => {
    if (n.trim() && v.length) onOption({ name: n.trim(), values: v });
  };
  if (!open)
    return (
      <div
        className="mt-4 rounded-lg border border-dashed border-line-hi p-3"
        data-testid="free-option"
      >
        <span className={K}>{tx("k")}</span>
        <p className="m-0 text-[12.5px] text-muted">{tx("sub")}</p>
        <Button size="sm" variant="secondary" className="mt-2" onClick={() => setOpen(true)}>
          {tx("on")}
        </Button>
      </div>
    );
  return (
    <div className="mt-4 rounded-lg border border-line p-3" data-testid="free-option">
      <span className={K}>{tx("k")}</span>
      <div className="flex flex-wrap gap-2">
        <input
          value={name}
          onChange={(e) => {
            setName(e.target.value.slice(0, 40));
            send(e.target.value.slice(0, 40), values);
          }}
          placeholder={tx("namePh")}
          aria-label={tx("nameAria")}
          className={cn(INPUT, "min-w-52 flex-1")}
          data-testid="free-name"
        />
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const next = addValue(values, draft);
            if (next === values) return;
            setValues(next);
            setDraft("");
            send(name, next);
            onCells(freeCells(next, cells));
          }}
        >
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={tx("valuePh")}
            aria-label={tx("valueAria")}
            className={cn(INPUT, "w-44")}
            data-testid="free-value"
          />
          <Button type="submit" variant="secondary" size="sm" className="h-10">
            {tx("add")}
          </Button>
        </form>
      </div>
      {values.length ? (
        <>
          <span className={cn(K, "mt-3")}>{tx("stockK")}</span>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {freeCells(values, cells).map((c) => {
              const v = c.options.free ?? "";
              return (
                <li
                  key={v}
                  className="flex items-center gap-1.5 rounded-md border border-line px-2 py-1"
                >
                  <strong className="text-[12.5px]">{v}</strong>
                  <input
                    type="number"
                    min={0}
                    value={c.stock}
                    aria-label={tx("stockAria", { v })}
                    onChange={(e) =>
                      onCells(
                        freeCells(values, cells).map((x) =>
                          x.options.free === v
                            ? { ...x, stock: Math.max(0, Math.floor(Number(e.target.value))) }
                            : x,
                        ),
                      )
                    }
                    className="h-8 w-16 rounded-md border border-line bg-input px-2 text-center font-mono text-text"
                  />
                  <button
                    type="button"
                    aria-label={tx("remove", { v })}
                    onClick={() => {
                      const next = values.filter((x) => x !== v);
                      setValues(next);
                      // an option has values: without any, it is taken off
                      if (next.length) send(name, next);
                      else onOption(null);
                      onCells(freeCells(next, cells));
                    }}
                    className="grid size-6 place-items-center border-0 bg-transparent p-0 text-muted"
                  >
                    <Icon name="close" size={10} />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
      <button
        type="button"
        className={cn(SMALL, "mt-3")}
        onClick={() => {
          setOpen(false);
          setName("");
          setValues([]);
          onOption(null);
          onCells([]);
        }}
      >
        {tx("drop")}
      </button>
    </div>
  );
}

/* ---- the store's own lines ---- */

/** The lines as typed (the window keeps them; only complete ones are sent: `completeLines`). */
export function ExtraLinesEditor({
  lines,
  onLines,
}: {
  lines: Line[];
  onLines: (next: Line[]) => void;
}) {
  const tx = useTranslations("catalogue.editor.extras.lines");
  const edit = onLines;
  if (lines.length === 0) return null;
  return (
    <div className="mt-2 flex flex-col gap-1.5" data-testid="extra-lines">
      {lines.map((l, i) => (
        <div key={i} className="flex items-center gap-2">
          <input
            value={l.label}
            onChange={(e) =>
              edit(
                lines.map((x, k) => (k === i ? { ...x, label: e.target.value.slice(0, 60) } : x)),
              )
            }
            placeholder={tx("namePh")}
            aria-label={tx("nameAria")}
            className={cn(INPUT, "w-40")}
          />
          <input
            value={l.value}
            onChange={(e) =>
              edit(
                lines.map((x, k) => (k === i ? { ...x, value: e.target.value.slice(0, 200) } : x)),
              )
            }
            placeholder={tx("valuePh")}
            aria-label={tx("valueAria")}
            className={cn(INPUT, "flex-1")}
          />
          <button
            type="button"
            aria-label={tx("drop")}
            onClick={() => edit(lines.filter((_, k) => k !== i))}
            className="grid size-7 shrink-0 place-items-center border-0 bg-transparent p-0 text-muted"
          >
            <Icon name="close" size={11} />
          </button>
        </div>
      ))}
    </div>
  );
}

/* ---- the assistant's draft ---- */

export function DraftButton({
  name,
  notes,
  onDraft,
}: {
  name: string;
  notes: string;
  onDraft: (text: string) => void;
}) {
  const tx = useTranslations("catalogue.editor.extras.draft");
  const [busy, setBusy] = useState(false);
  const [say, setSay] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setSay(null);
          if (!name.trim()) return setSay(tx("needName"));
          setBusy(true);
          try {
            const out = await draftText(name.trim().slice(0, 120), notes.slice(0, 1000) || null);
            if (out.caption.trim()) onDraft(out.caption.trim());
            else setSay(tx("failed"));
          } catch {
            setSay(tx("failed"));
          } finally {
            setBusy(false);
          }
        }}
        className="inline-flex h-7 items-center gap-1.5 rounded-full border border-dashed border-line-hi bg-transparent px-2.5 text-[12px] font-bold text-text"
        data-testid="draft-write"
      >
        <Icon name="pencil" size={12} />
        {busy ? tx("writing") : tx("write")}
      </button>
      {say ? <span className="text-[12px] text-muted">{say}</span> : null}
    </span>
  );
}
