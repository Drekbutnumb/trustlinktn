/**
 * Vitest setup (vitest.config.mts -> setupFiles), loaded once per test file:
 *
 * - jest-dom matchers (toBeInTheDocument, toHaveAttribute...);
 * - a clean DOM between tests (`globals` is off, so Testing Library cannot register its own
 *   cleanup);
 * - stubs for the browser APIs the components use and jsdom lacks: `matchMedia` (theme, reduced
 *   motion, Lenis), `ResizeObserver` / `IntersectionObserver` (motion, in-view reveals) and
 *   `CSS.escape` (jsdom 30 has it; the fallback is for older builds).
 *
 * The stubs are installed at load and re-installed before every test when missing, because some
 * tests delete or replace them on purpose (theme, reduced motion) and the next test must start
 * from the same baseline. They are neutral: `matches` is always false, observers never fire.
 */
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";

/* ---- matchMedia ---------------------------------------------------------------------------- */

function matchMediaStub(query: string): MediaQueryList {
  const noop = () => {};
  return {
    matches: false,
    media: query,
    onchange: null,
    addListener: noop,
    removeListener: noop,
    addEventListener: noop,
    removeEventListener: noop,
    dispatchEvent: () => false,
  } as unknown as MediaQueryList;
}

/* ---- ResizeObserver ------------------------------------------------------------------------ */

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

/* ---- IntersectionObserver ------------------------------------------------------------------ */

class IntersectionObserverStub {
  readonly root: Element | Document | null;
  readonly rootMargin: string;
  readonly thresholds: readonly number[];

  constructor(_callback: IntersectionObserverCallback, options: IntersectionObserverInit = {}) {
    this.root = options.root ?? null;
    this.rootMargin = options.rootMargin ?? "0px";
    const threshold = options.threshold ?? 0;
    this.thresholds = Array.isArray(threshold) ? threshold : [threshold];
  }

  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

/* ---- CSS.escape (fallback only) ------------------------------------------------------------ */

/** Minimal CSSOM `CSS.escape`: enough for querySelector('[data-x="' + CSS.escape(v) + '"]'). */
function cssEscapeFallback(value: string): string {
  return String(value).replace(/[^\w-]/g, (char) => `\\${char}`);
}

/* ---- install ------------------------------------------------------------------------------- */

type Target = Record<string, unknown>;

/**
 * Vitest mirrors the jsdom window onto Node's global (`window === globalThis`), but code that
 * runs inside jsdom's own realm (inline <script>) sees `document.defaultView`: patch both.
 * Files declared `@vitest-environment node` (the API client tests) have no DOM: nothing to patch.
 */
function targets(): Target[] {
  if (typeof window === "undefined" || typeof document === "undefined") return [];
  const inner = document.defaultView as unknown as Target | null;
  const outer = window as unknown as Target;
  return inner && inner !== outer ? [outer, inner] : [outer];
}

function define(target: Target, name: string, value: unknown) {
  Object.defineProperty(target, name, { configurable: true, writable: true, value });
}

function installStubs() {
  for (const target of targets()) {
    if (typeof target.matchMedia !== "function") define(target, "matchMedia", matchMediaStub);
    if (typeof target.ResizeObserver !== "function") {
      define(target, "ResizeObserver", ResizeObserverStub);
    }
    if (typeof target.IntersectionObserver !== "function") {
      define(target, "IntersectionObserver", IntersectionObserverStub);
    }
    const css = target.CSS as { escape?: unknown } | undefined;
    if (!css) {
      define(target, "CSS", { escape: cssEscapeFallback });
    } else if (typeof css.escape !== "function") {
      define(css as unknown as Target, "escape", cssEscapeFallback);
    }
  }
}

installStubs();

beforeEach(() => {
  installStubs();
});

afterEach(() => {
  cleanup();
});
