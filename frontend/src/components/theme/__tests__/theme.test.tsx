import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { THEME_COLOR } from "@/styles/theme-color";

import {
  resolveInitialTheme,
  THEME_ATTRIBUTE,
  THEME_SCRIPT,
  THEME_STORAGE_KEY,
  ThemeProvider,
  ThemeScript,
  ThemeToggle,
  useTheme,
} from "..";

function mockMatchMedia(prefersLight: boolean) {
  const mql = {
    matches: prefersLight,
    media: "(prefers-color-scheme: light)",
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  };
  const matchMedia = vi
    .fn()
    .mockImplementation((query: string) =>
      query.includes("light") ? mql : { ...mql, matches: !prefersLight },
    );
  // Vitest mirrors jsdom onto Node's global (`window === globalThis`), but an
  // inline <script> runs inside jsdom's own realm: mock both.
  for (const target of matchMediaTargets()) {
    Object.defineProperty(target, "matchMedia", {
      configurable: true,
      writable: true,
      value: matchMedia,
    });
  }
  return mql;
}

function matchMediaTargets(): object[] {
  const inner = document.defaultView as object | null;
  return inner && inner !== window ? [window, inner] : [window];
}

/**
 * Execute the inline script. A real <script> element would run inside
 * jsdom's own realm, where the mocked `window.matchMedia` is invisible, so
 * the constant script text is evaluated in the test realm instead.
 */
function runThemeScript() {
  const run = new Function(THEME_SCRIPT) as () => void;
  run();
}

/**
 * jsdom has no matchMedia; src/test/setup.ts installs a neutral stub before every test.
 * Removing it (from both realms) reproduces a browser without the API.
 */
function removeMatchMedia() {
  for (const target of matchMediaTargets()) {
    delete (target as { matchMedia?: unknown }).matchMedia;
  }
}

/** The tag the root layout renders (`viewport.themeColor`): always the dark `--bg`. */
function addThemeColorMeta(): HTMLMetaElement {
  const meta = document.createElement("meta");
  meta.setAttribute("name", "theme-color");
  meta.setAttribute("content", THEME_COLOR.dark);
  document.head.appendChild(meta);
  return meta;
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute(THEME_ATTRIBUTE);
  document.head.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.remove());
});

afterEach(() => {
  // Drop this file's mock; the setup file re-installs its stub before the next test.
  removeMatchMedia();
});

describe("resolveInitialTheme", () => {
  it("uses the stored choice", () => {
    expect(resolveInitialTheme("light")).toBe("light");
    expect(resolveInitialTheme("dark")).toBe("dark");
  });

  it("falls back to dark when nothing valid is stored (never to the OS)", () => {
    expect(resolveInitialTheme(null)).toBe("dark");
    expect(resolveInitialTheme(undefined)).toBe("dark");
    expect(resolveInitialTheme("purple")).toBe("dark");
  });
});

describe("ThemeScript", () => {
  it("renders an inline script with the storage key", () => {
    const { container } = render(<ThemeScript />);
    const script = container.querySelector("script");
    expect(script).not.toBeNull();
    expect(script?.innerHTML).toContain(THEME_STORAGE_KEY);
  });

  it("sets dark by default", () => {
    mockMatchMedia(false);
    runThemeScript();
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe("dark");
  });

  it("uses the stored choice (light is an opt-in, even on a dark OS)", () => {
    mockMatchMedia(false);
    window.localStorage.setItem(THEME_STORAGE_KEY, "light");
    runThemeScript();
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe("light");
  });

  it("stays dark on a light OS when nothing is stored (dark first)", () => {
    mockMatchMedia(true);
    runThemeScript();
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe("dark");
    expect(THEME_SCRIPT).not.toContain("prefers-color-scheme");
  });

  it("stays dark when matchMedia is missing", () => {
    removeMatchMedia();
    expect(typeof window.matchMedia).toBe("undefined");
    runThemeScript();
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe("dark");
  });

  it("stays dark when localStorage throws", () => {
    mockMatchMedia(true);
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    runThemeScript();
    getItem.mockRestore();
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe("dark");
  });
});

