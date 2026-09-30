// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import { ApiError, assistantAsk, assistantHelpTopics, type HelpTopic } from "@/lib/api";

import fr from "../../../../messages/fr.json";
import { assistantModule } from "../api";
import { assistantPanel } from "../hooks/panelStore";
import { AssistantBubble, AssistantMenuEntry } from "../index";

// Same environment as AssistantBubble.test.tsx: a fixed path, a plain <a> Link, no network.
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
const ask = vi.mocked(assistantAsk);

const TOPICS: HelpTopic[] = [
  { id: "file-claim", title: "Déposer une réclamation", answer: "Avec vos preuves.", actions: [] },
];

/**
 * The layout's composition: the entry sits in the header's menu sheet (here next to a stand-in
 * "Menu" button), the bubble at the end of <body>.
 */
function renderBoth({ bubble = true }: { bubble?: boolean } = {}) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <button type="button">Menu</button>
      <AssistantMenuEntry />
      {bubble ? <AssistantBubble /> : null}
    </NextIntlClientProvider>,
  );
}

const entry = () => document.querySelector<HTMLElement>("[data-slot='assistant-menu-entry']");
const launcher = () => document.querySelector<HTMLElement>("[data-slot='assistant-launcher']");

async function offeredEntry(): Promise<HTMLElement> {
  await waitFor(() => expect(entry()).not.toBeNull());
  return entry()!;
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
});

describe("AssistantMenuEntry", () => {
  it("shows nothing until the module probe answered, then a named button without a sentence", async () => {
    let answer!: (topics: HelpTopic[]) => void;
    probe.mockReturnValueOnce(
      new Promise<HelpTopic[]>((resolve) => {
        answer = resolve;
      }),
    );
    renderBoth();
    await waitFor(() => expect(probe).toHaveBeenCalledTimes(1));
    expect(entry()).toBeNull();

    answer(TOPICS);
    const button = await offeredEntry();
    expect(button.tagName).toBe("BUTTON");
    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    expect(button).toHaveAccessibleName("Assistant");
    expect(button.textContent).toBe("Assistant");
    // One probe for both doors.
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it("shows nothing when the AI module is off (404 on the probe)", async () => {
    probe.mockResolvedValueOnce(null);
    renderBoth();
    await waitFor(() => expect(assistantModule.getSnapshot().status).toBe("ready"));
    expect(entry()).toBeNull();
    expect(launcher()).toBeNull();
  });

  it("shows nothing without a mounted bubble (nothing could open)", async () => {
    renderBoth({ bubble: false });
    await Promise.resolve();
    expect(entry()).toBeNull();
    expect(probe).not.toHaveBeenCalled();
  });

  it("opens the same panel as the round button", async () => {
    renderBoth();
    fireEvent.click(await offeredEntry());

    const dialog = screen.getByRole("dialog", { name: "Assistant" });
    expect(dialog).toHaveTextContent("Besoin d'aide ?");
    expect(screen.getByRole("textbox", { name: "Posez votre question…" })).toHaveFocus();
    expect(launcher()).toHaveAttribute("aria-expanded", "true");
    expect(assistantPanel.getSnapshot().open).toBe(true);
  });

  it("gives the focus back to where it was when the round button is not displayed (phones)", async () => {
    renderBoth();
    const menu = screen.getByRole("button", { name: "Menu" });
    menu.focus();
    fireEvent.click(await offeredEntry());
    const dialog = screen.getByRole("dialog", { name: "Assistant" });
    expect(screen.getByRole("textbox", { name: "Posez votre question…" })).toHaveFocus();

    // Below `md` the round button is `display: none`: focusing it does nothing.
    launcher()!.focus = () => {};
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(menu).toHaveFocus();
    expect(assistantPanel.getSnapshot().open).toBe(false);
  });

  it("disappears with the round button when a later call says the module is off", async () => {
    ask.mockRejectedValueOnce(
      new ApiError({ status: 404, code: "not_found", message: "Not Found" }),
    );
    renderBoth();
    fireEvent.click(await offeredEntry());
    fireEvent.change(screen.getByRole("textbox", { name: "Posez votre question…" }), {
      target: { value: "Bonjour" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));

    expect(
      await screen.findByText("L'assistant n'est pas disponible pour le moment."),
    ).toBeInTheDocument();
    expect(entry()).toBeNull();
    expect(launcher()).toBeNull();
  });

  it("is withdrawn and the panel state reset when the bubble unmounts", async () => {
    const view = renderBoth();
    fireEvent.click(await offeredEntry());
    expect(assistantPanel.getSnapshot()).toEqual({ open: true, offered: true });

    view.rerender(
      <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
        <button type="button">Menu</button>
        <AssistantMenuEntry />
      </NextIntlClientProvider>,
    );
    expect(assistantPanel.getSnapshot()).toEqual({ open: false, offered: false });
    expect(entry()).toBeNull();
  });
});
