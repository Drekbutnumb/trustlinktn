"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

import { ProductPhoto } from "@/components/brand";
import { Button, Icon, WindowBackdrop } from "@/components/ui";
import { Link } from "@/i18n";
import { ApiError } from "@/lib/api";
import { uploadMedia } from "@/lib/api/uploads";
import { groupGovernorates } from "@/lib/governorates";
import { formatDinars } from "@/lib/money";
import { productHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  addPhoto,
  createProduct,
  getProduct,
  getStoreReference,
  limitOf,
  patchProduct,
  publish,
  putVariants,
  type Product,
  type ProductPatch,
  type Reference,
} from "../api";
import { MISSING, STATUSES, TIPS, WARRANTIES, type ProductStatus, DELIVERY_TERMS } from "../data";
import {
  axesFor,
  gridOf,
  keepChosen,
  setCell,
  stepDone,
  STEPS,
  TAGS_MIN,
  totalStock,
  type Cell,
  type Step,
} from "../rules";
import { completeLines, isUsed, type Line } from "../tools";
import {
  DraftButton,
  ExtraLinesEditor,
  FreeOptionEditor,
  HistoryPanel,
  PhotoTiles,
  SizeGuideEditor,
  UsedNote,
} from "./EditorExtras";

type Names = { fr: string; ar: string; en: string };
type Governorate = { code: string; name: Names };
type Fact = { field: string | null; label: string; value: string };
type When = "now" | "later" | "draft";

const SAVE_DELAY = 800;
const PHOTO_SLOTS = 5;

/**
 * The product window (docs/design/dashboard-desktop.dc.html, view product; build map section 6): eight
 * steps on the left with the sheet's completeness, the step in the middle, what the buyer will see on
 * the right. Everything saves itself as a draft (PATCH 0.8 s after the last change, the stock grid with
 * one PUT); nothing is visible until "Publier". A sensitive category waits for a moderator.
 */
