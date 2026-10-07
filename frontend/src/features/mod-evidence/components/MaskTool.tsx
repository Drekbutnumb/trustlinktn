"use client";

import { Maximize2, SquareDashed, ZoomIn, ZoomOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";

import { Button, Kbd, Mono, SegmentedSwitch, toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";
import { cn } from "@/lib/utils";

import {
  decideBox,
  decideReporterMasks,
  drawBox,
  type Box,
  type BoxDecision,
  type BoxKind,
  type MasksDecision,
  type Review,
} from "../api";
import {
  BOX_COLOR,
  BOX_KINDS,
  boxTag,
  nextUndecided,
  sortBoxes,
  toPixels,
  VIEWS,
  zoomStep,
  type Frac,
  type View,
} from "../data";
import { useErrorText, useKeys } from "../hooks";
import { KeyHint } from "./bits";
import { BoxList } from "./BoxList";
import { ReporterMasks } from "./ReporterMasks";
import { Stage, StageBroken } from "./Stage";

/**
 * The masking tool of an image: the image large with the proposed zones (colour per kind), the
 * zones to confirm or reject (C / X, N for the next one), a new zone drawn by dragging (R for over
 * the others), the zoom, the original or the masked preview (M), the reporter's own zones (A / E).
 */
export function MaskTool({
  review,
  update,
  onChanged,
  onReload,
}: {
  review: Review;
  update: (change: (r: Review) => Review) => void;
  onChanged: () => void;
  onReload: () => void;
}) {
  const t = useTranslations("modEvidence");
  const errorText = useErrorText();
  const width = review.width;
  const height = review.height;
  const boxes = useMemo(() => sortBoxes(review.redactions), [review.redactions]);
  const views = VIEWS.filter((v) => v !== "published" || review.published_url);
  const [view, setView] = useState<View>("original");
  const [zoom, setZoom] = useState(1);
  const [selected, setSelected] = useState<string | null>(() =>
    nextUndecided(review.redactions, null),
  );
  const [drawMode, setDrawMode] = useState(false);
  const [draft, setDraft] = useState<Frac | null>(null);
  const [drawn, setDrawn] = useState(false);
  const [kind, setKind] = useState<BoxKind>("other");
  const [busy, setBusy] = useState<string | null>(null);
  const [ask, setAsk] = useState<MasksDecision | null>(null);
  const [broken, setBroken] = useState(false);
  const addRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (drawn) addRef.current?.focus();
  }, [drawn]);
  const waitingMasks = review.reporter_masks.some((m) => m.decision === null);
  const words = (k: string) => t(`boxKinds.${k}` as "boxKinds.other");

  const after = () => {
    refreshModCounts();
    onChanged();
  };

  const decide = async (box: Box, status: BoxDecision) => {
    if (busy || box.status === status) return;
    setBusy(box.id);
    try {
      const saved = await decideBox(box.id, status);
      const next = review.redactions.map((b) => (b.id === saved.id ? saved : b));
      update((r) => ({
        ...r,
        redactions: r.redactions.map((b) => (b.id === saved.id ? saved : b)),
      }));
      setSelected(nextUndecided(next, saved.id) ?? saved.id);
      toast.success(
        t(status === "confirmed" ? "toasts.confirmed" : "toasts.rejected", {
          kind: words(boxTag(saved)),
        }),
      );
      after();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const cancelDraft = () => {
    setDraft(null);
    setDrawn(false);
  };

  const add = async () => {
    if (!draft || !width || !height || busy) return;
    const body = toPixels(draft, width, height, kind);
    if (!body) return cancelDraft();
    setBusy("draft");
    try {
      const saved = await drawBox(review.evidence.id, body);
      update((r) => ({ ...r, redactions: [...r.redactions, saved] }));
      setSelected(saved.id);
      cancelDraft();
      setDrawMode(false);
      toast.success(t("toasts.added", { kind: words(kind) }), {
        description: t("toasts.addedAt", { x: body.x, y: body.y, w: body.w, h: body.h }),
      });
      after();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const decideMasks = async (decision: MasksDecision) => {
    const res = await decideReporterMasks(review.evidence.id, decision);
    const n = review.reporter_masks.filter((m) => m.decision === null).length;
    update((r) => ({
      ...r,
      redactions: [...r.redactions, ...res.redactions],
      reporter_masks: r.reporter_masks.map((m) =>
        m.decision ? m : { ...m, decision: decision === "adopt" ? "adopted" : "dismissed" },
      ),
    }));
    toast.success(t(decision === "adopt" ? "toasts.masksAdopted" : "toasts.masksDismissed", { n }));
    after();
  };

  useKeys({
    confirm: () => {
      const b = boxes.find((x) => x.id === selected);
      if (b) void decide(b, "confirmed");
    },
    reject: () => {
      const b = boxes.find((x) => x.id === selected);
      if (b) void decide(b, "rejected");
    },
    nextBox: () => {
      const ids = boxes.map((b) => b.id);
      setSelected(
        nextUndecided(boxes, selected) ??
          ids[(ids.indexOf(selected ?? "") + 1) % ids.length] ??
          null,
      );
    },
    draw: () => setDrawMode((v) => !v),
    view: () => setView((v) => views[(views.indexOf(v) + 1) % views.length]!),
    zoomIn: () => setZoom((z) => zoomStep(z, 1)),
    zoomOut: () => setZoom((z) => zoomStep(z, -1)),
    zoomFit: () => setZoom(1),
    adopt: () => (waitingMasks ? setAsk("adopt") : undefined),
    dismiss: () => (waitingMasks ? setAsk("dismiss") : undefined),
    cancel: () => {
      if (draft) cancelDraft();
      else if (drawMode) setDrawMode(false);
      else setSelected(null);
    },
  });

  if (!width || !height) {
    return (
      <div className="flex flex-col gap-3" data-testid="mask-tool">
        <p className="m-0 rounded-lg border border-line bg-warn-bg px-3 py-2 text-[13px] text-warn-text">
          {t("tool.notProcessed")}
        </p>
        {broken ? (
          <StageBroken onReload={onReload} />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={review.preview_url}
            alt={t("tool.alt")}
            onError={() => setBroken(true)}
            className="max-h-[72vh] w-full rounded-xl border border-line bg-panel2 object-contain"
          />
        )}
      </div>
    );
  }

  return (
    <div
      className="grid grid-cols-[minmax(0,1fr)_268px] items-start gap-4 max-[1180px]:grid-cols-1"
      data-testid="mask-tool"
    >
      <div className="flex min-w-0 flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedSwitch
            size="sm"
            aria-label={t("tool.viewAria")}
            options={views.map((v) => ({ value: v, label: t(`views.${v}` as "views.original") }))}
            value={view}
            onValueChange={setView}
            data-testid="mask-view"
          />
          <KeyHint action="view" />
          <span className="flex-1" />
          <span className="inline-flex items-center gap-1 rounded-md border border-line bg-panel p-0.5">
            <ToolButton label={t("tool.zoomOut")} onClick={() => setZoom((z) => zoomStep(z, -1))}>
              <ZoomOut size={15} aria-hidden />
            </ToolButton>
            <Mono className="w-11 text-center text-[11.5px] text-muted" data-testid="mask-zoom">
              {Math.round(zoom * 100)}%
            </Mono>
            <ToolButton label={t("tool.zoomIn")} onClick={() => setZoom((z) => zoomStep(z, 1))}>
              <ZoomIn size={15} aria-hidden />
            </ToolButton>
            <ToolButton label={t("tool.fit")} onClick={() => setZoom(1)}>
              <Maximize2 size={14} aria-hidden />
            </ToolButton>
          </span>
          <Button
            size="sm"
            variant={drawMode ? "primary" : "outline"}
            aria-pressed={drawMode}
            onClick={() => setDrawMode((v) => !v)}
            disabled={view === "published"}
            data-testid="mask-draw"
          >
            <SquareDashed size={14} aria-hidden />
            {t("tool.draw")}
            <KeyHint action="draw" className={drawMode ? "border-current text-current" : ""} />
          </Button>
        </div>
        {draft && drawn ? (
          <div
            role="group"
            aria-label={t("tool.newBox")}
            className="flex flex-wrap items-center gap-1.5 rounded-lg border border-red-line bg-panel2 px-2.5 py-2"
            data-testid="draft-strip"
          >
            <strong className="me-1 text-[12.5px]">{t("tool.newBox")}</strong>
            {BOX_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                onClick={() => setKind(k)}
                className={cn(
                  "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-bold",
                  kind === k
                    ? "border-text bg-text text-bg"
                    : "border-line bg-transparent text-muted hover:text-text",
                )}
                data-testid={`draft-kind-${k}`}
              >
                <span
                  aria-hidden
                  className="size-2 rounded-full"
                  style={{ background: BOX_COLOR[k] }}
                />
                {words(k)}
              </button>
            ))}
            <span className="flex-1" />
            <Button
              ref={addRef}
              size="sm"
              loading={busy === "draft"}
              onClick={() => void add()}
              data-testid="draft-add"
            >
              {t("tool.add")}{" "}
              <Kbd className="border-current px-1 py-0 text-[10px] text-current">↵</Kbd>
            </Button>
            <Button size="sm" variant="ghost" onClick={cancelDraft}>
              {t("tool.cancel")} <KeyHint action="cancel" />
            </Button>
          </div>
        ) : (
          <p className="m-0 text-[12px] text-faint">
            {view === "masked"
              ? t("tool.maskedNote")
              : view === "published"
                ? t("tool.publishedNote")
                : drawMode
                  ? t("tool.drawing")
                  : t("tool.dragHint")}
          </p>
        )}
        {broken ? (
          <StageBroken onReload={onReload} />
        ) : (
          <Stage
            src={
              view === "published" && review.published_url
                ? review.published_url
                : review.preview_url
            }
            alt={t(view === "published" ? "tool.altPublished" : "tool.alt")}
            width={width}
            height={height}
            view={view}
            zoom={zoom}
            boxes={boxes}
            masks={review.reporter_masks}
            selected={selected}
            onSelect={setSelected}
            drawMode={drawMode}
            draft={draft}
            onDraft={(f) => {
              setDraft(f);
              setDrawn(false);
            }}
            onDrawn={(f) => {
              setDraft(f);
              setDrawn(true);
            }}
            onBroken={() => setBroken(true)}
          />
        )}
        <p className="m-0 font-mono text-[10.5px] text-faint" dir="ltr">
          {width}×{height} px
        </p>
      </div>
      <aside className="flex flex-col gap-4">
        <BoxList
          boxes={boxes}
          selected={selected}
          onSelect={setSelected}
          onDecide={(b, s) => void decide(b, s)}
          busy={busy}
        />
        <ReporterMasks
          masks={review.reporter_masks}
          ask={ask}
          onAsk={setAsk}
          onDecide={decideMasks}
          errorText={errorText}
        />
        <p className="m-0 flex flex-wrap items-center gap-1 text-[11.5px] leading-relaxed text-faint">
          <KeyHint action="nextBox" /> {t("tool.keyNext")} · <KeyHint action="confirm" />{" "}
          {t("boxes.confirm")} · <KeyHint action="reject" /> {t("boxes.reject")}
        </p>
      </aside>
    </div>
  );
}

function ToolButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="inline-grid size-7 place-items-center rounded-sm border-0 bg-transparent text-muted hover:bg-panel2 hover:text-text"
    >
      {children}
    </button>
  );
}
