"use client";

import { motion } from "motion/react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { GUIDE_TRANSITION_NAME, useLenis, usePrefersReducedMotion } from "@/components/motion";
import { Icon, useFocusTrap, useIsPhone } from "@/components/ui";
import { isRtl, useRouter, usePathname } from "@/i18n";
import { cn, focusRing } from "@/lib/utils";

import type { GuideServer } from "../api";
import {
  chapterSteps,
  GUIDE_ANCHOR_WAIT_MS,
  GUIDE_SETTLE_MS,
  GUIDE_SPOTLIGHT_PAD,
  positionOf,
  stepPath,
  type ChapterKey,
} from "../data";
import { queryAnchor, scrollBox, sleep, waitForAnchor, waitUntil } from "../dom";
import styles from "../guide.module.css";
import { contextOf } from "../machine";
import { place, scrollDelta, type ArrowEdge, type Rect } from "../placement";
import { guideStore } from "../store";
import { isAt, webPlace } from "../web";
import { GuideButton } from "./parts";

/** How long a page may take to open before the step shows anyway (a cold dev compile is slow). */
const NAV_WAIT_MS = 10_000;
/** The glide's time constant (ms): about 3 × this to arrive. */
const GLIDE_TAU = 70;
/** The lit part's corners (the cards' radius family). */
const HOLE_RADIUS = 12;
/** A page still drawing (a list, a card above that loads late) moves the part after it was
 * brought into view: it is checked again this often, this many times, unless she scrolls. */
const KEEP_IN_VIEW_MS = 350;
const KEEP_IN_VIEW_TRIES = 6;
/** Moves smaller than this are left alone (px). */
const KEEP_IN_VIEW_SLACK = 32;
/** A step shown without its part keeps looking for it this long. */
const LATE_ANCHOR_MS = 20_000;

type Phase = "moving" | "looking" | "shown" | "missing";

export interface GuideTourProps {
  server: GuideServer;
  chapter: ChapterKey;
  step: string;
  quitting: boolean;
}

/**
 * One step of a chapter, on its real page (docs/contracts/guide.md section 2, GuideSpotlight):
 * the page dims (`--guide-dim`) except the part (`[data-guide]`), cut out with an SVG mask and a
 * 1px red ring with one soft pulse on arrival; the overlay holds the clicks. The popover sits
 * beside the part (`placement.ts`), docked at the bottom under 640px. Moving between steps goes
 * to the step's page, waits for it to settle, looks for the part, brings it into view; both the
 * cut-out and the popover glide there and then follow the page (scroll, resize, a list that
 * loads). No part: the popover shows centred with a line saying so, never stuck.
 */
