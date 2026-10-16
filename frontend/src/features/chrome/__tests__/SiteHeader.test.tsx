import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HEADER_TRANSITION_NAME } from "@/components/motion";
import { THEME_ATTRIBUTE, THEME_STORAGE_KEY } from "@/components/theme";
import { ROUTER_LINK_ATTRIBUTE } from "@/test/router-link";

import { demoUser, renderChrome, settleCommunities, signIn } from "./helpers";
import { SiteHeader } from "../components/SiteHeader";

// Router links carry `data-router-link`, so a test can tell them from a plain `<a>`.
vi.mock("next/link", async (importOriginal) =>
  (await import("@/test/router-link")).markRouterLinks(
    await importOriginal<{ default: unknown }>(),
  ),
);

// The header reads the current path from Next; outside the app router we choose it per test.
const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => nav.pathname,
    useParams: () => ({ locale: "fr" }),
  };
});

// No network: the sign-out call is the feature's only API call.
const api = vi.hoisted(() => ({ logout: vi.fn(() => Promise.resolve()) }));
vi.mock("../api", () => api);

// The communities probe (`GET /community/reference`) answers from the test (see helpers).
vi.mock("@/lib/api/reference", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/reference")>()),
  getCommunityReference: vi.fn(),
}));

beforeEach(async () => {
  // The module is on and already detected; modules.test.tsx covers the other answers.
  await settleCommunities("on");
  nav.pathname = "/";
  window.localStorage.clear();
  document.documentElement.removeAttribute(THEME_ATTRIBUTE);
  api.logout.mockClear();
  // The phone menu is a modal layer of the shared overlay core: reduced motion on (no exit
  // animation to wait for) and a synchronous requestAnimationFrame (focus lands at once).
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    cb(0);
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.body.style.overflow = "";
});

function primaryNav() {
  // The desktop pill nav (the sheet has one too, but only while open).
  return screen.getAllByRole("navigation", { name: "Navigation principale" })[0]!;
}

