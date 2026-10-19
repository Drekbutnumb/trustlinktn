import { vi } from "vitest";

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

export interface ReducedMotionStub {
  set(matches: boolean): void;
}

export function stubReducedMotion(matches: boolean): ReducedMotionStub {
  let reduced = matches;
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (query: string) => {
    const isReducedQuery = query === REDUCED_QUERY;
    return {
      get matches() {
        return isReducedQuery && reduced;
      },
      media: query,
      onchange: null,
      addEventListener: (_type: string, listener: () => void) => {
        if (isReducedQuery) listeners.add(listener);
      },
      removeEventListener: (_type: string, listener: () => void) => {
        listeners.delete(listener);
      },
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    } as unknown as MediaQueryList;
  });
  return {
    set(next) {
      reduced = next;
      for (const listener of Array.from(listeners)) listener();
    },
  };
}

let inView = false;

class ControlledIntersectionObserver {
  readonly root = null;
  readonly rootMargin = "0px";
  readonly thresholds = [0];
  private readonly callback: IntersectionObserverCallback;

  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
  }

  observe(target: Element): void {
    if (!inView) return;
    const rect = target.getBoundingClientRect();
    const entry = {
      target,
      isIntersecting: true,
      intersectionRatio: 1,
      boundingClientRect: rect,
      intersectionRect: rect,
      rootBounds: null,
      time: 0,
    } as IntersectionObserverEntry;
    this.callback([entry], this as unknown as IntersectionObserver);
  }

  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

export function stubInView(visible: boolean): void {
  inView = visible;
  vi.stubGlobal("IntersectionObserver", ControlledIntersectionObserver);
}