export function GuideTour({ server, chapter, step: stepKey, quitting }: GuideTourProps) {
  const t = useTranslations("guide");
  const router = useRouter();
  const pathname = usePathname();
  const locale = useLocale();
  const rtl = isRtl(locale);
  const reduced = usePrefersReducedMotion();
  const phone = useIsPhone();
  const lenis = useLenis();
  const ids = useId();
  const maskId = `${ids}-mask`;

  const ctx = contextOf(server);
  const steps = chapterSteps(ctx, chapter);
  const step = steps.find((s) => s.key === stepKey) ?? steps[0]!;
  const { n, total } = positionOf(steps, step.key);
  const last = n === total;

  const [phase, setPhase] = useState<Phase>("looking");
  // the part vanished from its page (redrawn, the browser's back button): look again, in place
  const [lost, setLost] = useState(0);
  const lookOnly = useRef(false);

  const anchorRef = useRef<HTMLElement | null>(null);
  const phaseRef = useRef<Phase>("looking");
  /** She scrolled the page herself during this step: the guide no longer scrolls it. */
  const userMoved = useRef(false);
  /** Where the guide is scrolling the page to: the popover goes straight to where the part will
   * be, instead of chasing it from side to side while the page moves. */
  const scrollingTo = useRef<{ y: number; until: number } | null>(null);
  const pathRef = useRef(pathname);
  const holeRef = useRef<SVGRectElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const arrowRef = useRef<HTMLSpanElement | null>(null);
  const nextRef = useRef<HTMLButtonElement | null>(null);
  const stayRef = useRef<HTMLButtonElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const geo = useRef({
    ready: false,
    hx: 0,
    hy: 0,
    hw: 0,
    hh: 0,
    px: 0,
    py: 0,
    holeOn: false,
    gliding: true,
    pulse: false,
    sx: 0,
    sy: 0,
    tx: 0,
    ty: 0,
  });

  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);

  const setPhaseBoth = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
    geo.current.gliding = true;
  }, []);

  // ---- bring the part into view (the page, and a column that scrolls on its own) ----
  const bringIntoView = useCallback(
    (el: HTMLElement, slack = 0) => {
      const box = scrollBox(el);
      const behavior: ScrollBehavior = reduced ? "auto" : "smooth";
      if (box) {
        const r = el.getBoundingClientRect();
        const b = box.getBoundingClientRect();
        if (r.top < b.top || r.bottom > b.bottom) {
          box.scrollTo({ top: box.scrollTop + r.top - b.top - 12, behavior });
        }
      }
      const r = el.getBoundingClientRect();
      const pad = GUIDE_SPOTLIGHT_PAD;
      const card = boxRef.current;
      const delta = scrollDelta(
        { x: r.left - pad, y: r.top - pad, w: r.width + 2 * pad, h: r.height + 2 * pad },
        { w: card?.offsetWidth ?? 360, h: card?.offsetHeight ?? 220 },
        { w: document.documentElement.clientWidth, h: document.documentElement.clientHeight },
        phone,
      );
      if (delta === null || Math.abs(delta) <= slack) return;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const top = Math.min(Math.max(0, window.scrollY + delta), Math.max(0, max));
      scrollingTo.current = { y: top, until: performance.now() + 1200 };
      if (lenis && !reduced) lenis.scrollTo(top, { duration: 0.75, force: true });
      else window.scrollTo({ top, behavior });
    },
    [lenis, phone, reduced],
  );

  // ---- go to the step's page, wait for the part, show it ----
  useEffect(() => {
    const abort = new AbortController();
    const { signal } = abort;
    const inPlace = lookOnly.current;
    lookOnly.current = false;
    const run = async () => {
      const path = stepPath(step, ctx);
      const where = path ? webPlace(path, step.key) : null;
      if (where && !inPlace && !isAt(where, pathRef.current, window.location.search)) {
        setPhaseBoth("moving");
        anchorRef.current = null;
        router.push({ pathname: where.pathname, query: where.query });
        if (!(await waitUntil(() => pathRef.current === where.pathname, NAV_WAIT_MS, signal)))
          return;
        if (!(await sleep(GUIDE_SETTLE_MS, signal))) return;
        setPhaseBoth("looking");
      } else if (phaseRef.current !== "shown") {
        setPhaseBoth("looking");
      }
      let el = await waitForAnchor(step.anchor, GUIDE_ANCHOR_WAIT_MS, signal);
      if (signal.aborted) return;
      if (!el) {
        // shown without its part (never stuck), and still watching: a page slow to draw it
        // (or a list that fills later) lights it up as soon as it comes
        anchorRef.current = null;
        setPhaseBoth("missing");
        el = await waitForAnchor(step.anchor, LATE_ANCHOR_MS, signal);
        if (!el || signal.aborted) return;
      }
      anchorRef.current = el;
      userMoved.current = false;
      bringIntoView(el);
      geo.current.pulse = true;
      setPhaseBoth("shown");
      for (let i = 0; i < KEEP_IN_VIEW_TRIES; i++) {
        if (!(await sleep(KEEP_IN_VIEW_MS, signal)) || userMoved.current) return;
        if (anchorRef.current === el) bringIntoView(el, KEEP_IN_VIEW_SLACK);
      }
    };
    void run();
    return () => abort.abort();
    // `ctx` follows `server`; a new step, or a part lost, runs it again
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see above
  }, [step.key, lost]);

  // ---- every frame: where the part is, where the popover goes, glide or follow ----
  useEffect(() => {
    let frame = 0;
    let before = performance.now();
    const g = geo.current;
    const tick = (now: number) => {
      const dt = Math.min(64, now - before);
      before = now;
      frame = requestAnimationFrame(tick);
      const card = boxRef.current;
      if (!card) return;
      const view = {
        w: document.documentElement.clientWidth,
        h: document.documentElement.clientHeight,
      };
      const el = anchorRef.current;
      if (el && !el.isConnected) {
        // the page drew the part again (a list that reloaded): the same anchor, at once
        const again = queryAnchor(
          el.getAttribute("data-guide") ?? el.getAttribute("data-guide-alt") ?? "",
        );
        anchorRef.current = again;
        if (!again && phaseRef.current === "shown") {
          phaseRef.current = "looking";
          lookOnly.current = true;
          setLost((x) => x + 1);
        }
      }
      const shownEl = phaseRef.current === "shown" ? anchorRef.current : null;
      let part: Rect | null = null;
      if (shownEl) {
        const r = shownEl.getBoundingClientRect();
        const pad = GUIDE_SPOTLIGHT_PAD;
        part = { x: r.left - pad, y: r.top - pad, w: r.width + 2 * pad, h: r.height + 2 * pad };
      }
      const size = { w: card.offsetWidth, h: card.offsetHeight };
      const dir = rtl ? "rtl" : "ltr";
      const p = place({ part, popover: size, viewport: view, dir, phone });
      // while the guide scrolls the page, the popover aims at where the part will stop
      const going = scrollingTo.current;
      let aim = p;
      if (going && part) {
        const left = going.y - window.scrollY;
        if (now > going.until || Math.abs(left) < 1) scrollingTo.current = null;
        else
          aim = place({
            part: { ...part, y: part.y - left },
            popover: size,
            viewport: view,
            dir,
            phone,
          });
      }
      const waiting = phaseRef.current === "moving" || phaseRef.current === "looking";

      // targets: the popover waits where it is while a page opens
      if (!waiting || !g.ready) {
        g.tx = aim.x;
        g.ty = aim.y;
      }
      const hole = p.hole;
      const scrolled = window.scrollX !== g.sx || window.scrollY !== g.sy;
      g.sx = window.scrollX;
      g.sy = window.scrollY;

      if (!g.ready) {
        g.px = g.tx;
        g.py = g.ty;
        g.ready = true;
      }
      // the cut-out appears where the part is (it was hidden: nothing to glide from)
      if (hole && !g.holeOn) {
        g.hx = hole.x;
        g.hy = hole.y;
        g.hw = hole.w;
        g.hh = hole.h;
        g.holeOn = true;
        g.pulse = true;
        holeRef.current?.setAttribute("fill-opacity", "1");
        if (ringRef.current) ringRef.current.style.opacity = "1";
      } else if (!hole && g.holeOn) {
        g.holeOn = false;
        holeRef.current?.setAttribute("fill-opacity", "0");
        if (ringRef.current) ringRef.current.style.opacity = "0";
      }

      const want = hole ? [hole.x, hole.y, hole.w, hole.h] : [g.hx, g.hy, g.hw, g.hh];
      const have = [g.hx, g.hy, g.hw, g.hh];
      const far = Math.max(
        ...want.map((v, i) => Math.abs(v - have[i]!)),
        Math.abs(g.tx - g.px),
        Math.abs(g.ty - g.py),
      );
      // the page moved under it without a scroll (a list loaded, the popover's words changed)
      if (far > 0.5 && !scrolled) g.gliding = true;
      const glide = g.gliding && !reduced;
      const k = glide ? 1 - Math.exp(-dt / GLIDE_TAU) : 1;
      g.hx += (want[0]! - g.hx) * k;
      g.hy += (want[1]! - g.hy) * k;
      g.hw += (want[2]! - g.hw) * k;
      g.hh += (want[3]! - g.hh) * k;
      g.px += (g.tx - g.px) * k;
      g.py += (g.ty - g.py) * k;
      if (far < 0.5) g.gliding = false;

      // draw
      const holeEl = holeRef.current;
      if (holeEl) {
        holeEl.setAttribute("x", g.hx.toFixed(1));
        holeEl.setAttribute("y", g.hy.toFixed(1));
        holeEl.setAttribute("width", Math.max(0, g.hw).toFixed(1));
        holeEl.setAttribute("height", Math.max(0, g.hh).toFixed(1));
      }
      const ring = ringRef.current;
      if (ring) {
        ring.style.transform = `translate3d(${g.hx.toFixed(1)}px, ${g.hy.toFixed(1)}px, 0)`;
        ring.style.width = `${Math.max(0, g.hw).toFixed(1)}px`;
        ring.style.height = `${Math.max(0, g.hh).toFixed(1)}px`;
        if (g.pulse && g.holeOn && !g.gliding && !reduced) {
          g.pulse = false;
          ring.removeAttribute("data-pulse");
          void ring.offsetWidth;
          ring.setAttribute("data-pulse", "");
        } else if (g.pulse && reduced) g.pulse = false;
      }
      card.style.transform = `translate3d(${g.px.toFixed(1)}px, ${g.py.toFixed(1)}px, 0)`;
      // settled: the part found, the page and the popover at rest (the arrow shows; tests wait for it)
      const settled = !waiting && !g.gliding && !scrollingTo.current;
      const arrow = arrowRef.current;
      if (arrow) {
        const a = settled && phaseRef.current === "shown" ? p.arrow : null;
        arrow.style.opacity = a ? "1" : "0";
        if (a) placeArrow(arrow, a.edge, a.offset);
      }
      const root = rootRef.current;
      if (root && (root.dataset.settled === "true") !== settled) {
        root.dataset.settled = String(settled);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [phone, reduced, rtl]);

  // her own scrolling (wheel, touch, keys) stops the guide from scrolling for her
  useEffect(() => {
    const mine = () => {
      userMoved.current = true;
    };
    window.addEventListener("wheel", mine, { passive: true });
    window.addEventListener("touchmove", mine, { passive: true });
    return () => {
      window.removeEventListener("wheel", mine);
      window.removeEventListener("touchmove", mine);
    };
  }, []);

  // a new step glides from the last one
  useEffect(() => {
    geo.current.gliding = true;
    geo.current.pulse = true;
  }, [step.key]);

  // ---- focus: inside the popover; the quit question takes it, and gives it back ----
  useFocusTrap(boxRef, true, `${ids}-tour`, { initialFocus: () => nextRef.current });
  useEffect(() => {
    const target = quitting ? stayRef.current : nextRef.current;
    if (target && !target.disabled) target.focus({ preventScroll: true });
  }, [quitting, step.key, phase]);

  const busy = phase === "moving" || phase === "looking";

  // ---- keys: → / Enter next, ← back (the other way round in Arabic), Esc the quit question ----
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Tab" || event.key === "Shift") return;
      // the page's own shortcuts (J / K, "/", N…) wait while the guide is on screen
      event.stopPropagation();
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "Escape") {
        event.preventDefault();
        guideStore.dispatch({ type: quitting ? "stay" : "quit" });
        return;
      }
      if (quitting || busy) return;
      const forward = rtl ? "ArrowLeft" : "ArrowRight";
      const backward = rtl ? "ArrowRight" : "ArrowLeft";
      const onButton = event.target instanceof HTMLElement && event.target.closest("button");
      if (event.key === forward || (event.key === "Enter" && !onButton)) {
        event.preventDefault();
        guideStore.dispatch({ type: "next" });
      } else if (event.key === backward && n > 1) {
        event.preventDefault();
        guideStore.dispatch({ type: "back" });
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [quitting, busy, rtl, n]);

  const chapterName = t(`chapters.${chapter}` as "chapters.shop", { track: ctx.track });
  const args = { track: ctx.track, kind: ctx.storeKind ?? "social" };
  const title = t(`steps.${step.key}.title` as "steps.check.title");
  const text = t(`steps.${step.key}.text` as "steps.messages.text", args);

  return (
    <motion.div
      ref={rootRef}
      className="fixed inset-0 z-90"
      style={{ viewTransitionName: GUIDE_TRANSITION_NAME }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0 : 0.22 }}
      data-testid="guide-tour"
      data-phase={phase}
    >
      {/* the dimmed page, the cut-out, and the layer that holds the clicks */}
      <div aria-hidden="true" className="absolute inset-0" data-guide-own="">
        <svg className="absolute inset-0 size-full" focusable="false">
          <defs>
            <mask id={maskId}>
              <rect width="100%" height="100%" fill="white" />
              <rect
                ref={holeRef}
                className={styles.hole}
                rx={HOLE_RADIUS}
                fill="black"
                fillOpacity={0}
              />
            </mask>
          </defs>
          <rect
            width="100%"
            height="100%"
            className="fill-(--guide-dim)"
            mask={`url(#${maskId})`}
          />
        </svg>
        <div
          ref={ringRef}
          className={cn(styles.ring, "pointer-events-none absolute top-0 left-0 rounded-tile")}
          style={{ opacity: 0 }}
          data-testid="guide-ring"
        />
      </div>

      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-label={t("aria")}
        aria-describedby={`${ids}-title ${ids}-text`}
        data-guide-own=""
        className="fixed top-0 left-0 z-[1] w-[min(360px,calc(100vw-32px))] outline-none max-[639px]:w-[calc(100vw-16px)]"
        style={{ transform: "translate3d(-9999px, 0, 0)" }}
        tabIndex={-1}
        data-testid="guide-popover"
        data-step={step.key}
      >
        <span
          ref={arrowRef}
          aria-hidden="true"
          className={cn(
            styles.arrow,
            "absolute z-[1] size-3 rotate-45 border-line-hi bg-paper opacity-0",
          )}
        />
        <div
          ref={cardRef}
          className={cn(
            styles.card,
            "relative overflow-hidden rounded-lg border border-line-hi bg-paper text-text shadow-lg",
            "before:pointer-events-none before:absolute before:inset-x-[14px] before:top-0 before:h-px before:bg-[linear-gradient(90deg,transparent,var(--hi),transparent)]",
          )}
        >
          {quitting ? (
            <QuitBody stayRef={stayRef} titleId={`${ids}-title`} textId={`${ids}-text`} />
          ) : (
            <div className="px-[18px] pt-4 pb-4">
              <div key={step.key} className={styles.swap}>
                <p className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.14em] text-faint uppercase">
                  {t("tour.k", { chapter: chapterName, n, total })}
                </p>
                <h2
                  id={`${ids}-title`}
                  className="m-0 mt-2 font-display text-[17.5px] leading-[1.25] font-bold tracking-[-0.01em]"
                >
                  {title}
                </h2>
                <p
                  id={`${ids}-text`}
                  className="m-0 mt-1.5 text-[13.5px] leading-[1.55] text-muted"
                >
                  {text}
                </p>
              </div>
              {phase === "moving" ? (
                <div className="mt-3" data-testid="guide-loading">
                  <p className="m-0 text-[12px] text-faint">{t("tour.loading")}</p>
                  <div aria-hidden="true" className={cn(styles.loading, "mt-1.5")} />
                </div>
              ) : null}
              {phase === "missing" ? (
                <p
                  className="m-0 mt-2.5 flex items-start gap-1.5 text-[12.5px] leading-[1.45] text-faint"
                  data-testid="guide-missing"
                >
                  <Icon name="info" size={13} className="mt-px shrink-0" />
                  {t("tour.missing")}
                </p>
              ) : null}
              <div aria-hidden="true" className="mt-4 flex gap-1">
                {steps.map((s, i) => (
                  <span
                    key={s.key}
                    className={cn(
                      "h-[3px] flex-1 rounded-bar transition-colors duration-normal",
                      i < n ? "bg-text" : "bg-line",
                    )}
                  />
                ))}
              </div>
              <div className="mt-3.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => guideStore.dispatch({ type: "quit" })}
                  className={cn(
                    "-ms-2 inline-flex h-9 cursor-pointer items-center rounded-sm border-0 bg-transparent px-2 text-[13px] font-semibold text-muted hover:text-text",
                    focusRing,
                  )}
                  data-testid="guide-quit"
                >
                  {t("tour.quit")}
                </button>
                <span className="flex-1" />
                {n > 1 ? (
                  <GuideButton
                    variant="secondary"
                    disabled={busy}
                    onClick={() => guideStore.dispatch({ type: "back" })}
                    data-testid="guide-back"
                  >
                    {t("tour.prev")}
                  </GuideButton>
                ) : null}
                <GuideButton
                  ref={nextRef}
                  disabled={busy}
                  onClick={() => guideStore.dispatch({ type: "next" })}
                  data-testid="guide-next"
                >
                  {last ? t("tour.finish") : t("tour.next")}
                  <Icon
                    name={last ? "check" : "chevronRight"}
                    size={14}
                    strokeWidth={2.6}
                    className={last ? undefined : "rtl:-scale-x-100"}
                  />
                </GuideButton>
              </div>
            </div>
          )}
          {quitting ? null : (
            <p className="m-0 border-t border-line2 px-[18px] py-2 font-mono text-[10.5px] tracking-[0.04em] text-faint max-[639px]:hidden">
              {t("tour.keys")}
            </p>
          )}
        </div>
        <p aria-live="polite" className="sr-only">
          {phase === "shown" || phase === "missing" ? t("tour.aria", { n, total, title }) : ""}
        </p>
      </div>
    </motion.div>
  );
}

