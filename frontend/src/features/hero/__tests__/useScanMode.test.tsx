import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { ScanModeProvider, useScanMode, type ScanModeProviderProps } from "../hooks/useScanMode";

function wrapperWith(props: Omit<ScanModeProviderProps, "children"> = {}) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <ScanModeProvider {...props}>{children}</ScanModeProvider>;
  };
}

describe("useScanMode", () => {
  it("starts in buyer mode with an empty box", () => {
    const { result } = renderHook(() => useScanMode(), { wrapper: wrapperWith() });
    expect(result.current.mode).toBe("buyer");
    expect(result.current.query).toBe("");
  });

  it("honours defaultMode and defaultQuery", () => {
    const { result } = renderHook(() => useScanMode(), {
      wrapper: wrapperWith({ defaultMode: "store", defaultQuery: "+216 29 510 107" }),
    });
    expect(result.current.mode).toBe("store");
    expect(result.current.query).toBe("+216 29 510 107");
  });

  it("switching the mode empties the box, as in the drawing", () => {
    const onModeChange = vi.fn();
    const { result } = renderHook(() => useScanMode(), {
      wrapper: wrapperWith({ onModeChange }),
    });
    act(() => result.current.setQuery("instagram.com/x"));
    expect(result.current.query).toBe("instagram.com/x");

    act(() => result.current.setMode("store"));
    expect(result.current.mode).toBe("store");
    expect(result.current.query).toBe("");
    expect(onModeChange).toHaveBeenCalledWith("store");
  });

  it("does nothing when the same mode is set again", () => {
    const onModeChange = vi.fn();
    const { result } = renderHook(() => useScanMode(), {
      wrapper: wrapperWith({ onModeChange }),
    });
    act(() => result.current.setQuery("abc"));
    act(() => result.current.setMode("buyer"));
    expect(result.current.query).toBe("abc");
    expect(onModeChange).not.toHaveBeenCalled();
  });

  it("supports a controlled mode", () => {
    const onModeChange = vi.fn();
    const { result } = renderHook(() => useScanMode(), {
      wrapper: wrapperWith({ mode: "store", onModeChange }),
    });
    act(() => result.current.setMode("buyer"));
    expect(onModeChange).toHaveBeenCalledWith("buyer");
    // The parent did not update the prop: still store.
    expect(result.current.mode).toBe("store");
  });

  it("throws a clear error outside a provider", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(() => useScanMode())).toThrow(/ScanModeProvider/);
    error.mockRestore();
  });
});