describe("ThemeProvider + ThemeToggle", () => {
  it("toggles data-theme on <html> and remembers the choice", () => {
    mockMatchMedia(false);
    render(
      <ThemeProvider>
        <ThemeToggle label="Changer de mode clair / sombre" />
      </ThemeProvider>,
    );
    const button = screen.getByRole("button", { name: "Changer de mode clair / sombre" });
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe("dark");
    expect(button.querySelector("[data-icon]")).toHaveAttribute("data-icon", "sun");

    fireEvent.click(button);
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe("light");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
    expect(button.querySelector("[data-icon]")).toHaveAttribute("data-icon", "moon");

    fireEvent.click(button);
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
  });

  it("restores the stored theme on mount when the script did not run", () => {
    mockMatchMedia(false);
    window.localStorage.setItem(THEME_STORAGE_KEY, "light");
    render(
      <ThemeProvider>
        <ThemeToggle label="Thème" />
      </ThemeProvider>,
    );
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe("light");
  });

  it("stays dark on a light OS when nothing is stored (dark first)", () => {
    const mql = mockMatchMedia(true);
    render(
      <ThemeProvider>
        <ThemeToggle label="Thème" />
      </ThemeProvider>,
    );
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe("dark");
    expect(screen.getByRole("button").querySelector("[data-icon]")).toHaveAttribute(
      "data-icon",
      "sun",
    );
    // No OS listener either: the theme only changes through the toggle or another tab.
    expect(mql.addEventListener).not.toHaveBeenCalled();
  });

  it("keeps <meta name=theme-color> on the --bg of the current theme", () => {
    mockMatchMedia(true);
    const meta = addThemeColorMeta();
    render(
      <ThemeProvider>
        <ThemeToggle label="Thème" />
      </ThemeProvider>,
    );
    // Light OS, nothing stored: the page is dark, so is the browser bar.
    expect(meta.getAttribute("content")).toBe(THEME_COLOR.dark);

    fireEvent.click(screen.getByRole("button"));
    expect(meta.getAttribute("content")).toBe(THEME_COLOR.light);

    fireEvent.click(screen.getByRole("button"));
    expect(meta.getAttribute("content")).toBe(THEME_COLOR.dark);
  });

  it("switches the layout's dark theme-color for a visitor who stored light", () => {
    mockMatchMedia(false);
    window.localStorage.setItem(THEME_STORAGE_KEY, "light");
    const meta = addThemeColorMeta();
    render(
      <ThemeProvider>
        <ThemeToggle label="Thème" />
      </ThemeProvider>,
    );
    expect(meta.getAttribute("content")).toBe(THEME_COLOR.light);
  });

  it("re-applies the theme-color when the head gets a fresh tag (navigation)", async () => {
    mockMatchMedia(false);
    window.localStorage.setItem(THEME_STORAGE_KEY, "light");
    const first = addThemeColorMeta();
    render(
      <ThemeProvider>
        <ThemeToggle label="Thème" />
      </ThemeProvider>,
    );
    first.remove();
    const fresh = addThemeColorMeta();
    await waitFor(() => expect(fresh.getAttribute("content")).toBe(THEME_COLOR.light));
  });

  it("does not create a theme-color tag (the layout owns it)", () => {
    mockMatchMedia(false);
    render(
      <ThemeProvider>
        <ThemeToggle label="Thème" />
      </ThemeProvider>,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(document.head.querySelector('meta[name="theme-color"]')).toBeNull();
  });

  it("exposes setTheme through useTheme()", () => {
    mockMatchMedia(false);
    function Probe() {
      const { theme, setTheme } = useTheme();
      return (
        <button type="button" onClick={() => setTheme("light")}>
          {theme}
        </button>
      );
    }
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByRole("button")).toHaveTextContent("dark");
    act(() => {
      fireEvent.click(screen.getByRole("button"));
    });
    expect(screen.getByRole("button")).toHaveTextContent("light");
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe("light");
  });

  it("throws outside the provider", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    function Probe() {
      useTheme();
      return null;
    }
    expect(() => render(<Probe />)).toThrow(/ThemeProvider/);
    spy.mockRestore();
  });
});
