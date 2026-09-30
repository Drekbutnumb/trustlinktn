/**
 * Shared by the motion render tests (not collected by Vitest: no `.test` in the name).
 *
 * `src/test/setup.ts` installs neutral stubs before every test (`matchMedia` never matches,
 * `IntersectionObserver` never fires). These helpers replace them for one test; call
 * `vi.unstubAllGlobals()` in `afterEach`.
 */
import { vi } from "vitest";

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

export interface ReducedMotionStub {
  /** Flip the preference live, as the OS setting would, and notify the listeners. */
  set(matches: boolean): void;
}

/** `prefers-reduced-motion: reduce` answers `matches`; every other query answers false. */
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

/** What the controlled observer answers; one flag for the file, set by `stubInView`. */
let inView = false;

/**
 * Reports each element as intersecting at the moment it is observed, when the flag is on.
 *
 * It reads the flag at `observe()` time, not at construction, on purpose: motion's
 * `whileInView` keeps ONE observer per root + options for the whole module lifetime, so the
 * observer created by the first test of a file is reused by all the following ones.
 */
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

/**
 * Decide what `whileInView` / `useInView` see: every element on screen (`true`) or none
 * (`false`). Call it in `beforeEach` (with `false`) in every file that uses it, so that the
 * observer motion caches is always this one; a test then turns it on before rendering.
 */
export function stubInView(visible: boolean): void {
  inView = visible;
  vi.stubGlobal("IntersectionObserver", ControlledIntersectionObserver);
}