export function ProductEditor({
  id,
  reference,
  onClose,
  onCreated,
  prefill,
}: {
  id: string;
  reference: Reference;
  onClose: () => void;
  onCreated: (id: string) => void;
  /** A new product's first words ("Créer ce produit" of the Marché tab): saved as a draft. */
  prefill?: { name?: string; hashtags?: string[] };
}) {
  const t = useTranslations("catalogue.editor");
  const tx = useTranslations("catalogue.editor.extras");
  const errors = useTranslations("errors.codes");
  const locale = useLocale();
  const name = (n: Names | undefined, code: string) =>
    n ? (n[locale as keyof Names] ?? n.fr) : code;
  const [given] = useState<ProductPatch>(() =>
    id === "new" && prefill
      ? {
          ...(prefill.name ? { name: prefill.name } : {}),
          ...(prefill.hashtags?.length ? { hashtags: prefill.hashtags } : {}),
        }
      : {},
  );

  const [product, setProduct] = useState<Product | null>(null);
  const [step, setStep] = useState<Step>(Object.keys(given).length ? "base" : "photos");
  const [history, setHistory] = useState(false);
  // the store's own lines as typed (only complete ones are sent), the assistant's draft shown
  const [extras, setExtras] = useState<Line[]>([]);
  const [aiDraft, setAiDraft] = useState(false);
  const [form, setForm] = useState<ProductPatch>(() => ({
    category_code: reference.categories[0]?.code,
    ...given,
  }));
  const [cells, setCells] = useState<Cell[]>([]);
  const [rows, setRows] = useState<string[]>([]);
  const [cols, setCols] = useState<string[]>([]);
  const [tag, setTag] = useState("");
  const [when, setWhen] = useState<When>("now");
  const [releaseAt, setReleaseAt] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  // "Publier" refused for what is missing: said by name while something is, gone once complete
  const [incomplete, setIncomplete] = useState(false);
  // "Publier" went through: what it became (online, scheduled, with a moderator), said at once
  const [publishedAs, setPublishedAs] = useState<string | null>(null);
  const [governorates, setGovernorates] = useState<Governorate[]>([]);
  // a prefilled new product is sent at once (the draft is made with its words)
  const dirty = useRef<Set<keyof ProductPatch>>(
    new Set(Object.keys(given) as (keyof ProductPatch)[]),
  );
  const gridDirty = useRef(false);
  const creating = useRef<Promise<string> | null>(null);
  // The draft this window made itself: the address then names it, but it is not loaded again
  // (that would overwrite what is being typed).
  const made = useRef<string | null>(null);
  const productId = product?.id ?? null;

  const fail = useCallback(
    (e: unknown) =>
      setError(
        e instanceof ApiError && errors.has(e.code as never)
          ? errors(e.code as never)
          : t("failed"),
      ),
    [errors, t],
  );

  // Load the product (or wait: a new one is made at the first change).
  useEffect(() => {
    const c = new AbortController();
    getStoreReference(c.signal).then(
      (r) => setGovernorates(r.governorates as Governorate[]),
      () => undefined,
    );
    if (id !== "new" && id !== made.current)
      getProduct(id, c.signal).then(
        (p) => {
          setProduct(p);
          setForm(formOf(p));
          setCells(
            p.variants.map((v) => ({
              options: v.options as Record<string, string>,
              stock: v.stock,
            })),
          );
          const axes = p.option_axes;
          setRows(unique(p.variants.map((v) => (v.options as Record<string, string>)[axes[0]])));
          setCols(unique(p.variants.map((v) => (v.options as Record<string, string>)[axes[1]])));
          setMissing(p.missing);
          setExtras(p.extra_lines.map((l) => ({ label: l.label, value: l.value })));
        },
        (e: unknown) => {
          if (!c.signal.aborted) fail(e);
        },
      );
    return () => c.abort();
  }, [id, fail]);

  /** The product's id, making the draft first if needed (the window's first change). */
  const ensure = useCallback(async (): Promise<string> => {
    if (productId) return productId;
    if (!creating.current) {
      creating.current = createProduct(form.category_code ?? "other").then((p) => {
        made.current = p.id;
        setProduct(p);
        setMissing(p.missing);
        onCreated(p.id);
        return p.id;
      });
    }
    return creating.current;
  }, [productId, form.category_code, onCreated]);

  const change = (patch: ProductPatch) => {
    setForm((f) => ({ ...f, ...patch }));
    for (const k of Object.keys(patch)) dirty.current.add(k as keyof ProductPatch);
    setError(null);
  };

  const category = reference.categories.find((c) => c.code === form.category_code);
  const formKind = category?.form ?? "general";
  const axes = axesFor(formKind, form.type_code ?? null);
  const axisRef = (code: string) => reference.option_axes.find((a) => a.code === code);
  const savedAxes = product?.option_axes ?? [];
  const axesKey = axes.join(",");

  // The latest values for the savers below, so their timers never restart on unrelated renders.
  const latest = useRef({ form, cells, axes, savedAxes, ensure, fail });
  useEffect(() => {
    latest.current = { form, cells, axes, savedAxes, ensure, fail };
  });

  /** Sends the fields that changed (PATCH); also called before publishing or closing. */
  const saveFields = useCallback(async () => {
    const keys = [...dirty.current];
    if (keys.length === 0) return;
    dirty.current.clear();
    const { form: now, ensure: make, fail: oops } = latest.current;
    const body: ProductPatch = {};
    for (const k of keys) (body as Record<string, unknown>)[k] = now[k];
    setSaving(true);
    try {
      const pid = await make();
      const out = await patchProduct(pid, body);
      setProduct(out);
      setMissing(out.missing);
    } catch (e) {
      oops(e);
    } finally {
      setSaving(false);
    }
  }, []);

  /** Sends the stock grid (the axes first when they changed); also called before publishing. */
  const saveGrid = useCallback(async () => {
    if (!gridDirty.current) return;
    gridDirty.current = false;
    // the free option first: its values are the grid's (the server drops cells that do not fit)
    if (dirty.current.has("free_option")) await saveFields();
    const {
      form: now,
      cells: next,
      axes: gridAxes,
      savedAxes: saved,
      ensure: make,
      fail: oops,
    } = latest.current;
    try {
      const pid = await make();
      if (JSON.stringify(saved) !== JSON.stringify(gridAxes)) {
        await patchProduct(pid, { option_axes: gridAxes });
      }
      const out = await putVariants(
        pid,
        (gridAxes.length || now.free_option ? next : next.slice(-1)).map((c) => ({
          options: c.options,
          stock: c.stock,
        })),
      );
      setProduct(out);
      setMissing(out.missing);
    } catch (e) {
      oops(e);
    }
  }, [saveFields]);

  // Autosave: the fields 0.8 s after the last change, the grid 0.7 s after.
  useEffect(() => {
    if (dirty.current.size === 0) return;
    const timer = window.setTimeout(() => void saveFields(), SAVE_DELAY);
    return () => window.clearTimeout(timer);
  }, [form, saveFields]);
  useEffect(() => {
    if (!gridDirty.current) return;
    const timer = window.setTimeout(() => void saveGrid(), SAVE_DELAY - 100);
    return () => window.clearTimeout(timer);
  }, [cells, axesKey, saveGrid]);

  /** Nothing typed is lost: what waits for its timer is sent first. */
  const flush = useCallback(async () => {
    await saveFields();
    await saveGrid();
  }, [saveFields, saveGrid]);
  const close = useCallback(() => {
    void flush().finally(onClose);
  }, [flush, onClose]);

  /** A change of the grid: kept here at once, sent 0.7 s after the last change (like the fields). */
  const editCells = (next: Cell[]) => {
    setCells(next);
    gridDirty.current = true;
    setError(null);
  };

  const addFiles = async (files: FileList | null) => {
    for (const file of Array.from(files ?? []).slice(0, PHOTO_SLOTS)) {
      try {
        const pid = await ensure();
        const media = await uploadMedia(file);
        const out = await addPhoto(pid, media.id);
        setProduct(out);
        setMissing(out.missing);
      } catch (e) {
        fail(e);
      }
    }
  };

  const doPublish = async () => {
    setError(null);
    setIncomplete(false);
    setPublishedAs(null);
    try {
      await flush();
      const pid = await ensure();
      if (when === "draft") return onClose();
      const out = await publish(
        pid,
        when === "later" && releaseAt ? new Date(releaseAt).toISOString() : null,
      );
      setProduct(out);
      setMissing(out.missing);
      setPublishedAs(out.status);
    } catch (e) {
      if (e instanceof ApiError && e.code === "product_incomplete") {
        const d = (e.details ?? {}) as { missing?: string[] };
        setMissing(d.missing ?? missing);
        setIncomplete(true);
      } else fail(e);
    }
  };
  const missingWords = missing
    .map((m) =>
      (MISSING as readonly string[]).includes(m)
        ? t(`missingCodes.${m as (typeof MISSING)[number]}`)
        : m,
    )
    .join(", ");

  const facts = (form.facts ?? []) as Fact[];
  const editorState = {
    photos: product?.photos.length ?? 0,
    name: form.name ?? "",
    typeCode: form.type_code ?? null,
    axes,
    cells: axes.length || form.free_option ? cells : cells.slice(-1),
    price: String(form.price ?? ""),
    description: form.description ?? "",
    hashtags: form.hashtags ?? [],
  };
  const si = STEPS.indexOf(step);
  const fields = reference.fields.filter(
    (f) => f.category_codes.length === 0 || f.category_codes.includes(form.category_code ?? ""),
  );
  const status: ProductStatus = (STATUSES as readonly string[]).includes(product?.status ?? "")
    ? (product?.status as ProductStatus)
    : "draft";
  // the history replaces the step in the middle while it is open
  const shown: Step | null = history && productId ? null : step;
  /** The store's own lines: kept as typed, the complete ones sent with the autosave. */
  const editExtras = (next: Line[]) => {
    const before = JSON.stringify(completeLines(extras));
    setExtras(next);
    const now = completeLines(next);
    if (JSON.stringify(now) !== before) change({ extra_lines: now });
  };
  /** What the assistant writes from (never the buyer's data: the sheet the store filled). */
  const draftNotes = [
    name(category?.name, form.category_code ?? ""),
    reference.types.find((ty) => ty.code === form.type_code)?.name
      ? name(reference.types.find((ty) => ty.code === form.type_code)?.name, "")
      : "",
    name(reference.conditions.find((c) => c.code === (form.condition_code ?? "new"))?.name, ""),
    ...facts.filter((f) => f.value.trim()).map((f) => `${f.label}: ${f.value}`),
  ]
    .filter(Boolean)
    .join(" · ");
  const sizeNames =
    formKind === "fashion" && axes[1]
      ? cols.map((c) => name(axisRef(axes[1])?.values.find((v) => v.code === c)?.name, c))
      : [];

  return (
    <div className="fixed inset-0 z-60 grid place-items-center p-6 max-[760px]:p-0" onClick={close}>
      <WindowBackdrop className="bg-mask/70" />
      <div
        role="dialog"
        aria-modal
        aria-label={t("aria")}
        data-testid="product-editor"
        onClick={(e) => e.stopPropagation()}
        className="relative grid h-[min(860px,100%)] w-[min(1240px,100%)] grid-cols-[200px_minmax(0,1fr)_340px] overflow-hidden rounded-xl border border-line-hi bg-bg shadow-lg tl-win max-[1100px]:grid-cols-[180px_minmax(0,1fr)] max-[760px]:grid-cols-1 max-[760px]:grid-rows-[auto_minmax(0,1fr)] max-[760px]:tl-sheet"
      >
        {/* left: the steps and the completeness */}
        <nav
          aria-label={t("stepsAria")}
          className="flex flex-col gap-1 border-e border-line bg-panel p-3 max-[760px]:flex-row max-[760px]:items-center max-[760px]:overflow-x-auto max-[760px]:border-e-0 max-[760px]:border-b max-[760px]:p-2"
        >
          <p className="m-0 font-mono text-[11px] tracking-[0.12em] text-warn-text uppercase max-[760px]:hidden">
            {id === "new" && !product ? t("newK") : t(`status.${status}`)}
          </p>
          <strong className="mb-2 truncate font-display text-[17px] max-[760px]:hidden">
            {form.name || t("newTitle")}
          </strong>
          {STEPS.map((s, i) => (
            <button
              key={s}
              type="button"
              aria-current={shown === s ? "step" : undefined}
              onClick={() => {
                setStep(s);
                setHistory(false);
              }}
              className={cn(
                "flex h-9 shrink-0 items-center gap-2 rounded-md border px-2 text-start text-[13px] font-bold",
                shown === s
                  ? "border-warn-text bg-panel2 text-text"
                  : "border-transparent bg-transparent text-text-soft",
              )}
            >
              <span
                className={cn(
                  "grid size-5 place-items-center rounded-full text-[11px]",
                  stepDone(s, editorState) ? "bg-green text-bg" : "border border-line-hi",
                )}
              >
                {stepDone(s, editorState) ? <Icon name="check" size={11} strokeWidth={3} /> : i + 1}
              </span>
              {t(`steps.${s}.nav`)}
            </button>
          ))}
          {productId ? (
            <button
              type="button"
              aria-pressed={history}
              onClick={() => setHistory((h) => !h)}
              className={cn(
                "mt-1 flex h-9 shrink-0 items-center gap-2 rounded-md border px-2 text-start text-[13px] font-bold",
                history
                  ? "border-warn-text bg-panel2 text-text"
                  : "border-dashed border-line-hi bg-transparent text-text-soft",
              )}
              data-testid="editor-history"
            >
              <Icon name="clock" size={13} />
              {history ? tx("history.close") : tx("history.open")}
            </button>
          ) : null}
          <span className="flex-1 max-[760px]:hidden" />
          <p
            className="m-0 shrink-0 font-display text-[22px] font-bold max-[760px]:ms-2 max-[760px]:text-[15px]"
            data-testid="editor-completeness"
          >
            {product?.completeness ?? 0} %{" "}
            <span className="text-[12px] font-normal text-muted">{t("complete")}</span>
          </p>
          <span className="mt-1 h-1.5 overflow-hidden rounded-full bg-line max-[760px]:hidden">
            <span
              className="block h-full bg-warn-text"
              style={{ width: `${product?.completeness ?? 0}%` }}
            />
          </span>
          {missing.length > 0 ? (
            <p className="m-0 mt-2 text-[11.5px] leading-[1.45] text-muted max-[760px]:hidden">
              {t("missing", { list: missingWords })}
            </p>
          ) : null}
        </nav>

        {/* middle: the step */}
        <div className="flex min-h-0 flex-col bg-panel">
          <header className="relative border-b border-line px-5 py-3.5 pe-14">
            {shown ? (
              <>
                <h2 className="m-0 font-display text-[19px]">
                  <span className="me-2 font-mono text-[12px] text-warn-text">0{si + 1}</span>
                  {t(`steps.${step}.title`)}
                </h2>
                <p className="m-0 mt-0.5 text-[12.5px] text-muted">{t(`steps.${step}.sub`)}</p>
              </>
            ) : (
              <h2 className="m-0 font-display text-[19px]">{tx("history.open")}</h2>
            )}
            <button
              type="button"
              aria-label={t("close")}
              onClick={close}
              className="absolute top-3 right-3 hidden size-8 place-items-center rounded-md border border-line bg-transparent text-text max-[1100px]:grid"
            >
              <Icon name="close" size={14} />
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {shown === null && productId ? <HistoryPanel productId={productId} /> : null}
            {shown === "photos" ? (
              <>
                <PhotoTiles
                  productId={productId}
                  photos={product?.photos ?? []}
                  slots={PHOTO_SLOTS}
                  onProduct={(out) => {
                    setProduct(out);
                    setMissing(out.missing);
                  }}
                  onFail={fail}
                  onFiles={(files) => void addFiles(files)}
                />
                {isUsed(form.condition_code) ? <UsedNote /> : null}
                <div className="mt-4 rounded-lg border border-line bg-bg p-3">
                  <p className="m-0 font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
                    {t("tipsK")}
                  </p>
                  <ul className="m-0 mt-1.5 ps-5 text-[12.5px] leading-[1.6]">
                    {TIPS.map((k) => (
                      <li key={k}>{t(`tips.${k}`)}</li>
                    ))}
                  </ul>
                </div>
              </>
            ) : null}

            {shown === "base" ? (
              <div className="flex flex-col gap-4">
                <label className="block">
                  <span className={K}>{t("fields.name")}</span>
                  <input
                    value={form.name ?? ""}
                    onChange={(e) =>
                      change({ name: e.target.value.slice(0, limitOf(reference, "name_max", 120)) })
                    }
                    placeholder={t("fields.namePh")}
                    className={INPUT}
                    data-testid="editor-name"
                  />
                </label>
                <div>
                  <span className={K}>{t("fields.category")}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {reference.categories.map((c) => (
                      <button
                        key={c.code}
                        type="button"
                        aria-pressed={form.category_code === c.code}
                        className={CHIP(form.category_code === c.code)}
                        onClick={() => change({ category_code: c.code, type_code: null })}
                      >
                        {name(c.name, c.code)}
                      </button>
                    ))}
                  </div>
                  <p className="m-0 mt-1.5 text-[11.5px] text-muted">
                    {t("forbidden", {
                      list: reference.forbidden.map((f) => name(f.name, f.code)).join(", "),
                    })}
                  </p>
                  {category?.sensitive ? (
                    <p className="m-0 mt-1 text-[12px] text-warn-text">{t("sensitive")}</p>
                  ) : null}
                </div>
                <div>
                  <span className={K}>{t("fields.type")}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {reference.types
                      .filter((ty) => ty.category_code === form.category_code)
                      .map((ty) => (
                        <button
                          key={ty.code}
                          type="button"
                          aria-pressed={form.type_code === ty.code}
                          className={CHIP(form.type_code === ty.code)}
                          onClick={() => change({ type_code: ty.code })}
                        >
                          {name(ty.name, ty.code)}
                        </button>
                      ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4 max-[760px]:grid-cols-1">
                  <div>
                    <span className={K}>{t("fields.condition")}</span>
                    <div className="flex flex-wrap gap-1.5">
                      {reference.conditions.map((c) => (
                        <button
                          key={c.code}
                          type="button"
                          aria-pressed={(form.condition_code ?? "new") === c.code}
                          className={CHIP((form.condition_code ?? "new") === c.code)}
                          onClick={() => change({ condition_code: c.code })}
                        >
                          {name(c.name, c.code)}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <span className={K}>{t("fields.warranty")}</span>
                    <div className="flex flex-wrap gap-1.5">
                      {WARRANTIES.map((m) => (
                        <button
                          key={m}
                          type="button"
                          aria-pressed={(form.warranty_months ?? 0) === m}
                          className={CHIP((form.warranty_months ?? 0) === m)}
                          onClick={() =>
                            change({ warranty_months: m || null, warranty_by: m ? "store" : null })
                          }
                        >
                          {m ? t("months", { n: m }) : t("none")}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {shown === "variants" ? (
              axes.length === 0 ? (
                <>
                  {form.free_option ? null : (
                    <label className="block">
                      <span className={K}>{t("fields.stock")}</span>
                      <input
                        type="number"
                        min={0}
                        value={cells.at(-1)?.stock ?? 0}
                        onChange={(e) =>
                          editCells([{ options: {}, stock: Number(e.target.value) }])
                        }
                        className={cn(INPUT, "w-32 font-mono")}
                        data-testid="editor-stock"
                      />
                    </label>
                  )}
                  <FreeOptionEditor
                    key={product?.id ?? "new"}
                    value={form.free_option ?? null}
                    cells={cells}
                    onOption={(next) => change({ free_option: next })}
                    onCells={editCells}
                  />
                </>
              ) : (
                <div className="flex flex-col gap-4">
                  {axes.map((axis, ai) => {
                    const ref = axisRef(axis);
                    const chosen = ai === 0 ? rows : cols;
                    const setChosen = ai === 0 ? setRows : setCols;
                    return (
                      <div key={axis}>
                        <span className={K}>{name(ref?.name, axis)}</span>
                        <div className="flex flex-wrap gap-1.5">
                          {(ref?.values ?? []).map((v) => {
                            const on = chosen.includes(v.code);
                            return (
                              <button
                                key={v.code}
                                type="button"
                                aria-pressed={on}
                                title={name(v.name, v.code)}
                                className={
                                  ref?.kind === "colour"
                                    ? "size-8 rounded-full border-2 p-0"
                                    : CHIP(on)
                                }
                                style={
                                  ref?.kind === "colour"
                                    ? {
                                        background: v.hex ?? undefined,
                                        borderColor: on ? "var(--text)" : "var(--line)",
                                      }
                                    : undefined
                                }
                                onClick={() => {
                                  const next = on
                                    ? chosen.filter((x) => x !== v.code)
                                    : [...chosen, v.code];
                                  setChosen(next);
                                  const r = ai === 0 ? next : rows;
                                  const c = ai === 1 ? next : cols;
                                  if (on) editCells(keepChosen(cells, axes, r, c));
                                }}
                              >
                                {ref?.kind === "colour" ? (
                                  <span className="sr-only">{name(v.name, v.code)}</span>
                                ) : (
                                  name(v.name, v.code)
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                  {rows.length && (axes.length < 2 || cols.length) ? (
                    <table className="border-collapse text-[13px]" data-testid="stock-grid">
                      <thead>
                        <tr>
                          <th />
                          {(axes.length > 1 ? cols : [""]).map((c) => (
                            <th key={c} className="px-1 pb-1 font-mono text-[12px] text-muted">
                              {c
                                ? name(axisRef(axes[1])?.values.find((v) => v.code === c)?.name, c)
                                : t("fields.stock")}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {gridOf(axes, rows, cols, cells).map((r) => (
                          <tr key={r.row}>
                            <th className="pe-2 text-start text-[12.5px] font-bold">
                              {name(
                                axisRef(axes[0])?.values.find((v) => v.code === r.row)?.name,
                                r.row,
                              )}
                            </th>
                            {r.cols.map((c) => (
                              <td key={c.col} className="p-0.5">
                                <input
                                  type="number"
                                  min={0}
                                  aria-label={t("cellAria", { row: r.row, col: c.col })}
                                  value={c.stock}
                                  onChange={(e) => {
                                    const opts: Record<string, string> =
                                      axes.length > 1
                                        ? { [axes[0]]: r.row, [axes[1]]: c.col }
                                        : { [axes[0]]: r.row };
                                    editCells(setCell(cells, axes, opts, Number(e.target.value)));
                                  }}
                                  className="h-9 w-16 rounded-md border border-line bg-input px-2 text-center font-mono text-text"
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="m-0 rounded-md bg-bg px-3 py-2 text-[12.5px] text-muted">
                      {t("pickBoth")}
                    </p>
                  )}
                  <p className="m-0 text-[12.5px] text-muted">
                    {t("total", { n: totalStock(cells) })}
                  </p>
                </div>
              )
            ) : null}

            {shown === "price" ? (
              <div className="flex flex-col gap-4">
                <label className="flex items-center gap-2">
                  <span className={cn(K, "mb-0")}>{t("fields.price")}</span>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={String(form.price ?? "")}
                    onChange={(e) => change({ price: e.target.value || null })}
                    className={cn(INPUT, "w-32 font-mono text-[18px]")}
                    data-testid="editor-price"
                  />
                  <span className="font-mono">{t("dt")}</span>
                </label>
                <p className="m-0 text-[12.5px] text-muted">{t("priceNote")}</p>
                <div className="rounded-lg border border-line p-3">
                  <label className="flex items-center gap-2 text-[13.5px] font-bold">
                    <input
                      type="checkbox"
                      checked={!!form.promo_price}
                      onChange={(e) =>
                        change(
                          e.target.checked
                            ? { promo_price: String(form.price ?? "") }
                            : { promo_price: null, promo_ends_at: null },
                        )
                      }
                    />
                    {t("promo")}
                  </label>
                  <p className="m-0 mt-1 text-[12px] text-muted">{t("promoNote")}</p>
                  {form.promo_price !== null && form.promo_price !== undefined ? (
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <input
                        type="number"
                        min={0}
                        value={String(form.promo_price ?? "")}
                        onChange={(e) => change({ promo_price: e.target.value || null })}
                        aria-label={t("promoPrice")}
                        className={cn(INPUT, "w-28 font-mono")}
                      />
                      <input
                        type="date"
                        value={(form.promo_ends_at ?? "").slice(0, 10)}
                        onChange={(e) =>
                          change({
                            promo_ends_at: e.target.value ? `${e.target.value}T23:59:00Z` : null,
                          })
                        }
                        aria-label={t("promoEnds")}
                        className={cn(INPUT, "w-44")}
                      />
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            {shown === "desc" ? (
              <div className="flex flex-col gap-4">
                <div className="block">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2">
                    <label htmlFor="editor-description" className={cn(K, "mb-0 flex-1")}>
                      {t("fields.description")}
                    </label>
                    <DraftButton
                      name={form.name ?? ""}
                      notes={draftNotes}
                      onDraft={(text) => {
                        // shown, not sent: the store keeps it or changes it (then it saves)
                        setForm((f) => ({
                          ...f,
                          description: text.slice(0, limitOf(reference, "description_max", 4000)),
                        }));
                        setAiDraft(true);
                      }}
                    />
                  </div>
                  <textarea
                    id="editor-description"
                    value={form.description ?? ""}
                    onChange={(e) => {
                      setAiDraft(false);
                      change({
                        description: e.target.value.slice(
                          0,
                          limitOf(reference, "description_max", 4000),
                        ),
                      });
                    }}
                    rows={5}
                    placeholder={t("fields.descriptionPh")}
                    className={cn(INPUT, "h-auto py-2 leading-[1.55]")}
                    data-testid="editor-description"
                  />
                  {aiDraft ? (
                    <p
                      className="m-0 mt-1 flex flex-wrap items-center gap-2 text-[12px] text-faint"
                      data-testid="draft-note"
                    >
                      <span className="min-w-0 flex-1">{tx("draft.note")}</span>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setAiDraft(false);
                          change({ description: form.description ?? "" });
                        }}
                        data-testid="draft-keep"
                      >
                        {tx("draft.keep")}
                      </Button>
                    </p>
                  ) : null}
                </div>
                <div>
                  <span className={K}>
                    {t("sheet", { category: name(category?.name, form.category_code ?? "") })}
                  </span>
                  <div className="grid grid-cols-2 gap-3 max-[760px]:grid-cols-1">
                    {facts.map((f, i) => (
                      <label key={`${f.field ?? f.label}-${i}`} className="block text-[12.5px]">
                        <span className="mb-1 block text-muted">{f.label}</span>
                        <input
                          value={f.value}
                          onChange={(e) =>
                            change({
                              facts: facts.map((x, k) =>
                                k === i ? { ...x, value: e.target.value } : x,
                              ),
                            })
                          }
                          className={INPUT}
                        />
                      </label>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12.5px]">
                    <strong>{t("addFact")}</strong>
                    {fields
                      .filter((f) => !facts.some((x) => x.field === f.code))
                      .map((f) => (
                        <button
                          key={f.code}
                          type="button"
                          className={CHIP(false)}
                          onClick={() =>
                            change({
                              facts: [
                                ...facts,
                                { field: f.code, label: name(f.name, f.code), value: "" },
                              ],
                            })
                          }
                        >
                          {name(f.name, f.code)}
                        </button>
                      ))}
                    <button
                      type="button"
                      className="inline-flex h-8 items-center rounded-full border border-dashed border-line-hi bg-transparent px-3 text-[12.5px] font-bold text-muted"
                      onClick={() => setExtras((l) => [...l, { label: "", value: "" }])}
                      data-testid="extra-line-add"
                    >
                      {tx("lines.other")}
                    </button>
                  </div>
                  <ExtraLinesEditor lines={extras} onLines={editExtras} />
                  <p className="m-0 mt-1.5 text-[11.5px] text-muted">{t("factsNote")}</p>
                  {formKind === "fashion" ? (
                    <SizeGuideEditor
                      key={product?.id ?? "new"}
                      value={form.size_guide ?? null}
                      sizes={sizeNames}
                      onChange={(g) => change({ size_guide: g })}
                    />
                  ) : null}
                </div>
              </div>
            ) : null}

            {shown === "tags" ? (
              <div className="flex flex-col gap-3">
                <span className={K}>
                  {t("tagsCount", {
                    n: (form.hashtags ?? []).length,
                    max: limitOf(reference, "hashtags_max", 8),
                  })}
                </span>
                {(form.hashtags ?? []).length < TAGS_MIN ? (
                  // the step is ticked from this many (rules.ts): said, so one hashtag is not a puzzle
                  <span className="text-[12.5px] text-muted" data-testid="editor-tags-min">
                    {t("tagsMin", { min: TAGS_MIN })}
                  </span>
                ) : null}
                <div className="flex flex-wrap gap-1.5">
                  {(form.hashtags ?? []).map((h) => (
                    <button
                      key={h}
                      type="button"
                      className="inline-flex h-8 items-center gap-1 rounded-xs border border-line bg-transparent px-2 font-mono text-[12.5px] font-bold text-warn-text"
                      onClick={() =>
                        change({ hashtags: (form.hashtags ?? []).filter((x) => x !== h) })
                      }
                      aria-label={t("removeTag", { tag: h })}
                    >
                      #{h} <Icon name="close" size={11} />
                    </button>
                  ))}
                </div>
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const v = tag.trim().replace(/^#/, "");
                    const list = form.hashtags ?? [];
                    if (
                      !v ||
                      list.length >= limitOf(reference, "hashtags_max", 8) ||
                      list.includes(v)
                    )
                      return;
                    change({ hashtags: [...list, v] });
                    setTag("");
                  }}
                >
                  <input
                    value={tag}
                    onChange={(e) => setTag(e.target.value)}
                    placeholder={t("tagPh")}
                    aria-label={t("tagPh")}
                    className={cn(INPUT, "flex-1 font-mono")}
                    data-testid="editor-tag"
                  />
                  <Button type="submit" variant="secondary">
                    {t("addTag")}
                  </Button>
                </form>
                <p className="m-0 rounded-lg border border-line bg-bg p-3 text-[12.5px] leading-[1.55]">
                  <strong>{t("tagsRule.b")}</strong> {t("tagsRule.text")}
                </p>
              </div>
            ) : null}

            {shown === "delivery" ? (
              <div className="flex flex-col gap-4">
                <div>
                  <span className={K}>{t("fields.parcel")}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {reference.parcel_sizes.map((p) => (
                      <button
                        key={p.code}
                        type="button"
                        aria-pressed={
                          (form.parcel_size_code ?? category?.default_parcel_size ?? "small") ===
                          p.code
                        }
                        className={CHIP(
                          (form.parcel_size_code ?? category?.default_parcel_size ?? "small") ===
                            p.code,
                        )}
                        onClick={() => change({ parcel_size_code: p.code })}
                      >
                        {name(p.name, p.code)}
                      </button>
                    ))}
                  </div>
                  <p className="m-0 mt-1 text-[11.5px] text-muted">{t("parcelNote")}</p>
                </div>
                <div>
                  <span className={K}>{t("fields.preparation")}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {(reference.preparation_delays ?? []).map((p) => (
                      <button
                        key={p.code}
                        type="button"
                        aria-pressed={(form.preparation_code ?? "h24") === p.code}
                        className={CHIP((form.preparation_code ?? "h24") === p.code)}
                        onClick={() => change({ preparation_code: p.code })}
                        data-testid={`prep-${p.code}`}
                      >
                        {name(p.name, p.code)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5" data-testid="delivery-terms">
                  {DELIVERY_TERMS.map((k) => (
                    <label
                      key={k}
                      className="flex cursor-pointer items-start gap-3 rounded-md border border-line px-3 py-2.5"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(form[k])}
                        onChange={(e) => change({ [k]: e.target.checked })}
                        className="mt-1"
                      />
                      <span>
                        <strong className="block text-[13px]">{t(`terms.${k}.k`)}</strong>
                        <span className="text-[12px] text-muted">{t(`terms.${k}.sub`)}</span>
                      </span>
                    </label>
                  ))}
                  <p className="m-0 text-[11.5px] text-muted">{t("terms.note")}</p>
                </div>
                <div>
                  <span className={K}>{t("excluded")}</span>
                  <div className="flex flex-col gap-1.5">
                    {groupGovernorates(governorates).map((g) => (
                      <div
                        key={g.key}
                        className="flex flex-wrap items-center gap-1.5 border-b border-line2 pb-1.5"
                      >
                        <span className="w-28 text-[12px] font-bold">{t(`regions.${g.key}`)}</span>
                        {g.rows.map((r) => {
                          const off = (form.excluded_governorates ?? []).includes(r.code);
                          return (
                            <button
                              key={r.code}
                              type="button"
                              aria-pressed={off}
                              className={cn(CHIP(false), off && "border-red text-red line-through")}
                              onClick={() =>
                                change({
                                  excluded_governorates: off
                                    ? (form.excluded_governorates ?? []).filter((x) => x !== r.code)
                                    : [...(form.excluded_governorates ?? []), r.code],
                                })
                              }
                            >
                              {name(r.name, r.code)}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                  <p className="m-0 mt-1.5 text-[11.5px] text-muted">{t("excludedNote")}</p>
                </div>
              </div>
            ) : null}

            {shown === "publish" ? (
              <div className="flex flex-col gap-2.5">
                {(["now", "later", "draft"] as const).map((w) => (
                  <label
                    key={w}
                    className={cn(
                      "block cursor-pointer rounded-lg border px-3 py-2.5",
                      when === w ? "border-warn-text bg-panel2" : "border-line",
                    )}
                  >
                    <input
                      type="radio"
                      name="when"
                      className="sr-only"
                      checked={when === w}
                      onChange={() => setWhen(w)}
                    />
                    <strong className="block text-[14px]">{t(`when.${w}.title`)}</strong>
                    <span className="text-[12.5px] text-muted">{t(`when.${w}.text`)}</span>
                    {w === "later" && when === "later" ? (
                      <input
                        type="datetime-local"
                        value={releaseAt}
                        onChange={(e) => setReleaseAt(e.target.value)}
                        aria-label={t("releaseAt")}
                        className={cn(INPUT, "mt-2 w-60")}
                      />
                    ) : null}
                  </label>
                ))}
                {category?.sensitive ? (
                  <p className="m-0 text-[12.5px] text-warn-text">{t("sensitive")}</p>
                ) : null}
                <Button
                  className="w-fit"
                  onClick={() => void doPublish()}
                  data-testid="editor-publish"
                >
                  {when === "draft" ? t("keepDraft") : t("publish")}
                </Button>
                {status !== "draft" ? (
                  <p className="m-0 text-[13px] font-bold" data-testid="editor-status">
                    {t(`statusLine.${status}`)}
                  </p>
                ) : null}
              </div>
            ) : null}
            {incomplete && missing.length > 0 ? (
              <p
                className="m-0 mt-3 text-[13.5px] font-bold text-red-text"
                role="alert"
                data-testid="editor-incomplete"
              >
                {t("incompleteList", { list: missingWords })}
              </p>
            ) : null}
            {error ? (
              <p className="m-0 mt-3 text-[13px] text-red-text" role="alert">
                {error}
              </p>
            ) : null}
            {publishedAs && publishedAs !== "draft" && product ? (
              <p
                role="status"
                className="m-0 mt-3 flex flex-wrap items-center gap-x-2 rounded-md border border-green/50 bg-green-bg px-3 py-2 text-[13.5px] font-bold text-green"
                data-testid="editor-published"
              >
                <Icon name="check" size={14} strokeWidth={2.6} />
                {(STATUSES as readonly string[]).includes(publishedAs)
                  ? t(`statusLine.${publishedAs as ProductStatus}`)
                  : publishedAs}
                {publishedAs === "published" ? (
                  <Link href={productHref(product.id)} className="text-text underline">
                    {t("seeOnMarket")} ›
                  </Link>
                ) : null}
              </p>
            ) : null}
          </div>
          <footer className="flex items-center gap-2 border-t border-line px-5 py-3">
            <Button
              variant="secondary"
              size="sm"
              disabled={si === 0}
              onClick={() => setStep(STEPS[si - 1])}
            >
              {t("prev")}
            </Button>
            {si < STEPS.length - 1 ? (
              <Button size="sm" onClick={() => setStep(STEPS[si + 1])}>
                {t("next", { step: t(`steps.${STEPS[si + 1]}.nav`) })}
              </Button>
            ) : null}
            <span className="flex-1" />
            <span className="text-[12px] text-muted" aria-live="polite">
              {saving ? t("saving") : status === "draft" ? t("autosave") : t("autosaveLive")}
            </span>
          </footer>
        </div>

        {/* right: what the buyer will see */}
        <aside
          className="flex min-h-0 flex-col border-s border-line max-[1100px]:hidden"
          aria-label={t("previewK")}
        >
          <div className="flex items-center border-b border-line px-4 py-3">
            <span className="font-mono text-[11px] tracking-[0.12em] text-warn-text uppercase">
              {t("previewK")}
            </span>
            <span className="flex-1" />
            <button
              type="button"
              aria-label={t("close")}
              onClick={close}
              className="grid size-8 place-items-center rounded-md border border-line bg-transparent text-text"
            >
              <Icon name="close" size={14} />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <div
              className="overflow-hidden rounded-lg border border-line"
              data-testid="editor-preview"
            >
              <span className="relative block h-52">
                <ProductPhoto
                  url={product?.photos[0]?.url}
                  seed={product?.id ?? "new"}
                  className="size-full"
                />
                <span className="absolute bottom-2 left-2 rounded-xs bg-text px-2 py-0.5 font-mono text-[13px] font-bold text-bg">
                  {form.price ? formatDinars(String(form.promo_price ?? form.price), locale) : "—"}{" "}
                  {t("dt")}
                </span>
              </span>
              <div className="p-3">
                <strong className="block text-[15px]">{form.name || t("namePlaceholder")}</strong>
                <span className="block text-[12px] text-muted">
                  {name(category?.name, form.category_code ?? "")}
                </span>
                <p className="m-0 mt-2 text-[12.5px] text-text-soft">
                  {form.description || t("descPlaceholder")}
                </p>
              </div>
            </div>
          </div>
          <div className="flex gap-2 border-t border-line px-4 py-3">
            <Button size="sm" onClick={() => void doPublish()} data-testid="editor-publish-side">
              {when === "draft" ? t("keepDraft") : t("publish")}
            </Button>
            <Button size="sm" variant="secondary" onClick={close}>
              {t("close")}
            </Button>
          </div>
        </aside>
      </div>
    </div>
  );
}

const K = "mb-1.5 block font-mono text-[11px] tracking-[0.12em] text-muted uppercase";
const INPUT = "h-10 w-full rounded-md border border-line bg-input px-3 text-[14px] text-text";
const CHIP = (on: boolean) =>
  cn(
    "inline-flex h-8 items-center rounded-full border px-3 text-[12.5px] font-bold",
    on ? "border-text bg-text text-bg" : "border-line bg-transparent text-text",
  );

function unique(values: (string | undefined)[]): string[] {
  return [...new Set(values.filter((v): v is string => !!v))];
}

function formOf(p: Product): ProductPatch {
  return {
    name: p.name,
    description: p.description,
    category_code: p.category_code,
    type_code: p.type_code,
    price: p.price,
    promo_price: p.promo_price,
    promo_ends_at: p.promo_ends_at,
    condition_code: p.condition_code,
    warranty_months: p.warranty_months,
    warranty_by: p.warranty_by as ProductPatch["warranty_by"],
    parcel_size_code: p.parcel_size_code,
    facts: p.facts,
    free_option: p.free_option ?? null,
    extra_lines: p.extra_lines,
    size_guide: p.size_guide ?? null,
    hashtags: p.hashtags,
    excluded_governorates: p.excluded_governorates,
    preparation_code: p.preparation_code,
    free_delivery: p.free_delivery,
    exchange: p.exchange,
    own_delivery: p.own_delivery,
    shop_pickup: p.shop_pickup,
  };
}