describe("SiteHeader (desktop)", () => {
  it("renders the pill nav with the red dot on the current item and the routes of the drawing", () => {
    renderChrome(<SiteHeader progress={false} />);

    const links = within(primaryNav()).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual([
      "Scanner",
      "Livraison",
      "Communautés",
      "Comment on vérifie",
    ]);
    expect(links[0]).toHaveAttribute("href", "/");
    expect(links[0]).toHaveAttribute("aria-current", "page");
    expect(links[0]!.querySelector("[data-active-dot]")).not.toBeNull();
    expect(links[1]).toHaveAttribute("href", "/delivery");
    expect(links[1]).not.toHaveAttribute("aria-current");
    expect(links[1]!.querySelector("[data-active-dot]")).toBeNull();
    expect(links[2]).toHaveAttribute("href", "/communities");
    // On the landing the section is on this page: a plain anchor, never highlighted.
    expect(links[3]).toHaveAttribute("href", "#verif");
    expect(links[3]).not.toHaveAttribute("aria-current");
  });

  it("leaves 'Comment on vérifie' to the browser on the landing, to the router elsewhere", () => {
    const { unmount } = renderChrome(<SiteHeader progress={false} />);
    const links = within(primaryNav()).getAllByRole("link");
    // Native fragment navigation: the keyboard goes on from the section, not from the header.
    expect(links[3]).not.toHaveAttribute(ROUTER_LINK_ATTRIBUTE);
    expect(links[0]).toHaveAttribute(ROUTER_LINK_ATTRIBUTE);
    unmount();

    nav.pathname = "/delivery";
    renderChrome(<SiteHeader progress={false} />);
    const elsewhere = within(primaryNav()).getByRole("link", { name: "Comment on vérifie" });
    expect(elsewhere).toHaveAttribute("href", "/#verif");
    expect(elsewhere).toHaveAttribute(ROUTER_LINK_ATTRIBUTE);
  });

  it("moves the dot with the current path", () => {
    nav.pathname = "/delivery/colisexpress";
    renderChrome(<SiteHeader progress={false} />);

    const links = within(primaryNav()).getAllByRole("link");
    expect(links[0]).not.toHaveAttribute("aria-current");
    expect(links[1]).toHaveAttribute("aria-current", "page");
    expect(links[1]!.querySelector("[data-active-dot]")).not.toBeNull();
  });

  it("links the logo home and shows the flag, the language pill and the theme toggle", () => {
    renderChrome(<SiteHeader progress={false} />);

    const home = screen.getAllByRole("link", { name: "TrustLinkTN — accueil" });
    expect(home.length).toBeGreaterThan(0);
    expect(home[0]).toHaveAttribute("href", "/");
    expect(screen.getAllByRole("img", { name: "Tunisie" }).length).toBeGreaterThan(0);

    const language = screen.getByRole("navigation", { name: "Langue" });
    expect(
      within(language)
        .getAllByRole("link")
        .map((l) => l.textContent),
    ).toEqual(["FR", "ع", "EN"]);
    expect(
      screen.getByRole("button", { name: "Changer de mode clair / sombre" }),
    ).toBeInTheDocument();
  });

  it("toggles the theme on <html> and remembers it", () => {
    renderChrome(<SiteHeader progress={false} />);
    const toggle = screen.getByRole("button", { name: "Changer de mode clair / sombre" });

    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe("dark");
    fireEvent.click(toggle);
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe("light");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
    fireEvent.click(toggle);
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe("dark");
  });

  it("shows 'Se connecter' and 'Créer un compte' to visitors", () => {
    renderChrome(<SiteHeader progress={false} />);

    expect(screen.getByRole("link", { name: "Se connecter" })).toHaveAttribute("href", "/sign-in");
    expect(screen.getByRole("link", { name: "Créer un compte" })).toHaveAttribute(
      "href",
      "/sign-up",
    );
    expect(screen.queryByText("Mon espace")).not.toBeInTheDocument();
  });

  it("stays still during a page transition: the header is named apart from the page", () => {
    renderChrome(<SiteHeader progress={false} />);
    // globals.css "Page transitions" keeps this name still while the page under it crossfades.
    expect(screen.getByRole("banner").style.viewTransitionName).toBe(HEADER_TRANSITION_NAME);
  });

  it("shows the account menu when signed in, with 'Mon espace' and 'Se déconnecter'", async () => {
    const { store } = renderChrome(<SiteHeader progress={false} />);
    act(() => signIn(store));

    expect(screen.queryByRole("link", { name: "Se connecter" })).not.toBeInTheDocument();
    const trigger = screen.getByRole("button", { name: /Amira B\./ });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(trigger);
    const menu = screen.getByRole("menu", { name: "Menu du compte" });
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(within(menu).getByRole("menuitem", { name: "Mon espace" })).toHaveAttribute(
      "href",
      "/home",
    );
    expect(within(menu).getByText(demoUser.phone)).toBeInTheDocument();

    fireEvent.click(within(menu).getByRole("menuitem", { name: "Se déconnecter" }));
    await waitFor(() => expect(api.logout).toHaveBeenCalledTimes(1));

    // The helper clears the store in real life; here the mock does not, so do it by hand.
    act(() => store.markSignedOut());
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Se connecter" })).toBeInTheDocument();
  });

  it("closes the account menu on Escape and gives focus back to the button", () => {
    const { store } = renderChrome(<SiteHeader progress={false} />);
    act(() => signIn(store));
    const trigger = screen.getByRole("button", { name: /Amira B\./ });

    fireEvent.click(trigger);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});

describe("SiteHeader (phone)", () => {
  it("has the compact language button and a Menu button that opens the sheet", async () => {
    renderChrome(<SiteHeader progress={false} />);

    const compact = screen.getByRole("button", { name: "Langue" });
    expect(compact).toHaveTextContent("FR");

    const menuButton = screen.getByRole("button", { name: "Menu" });
    expect(menuButton).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(menuButton);
    const sheet = await screen.findByRole("dialog", { name: "Menu" });
    expect(menuButton).toHaveAttribute("aria-expanded", "true");
    expect(menuButton).toHaveAttribute("aria-controls", sheet.id);
    expect(sheet).toHaveAttribute("aria-modal", "true");
    // The shared overlay core (same as Dialog / Sheet): a portal at the end of <body>, the
    // panel keeps its own wheel scrolling native, the page behind is locked.
    expect(sheet).toHaveAttribute("data-slot", "modal-panel");
    expect(sheet).toHaveAttribute("data-lenis-prevent");
    // panel < frame < the layer's root (it carries the open / close motion state) < <body>
    const root = sheet.closest('[data-slot="modal-root"]');
    expect(root).toHaveAttribute("data-presence", "enter");
    expect(root?.parentElement).toBe(document.body);
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.body).toHaveAttribute("data-scroll-locked");

    const links = within(
      within(sheet).getByRole("navigation", { name: "Navigation principale" }),
    ).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual([
      "Scanner",
      "Livraison",
      "Communautés",
      "Comment on vérifie",
    ]);
    expect(links[0]).toHaveAttribute("aria-current", "page");
    expect(within(sheet).getByRole("link", { name: "Se connecter" })).toHaveAttribute(
      "href",
      "/sign-in",
    );
    expect(within(sheet).getByRole("link", { name: "Créer un compte" })).toHaveAttribute(
      "href",
      "/sign-up",
    );
    expect(within(sheet).getByRole("navigation", { name: "Langue" })).toBeInTheDocument();
    expect(
      within(sheet).getByRole("button", { name: "Changer de mode clair / sombre" }),
    ).toBeInTheDocument();
  });

  it("closes the sheet with the close button, with Escape, and when a link is followed", async () => {
    renderChrome(<SiteHeader progress={false} />);
    const menuButton = screen.getByRole("button", { name: "Menu" });

    fireEvent.click(menuButton);
    const close = await screen.findByRole("button", { name: "Fermer le menu" });
    await waitFor(() => expect(close).toHaveFocus());
    fireEvent.click(close);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(menuButton).toHaveFocus();
    expect(document.body.style.overflow).toBe("");
    expect(document.body).not.toHaveAttribute("data-scroll-locked");

    fireEvent.click(menuButton);
    await screen.findByRole("dialog", { name: "Menu" });
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(menuButton).toHaveFocus();

    fireEvent.click(menuButton);
    const sheet = await screen.findByRole("dialog", { name: "Menu" });
    fireEvent.click(within(sheet).getByRole("link", { name: "Livraison" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("wraps Tab inside the sheet", async () => {
    renderChrome(<SiteHeader progress={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    const sheet = await screen.findByRole("dialog", { name: "Menu" });

    // The first tabbable is the logo link, the last one the theme toggle.
    const first = within(sheet).getByRole("link", { name: "TrustLinkTN — accueil" });
    const last = within(sheet).getByRole("button", { name: "Changer de mode clair / sombre" });
    act(() => last.focus());
    fireEvent.keyDown(document, { key: "Tab" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();
  });

  /** The pill opened by the compact button (the desktop pill is the other "Langue" nav). */
  function languagePopover() {
    return document.querySelector<HTMLElement>("[data-slot='language-popover']");
  }

  it("opens the language pill as a popover under the compact button, which stays in the row", () => {
    renderChrome(<SiteHeader progress={false} />);
    const compact = screen.getByRole("button", { name: "Langue" });
    expect(compact).toHaveAttribute("aria-expanded", "false");
    expect(languagePopover()).toBeNull();

    fireEvent.click(compact);
    // The button is still there (the header row keeps its width: Menu is never pushed out).
    expect(screen.getByRole("button", { name: "Langue" })).toBe(compact);
    expect(compact).toHaveAttribute("aria-expanded", "true");
    const popover = languagePopover()!;
    expect(compact).toHaveAttribute("aria-controls", popover.id);
    // Out of the flow, anchored to the button's wrapper.
    expect(popover).toHaveClass("absolute");
    expect(popover.parentElement).toBe(compact.parentElement);
    expect(screen.getByRole("button", { name: "Menu" })).toBeInTheDocument();

    // Desktop pill + the one that just opened.
    expect(screen.getAllByRole("navigation", { name: "Langue" })).toHaveLength(2);
    const links = within(popover).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["FR", "ع", "EN"]);
    expect(within(popover).getByRole("link", { name: "العربية" })).toHaveAttribute("href", "/ar");
    // Focus lands on the current language.
    expect(within(popover).getByRole("link", { name: "Français" })).toHaveFocus();
  });

  it("closes the language popover on a second tap, on Escape and on a press outside", () => {
    renderChrome(<SiteHeader progress={false} />);
    const compact = screen.getByRole("button", { name: "Langue" });

    fireEvent.click(compact);
    expect(languagePopover()).not.toBeNull();
    fireEvent.click(compact);
    expect(languagePopover()).toBeNull();
    expect(compact).toHaveAttribute("aria-expanded", "false");
    expect(compact).not.toHaveAttribute("aria-controls");

    fireEvent.click(compact);
    expect(languagePopover()).not.toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(languagePopover()).toBeNull();
    expect(compact).toHaveFocus();

    fireEvent.click(compact);
    // A press inside (the pill itself) keeps it open; a press anywhere else closes it.
    fireEvent.pointerDown(languagePopover()!);
    expect(languagePopover()).not.toBeNull();
    fireEvent.pointerDown(document.body);
    expect(languagePopover()).toBeNull();
  });

  it("closes the language popover when focus leaves it or a language is chosen", () => {
    renderChrome(<SiteHeader progress={false} />);
    const compact = screen.getByRole("button", { name: "Langue" });
    const menuButton = screen.getByRole("button", { name: "Menu" });

    // Tab from the last language reaches the Menu button: the popover closes, focus stays there.
    fireEvent.click(compact);
    act(() => within(languagePopover()!).getByRole("link", { name: "English" }).focus());
    expect(languagePopover()).not.toBeNull();
    act(() => menuButton.focus());
    expect(languagePopover()).toBeNull();
    expect(menuButton).toHaveFocus();

    fireEvent.click(compact);
    const arabic = within(languagePopover()!).getByRole("link", { name: "العربية" });
    // jsdom does not navigate; the app router is not mounted here.
    arabic.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(arabic);
    expect(languagePopover()).toBeNull();
    expect(compact).toHaveFocus();
  });

  it("shows the account in the sheet when signed in", async () => {
    const { store } = renderChrome(<SiteHeader progress={false} />);
    act(() => signIn(store));

    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    const sheet = await screen.findByRole("dialog", { name: "Menu" });
    expect(within(sheet).getByRole("link", { name: "Mon espace" })).toHaveAttribute(
      "href",
      "/home",
    );
    expect(within(sheet).getByRole("button", { name: "Se déconnecter" })).toBeInTheDocument();
    expect(within(sheet).queryByRole("link", { name: "Se connecter" })).not.toBeInTheDocument();
  });
});
