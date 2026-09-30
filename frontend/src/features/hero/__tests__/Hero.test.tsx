import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ROUTER_LINK_ATTRIBUTE } from "@/test/router-link";

import { Hero } from "../components/Hero";
import { HeroTitle } from "../components/HeroTitle";
import { LIVE_ROTATE_MS } from "../data";
import { renderHero } from "./render";

// Router links carry `data-router-link`, so a test can tell them from a plain `<a>`.
vi.mock("next/link", async (importOriginal) =>
  (await import("@/test/router-link")).markRouterLinks(
    await importOriginal<{ default: unknown }>(),
  ),
);

// next-intl's Link reads the current path from Next; outside the app router we pretend the
// visitor is on the French landing page.
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/",
    useParams: () => ({ locale: "fr" }),
  };
});

describe("Hero", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders the title with the two self-drawing underlines (apostrophe kept)", () => {
    const { container } = renderHero(<Hero onScan={vi.fn()} />, { provider: false });
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Vérifiez avant de payer.Vérifiez avant d'expédier.");
    expect(heading.querySelector("br")).not.toBeNull();
    const words = container.querySelectorAll('[data-slot="underline"]');
    expect(Array.from(words, (w) => w.textContent)).toEqual(["payer", "expédier"]);
    // The phone drawing has a plain title: the underline only exists from md.
    words.forEach((word) => expect(word).toHaveClass("max-md:after:hidden"));
  });

  it("keeps the elision d' and the full stop on the same line as the underlined word", () => {
    renderHero(<HeroTitle />, { provider: false });
    const heading = screen.getByRole("heading", { level: 1 });
    const groups = Array.from(heading.querySelectorAll('[data-slot="nobreak"]'));
    expect(groups.map((g) => g.textContent)).toEqual(["payer.", "d'expédier."]);
    groups.forEach((group) => expect(group).toHaveClass("whitespace-nowrap"));
    expect(groups[1].querySelector('[data-slot="underline"]')).toHaveTextContent("expédier");
  });

  it("renders the English title with its own underlined words", () => {
    renderHero(<HeroTitle />, { locale: "en", provider: false });
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Check before you pay.Check before you ship.");
    expect(
      Array.from(heading.querySelectorAll('[data-slot="underline"]'), (w) => w.textContent),
    ).toEqual(["pay", "ship"]);
    // The full stop stays with its word in every language (messages parity: keys.test.ts).
    expect(
      Array.from(heading.querySelectorAll('[data-slot="nobreak"]'), (g) => g.textContent),
    ).toEqual(["pay.", "ship."]);
  });

  it("shows the Derja stamp and its transliteration", () => {
    renderHero(<Hero onScan={vi.fn()} />, { provider: false });
    expect(screen.getAllByText("ثبّت قبل ما تحصل").length).toBeGreaterThan(0);
    // Latin run isolated left-to-right: its full stop stays at the end on the Arabic page.
    const latin = screen.getByText("Thabet 9bal ma tohsel.");
    expect(latin).toHaveAttribute("dir", "ltr");
    expect(latin).toHaveAttribute("lang", "aeb-Latn");
  });

  it("rotates the live platform name every 2.2 s", () => {
    const { container } = renderHero(<Hero onScan={vi.fn()} />, { provider: false });
    const platform = () => container.querySelector('[data-slot="live-platform"]')?.textContent;
    expect(platform()).toBe("Facebook");
    act(() => vi.advanceTimersByTime(LIVE_ROTATE_MS));
    expect(platform()).toBe("Instagram");
    act(() => vi.advanceTimersByTime(LIVE_ROTATE_MS * 4));
    expect(platform()).toBe("IA qui lit le derja");
    act(() => vi.advanceTimersByTime(LIVE_ROTATE_MS));
    expect(platform()).toBe("Facebook");
  });

  it("links to sign-up and to the verification section", () => {
    renderHero(<Hero onScan={vi.fn()} />, { provider: false });
    expect(screen.getByRole("link", { name: "Créer un compte →" })).toHaveAttribute(
      "href",
      "/sign-up",
    );
    expect(screen.getByRole("link", { name: "Pourquoi ?" })).toHaveAttribute("href", "#verif");
    expect(screen.getByText(/Nouvelle plateforme : elle grandit/)).toBeInTheDocument();
  });

  it("leaves 'Pourquoi ?' to the browser: a plain anchor, not the router's link", () => {
    renderHero(<Hero onScan={vi.fn()} />, { provider: false });
    // Native fragment navigation moves the keyboard's starting point to the section; the
    // router scrolls but leaves focus on the link, now off screen.
    expect(screen.getByRole("link", { name: "Pourquoi ?" })).not.toHaveAttribute(
      ROUTER_LINK_ATTRIBUTE,
    );
    expect(screen.getByRole("link", { name: "Créer un compte →" })).toHaveAttribute(
      ROUTER_LINK_ATTRIBUTE,
    );
  });

  it("keeps the router's link for a 'Pourquoi ?' that is a route", () => {
    renderHero(<Hero onScan={vi.fn()} whyHref="/how-we-verify" />, { provider: false });
    const why = screen.getByRole("link", { name: "Pourquoi ?" });
    expect(why).toHaveAttribute("href", "/how-we-verify");
    expect(why).toHaveAttribute(ROUTER_LINK_ATTRIBUTE);
  });

  it("switching the side empties the box and changes the button", () => {
    const onScan = vi.fn();
    renderHero(<Hero onScan={onScan} />, { provider: false });
    const input = screen.getByLabelText("Lien de boutique ou numéro") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "instagram.com/chic.store.demo" } });
    expect(input.value).toBe("instagram.com/chic.store.demo");

    fireEvent.click(screen.getByRole("radio", { name: "Je suis une boutique" }));
    expect(input.value).toBe("");
    expect(screen.getByRole("button", { name: "Vérifier" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Je suis une boutique" })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    fireEvent.change(input, { target: { value: "+216 29 510 107" } });
    fireEvent.click(screen.getByRole("button", { name: "Vérifier" }));
    expect(onScan).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "phone", value: "+21629510107", mode: "store" }),
    );
  });

  it("uses the page's provider when there is one", () => {
    renderHero(<Hero onScan={vi.fn()} />, { provider: { defaultMode: "store" } });
    expect(screen.getByRole("button", { name: "Vérifier" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Je suis une boutique" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });
});
