// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import {
  ApiError,
  assistantAsk,
  assistantFeedback,
  assistantHelpTopics,
  type AssistantAnswer,
  type AssistantFeedback,
  type HelpTopic,
} from "@/lib/api";

import fr from "../../../../messages/fr.json";
import { assistantModule } from "../api";
import { CONVERSATION_STORAGE_KEY } from "../hooks/conversationStorage";
import { AssistantBubble } from "../index";

// The bubble lives outside the app router in tests: a fixed French path and a plain <a> Link
// (object hrefs are written out the way next-intl would for the default locale).
type TestHref = string | { pathname: string; query?: Record<string, string>; hash?: string };

function formatHref(href: TestHref): string {
  if (typeof href === "string") return href;
  const search = href.query ? `?${new URLSearchParams(href.query).toString()}` : "";
  const hash = href.hash ? `#${href.hash}` : "";
  return `${href.pathname}${search}${hash}`;
}

vi.mock("@/i18n/navigation", () => ({
  usePathname: () => "/how-we-verify",
  Link: ({ href, children, ...rest }: { href: TestHref; children: ReactNode }) => (
    <a href={formatHref(href)} {...rest}>
      {children}
    </a>
  ),
}));

// Which pages exist is pinned here, so these tests do not change each time a page lands: the
// landing page and the claim form are built, every other route (the sign-in page...) is not.
// The real list (`BUILT_ROUTES`) is checked against the page folders in actionRoutes.test.ts.
vi.mock("@/lib/routes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/routes")>();
  const built = new Set<string>([actual.ROUTES.landing, actual.ROUTES.newClaim]);
  return { ...actual, isBuiltRoute: (pathname: string) => built.has(pathname) };
});

// No network: only the assistant calls (probe included) are replaced, the rest of @/lib/api is real.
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
const feedback = vi.mocked(assistantFeedback);

const TOPICS: HelpTopic[] = [
  {
    id: "file-claim",
    title: "Déposer une réclamation",
    answer: "Depuis votre compte, avec vos preuves.",
    actions: [{ id: "a1", label: "Déposer une réclamation", route: "/claims/new" }],
  },
];

const ANSWER: AssistantAnswer = {
  conversation_id: "c1",
  message_id: "m1",
  answer: "Déposez la réclamation depuis votre compte, avec vos preuves.",
  actions: [{ id: "a1", label: "Déposer une réclamation", route: "/claims/new" }],
  sources: [{ id: "s1", title: "Déposer une réclamation" }],
  suggestions: ["Quelles preuves faut-il ?"],
  engine: "internal",
  language: "fr",
};

const FEEDBACK: AssistantFeedback = {
  message_id: "m1",
  helpful: true,
  recorded_at: "2026-09-30T10:00:00Z",
};

function renderBubble() {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <AssistantBubble />
    </NextIntlClientProvider>,
  );
}

/** The round button, which only appears once the session probe confirmed the module. */
function launcher() {
  return screen.findByRole("button", { name: "Assistant" });
}

async function openPanel() {
  fireEvent.click(await launcher());
  return screen.getByRole("dialog", { name: "Assistant" });
}

function sendMessage(text: string) {
  fireEvent.change(screen.getByRole("textbox", { name: "Posez votre question…" }), {
    target: { value: text },
  });
  fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
}

