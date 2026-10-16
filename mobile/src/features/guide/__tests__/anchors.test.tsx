/**
 * The parts the guide lights up on the phone: the registry (only a part of the screen in front,
 * with a size, the last mounted wins), waiting for a part still loading, and `useGuideAnchor`'s
 * props on a real view (registers, follows its size, says whether its screen can bring it into
 * view, goes away with it).
 */
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { View } from "react-native";

import { createAnchorRegistry, useAnchorIn, waitForAnchor, type AnchorRegistry } from "../anchors";

jest.mock("expo-router", () => ({}));

const fakeView = {} as View;
const entry = (anchor: string, over: Partial<Parameters<AnchorRegistry["add"]>[0]> = {}) => ({
  anchor,
  view: fakeView,
  focused: true,
  width: 100,
  height: 40,
  reveal: () => false,
  ...over,
});

describe("the registry", () => {
  it("finds a part of the screen in front, with a size", () => {
    const r = createAnchorRegistry();
    r.add(entry("check-box", { focused: false }));
    expect(r.find("check-box")).toBeNull();
    r.add(entry("check-box", { width: 0 }));
    expect(r.find("check-box")).toBeNull();
    r.add(entry("check-box", { view: null }));
    expect(r.find("check-box")).toBeNull();
    const id = r.add(entry("check-box"));
    expect(r.find("check-box")?.id).toBe(id);
    expect(r.find("feed")).toBeNull();
  });

  it("prefers the last part mounted, and forgets a removed one", () => {
    const r = createAnchorRegistry();
    const first = r.add(entry("proofs"));
    const second = r.add(entry("proofs"));
    expect(r.find("proofs")?.id).toBe(second);
    r.remove(second);
    expect(r.find("proofs")?.id).toBe(first);
    r.update(first, { focused: false });
    expect(r.find("proofs")).toBeNull();
    expect(r.get(second)).toBeNull();
  });

  it("tells its listeners about every change", () => {
    const r = createAnchorRegistry();
    const heard = jest.fn();
    const stop = r.subscribe(heard);
    const id = r.add(entry("feed"));
    r.update(id, { height: 80 });
    r.remove(id);
    r.remove(id);
    expect(heard).toHaveBeenCalledTimes(3);
    stop();
    r.add(entry("feed"));
    expect(heard).toHaveBeenCalledTimes(3);
  });
});

describe("waiting for a part", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("answers at once when the part is there", async () => {
    const r = createAnchorRegistry();
    const id = r.add(entry("today"));
    await expect(waitForAnchor(r, "today", 3000, () => false)).resolves.toMatchObject({ id });
  });

  it("answers when the part arrives (a list that loads)", async () => {
    const r = createAnchorRegistry();
    const found = waitForAnchor(r, "board", 3000, () => false);
    const id = r.add(entry("board", { width: 0 }));
    jest.advanceTimersByTime(400);
    r.update(id, { width: 320 });
    await expect(found).resolves.toMatchObject({ id });
  });

  it("gives up after its time, or at once when the step changes", async () => {
    const r = createAnchorRegistry();
    const late = waitForAnchor(r, "market", 3000, () => false);
    jest.advanceTimersByTime(3000);
    await expect(late).resolves.toBeNull();
    let cancelled = false;
    const gone = waitForAnchor(r, "market", 3000, () => cancelled);
    cancelled = true;
    jest.advanceTimersByTime(200);
    await expect(gone).resolves.toBeNull();
  });
});

function Part({
  registry,
  name,
  reveal,
}: {
  registry: AnchorRegistry;
  name: string;
  reveal?: () => void;
}) {
  return <View testID="part" {...useAnchorIn(registry, name, reveal ? { reveal } : undefined)} />;
}

describe("useGuideAnchor", () => {
  it("registers the view, follows its size and leaves with it", async () => {
    const r = createAnchorRegistry();
    const reveal = jest.fn();
    const { unmount } = await render(<Part registry={r} name="saved" reveal={reveal} />);
    // no size yet: not shown
    expect(r.find("saved")).toBeNull();
    await fireEvent(screen.getByTestId("part"), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 343, height: 120 } },
    });
    const found = r.find("saved");
    expect(found).toMatchObject({ width: 343, height: 120, focused: true });
    expect(found?.view).toBeTruthy();
    expect(found?.reveal()).toBe(true);
    expect(reveal).toHaveBeenCalledTimes(1);
    await unmount();
    expect(r.find("saved")).toBeNull();
  });

  it("says when its screen cannot bring it into view", async () => {
    const r = createAnchorRegistry();
    await render(<Part registry={r} name="help" />);
    await fireEvent(screen.getByTestId("part"), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 200, height: 50 } },
    });
    expect(r.find("help")?.reveal()).toBe(false);
  });

  it("keeps the view on Android (never flattened away)", async () => {
    const r = createAnchorRegistry();
    await render(<Part registry={r} name="orders" />);
    expect(screen.getByTestId("part").props.collapsable).toBe(false);
  });
});
