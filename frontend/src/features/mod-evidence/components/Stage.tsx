"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { Button, Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { Box, ReporterMask } from "../api";
import {
  BOX_COLOR,
  boxTag,
  CITE_COLOR,
  DRAFT_COLOR,
  MIN_BOX_PX,
  rectFromDrag,
  REPORTER_COLOR,
  toFrac,
  type Frac,
  type View,
} from "../data";

const pct = (n: number) => `${(n * 100).toFixed(3)}%`;
const place = (f: Frac): React.CSSProperties => ({
  left: pct(f.x),
  top: pct(f.y),
  width: pct(f.w),
  height: pct(f.h),
});

export function Stage({
  src,
  alt,
  width,
  height,
  view,
  zoom,
  boxes,
  masks,
  selected,
  onSelect,
  drawMode,
  draft,
  onDraft,
  onDrawn,
  onBroken,
  marks = [],
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
  view: View;
  zoom: number;
  boxes: Box[];
  masks: ReporterMask[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  drawMode: boolean;
  draft: Frac | null;
  onDraft: (f: Frac | null) => void;
  onDrawn: (f: Frac) => void;
  onBroken: () => void;
  marks?: { id: string; text: string; frac: Frac }[];
}) {
  const t = useTranslations("modEvidence");
  const area = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const point = (e: React.PointerEvent) => {
    const r = area.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const overlays = view !== "published";
  const aspect = width / height;

  return (
    <div
      dir="ltr"
      className="relative max-h-[72vh] min-h-[220px] overflow-auto rounded-xl border border-line bg-panel2"
      data-testid="mask-stage"
    >
      <div
        ref={area}
        className={cn(
          "relative mx-auto select-none",
          drawMode || dragging ? "cursor-crosshair" : "cursor-cell",
        )}
        style={{
          width: `calc(min(100%, ${(72 * aspect).toFixed(3)}vh) * ${zoom})`,
          aspectRatio: `${width} / ${height}`,
          touchAction: drawMode ? "none" : "auto",
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 || view === "published") return;
          if (e.pointerType !== "mouse" && !drawMode) return;
          if (!drawMode && (e.target as HTMLElement).closest("[data-box]")) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = point(e);
          setDragging(true);
          onDraft(null);
        }}
        onPointerMove={(e) => {
          if (start.current) onDraft(rectFromDrag(start.current, point(e)));
        }}
        onPointerUp={(e) => {
          if (!start.current) return;
          const r = rectFromDrag(start.current, point(e));
          start.current = null;
          setDragging(false);
          if (r.w * width < MIN_BOX_PX || r.h * height < MIN_BOX_PX) {
            onDraft(null);
            onSelect(null);
            return;
          }
          onDrawn(r);
        }}
        onPointerCancel={() => {
          start.current = null;
          setDragging(false);
          onDraft(null);
        }}
        data-testid="mask-area"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          draggable={false}
          onError={onBroken}
          className="pointer-events-none absolute inset-0 size-full"
          data-testid="mask-image"
        />
        {overlays
          ? boxes.map((b) => (
              <BoxMark
                key={b.id}
                box={b}
                frac={toFrac(b, width, height)}
                masked={view === "masked"}
                selected={b.id === selected}
                inert={drawMode}
                onSelect={() => onSelect(b.id === selected ? null : b.id)}
              />
            ))
          : null}
        {overlays && view === "original"
          ? masks
              .filter((m) => m.decision === null)
              .map((m, i) => (
                <span
                  key={i}
                  aria-hidden
                  className="pointer-events-none absolute rounded-bar border-2 border-dashed"
                  style={{ ...place(m), borderColor: REPORTER_COLOR }}
                >
                  <span className="absolute right-0 bottom-full mb-0.5 rounded-xs bg-pop px-1.5 py-px text-[10px] font-bold whitespace-nowrap text-text">
                    {t("masks.tag")}
                  </span>
                </span>
              ))
          : null}
        {view === "original"
          ? marks.map((m) => (
              <span
                key={m.id}
                title={m.text}
                className="pointer-events-none absolute rounded-bar border-2 border-solid"
                style={{
                  ...place(m.frac),
                  borderColor: CITE_COLOR,
                  background: `color-mix(in srgb, ${CITE_COLOR} 10%, transparent)`,
                  boxShadow: `0 0 0 1px var(--bg)`,
                }}
                data-testid="cite-box"
                data-word={m.id}
              />
            ))
          : null}
        {draft ? (
          <span
            aria-hidden
            className="pointer-events-none absolute rounded-bar border-2 border-dashed"
            style={{
              ...place(draft),
              borderColor: DRAFT_COLOR,
              background: `color-mix(in srgb, ${DRAFT_COLOR} 14%, transparent)`,
            }}
            data-testid="mask-draft"
          />
        ) : null}
      </div>
    </div>
  );
}

function BoxMark({
  box,
  frac,
  masked,
  selected,
  inert,
  onSelect,
}: {
  box: Box;
  frac: Frac;
  masked: boolean;
  selected: boolean;
  inert: boolean;
  onSelect: () => void;
}) {
  const t = useTranslations("modEvidence");
  const tag = boxTag(box);
  const color = BOX_COLOR[tag];
  if (masked) {
    return box.status === "confirmed" ? (
      <span aria-hidden className="absolute bg-mask" style={place(frac)} data-box="masked" />
    ) : null;
  }
  const words = t(`boxKinds.${tag}` as "boxKinds.other");
  return (
    <button
      type="button"
      data-box={box.status}
      aria-pressed={selected}
      aria-label={t("tool.boxAria", {
        kind: words,
        status: t(`boxStatus.${box.status}` as "boxStatus.suggested"),
      })}
      onClick={onSelect}
      className={cn(
        "absolute rounded-bar p-0 motion-safe:transition-shadow",
        box.status === "suggested" && "border-2 border-dashed",
        box.status === "confirmed" && "border-2 border-solid",
        box.status === "rejected" && "border border-dotted opacity-50",
        inert && "pointer-events-none",
        selected && "z-10",
      )}
      style={{
        ...place(frac),
        borderColor: color,
        background:
          box.status === "rejected"
            ? "transparent"
            : `color-mix(in srgb, ${color} ${box.status === "confirmed" ? 24 : 12}%, transparent)`,
        boxShadow: selected ? `0 0 0 2px var(--bg), 0 0 0 4px ${color}` : undefined,
      }}
      data-testid="mask-box"
    >
      {box.status !== "rejected" || selected ? (
        <span className="absolute bottom-full left-0 mb-0.5 inline-flex items-center gap-1 rounded-xs bg-pop px-1.5 py-px text-[10px] font-bold whitespace-nowrap text-text shadow-md">
          <span aria-hidden className="size-1.5 rounded-full" style={{ background: color }} />
          {words}
          {box.status === "confirmed" ? <Icon name="check" size={10} strokeWidth={3} /> : null}
        </span>
      ) : null}
    </button>
  );
}

export function StageBroken({ onReload }: { onReload: () => void }) {
  const t = useTranslations("modEvidence.tool");
  return (
    <div className="grid min-h-[220px] place-items-center rounded-xl border border-line bg-panel2 p-6 text-center">
      <div className="flex flex-col items-center gap-2 text-[13px] text-muted">
        <Icon name="eyeOff" size={26} strokeWidth={1.8} />
        {t("broken")}
        <Button size="sm" variant="outline" onClick={onReload}>
          {t("reload")}
        </Button>
      </div>
    </div>
  );
}
