/**
 * The motion language (motion.ts, window.tsx, reveal.tsx, transitions.tsx, the Toast and the
 * Segmented of controls.tsx): springs that settle without a bounce, a sheet that closes past a
 * share of its height or on a fling, windows that keep what they showed while they close and
 * then go (with `Presence` for a window drawn only while open), a decision window that a press
 * beside does not close, reduced motion (no movement), toasts that come and go, the first rows
 * that fade in only after their skeletons, and the screens' transitions per platform and
 * direction.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react-native";
import { createElement, useState, type ReactNode } from "react";
import { Platform, Pressable, Text } from "react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/theme";

import { Segmented, Sheet, ToastProvider, useToast } from "../controls";
import {
  dragCloses,
  DISMISS,
  EXITS,
  flingDuration,
  resist,
  SPRINGS,
  type SpringSpec,
} from "../motion";
import { FadeIn, useReveal } from "../reveal";
import { useStackMotion, useTabMotion } from "../transitions";
import { Presence, Window } from "../window";

const mockStore: { locale: string; reduced: string | null } = { locale: "fr", reduced: null };

jest.mock("@/lib/storage", () => ({
  KEYS: { locale: "tl_locale", theme: "tl_theme", reducedMotion: "tl_reduced_motion" },
  getItem: (key: string) =>
    key === "tl_locale" ? mockStore.locale : key === "tl_reduced_motion" ? mockStore.reduced : null,
  setItem: () => undefined,
  removeItem: () => undefined,
}));

const metrics = {
  frame: { x: 0, y: 0, width: 375, height: 812 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function wrap(children: ReactNode) {
  return createElement(
    SafeAreaProvider,
    { initialMetrics: metrics },
    createElement(ThemeProvider, null, createElement(I18nProvider, null, children)),
  );
}

const Providers = ({ children }: { children: ReactNode }) => wrap(children);

/** Lets the animations run (`ms` of fake time) and what they call afterwards settle. */
async function run(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
    await Promise.resolve();
    await Promise.resolve();
  });
}

/** A sheet's height arrives (it rises once it is measured). */
async function measure(testID: string, height = 400) {
  await fireEvent(screen.getByTestId(testID), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: 375, height } },
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  mockStore.locale = "fr";
  mockStore.reduced = null;
});

afterEach(() => {
  jest.useRealTimers();
});

describe("the numbers", () => {
  const isCritical = (s: SpringSpec) =>
    Math.abs(s.damping - 2 * Math.sqrt(s.stiffness * s.mass)) < 1e-9;

  it("every spring is critically damped: it settles without passing its mark", () => {
    for (const spring of Object.values(SPRINGS)) expect(isCritical(spring)).toBe(true);
  });

  it("closing is quicker than opening", () => {
    // a critically damped spring is about 6.6 / ω from rest (1 %)
    const omega = Math.sqrt(SPRINGS.rise.stiffness / SPRINGS.rise.mass);
    const riseMs = (6.6 / omega) * 1000;
    expect(EXITS.window).toBeLessThan(riseMs);
  });

  it("a drag closes past a share of the height, or on a fling downwards", () => {
    expect(dragCloses(100, 400, 0)).toBe(false);
    expect(dragCloses(400 * DISMISS.share + 1, 400, 0)).toBe(true);
    expect(dragCloses(20, 400, DISMISS.fling + 1)).toBe(true);
    // a fling while above its place, or a window not measured yet: it stays
    expect(dragCloses(-10, 400, DISMISS.fling + 1)).toBe(false);
    expect(dragCloses(300, 0, 0)).toBe(false);
  });

  it("a flung sheet leaves at about the finger's speed, never slower than a normal exit", () => {
    expect(flingDuration(300, 3000)).toBe(200);
    expect(flingDuration(10, 5000)).toBe(120);
    expect(flingDuration(600, 100)).toBe(EXITS.window + 60);
  });

  it("above its place a drag resists (rubber band, 24 px at most)", () => {
    expect(resist(50)).toBe(50);
    expect(resist(-40)).toBe(-10);
    expect(resist(-400)).toBe(-24);
  });
});

