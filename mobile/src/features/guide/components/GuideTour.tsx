/**
 * One step of a chapter on its real screen (contract section 3, the website's GuideSpotlight on
 * the phone): the screen dims (`guideDim`) except the part (`useGuideAnchor`), cut out with an SVG
 * path (a rounded hole), a 1px red ring with one soft pulse on arrival; the overlay holds the
 * touches. The card docks at the bottom, at the top when the part sits low (`place()` of the
 * website, phone mode), never over the part.
 *
 * Moving between steps opens the step's screen (`router.navigate`, the card says "Ouverture de la
 * page…"), lets it settle, waits for the part, brings it into view (`reveal`), then the cut-out
 * opens there; on the same screen the cut-out glides from one part to the next. Every frame the
 * part is measured again (`measureInWindow`): the cut-out follows a list that scrolls or loads.
 * No part: the card shows with a line saying so, never stuck. The phone's back button is the quit
 * question; reduced motion: no glide, no pulse, no fades.
 */
import { router, usePathname, type Href } from "expo-router";
import { memo, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import {
  AccessibilityInfo,
  Animated,
  BackHandler,
  Easing,
  Platform,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

import { Icon, Text } from "@/components/ui";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { anchors, waitForAnchor, type AnchorEntry } from "../anchors";
import { appPathOf, isAtPath, NAV_WAIT_MS } from "../nav";
import { dimPath, insideScreen, revealOnWeb, sameRect, sleep, waitFor } from "../spot";
import type { GuideServer } from "../web/api";
import {
  chapterSteps,
  GUIDE_ANCHOR_WAIT_MS,
  GUIDE_SETTLE_MS,
  GUIDE_SPOTLIGHT_PAD,
  positionOf,
  type ChapterKey,
} from "../web/data";
import { contextOf } from "../web/machine";
import { PHONE_EDGE, place, type Rect } from "../web/placement";
import { guideStore } from "../web/store";
import { GuideButton, GuideKicker, Segments } from "./parts";

/** The glide's time constant (ms): about 3 × this to arrive (the website's). */
const GLIDE_TAU = 70;
/** The lit part's corners (the cards' radius family). */
const HOLE_RADIUS = 12;
/** The pulse's first value: 0 is its rest (invisible, its own size). */
const PULSE_START = 0.001;
/** The card's height before it is measured. */
const CARD_GUESS = 230;

export type TourPhase = "moving" | "looking" | "shown" | "missing";

export interface GuideTourProps {
  server: GuideServer;
  chapter: ChapterKey;
  step: string;
  quitting: boolean;
  /** The tour is going away (fades out, lets the touches through, does nothing more). */
  leaving?: boolean;
  /** Faded out. */
  onGone?: () => void;
}

const send = guideStore.dispatch;

export function GuideTour({
  server,
  chapter,
  step: stepKey,
  quitting,
  leaving = false,
  onGone,
}: GuideTourProps) {
  const t = useTranslations("guide");
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const reduced = theme.reducedMotion;

  const ctx = contextOf(server);
  const steps = chapterSteps(ctx, chapter);
  const step = steps.find((s) => s.key === stepKey) ?? steps[0]!;
  const { n, total } = positionOf(steps, step.key);
  const last = n === total;

  const [phase, setPhase] = useState<TourPhase>("looking");
  const [lost, setLost] = useState(0);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [cardH, setCardH] = useState(0);
  const [hole, setHole] = useState<Rect | null>(null);

  const pathRef = useRef(pathname);
  const phaseRef = useRef<TourPhase>("looking");
  const foundRef = useRef<number | null>(null);
  const rootRef = useRef<View>(null);
  const origin = useRef({ x: 0, y: 0 });
  /** The part as last measured (overlay pixels, with its room), `null` when not shown. */
  const target = useRef<Rect | null>(null);
  const geo = useRef<{
    open: boolean;
    gliding: boolean;
    pulse: boolean;
    cardY: number;
    /** Where the card docks (`dockBottom` / `dockTop`). */
    side: string;
    /** Where the cut-out is now (it glides towards the part), and where it was last drawn. */
    hole: Rect | null;
    drawn: Rect | null;
  }>({
    open: false,
    gliding: false,
    pulse: false,
    cardY: Number.NaN,
    side: "dockBottom",
    hole: null,
    drawn: null,
  });
  const live = useRef({ box, cardH, rtl, insets, reduced, leaving });
  useLayoutEffect(() => {
    live.current = { box, cardH, rtl, insets, reduced, leaving };
  });

  const [fade] = useState(() => new Animated.Value(reduced ? 1 : 0));
  const [holeOpen] = useState(() => new Animated.Value(0));
  const [pulse] = useState(() => new Animated.Value(0));
  const [cardY] = useState(() => new Animated.Value(0));
  const [cardIn] = useState(() => new Animated.Value(0));

  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);

  const setPhaseBoth = (next: TourPhase) => {
    phaseRef.current = next;
    setPhase(next);
  };

  // ---- the overlay fades in, and out when the tour goes ----
  useEffect(() => {
    const anim = Animated.timing(fade, {
      toValue: leaving ? 0 : 1,
      duration: reduced ? 0 : 220,
      easing: Easing.bezier(...theme.easings.out),
      useNativeDriver: true,
    });
    anim.start(({ finished }) => {
      if (finished && leaving) onGone?.();
    });
    return () => anim.stop();
  }, [leaving, fade, reduced, onGone, theme.easings.out]);

  // ---- go to the step's screen, wait for the part, show it ----
  useEffect(() => {
    if (leaving) return;
    let cancelled = false;
    const isCancelled = () => cancelled;
    const run = async () => {
      const path = appPathOf(step, ctx);
      if (path && !isAtPath(pathRef.current, path)) {
        setPhaseBoth("moving");
        foundRef.current = null;
        try {
          router.navigate(path as Href);
        } catch {
          // the navigator is not ready: the wait below gives up and the step shows anyway
        }
        if (!(await waitFor(() => isAtPath(pathRef.current, path), NAV_WAIT_MS, isCancelled)))
          return;
        if (!(await sleep(GUIDE_SETTLE_MS, isCancelled))) return;
        setPhaseBoth("looking");
      } else if (phaseRef.current !== "shown") {
        setPhaseBoth("looking");
      }
      const entry: AnchorEntry | null = await waitForAnchor(
        anchors,
        step.anchor,
        GUIDE_ANCHOR_WAIT_MS,
        isCancelled,
      );
      if (cancelled) return;
      if (entry) {
        if (!entry.reveal() && Platform.OS === "web") revealOnWeb(entry.view, reduced);
        foundRef.current = entry.id;
        geo.current.gliding = true;
        geo.current.pulse = true;
        setPhaseBoth("shown");
      } else {
        foundRef.current = null;
        setPhaseBoth("missing");
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
    // `ctx` follows `server`; a new step, or a part lost, runs it again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.key, lost, leaving]);

  // ---- the part went away (its screen drew it again): look again, in place ----
  useEffect(
    () =>
      anchors.subscribe(() => {
        const id = foundRef.current;
        if (id === null || phaseRef.current !== "shown") return;
        const entry = anchors.get(id);
        if (entry && entry.view && entry.focused) return;
        foundRef.current = null;
        phaseRef.current = "looking";
        setLost((x) => x + 1);
      }),
    [],
  );

  // ---- every frame: where the part is, where the card goes, glide or follow ----
  useEffect(() => {
    let alive = true;
    let frame = 0;
    let before = Date.now();
    const g = geo.current;
    const pad = GUIDE_SPOTLIGHT_PAD;
    const tick = () => {
      if (!alive) return;
      frame = requestAnimationFrame(tick);
      const now = Date.now();
      const dt = Math.min(64, now - before);
      before = now;
      const { box: view, cardH: ch, rtl: isRtl, insets: safe, reduced: still } = live.current;
      if (view.w === 0) return;

      // measure the part (its answer is used from the next frame on)
      const id = phaseRef.current === "shown" ? foundRef.current : null;
      const part = id !== null ? anchors.get(id) : null;
      if (part?.view) {
        part.view.measureInWindow((x, y, w, h) => {
          if (!alive) return;
          const o = origin.current;
          target.current =
            w >= 2 && h >= 2
              ? { x: x - o.x - pad, y: y - o.y - pad, w: w + 2 * pad, h: h + 2 * pad }
              : null;
        });
      } else {
        target.current = null;
      }

      // where the card docks and what the cut-out shows (the website's maths, phone mode)
      const lit = id !== null ? target.current : null;
      const room = { w: view.w, h: Math.max(0, view.h - safe.top - safe.bottom) };
      const p = place({
        part: lit ? { ...lit, y: lit.y - safe.top } : null,
        popover: { w: view.w - 2 * PHONE_EDGE, h: ch || CARD_GUESS },
        viewport: room,
        dir: isRtl ? "rtl" : "ltr",
        phone: true,
      });
      const want = p.hole ? insideScreen({ ...p.hole, y: p.hole.y + safe.top }, view.w) : null;

      // the card: placed at once the first time, then it slides when it changes side; while a
      // screen opens it keeps its side (docked at the bottom, it follows its own height)
      const waiting = phaseRef.current === "moving" || phaseRef.current === "looking";
      const first = Number.isNaN(g.cardY);
      let y = p.y + safe.top;
      if (waiting && !first && g.side === "dockTop") y = g.cardY;
      else if (waiting && !first) y = safe.top + room.h - PHONE_EDGE - (ch || CARD_GUESS);
      else g.side = p.side;
      if (ch > 0 && (first || Math.abs(y - g.cardY) > 0.5)) {
        g.cardY = y;
        if (first || still) cardY.setValue(y);
        else
          Animated.timing(cardY, {
            toValue: y,
            duration: theme.durations.base,
            easing: Easing.bezier(...theme.easings.out),
            useNativeDriver: true,
          }).start();
        if (first)
          Animated.timing(cardIn, {
            toValue: 1,
            duration: still ? 0 : theme.durations.base,
            easing: Easing.bezier(...theme.easings.out),
            useNativeDriver: true,
          }).start();
      }

      // the cut-out: opens where the part is (nothing to glide from), glides between parts of
      // the same screen, follows a scroll at once, closes in place
      if (want && !g.open) {
        g.open = true;
        g.gliding = false;
        g.hole = want;
        g.drawn = want;
        setHole(want);
        Animated.timing(holeOpen, {
          toValue: 1,
          duration: still ? 0 : theme.durations.base,
          easing: Easing.bezier(...theme.easings.out),
          useNativeDriver: true,
        }).start();
        return;
      }
      if (!want && g.open) {
        g.open = false;
        Animated.timing(holeOpen, {
          toValue: 0,
          duration: still ? 0 : theme.durations.fast,
          useNativeDriver: true,
        }).start();
        return;
      }
      if (!want || !g.hole) return;
      const have = g.hole;
      const k = g.gliding && !still ? 1 - Math.exp(-dt / GLIDE_TAU) : 1;
      let next: Rect = {
        x: have.x + (want.x - have.x) * k,
        y: have.y + (want.y - have.y) * k,
        w: have.w + (want.w - have.w) * k,
        h: have.h + (want.h - have.h) * k,
      };
      const far = Math.max(
        Math.abs(want.x - next.x),
        Math.abs(want.y - next.y),
        Math.abs(want.w - next.w),
        Math.abs(want.h - next.h),
      );
      if (far < 0.5) {
        next = want;
        g.gliding = false;
        if (g.pulse && !still) {
          g.pulse = false;
          // one wave outwards, then back to rest (invisible, its own size)
          pulse.setValue(PULSE_START);
          Animated.timing(pulse, {
            toValue: 1,
            duration: 900,
            easing: Easing.bezier(...theme.easings.out),
            useNativeDriver: true,
          }).start(() => pulse.setValue(0));
        } else if (still) g.pulse = false;
      }
      g.hole = next;
      // drawn again only when it moved (half a pixel), and exactly where it lands
      if (!sameRect(g.drawn, next) || (next === want && g.drawn !== want)) {
        g.drawn = next;
        setHole(next);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
    };
  }, [
    cardY,
    cardIn,
    holeOpen,
    pulse,
    theme.durations.base,
    theme.durations.fast,
    theme.easings.out,
  ]);

  // ---- the phone's back button: the quit question (and back to the step from it) ----
  useEffect(() => {
    if (leaving) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      send({ type: quitting ? "stay" : "quit" });
      return true;
    });
    return () => sub.remove();
    // added again on every screen and step, so it stays the first one asked
  }, [quitting, leaving, pathname, step.key]);

  // ---- the browser build: the website's keys (→ / Enter next, ← back, flipped in Arabic; Esc
  // the quit question) ----
  const waitingNow = phase === "moving" || phase === "looking";
  useEffect(() => {
    if (Platform.OS !== "web" || leaving || typeof window === "undefined") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        send({ type: quitting ? "stay" : "quit" });
        return;
      }
      if (quitting || waitingNow) return;
      const forward = rtl ? "ArrowLeft" : "ArrowRight";
      const backward = rtl ? "ArrowRight" : "ArrowLeft";
      if (event.key === forward) {
        event.preventDefault();
        send({ type: "next" });
      } else if (event.key === backward && n > 1) {
        event.preventDefault();
        send({ type: "back" });
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [leaving, quitting, waitingNow, rtl, n]);

  // ---- say the step once it shows ----
  const title = t(`steps.${step.key}.title` as "steps.check.title");
  useEffect(() => {
    if (phase === "shown" || phase === "missing")
      AccessibilityInfo.announceForAccessibility(t("tour.aria", { n, total, title }));
    // once per step shown
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, step.key]);

  const onRootLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setBox((b) => (b.w === width && b.h === height ? b : { w: width, h: height }));
    rootRef.current?.measureInWindow((x, y) => {
      origin.current = { x, y };
    });
  };

  const chapterName = t(`chapters.${chapter}` as "chapters.shop", { track: ctx.track });
  const text = t(`steps.${step.key}.text` as "steps.messages.text", {
    track: ctx.track,
    kind: ctx.storeKind ?? "social",
  });
  const busy = phase === "moving" || phase === "looking";
  const c = theme.colors;

  return (
    <Animated.View
      ref={rootRef as RefObject<View>}
      onLayout={onRootLayout}
      testID="guide-tour"
      data-phase={phase}
      pointerEvents={leaving ? "none" : "auto"}
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        zIndex: 90,
        // nothing of the guide ever makes the screen wider (the pulse's wave stays inside)
        overflow: "hidden",
        // physical pixels: the measures are; the card's words turn right to left themselves
        direction: "ltr",
        opacity: fade,
      }}
    >
      {/* the dimmed screen with its hole, the hole's cover (it closes and opens), the ring */}
      <View
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        onStartShouldSetResponder={() => true}
      >
        {box.w > 0 ? (
          <Svg width={box.w} height={box.h} style={{ position: "absolute", top: 0, left: 0 }}>
            <Path d={dimPath(box, hole, HOLE_RADIUS)} fill={c.guideDim} fillRule="evenodd" />
          </Svg>
        ) : null}
        {hole ? (
          <>
            <Animated.View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: hole.x,
                top: hole.y,
                width: hole.w,
                height: hole.h,
                borderRadius: HOLE_RADIUS,
                backgroundColor: c.guideDim,
                opacity: holeOpen.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
              }}
            />
            <Animated.View
              pointerEvents="none"
              testID="guide-ring"
              style={{
                position: "absolute",
                left: hole.x,
                top: hole.y,
                width: hole.w,
                height: hole.h,
                borderRadius: HOLE_RADIUS,
                borderWidth: 1,
                borderColor: c.guideRing,
                opacity: holeOpen,
              }}
            />
            <Animated.View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: hole.x,
                top: hole.y,
                width: hole.w,
                height: hole.h,
                borderRadius: HOLE_RADIUS,
                borderWidth: 1.5,
                borderColor: c.guideRing,
                opacity: pulse.interpolate({
                  inputRange: [0, PULSE_START, 1],
                  outputRange: [0, 0.55, 0],
                }),
                transform: [
                  {
                    scaleX: pulse.interpolate({
                      inputRange: [0, PULSE_START, 1],
                      outputRange: [1, 1, 1 + 28 / Math.max(hole.w, 1)],
                    }),
                  },
                  {
                    scaleY: pulse.interpolate({
                      inputRange: [0, PULSE_START, 1],
                      outputRange: [1, 1, 1 + 28 / Math.max(hole.h, 1)],
                    }),
                  },
                ],
              }}
            />
          </>
        ) : null}
      </View>

      {/* the phase, for the flow tests of the browser build (`guide-phase-shown`...) */}
      <View testID={`guide-phase-${phase}`} pointerEvents="none" style={{ position: "absolute" }} />

      {/* the card (once the screen's width is known: at 0 px wide its words would stack up) */}
      {box.w > 0 ? (
        <Animated.View
          testID="guide-popover"
          data-step={step.key}
          aria-modal
          accessibilityViewIsModal
          role="dialog"
          aria-label={quitting ? t("quit.title") : title}
          onLayout={(e) => {
            const h = Math.round(e.nativeEvent.layout.height);
            setCardH((was) => (Math.abs(was - h) < 1 ? was : h));
          }}
          style={{
            position: "absolute",
            top: 0,
            left: PHONE_EDGE,
            width: Math.max(0, box.w - 2 * PHONE_EDGE),
            opacity: cardIn,
            transform: [
              { translateY: cardY },
              { translateY: cardIn.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) },
            ],
          }}
        >
          <Card
            rtl={rtl}
            quitting={quitting}
            stepKey={step.key}
            kicker={t("tour.k", { chapter: chapterName, n, total })}
            title={title}
            text={text}
            phase={phase}
            busy={busy}
            n={n}
            total={total}
            last={last}
          />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

/** The card's words and buttons (drawn again only when they change, never per frame). */
const Card = memo(function Card({
  rtl,
  quitting,
  stepKey,
  kicker,
  title,
  text,
  phase,
  busy,
  n,
  total,
  last,
}: {
  rtl: boolean;
  quitting: boolean;
  stepKey: string;
  kicker: string;
  title: string;
  text: string;
  phase: TourPhase;
  busy: boolean;
  n: number;
  total: number;
  last: boolean;
}) {
  const t = useTranslations("guide");
  const theme = useTheme();
  const c = theme.colors;
  return (
    <View
      style={{
        direction: rtl ? "rtl" : "ltr",
        borderRadius: theme.radii.lg,
        borderWidth: 1,
        borderColor: c.lineHi,
        backgroundColor: c.paper,
        boxShadow: theme.shadows.lg,
        overflow: "hidden",
      }}
    >
      {/* the website's thin highlight on the top edge */}
      <View
        style={{
          position: "absolute",
          top: 0,
          start: 14,
          end: 14,
          height: 1,
          backgroundColor: c.hi,
        }}
      />
      {quitting ? (
        <Swap key="quit">
          <QuitBody />
        </Swap>
      ) : (
        <View style={{ paddingHorizontal: 18, paddingTop: 16, paddingBottom: 14 }}>
          <Swap key={stepKey}>
            <GuideKicker testID="guide-kicker">{kicker}</GuideKicker>
            <Text
              face="display"
              weight={700}
              size={18}
              lineHeight={23}
              accessibilityRole="header"
              style={{ marginTop: 8, letterSpacing: -0.2 }}
              testID="guide-title"
            >
              {title}
            </Text>
            <Text size={14} tone="muted" lineHeight={21} style={{ marginTop: 6 }}>
              {text}
            </Text>
          </Swap>
          {phase === "moving" ? <Loading /> : null}
          {phase === "missing" ? (
            <View
              testID="guide-missing"
              style={{ flexDirection: "row", alignItems: "flex-start", gap: 6, marginTop: 10 }}
            >
              <View style={{ marginTop: 2 }}>
                <Icon name="info" size={13} tone="faint" />
              </View>
              <Text size={12.5} tone="faint" lineHeight={18} style={{ flex: 1 }}>
                {t("tour.missing")}
              </Text>
            </View>
          ) : null}
          <View style={{ marginTop: 14 }}>
            <Segments total={total} done={n} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 }}>
            <View style={{ marginStart: -10 }}>
              <GuideButton
                variant="text"
                label={t("tour.quit")}
                testID="guide-quit"
                onPress={() => send({ type: "quit" })}
              />
            </View>
            <View style={{ flex: 1 }} />
            {n > 1 ? (
              <GuideButton
                variant="secondary"
                label={t("tour.prev")}
                disabled={busy}
                testID="guide-back"
                onPress={() => send({ type: "back" })}
              />
            ) : null}
            <GuideButton
              label={last ? t("tour.finish") : t("tour.next")}
              iconEnd={last ? "check" : "chevronRight"}
              disabled={busy}
              testID="guide-next"
              onPress={() => send({ type: "next" })}
            />
          </View>
        </View>
      )}
    </View>
  );
});

