import { act, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import * as ScreenCapture from "expo-screen-capture";

import { useNoScreenCapture, useNoScreenCaptureFirst } from "../no-capture";

jest.mock("expo-screen-capture", () => ({
  preventScreenCaptureAsync: jest.fn(() => Promise.resolve()),
  allowScreenCaptureAsync: jest.fn(() => Promise.resolve()),
  enableAppSwitcherProtectionAsync: jest.fn(() => Promise.resolve()),
  disableAppSwitcherProtectionAsync: jest.fn(() => Promise.resolve()),
}));

// a screen's focus: here the mount (the screens' tests mock expo-router the same way)
jest.mock("expo-router", () => ({}));

const sc = ScreenCapture as unknown as Record<
  | "preventScreenCaptureAsync"
  | "allowScreenCaptureAsync"
  | "enableAppSwitcherProtectionAsync"
  | "disableAppSwitcherProtectionAsync",
  jest.Mock
>;

function Guarded({ active }: { active: boolean }) {
  useNoScreenCapture(active);
  return null;
}

function Sheet({ open }: { open: boolean }) {
  const ready = useNoScreenCaptureFirst(open);
  return open && ready ? <Text testID="sheet">report</Text> : null;
}

beforeEach(() => {
  for (const fn of Object.values(sc)) if (typeof fn?.mockClear === "function") fn.mockClear();
});

describe("useNoScreenCapture", () => {
  it("blocks while active, with its own key, and lets go when it stops", async () => {
    const view = await render(<Guarded active />);
    expect(sc.preventScreenCaptureAsync).toHaveBeenCalledTimes(1);
    const key = sc.preventScreenCaptureAsync.mock.calls[0][0] as string;
    expect(key).toMatch(/^no-capture-/);
    // iOS (the tests' platform): the app switcher shows the screen blurred meanwhile
    expect(sc.enableAppSwitcherProtectionAsync).toHaveBeenCalledTimes(1);

    await view.rerender(<Guarded active={false} />);
    expect(sc.allowScreenCaptureAsync).toHaveBeenCalledWith(key);
    expect(sc.disableAppSwitcherProtectionAsync).toHaveBeenCalledTimes(1);
  });

  it("does nothing while inactive", async () => {
    const view = await render(<Guarded active={false} />);
    await view.unmount();
    expect(sc.preventScreenCaptureAsync).not.toHaveBeenCalled();
    expect(sc.allowScreenCaptureAsync).not.toHaveBeenCalled();
  });

  it("two screens at once: each its own key, the blur stays until the last lets go", async () => {
    const a = await render(<Guarded active />);
    const b = await render(<Guarded active />);
    const keys = sc.preventScreenCaptureAsync.mock.calls.map((c) => c[0]);
    expect(new Set(keys).size).toBe(2);
    expect(sc.enableAppSwitcherProtectionAsync).toHaveBeenCalledTimes(1);
    await a.unmount();
    expect(sc.disableAppSwitcherProtectionAsync).not.toHaveBeenCalled();
    await b.unmount();
    expect(sc.disableAppSwitcherProtectionAsync).toHaveBeenCalledTimes(1);
    expect(sc.allowScreenCaptureAsync).toHaveBeenCalledTimes(2);
  });
});

describe("useNoScreenCaptureFirst (a sheet that shows such things)", () => {
  it("opens the sheet only once the block holds, and lets go when it closes", async () => {
    let answer: () => void = () => undefined;
    sc.preventScreenCaptureAsync.mockImplementationOnce(
      () => new Promise<void>((resolve) => (answer = resolve)),
    );
    const view = await render(<Sheet open />);
    expect(screen.queryByTestId("sheet")).toBeNull();
    await act(async () => answer());
    expect(screen.getByTestId("sheet")).toBeTruthy();

    await view.rerender(<Sheet open={false} />);
    expect(screen.queryByTestId("sheet")).toBeNull();
    expect(sc.allowScreenCaptureAsync).toHaveBeenCalledTimes(1);
  });

  it("still opens when the phone refuses the block (best effort)", async () => {
    sc.preventScreenCaptureAsync.mockImplementationOnce(() => Promise.reject(new Error("no")));
    await render(<Sheet open />);
    expect(await screen.findByTestId("sheet")).toBeTruthy();
  });

  it("nothing while closed", async () => {
    await render(<Sheet open={false} />);
    expect(sc.preventScreenCaptureAsync).not.toHaveBeenCalled();
  });
});