describe("a window", () => {
  function Owner({ initial = true }: { initial?: boolean }) {
    const [open, setOpen] = useState(initial);
    const [closed, setClosed] = useState(0);
    return (
      <>
        <Pressable testID="toggle" onPress={() => setOpen((o) => !o)}>
          <Text>{`closed ${closed}`}</Text>
        </Pressable>
        <Sheet
          open={open}
          onClose={() => setOpen(false)}
          onClosed={() => setClosed((n) => n + 1)}
          title={open ? "Fenêtre" : undefined}
          testID="w"
        >
          {open ? <Text>contenu</Text> : null}
        </Sheet>
      </>
    );
  }

  it("opens, closes from the backdrop, keeps its words while it goes, then is gone", async () => {
    await render(wrap(<Owner />));
    await measure("w");
    await run(500);
    expect(screen.getByText("Fenêtre")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("w-backdrop"));
    // closing: the owner says closed, the window still shows what it showed
    expect(screen.getByText("contenu")).toBeTruthy();
    expect(screen.getByText("Fenêtre")).toBeTruthy();
    await run(EXITS.window + 100);
    expect(screen.queryByTestId("w")).toBeNull();
    expect(screen.getByText("closed 1")).toBeTruthy();
  });

  it("opens again after it went", async () => {
    await render(wrap(<Owner initial={false} />));
    expect(screen.queryByTestId("w")).toBeNull();
    await fireEvent.press(screen.getByTestId("toggle"));
    expect(screen.getByTestId("w")).toBeTruthy();
    await measure("w");
    await run(500);
    await fireEvent.press(screen.getByTestId("toggle"));
    await run(EXITS.window + 100);
    expect(screen.queryByTestId("w")).toBeNull();
    await fireEvent.press(screen.getByTestId("toggle"));
    expect(screen.getByText("contenu")).toBeTruthy();
  });

  it("a decision: a press beside it does nothing, the back button still asks", async () => {
    const onClose = jest.fn();
    await render(
      wrap(
        <Window open onClose={onClose} dismissible={false} testID="d">
          <Text>décision</Text>
        </Window>,
      ),
    );
    expect(screen.queryByTestId("d-backdrop")).toBeNull();
    expect(screen.getByText("décision")).toBeTruthy();
    // the phone's back button (Escape in the browser build)
    await fireEvent(screen.getByTestId("d-modal"), "requestClose");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("follows a drag down: a short one springs back, a long or fast one closes it", async () => {
    await render(wrap(<Owner />));
    await measure("w", 400);
    await run(500);
    const drag = (translationY: number, velocityY: number) =>
      act(() =>
        fireGestureHandler(getByGestureTestId("w-drag"), [
          { state: State.BEGAN, translationY: 0 },
          { state: State.ACTIVE, translationY: translationY / 2 },
          { state: State.ACTIVE, translationY },
          { state: State.END, translationY, velocityY },
        ]),
      );
    await drag(60, 100);
    await run(600);
    expect(screen.getByText("closed 0")).toBeTruthy();
    expect(screen.getByTestId("w")).toBeTruthy();
    await drag(260, 400);
    await run(600);
    await run(400);
    expect(screen.queryByTestId("w")).toBeNull();
    expect(screen.getByText("closed 1")).toBeTruthy();
  });

  it("an owner that keeps it open (a draft to keep first) gets it back after a drag", async () => {
    const onClose = jest.fn();
    await render(
      wrap(
        <Window open onClose={onClose} testID="k">
          <Text>gardée</Text>
        </Window>,
      ),
    );
    await measure("k", 400);
    await run(500);
    await act(() =>
      fireGestureHandler(getByGestureTestId("k-drag"), [
        { state: State.BEGAN, translationY: 0 },
        { state: State.ACTIVE, translationY: 300 },
        { state: State.END, translationY: 300, velocityY: 1500 },
      ]),
    );
    await run(1500);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByText("gardée")).toBeTruthy();
    const moved = screen.getByTestId("k").props.jestAnimatedStyle?.value as
      { transform?: { translateY: number }[] } | undefined;
    expect(Math.abs(moved?.transform?.[0]?.translateY ?? 0)).toBeLessThan(1);
  });

  it("under reduced motion it only fades, and still goes", async () => {
    mockStore.reduced = "1";
    await render(wrap(<Owner />));
    await run(300);
    expect(screen.getByText("contenu")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("w-backdrop"));
    await run(400);
    expect(screen.queryByTestId("w")).toBeNull();
  });
});

describe("Presence (a window drawn only while open)", () => {
  function Form({ onClose }: { onClose: () => void }) {
    const [typed, setTyped] = useState("");
    return (
      <Sheet open onClose={onClose} testID="form">
        <Pressable testID="type" onPress={() => setTyped("abc")}>
          <Text>{`typed ${typed || "-"}`}</Text>
        </Pressable>
      </Sheet>
    );
  }

  function Owner() {
    const [open, setOpen] = useState(true);
    return (
      <>
        <Pressable testID="toggle" onPress={() => setOpen((o) => !o)} />
        <Presence open={open}>{open ? <Form onClose={() => setOpen(false)} /> : null}</Presence>
      </>
    );
  }

  it("keeps the window while it closes, then lets it go: a fresh form the next time", async () => {
    await render(wrap(<Owner />));
    await measure("form");
    await run(500);
    await fireEvent.press(screen.getByTestId("type"));
    expect(screen.getByText("typed abc")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("form-backdrop"));
    // still there, as it was, while it goes down
    expect(screen.getByText("typed abc")).toBeTruthy();
    await run(EXITS.window + 100);
    expect(screen.queryByTestId("form")).toBeNull();
    await fireEvent.press(screen.getByTestId("toggle"));
    expect(screen.getByText("typed -")).toBeTruthy();
  });
});

describe("toasts", () => {
  function Shower() {
    const toast = useToast();
    return <Pressable testID="show" onPress={() => toast.show("Enregistré", "success")} />;
  }

  it("come, stay a moment and go", async () => {
    await render(wrap(<ToastProvider>{<Shower />}</ToastProvider>));
    await fireEvent.press(screen.getByTestId("show"));
    expect(screen.getByText("Enregistré")).toBeTruthy();
    await run(3000);
    expect(screen.getByText("Enregistré")).toBeTruthy();
    await run(600);
    expect(screen.queryByText("Enregistré")).toBeNull();
  });
});

describe("the first rows", () => {
  it("fade in only when they replace a placeholder, once", async () => {
    const { result, rerender } = await renderHook(
      ({ ready }: { ready: boolean }) => useReveal(ready),
      {
        initialProps: { ready: false },
        wrapper: Providers,
      },
    );
    expect(result.current).toBe(false);
    await rerender({ ready: true });
    expect(result.current).toBe(true);
    await run(700);
    expect(result.current).toBe(false);
    // loading again later: no second fade
    await rerender({ ready: false });
    await rerender({ ready: true });
    expect(result.current).toBe(false);
  });

  it("never for what was there from the start, nor under reduced motion", async () => {
    const first = await renderHook(({ ready }: { ready: boolean }) => useReveal(ready), {
      initialProps: { ready: true },
      wrapper: Providers,
    });
    expect(first.result.current).toBe(false);
    mockStore.reduced = "1";
    const reduced = await renderHook(({ ready }: { ready: boolean }) => useReveal(ready), {
      initialProps: { ready: false },
      wrapper: Providers,
    });
    await reduced.rerender({ ready: true });
    expect(reduced.result.current).toBe(false);
  });

  it("FadeIn draws its content either way", async () => {
    await render(
      wrap(
        <>
          <FadeIn active>
            <Text>nouveau</Text>
          </FadeIn>
          <FadeIn active={false}>
            <Text>déjà là</Text>
          </FadeIn>
        </>,
      ),
    );
    expect(screen.getByText("nouveau")).toBeTruthy();
    expect(screen.getByText("déjà là")).toBeTruthy();
  });
});

describe("the Segmented control", () => {
  it("still answers presses with its gliding mark", async () => {
    const onChange = jest.fn();
    await render(
      wrap(
        <Segmented
          options={[
            { id: "a", label: "Tout" },
            { id: "b", label: "Sur moi" },
          ]}
          value="a"
          onChange={onChange}
          testID="seg"
        />,
      ),
    );
    await fireEvent(screen.getByTestId("seg-a"), "layout", {
      nativeEvent: { layout: { x: 3, y: 3, width: 60, height: 32 } },
    });
    await fireEvent.press(screen.getByTestId("seg-b"));
    expect(onChange).toHaveBeenCalledWith("b");
  });
});

describe("screens changing", () => {
  const stack = async (kind?: "push" | "fade" | "rise") =>
    (await renderHook(() => useStackMotion(kind), { wrapper: Providers })).result.current;

  it("Android: the push slides in from the end side, from the left in Arabic", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    expect((await stack()).animation).toBe("ios_from_right");
    mockStore.locale = "ar";
    expect((await stack()).animation).toBe("ios_from_left");
  });

  it("iOS keeps its own push and swipe back; fades and rises as asked", async () => {
    jest.replaceProperty(Platform, "OS", "ios");
    const push = await stack();
    expect(push.animation).toBe("default");
    expect(push.gestureEnabled).toBe(true);
    expect((await stack("fade")).animation).toBe("fade");
    expect((await stack("rise")).animation).toBe("slide_from_bottom");
  });

  it("the ground of every screen is the theme's, and a replace arrives as a push", async () => {
    const push = await stack();
    expect(push.contentStyle).toEqual({ backgroundColor: "#0a0c10" });
    expect(push.animationTypeForReplace).toBe("push");
  });

  it("tabs fade; reduced motion: nothing moves", async () => {
    const tabs = (await renderHook(() => useTabMotion(), { wrapper: Providers })).result.current;
    expect(tabs.animation).toBe("fade");
    expect(tabs.sceneStyle).toEqual({ backgroundColor: "#0a0c10" });
    mockStore.reduced = "1";
    expect((await stack()).animation).toBe("none");
    const still = (await renderHook(() => useTabMotion(), { wrapper: Providers })).result.current;
    expect(still.animation).toBe("none");
  });
});
