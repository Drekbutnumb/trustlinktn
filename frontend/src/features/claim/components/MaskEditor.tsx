"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { Button, Icon, Spinner } from "@/components/ui";
import { cn } from "@/lib/utils";

import { viewEvidence } from "../api";
import type { Proof } from "../hooks/useProofs";
import { boxBetween, masksToSave, moveBox, readMasks, type Box } from "../rules";
import { MASK_STRIPES, Rule } from "./parts";

type Drag =
  | { kind: "draw"; x0: number; y0: number }
  | { kind: "move"; i: number; x0: number; y0: number; box: Box };

const STEP = 0.01;
const pct = (v: number) => `${(v * 100).toFixed(3)}%`;

/**
 * "MASQUER · P2" (drawing claim-desktop, state "masking"): the screenshot itself, the proposed
 * zones as toggles, "Tout masquer", zones drawn by hand (moved, removed), the count, "Terminé".
 * In the window, in place of the form. Saved as the reporter's masks: a proposal a moderator
 * checks before any copy is public; the original is never touched.
 */
export function MaskEditor({
  proof,
  n,
  isPrivate,
  onDone,
}: {
  proof: Proof;
  n: number;
  isPrivate: boolean;
  /** Saves the zones and goes back to the form. */
  onDone: (boxes: Box[]) => Promise<void>;
}) {
  const t = useTranslations("claim.mask");
  const [remote, setRemote] = useState<string | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  // the zones as they were when the view opened (later proposals come in unmasked)
  const [start] = useState(() => readMasks(proof.boxes, proof.suggestions));
  const [hidden, setHidden] = useState<boolean[]>(start.hidden);
  const [drawn, setDrawn] = useState<Box[]>(start.drawn);
  const [drawing, setDrawing] = useState(false);
  const [sketch, setSketch] = useState<Box | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);

  // The file: from memory while it is there, else a short-lived link to the original (yours).
  const local = proof.preview;
  useEffect(() => {
    if (local) return;
    let live = true;
    viewEvidence(proof.id).then(
      (v) => {
        if (live) setRemote(v.url);
      },
      () => {
        if (live) setUnreadable(true);
      },
    );
    return () => {
      live = false;
    };
  }, [local, proof.id]);
  const url = local ?? remote;

  const suggestions = proof.suggestions;
  const shown = suggestions.map((_, i) => hidden[i] ?? false);
  const total = suggestions.length + drawn.length;
  const masked = shown.filter(Boolean).length + drawn.length;

  const at = (clientX: number, clientY: number) => {
    const r = frame.current?.getBoundingClientRect();
    if (!r || r.width === 0 || r.height === 0) return { x: 0, y: 0 };
    return { x: (clientX - r.left) / r.width, y: (clientY - r.top) / r.height };
  };

  const finish = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await onDone(masksToSave(suggestions, shown, drawn));
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  const nudge = (i: number, dx: number, dy: number) =>
    setDrawn((prev) => prev.map((b, j) => (j === i ? moveBox(b, dx, dy) : b)));
  const drop = (i: number) => {
    setDrawn((prev) => prev.filter((_, j) => j !== i));
    setSelected(null);
  };

  return (
    <div
      className="flex tl-up flex-col gap-3 p-4"
      data-testid="claim-mask"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          void finish();
        }
      }}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <Button size="sm" variant="subtle" onClick={() => void finish()} disabled={busy}>
          <Icon name="arrowLeft" size={14} strokeWidth={2.6} className="rtl:-scale-x-100" />
          {t("back")}
        </Button>
        <Rule tone="muted">{t("k", { n })}</Rule>
        <span className="min-w-0 truncate text-[13.5px] text-text-soft">{proof.name}</span>
      </div>
      <p className="m-0 text-[13.5px] leading-[1.5] text-muted">
        {isPrivate ? t("notePrivate") : t("note")}
      </p>

      <div className="flex justify-center rounded-xl bg-panel2 p-3">
        {url ? (
          <div
            ref={frame}
            className={cn(
              "relative inline-block touch-none select-none",
              drawing && "cursor-crosshair",
            )}
            onPointerDown={(e) => {
              if (!drawing || e.button !== 0) return;
              const p = at(e.clientX, e.clientY);
              drag.current = { kind: "draw", x0: p.x, y0: p.y };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d) return;
              const p = at(e.clientX, e.clientY);
              if (d.kind === "draw") setSketch(boxBetween(d.x0, d.y0, p.x, p.y));
              else
                setDrawn((prev) =>
                  prev.map((b, j) => (j === d.i ? moveBox(d.box, p.x - d.x0, p.y - d.y0) : b)),
                );
            }}
            onPointerUp={(e) => {
              const d = drag.current;
              drag.current = null;
              if (d?.kind === "draw") {
                const p = at(e.clientX, e.clientY);
                const box = boxBetween(d.x0, d.y0, p.x, p.y);
                setSketch(null);
                if (box) {
                  setDrawn((prev) => [...prev, box]);
                  setSelected(drawn.length);
                }
              }
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived private link */}
            <img
              src={url}
              alt={t("imageAlt", { n })}
              draggable={false}
              className="block max-h-[min(58vh,560px)] max-w-full rounded-sm"
            />
            {suggestions.map((s, i) => (
              <button
                key={`s${i}`}
                type="button"
                aria-pressed={shown[i]}
                aria-label={t(shown[i] ? "zoneHidden" : "zoneShown", {
                  n: i + 1,
                  kind: t(`kind.${s.kind}`),
                })}
                title={t(shown[i] ? "zoneHidden" : "zoneShown", {
                  n: i + 1,
                  kind: t(`kind.${s.kind}`),
                })}
                onClick={() =>
                  setHidden(() => {
                    const next = [...shown];
                    next[i] = !next[i];
                    return next;
                  })
                }
                className={cn(
                  "absolute rounded-xs",
                  drawing && "pointer-events-none",
                  shown[i]
                    ? MASK_STRIPES
                    : "border-[1.5px] border-dashed border-warn-text bg-[color-mix(in_srgb,var(--warn-text)_12%,transparent)]",
                )}
                style={{ left: pct(s.x), top: pct(s.y), width: pct(s.w), height: pct(s.h) }}
                data-testid="mask-zone"
              />
            ))}
            {drawn.map((b, i) => (
              <span
                key={`d${i}`}
                className={cn(
                  "absolute rounded-xs",
                  MASK_STRIPES,
                  selected === i && "outline-2 outline-offset-1 outline-text",
                )}
                style={{ left: pct(b.x), top: pct(b.y), width: pct(b.w), height: pct(b.h) }}
              >
                <button
                  type="button"
                  aria-label={t("drawnAria", { n: i + 1 })}
                  className="absolute inset-0 cursor-move"
                  onFocus={() => setSelected(i)}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    e.stopPropagation();
                    setSelected(i);
                    const p = at(e.clientX, e.clientY);
                    drag.current = { kind: "move", i, x0: p.x, y0: p.y, box: b };
                    frame.current?.setPointerCapture(e.pointerId);
                  }}
                  onKeyDown={(e) => {
                    const moves: Record<string, [number, number]> = {
                      ArrowLeft: [-STEP, 0],
                      ArrowRight: [STEP, 0],
                      ArrowUp: [0, -STEP],
                      ArrowDown: [0, STEP],
                    };
                    if (e.key === "Delete" || e.key === "Backspace") {
                      e.preventDefault();
                      drop(i);
                    } else if (moves[e.key]) {
                      e.preventDefault();
                      nudge(i, ...moves[e.key]);
                    }
                  }}
                  data-testid="mask-drawn"
                />
                <button
                  type="button"
                  aria-label={t("removeAria", { n: i + 1 })}
                  onClick={() => drop(i)}
                  className="absolute -end-2.5 -top-2.5 grid size-5 place-items-center rounded-full border border-line-hi bg-panel text-text"
                >
                  <Icon name="close" size={10} strokeWidth={3} />
                </button>
              </span>
            ))}
            {sketch ? (
              <span
                aria-hidden
                className={cn("absolute rounded-xs opacity-80", MASK_STRIPES)}
                style={{
                  left: pct(sketch.x),
                  top: pct(sketch.y),
                  width: pct(sketch.w),
                  height: pct(sketch.h),
                }}
              />
            ) : null}
          </div>
        ) : unreadable ? (
          <p className="m-0 py-10 text-[13.5px] text-muted">{t("unreadable")}</p>
        ) : (
          <span className="py-10 text-muted">
            <Spinner size={22} />
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={suggestions.length === 0 || shown.every(Boolean)}
          onClick={() => setHidden(suggestions.map(() => true))}
          data-testid="mask-all"
        >
          {t("all")}
        </Button>
        <Button
          size="sm"
          variant="subtle"
          aria-pressed={drawing}
          onClick={() => setDrawing((v) => !v)}
          disabled={!url}
          className={cn(drawing && "border-text text-text")}
          data-testid="mask-draw"
        >
          <Icon name="pencil" size={13} strokeWidth={2.2} />
          {drawing ? t("drawing") : t("draw")}
        </Button>
        <span className="text-[12.5px] text-muted" aria-live="polite" data-testid="mask-count">
          {total === 0 ? t("none") : t("count", { n: masked, of: total })}
        </span>
        <span className="flex-1" />
        {failed ? (
          <span role="alert" className="text-[12.5px] text-red-text">
            {t("failed")}
          </span>
        ) : null}
        <Button onClick={() => void finish()} loading={busy} data-testid="mask-done">
          {t("done")}
        </Button>
      </div>
      {proof.processing === "pending" ? (
        <p className="m-0 text-[12.5px] text-muted">{t("reading")}</p>
      ) : null}
    </div>
  );
}