function QuitBody({
  stayRef,
  titleId,
  textId,
}: {
  stayRef: React.RefObject<HTMLButtonElement | null>;
  titleId: string;
  textId: string;
}) {
  const t = useTranslations("guide.quit");
  return (
    <div className={cn(styles.swap, "px-[18px] pt-4 pb-4")} data-testid="guide-quit-question">
      <h2 id={titleId} className="m-0 font-display text-[17.5px] font-bold tracking-[-0.01em]">
        {t("title")}
      </h2>
      <p id={textId} className="m-0 mt-1.5 text-[13.5px] leading-[1.55] text-muted">
        {t("text")}
      </p>
      <div className="mt-4 flex flex-col gap-2">
        <GuideButton ref={stayRef} onClick={() => guideStore.dispatch({ type: "stay" })} wide>
          {t("stay")}
        </GuideButton>
        <GuideButton
          variant="secondary"
          wide
          onClick={() => guideStore.dispatch({ type: "later" })}
          data-testid="guide-quit-later"
        >
          {t("later")}
        </GuideButton>
        <button
          type="button"
          onClick={() => guideStore.dispatch({ type: "dismiss" })}
          className={cn(
            "inline-flex h-9 cursor-pointer items-center justify-center rounded-sm border-0 bg-transparent px-2 text-[13px] font-semibold text-muted hover:text-text",
            focusRing,
          )}
          data-testid="guide-quit-dismiss"
        >
          {t("dismiss")}
        </button>
      </div>
    </div>
  );
}

/** The arrow on the popover's edge facing the part (a square turned 45°, two borders). */
function placeArrow(el: HTMLSpanElement, edge: ArrowEdge, offset: number) {
  const s = el.style;
  s.top = s.bottom = s.left = s.right = "";
  s.borderWidth = "0";
  const half = "-6.5px";
  if (edge === "top" || edge === "bottom") {
    s.left = `${offset - 6}px`;
    if (edge === "top") {
      s.top = half;
      s.borderTopWidth = s.borderLeftWidth = "1px";
    } else {
      s.bottom = half;
      s.borderBottomWidth = s.borderRightWidth = "1px";
    }
  } else {
    s.top = `${offset - 6}px`;
    if (edge === "left") {
      s.left = half;
      s.borderBottomWidth = s.borderLeftWidth = "1px";
    } else {
      s.right = half;
      s.borderTopWidth = s.borderRightWidth = "1px";
    }
  }
  s.borderStyle = "solid";
}
