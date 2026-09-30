// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import { assistantHelpTopics, type HelpTopic } from "@/lib/api";

import fr from "../../../../messages/fr.json";
import { assistantModule } from "../api";
import { ASSISTANT_SHEET_QUERY } from "../components/AssistantPanel";
import { assistantPanel } from "../hooks/panelStore";
import { AssistantBubble, AssistantMenuEntry } from "../index";

// Same environment as AssistantMenuEntry.test.tsx: a fixed path, a plain <a> Link, no network.
vi.mock("@/i18n/navigation", () => ({
  usePathname: () => "/",
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    assistantHelpTopics: vi.fn(),
    assistantAsk: vi.fn(),
    assistantFeedback: vi.fn(),
    assistantConversation: vi.fn(),
  };
});

const probe = vi.mocked(assistantHelpTopics);

const TOPICS: HelpTopic[] = [
  { id: "file-claim", title: "Déposer une réclamation", answer: "Avec vos preuves.", actions: [] },
];

/**
 * The viewport of the test: `sheet` = below `md` (the panel is the bottom sheet). Reduced
 * motion is always on, so nothing waits for an exit animation.
 */
function stubViewport({ sheet }: { sheet: boolean }) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches:
        query.includes("prefers-reduced-motion") || (sheet && query === ASSISTANT_SHEET_QUERY),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

/** The layout's composition: the entry next to a stand-in "Menu" button, the bubble after. */
function renderBoth() {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <button type="button">Menu</button>
      <AssistantMenuEntry />
      <AssistantBubble />
    </NextIntlClientProvider>,
  );
}

const launcher = () => document.querySelector<HTMLElement>("[data-slot='assistant-launcher']");

async function openFromMenu() {
  const menu = screen.getByRole("button", { name: "Menu" });
  menu.focus();
  await waitFor(() =>
    expect(document.querySelector("[data-slot='assistant-menu-entry']")).not.toBeNull(),
  );
  // Below `md` the round button is `display: none`: focusing it does nothing.
  launcher()!.focus = () => {};
  fireEvent.click(document.querySelector<HTMLElement>("[data-slot='assistant-menu-entry']")!);
  return { menu, dialog: screen.getByRole("dialog", { name: "Assistant" }) };
}

beforeEach(() => {
  window.sessionStorage.clear();
  assistantModule.reset();
  assistantPanel.reset();
  probe.mockResolvedValue(TOPICS);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  document.body.style.overflow = "";
});

describe("AssistantPanel as the phone bottom sheet (below md)", () => {
  beforeEach(() => stubViewport({ sheet: true }));

  it("is a modal dialog: aria-modal, the page behind locked, the focus in the field", async () => {
    renderBoth();
    const { dialog } = await openFromMenu();

    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.body).toHaveAttribute("data-scroll-locked");
    const field = screen.getByRole("textbox", { name: "Posez votre question…" });
    // Still there once the trap placed its initial focus (next frame).
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    expect(field).toHaveFocus();
  });

  it("keeps Tab and Shift+Tab inside the sheet", async () => {
    renderBoth();
    await openFromMenu();
    const close = screen.getByRole("button", { name: "Fermer l'assistant" });
    const field = screen.getByRole("textbox", { name: "Posez votre question…" });

    // Nothing typed: the send button is disabled, so the field is the last stop.
    act(() => field.focus());
    fireEvent.keyDown(document, { key: "Tab" });
    expect(close).toHaveFocus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(field).toHaveFocus();
  });

  it("pulls the focus back when it lands on the page behind the scrim", async () => {
    renderBoth();
    const { menu, dialog } = await openFromMenu();

    act(() => menu.focus());
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

  it("closes with Escape, unlocks the page and gives the focus back to the opener", async () => {
    renderBoth();
    const { menu, dialog } = await openFromMenu();

    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(menu).toHaveFocus();
    expect(document.body.style.overflow).toBe("");
    expect(document.body).not.toHaveAttribute("data-scroll-locked");
    expect(assistantPanel.getSnapshot().open).toBe(false);
  });

  it("closes with Escape pressed on the document (the sheet itself is the modal layer)", async () => {
    renderBoth();
    const { menu } = await openFromMenu();

    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(menu).toHaveFocus();
  });

  it("closes with a tap on the scrim", async () => {
    renderBoth();
    await openFromMenu();

    fireEvent.click(document.querySelector<HTMLElement>("[data-slot='assistant-scrim']")!);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.body).not.toHaveAttribute("data-scroll-locked");
  });
});

describe("AssistantPanel as the floating panel (md and up)", () => {
  beforeEach(() => stubViewport({ sheet: false }));

  it("stays a non-modal dialog: no aria-modal, no scroll lock, the page stays reachable", async () => {
    renderBoth();
    const { menu, dialog } = await openFromMenu();

    expect(dialog).not.toHaveAttribute("aria-modal");
    expect(document.body.style.overflow).toBe("");
    expect(document.body).not.toHaveAttribute("data-scroll-locked");

    act(() => menu.focus());
    expect(menu).toHaveFocus();
  });
});