beforeEach(() => {
  window.sessionStorage.clear();
  // The probe is cached for the session: every test starts with the module on and unprobed.
  assistantModule.reset();
  probe.mockResolvedValue(TOPICS);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("AssistantBubble", () => {
  it("offers nothing until the module probe answered, then only the round button", async () => {
    let answer!: (topics: HelpTopic[]) => void;
    probe.mockReturnValueOnce(
      new Promise<HelpTopic[]>((resolve) => {
        answer = resolve;
      }),
    );
    const { container } = renderBubble();

    // One cheap GET, before anything is shown; no message is sent for it.
    await waitFor(() => expect(probe).toHaveBeenCalledTimes(1));
    expect(probe).toHaveBeenCalledWith(null, expect.anything());
    expect(container).toBeEmptyDOMElement();
    expect(ask).not.toHaveBeenCalled();

    answer(TOPICS);
    const button = await launcher();
    expect(button).toHaveAttribute("title", "Assistant");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button.textContent).toBe("");
    expect(button.querySelector('[data-slot="assistant-online"]')).not.toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText(/Besoin d'aide/)).toBeNull();
    expect(ask).not.toHaveBeenCalled();
  });

  it("never shows the button when the AI module is off (404 on the probe)", async () => {
    probe.mockResolvedValueOnce(null);
    const { container } = renderBubble();

    await waitFor(() => expect(assistantModule.getSnapshot().status).toBe("ready"));
    expect(assistantModule.getSnapshot().data).toBe(false);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole("button", { name: "Assistant" })).toBeNull();
    expect(screen.queryByText("L'assistant n'est pas disponible pour le moment.")).toBeNull();
  });

  it("still shows the button when the probe fails for another reason (backend unreachable)", async () => {
    probe.mockRejectedValueOnce(
      new ApiError({ status: 0, code: "network_error", message: "fetch failed" }),
    );
    renderBubble();
    expect(await launcher()).toBeInTheDocument();
  });

  it("probes once per session, not once per mount", async () => {
    renderBubble();
    await launcher();
    cleanup();
    renderBubble();
    expect(await launcher()).toBeInTheDocument();
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it("opens the panel with the greeting and closes it with Escape, giving focus back", async () => {
    renderBubble();
    const dialog = await openPanel();
    expect(await launcher()).toHaveAttribute("aria-expanded", "true");
    expect(dialog).toHaveTextContent(
      "Besoin d'aide ? Je réponds en derja, en français ou en arabe.",
    );
    expect(dialog).toHaveTextContent(
      "Suggestion seulement : l'assistant ne juge personne et ne décide de rien.",
    );
    expect(screen.getByRole("log", { name: "Conversation avec l'assistant" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Posez votre question…" })).toHaveFocus();

    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await launcher()).toHaveAttribute("aria-expanded", "false");
    expect(await launcher()).toHaveFocus();
  });

  it("closes with the X button", async () => {
    renderBubble();
    await openPanel();
    fireEvent.click(screen.getByRole("button", { name: "Fermer l'assistant" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("closes with Escape even when the focus is outside the panel", async () => {
    renderBubble();
    await openPanel();
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.body).toHaveFocus();

    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await launcher()).toHaveAttribute("aria-expanded", "false");
    expect(await launcher()).toHaveFocus();
  });

  it("leaves Escape to a modal layer open above it", async () => {
    renderBubble();
    await openPanel();
    const modal = document.createElement("div");
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    document.body.appendChild(modal);
    try {
      fireEvent.keyDown(document.body, { key: "Escape" });
      expect(screen.getByRole("dialog", { name: "Assistant" })).toBeInTheDocument();
    } finally {
      modal.remove();
    }
  });

  it("maps the backend's routes to the app's pages and hides the ones without a page", async () => {
    ask.mockResolvedValueOnce({
      ...ANSWER,
      actions: [
        { id: "check_store", label: "Vérifier une boutique", route: "/check" },
        { id: "help_tiers", label: "Les niveaux expliqués", route: "/help/tiers" },
        { id: "sign_in", label: "Se connecter", route: "/signin" },
        { id: "claim_helper", label: "Rédiger avec l'assistant", route: "/claims/new?helper=1" },
        { id: "help", label: "Centre d'aide", route: "/help" },
        { id: "moderation", label: "File de modération", route: "/moderation" },
      ],
    });
    renderBubble();
    await openPanel();
    sendMessage("Comment vérifier une boutique ?");
    expect(await screen.findByText(ANSWER.answer)).toBeInTheDocument();

    const group = screen.getByRole("group", { name: "Liens proposés" });
    const links = within(group).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Vérifier une boutique", "/"],
      ["Les niveaux expliqués", "/#verif"],
      ["Rédiger avec l'assistant", "/disputes/new?helper=1"],
    ]);
    // A page that is not built yet would open the 404 page: no button.
    expect(screen.queryByRole("link", { name: "Se connecter" })).toBeNull();
    // Not built in this test's list either (Paramètres > Aide, the moderator pages): no button.
    expect(screen.queryByRole("link", { name: "Centre d'aide" })).toBeNull();
    expect(screen.queryByRole("link", { name: "File de modération" })).toBeNull();
  });

  it("shows no link group when none of the actions has a page", async () => {
    ask.mockResolvedValueOnce({
      ...ANSWER,
      actions: [{ id: "help", label: "Centre d'aide", route: "/help" }],
    });
    renderBubble();
    await openPanel();
    sendMessage("Bonjour");
    expect(await screen.findByText(ANSWER.answer)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Liens proposés" })).toBeNull();
  });

  it("keeps the focus on a suggestion chip while its answer is on its way", async () => {
    ask.mockResolvedValueOnce(ANSWER);
    renderBubble();
    await openPanel();
    sendMessage("Bonjour");
    expect(await screen.findByText(ANSWER.answer)).toBeInTheDocument();

    let answerSecond: (value: AssistantAnswer) => void = () => {};
    ask.mockImplementationOnce(
      () =>
        new Promise<AssistantAnswer>((resolve) => {
          answerSecond = resolve;
        }),
    );
    const chip = screen.getByRole("button", { name: "Quelles preuves faut-il ?" });
    chip.focus();
    fireEvent.click(chip);
    expect(ask).toHaveBeenCalledTimes(2);

    // Busy: the chip is marked, not disabled, so the browser never drops the focus to <body>.
    expect(chip).toHaveAttribute("aria-disabled", "true");
    expect(chip).not.toBeDisabled();
    expect(chip).toHaveFocus();
    // A second click while busy sends nothing.
    fireEvent.click(chip);
    expect(ask).toHaveBeenCalledTimes(2);

    answerSecond({ ...ANSWER, message_id: "m2", answer: "Des captures d'écran.", actions: [] });
    expect(await screen.findByText("Des captures d'écran.")).toBeInTheDocument();
    expect(chip).not.toHaveAttribute("aria-disabled");
    expect(chip).toHaveFocus();
  });

  it("sends a message with the page route and shows the answer, its links, chips, sources and thumbs", async () => {
    ask.mockResolvedValueOnce(ANSWER);
    feedback.mockResolvedValueOnce(FEEDBACK);
    renderBubble();
    await openPanel();

    sendMessage("  Comment signaler une boutique ?  ");

    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledWith(
      "Comment signaler une boutique ?",
      "/how-we-verify",
      expect.objectContaining({ conversationId: null, language: "fr" }),
    );
    // The visitor's line appears at once, the field is cleared, the typing row shows.
    expect(screen.getByText("Comment signaler une boutique ?")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Posez votre question…" })).toHaveValue("");
    expect(screen.getByText("L'assistant écrit…")).toBeInTheDocument();

    expect(await screen.findByText(ANSWER.answer)).toBeInTheDocument();
    expect(screen.queryByText("L'assistant écrit…")).toBeNull();
    expect(screen.getByRole("link", { name: /Déposer une réclamation/ })).toHaveAttribute(
      "href",
      "/disputes/new",
    );
    expect(screen.getByRole("button", { name: "Quelles preuves faut-il ?" })).toBeInTheDocument();
    expect(screen.getByText(/Depuis le centre d'aide/)).toHaveTextContent(
      "Déposer une réclamation",
    );
    expect(screen.getByText(/Suggestion · modèle interne/)).toBeInTheDocument();
    expect(window.sessionStorage.getItem(CONVERSATION_STORAGE_KEY)).toBe("c1");

    // Thumbs up.
    const up = screen.getByRole("button", { name: "Oui, utile" });
    expect(up).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(up);
    expect(feedback).toHaveBeenCalledWith("m1", true, expect.any(Object));
    expect(await screen.findByText("Merci pour votre retour.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Oui, utile" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // A suggestion chip sends its text in the same thread.
    ask.mockResolvedValueOnce({
      ...ANSWER,
      message_id: "m2",
      answer: "Des captures d'écran de la commande et du paiement.",
      actions: [],
      sources: [],
      suggestions: [],
      engine: "external",
    });
    fireEvent.click(screen.getByRole("button", { name: "Quelles preuves faut-il ?" }));
    expect(ask).toHaveBeenLastCalledWith(
      "Quelles preuves faut-il ?",
      "/how-we-verify",
      expect.objectContaining({ conversationId: "c1", language: "fr" }),
    );
    expect(
      await screen.findByText("Des captures d'écran de la commande et du paiement."),
    ).toBeInTheDocument();
    expect(screen.getByText(/Suggestion · modèle externe/)).toBeInTheDocument();
  });

  it("shows the failure under the messages and sends again on Réessayer", async () => {
    ask.mockRejectedValueOnce(
      new ApiError({
        status: 429,
        code: "rate_limited",
        message: "slow down",
        retryAfterSeconds: 30,
      }),
    );
    renderBubble();
    await openPanel();
    sendMessage("Bonjour");

    expect(
      await screen.findByText("Trop de questions pour l'instant. Réessayez dans quelques minutes."),
    ).toBeInTheDocument();
    expect(screen.getByText("Bonjour")).toBeInTheDocument();

    ask.mockResolvedValueOnce({ ...ANSWER, answer: "Bonjour ! Comment puis-je aider ?" });
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(ask).toHaveBeenCalledTimes(2);
    expect(ask).toHaveBeenLastCalledWith("Bonjour", "/how-we-verify", expect.anything());
    expect(await screen.findByText("Bonjour ! Comment puis-je aider ?")).toBeInTheDocument();
    // The failed line was not duplicated.
    expect(screen.getAllByText("Bonjour")).toHaveLength(1);
  });

  it("hides the button when POST /ai/assistant answers 404 after the probe passed (fallback) and disappears once closed", async () => {
    ask.mockRejectedValueOnce(
      new ApiError({ status: 404, code: "not_found", message: "Not Found" }),
    );
    const { container } = renderBubble();
    await openPanel();
    sendMessage("Bonjour");

    expect(
      await screen.findByText("L'assistant n'est pas disponible pour le moment."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Assistant" })).toBeNull();
    expect(screen.getByRole("textbox", { name: "Posez votre question…" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Fermer l'assistant" }));
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("starts a new thread once when the stored conversation is unknown to the backend", async () => {
    window.sessionStorage.setItem(CONVERSATION_STORAGE_KEY, "stale");
    ask
      .mockRejectedValueOnce(
        new ApiError({ status: 404, code: "conversation_not_found", message: "gone" }),
      )
      .mockResolvedValueOnce({ ...ANSWER, conversation_id: "c2" });
    renderBubble();
    await openPanel();
    sendMessage("Bonjour");

    expect(await screen.findByText(ANSWER.answer)).toBeInTheDocument();
    expect(ask).toHaveBeenCalledTimes(2);
    expect(ask.mock.calls[0][2]).toEqual(expect.objectContaining({ conversationId: "stale" }));
    expect(ask.mock.calls[1][2]).toEqual(expect.objectContaining({ conversationId: null }));
    expect(window.sessionStorage.getItem(CONVERSATION_STORAGE_KEY)).toBe("c2");
    expect(screen.getByRole("button", { name: "Assistant" })).toBeInTheDocument();
  });
});
