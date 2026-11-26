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

const GLIDE_TAU = 70;
const HOLE_RADIUS = 12;
const PULSE_START = 0.001;
const CARD_GUESS = 230;

export type TourPhase = "moving" | "looking" | "shown" | "missing";

export interface GuideTourProps {
  server: GuideServer;
  chapter: ChapterKey;
  step: string;
  quitting: boolean;
  leaving?: boolean;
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
  const [shownKey, setShownKey] = useState<string | null>(null);
  const [lost, setLost] = useState(0);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [cardH, setCardH] = useState(0);
  const [hole, setHole] = useState<Rect | null>(null);

  const pathRef = useRef(pathname);
  const phaseRef = useRef<TourPhase>("looking");
  const foundRef = useRef<number | null>(null);
  const rootRef = useRef<View>(null);
  const origin = useRef({ x: 0, y: 0 });
  const target = useRef<Rect | null>(null);
  const geo = useRef<{
    open: boolean;
    gliding: boolean;
    pulse: boolean;
    cardY: number;
    side: string;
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
        } catch {}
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
        setShownKey(step.key);
      } else {
        foundRef.current = null;
        setPhaseBoth("missing");
        setShownKey(step.key);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.key, lost, leaving]);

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

  useEffect(() => {
    if (leaving) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      send({ type: quitting ? "stay" : "quit" });
      return true;
    });
    return () => sub.remove();
  }, [quitting, leaving, pathname, step.key]);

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

  const shownStep = steps.find((s) => s.key === shownKey) ?? null;
  const view = shownStep ?? step;
  const { n: viewN } = positionOf(steps, view.key);
  const title = t(`steps.${view.key}.title` as "steps.check.title");
  useEffect(() => {
    if (phase === "shown" || phase === "missing")
      AccessibilityInfo.announceForAccessibility(t("tour.aria", { n, total, title }));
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
  const text = t(`steps.${view.key}.text` as "steps.messages.text", {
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
        overflow: "hidden",
        direction: "ltr",
        opacity: fade,
      }}
    >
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

      <View testID={`guide-phase-${phase}`} pointerEvents="none" style={{ position: "absolute" }} />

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
            opacity: shownStep ? cardIn : 0,
            transform: [
              { translateY: cardY },
              { translateY: cardIn.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) },
            ],
          }}
        >
          <Card
            rtl={rtl}
            quitting={quitting}
            stepKey={view.key}
            kicker={t("tour.k", { chapter: chapterName, n: viewN, total })}
            title={title}
            text={text}
            phase={phase}
            busy={busy}
            n={viewN}
            total={total}
            last={last}
          />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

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
