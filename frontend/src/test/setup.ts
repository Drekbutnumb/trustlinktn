import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";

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

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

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

function cssEscapeFallback(value: string): string {
  return String(value).replace(/[^\w-]/g, (char) => `\\${char}`);
}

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