/** The quit question, in place of the step (the website's QuitBody). */
function QuitBody() {
  const t = useTranslations("guide.quit");
  return (
    <View
      style={{ paddingHorizontal: 18, paddingTop: 16, paddingBottom: 14 }}
      testID="guide-quit-question"
    >
      <Text face="display" weight={700} size={18} lineHeight={23} accessibilityRole="header">
        {t("title")}
      </Text>
      <Text size={14} tone="muted" lineHeight={21} style={{ marginTop: 6 }}>
        {t("text")}
      </Text>
      <View style={{ gap: 8, marginTop: 16 }}>
        <GuideButton
          wide
          label={t("stay")}
          testID="guide-quit-stay"
          onPress={() => send({ type: "stay" })}
        />
        <GuideButton
          wide
          variant="secondary"
          label={t("later")}
          testID="guide-quit-later"
          onPress={() => send({ type: "later" })}
        />
        <GuideButton
          wide
          variant="text"
          label={t("dismiss")}
          testID="guide-quit-dismiss"
          onPress={() => send({ type: "dismiss" })}
        />
      </View>
    </View>
  );
}

/** A step's words arriving (a 3px rise and a fade; nothing with reduced motion). */
function Swap({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  const [shown] = useState(() => new Animated.Value(theme.reducedMotion ? 1 : 0));
  useEffect(() => {
    if (theme.reducedMotion) return;
    const anim = Animated.timing(shown, {
      toValue: 1,
      duration: 220,
      easing: Easing.bezier(...theme.easings.out),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [shown, theme.reducedMotion, theme.easings.out]);
  return (
    <Animated.View
      style={{
        opacity: shown,
        transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [3, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

/** "Ouverture de la page…" and a thin line with a light sweeping along it. */
function Loading() {
  const t = useTranslations("guide.tour");
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const [sweep] = useState(() => new Animated.Value(0));
  const [w, setW] = useState(0);
  useEffect(() => {
    if (theme.reducedMotion) return;
    const loop = Animated.loop(
      Animated.timing(sweep, {
        toValue: 1,
        duration: theme.durations.sweep,
        easing: Easing.bezier(...theme.easings.out),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [sweep, theme.reducedMotion, theme.durations.sweep, theme.easings.out]);
  const span = w * 0.34;
  return (
    <View style={{ marginTop: 12, gap: 6 }} testID="guide-loading">
      <Text size={12} tone="faint">
        {t("loading")}
      </Text>
      <View
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        style={{ height: 1, overflow: "hidden", backgroundColor: theme.colors.line }}
      >
        {w > 0 && !theme.reducedMotion ? (
          <Animated.View
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: 0,
              width: span,
              backgroundColor: theme.colors.text,
              opacity: 0.7,
              transform: [
                {
                  translateX: sweep.interpolate({
                    inputRange: [0, 1],
                    outputRange: rtl ? [w, -span] : [-span, w],
                  }),
                },
              ],
            }}
          />
        ) : null}
      </View>
    </View>
  );
}
