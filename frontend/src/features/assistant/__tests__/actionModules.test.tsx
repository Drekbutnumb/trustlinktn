// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import {
  ApiError,
  assistantAsk,
  assistantHelpTopics,
  communityReferenceResource,
  type AssistantAnswer,
  type CommunityReference,
} from "@/lib/api";
import { getCommunityReference } from "@/lib/api/reference";
import { ROUTES } from "@/lib/routes";

import fr from "../../../../messages/fr.json";
import { assistantModule } from "../api";
import { actionHref, MODULE_PAGES } from "../data";
import { AssistantBubble } from "../index";

/**
 * Feature detection of the communities module for the assistant's action buttons
 * (CLAUDE.md "Frontend rules", api map intro): a 404 on `GET /community/reference` = the
 * module is off = no button to it, like the header's link.
 */
type TestHref = string | { pathname: string; query?: Record<string, string>; hash?: string };

function formatHref(href: TestHref): string {
  if (typeof href === "string") return href;
  const search = href.query ? `?${new URLSearchParams(href.query).toString()}` : "";
  const hash = href.hash ? `#${href.hash}` : "";
  return `${href.pathname}${search}${hash}`;
}

vi.mock("@/i18n/navigation", () => ({
  usePathname: () => "/",
  Link: ({ href, children, ...rest }: { href: TestHref; children: ReactNode }) => (
    <a href={formatHref(href)} {...rest}>
      {children}
    </a>
  ),
}));

// Pinned: the landing page and the communities page are built, so only the module decides
// here (whether a page exists is actionRoutes.test.ts).
vi.mock("@/lib/routes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/routes")>();
  const built = new Set<string>([actual.ROUTES.landing, actual.ROUTES.communities]);
  return { ...actual, isBuiltRoute: (pathname: string) => built.has(pathname) };
});

// No network: the assistant calls and the communities probe answer from the test; the
// once-per-session resource and the hook on top of the probe are the real ones.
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

vi.mock("@/lib/api/reference", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/reference")>()),
  getCommunityReference: vi.fn(),
}));

const communityProbe = vi.mocked(getCommunityReference);
const ask = vi.mocked(assistantAsk);

const COMMUNITY_REFERENCE: CommunityReference = {
  post_kinds: [],
  reaction_kinds: [],
  report_reasons: [],
  limits: {
    max_depth: 4,
    title_max_chars: 200,
    body_max_chars: 5000,
    comment_max_chars: 2000,
    media_per_post: 10,
    media_per_comment: 4,
    files_per_comment: 1,
    file_mimes: ["application/pdf"],
    file_max_mb: 5,
    media_max_mb: 10,
    media_mimes: ["image/jpeg", "image/png"],
  },
};

const ANSWER: AssistantAnswer = {
  conversation_id: "c1",
  message_id: "m1",
  answer: "Les communautés servent à poser des questions et à partager des conseils.",
  actions: [
    { id: "communities", label: "Voir les communautés", route: "/communities" },
    { id: "check_store", label: "Vérifier une boutique", route: "/check" },
  ],
  sources: [],
  suggestions: [],
  engine: "rules",
  language: "fr",
};

beforeEach(() => {
  window.sessionStorage.clear();
  assistantModule.reset();
  communityReferenceResource.reset();
  communityProbe.mockReset();
  vi.mocked(assistantHelpTopics).mockResolvedValue([]);
  ask.mockResolvedValue(ANSWER);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("actionHref and the switchable modules", () => {
  it("offers a communities action only when told the module is on", () => {
    expect(actionHref("/communities", { communities: true })).toEqual({
      pathname: "/communities",
    });
    expect(actionHref("/communities", { communities: false })).toBeNull();
    // Not detected yet, or a caller that did not ask: hidden, never a dead link.
    expect(actionHref("/communities", {})).toBeNull();
    expect(actionHref("/communities")).toBeNull();
    expect(actionHref(" /communities/ ", { communities: false })).toBeNull();
  });

  it("leaves the other actions alone", () => {
    expect(actionHref("/check")).toEqual({ pathname: "/" });
    expect(actionHref("/check", { communities: false })).toEqual({ pathname: "/" });
    expect(actionHref("/help", { communities: true })).toBeNull();
  });

  it("ties pages of the app to their module (paths from @/lib/routes)", () => {
    expect(MODULE_PAGES).toEqual({ [ROUTES.communities]: "communities" });
  });
});

describe("AssistantBubble and the communities module", () => {
  async function askAndReadLinks() {
    render(
      <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
        <AssistantBubble />
      </NextIntlClientProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Assistant" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Posez votre question…" }), {
      target: { value: "C'est quoi les communautés ?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    expect(await screen.findByText(ANSWER.answer)).toBeInTheDocument();
    await waitFor(() =>
      expect(["ready", "error"]).toContain(communityReferenceResource.getSnapshot().status),
    );
    return () =>
      within(screen.getByRole("group", { name: "Liens proposés" }))
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]);
  }

  it("shows the action to the communities when the module answers", async () => {
    communityProbe.mockResolvedValue(COMMUNITY_REFERENCE);
    const links = await askAndReadLinks();

    expect(links()).toEqual([
      ["Voir les communautés", "/communities"],
      ["Vérifier une boutique", "/"],
    ]);
    expect(communityProbe).toHaveBeenCalledTimes(1);
  });

  it("hides it when GET /community/reference answers 404 (module off)", async () => {
    communityProbe.mockResolvedValue(null);
    const links = await askAndReadLinks();

    expect(links()).toEqual([["Vérifier une boutique", "/"]]);
    expect(screen.queryByRole("link", { name: /Voir les communautés/ })).toBeNull();
  });

  it("hides it until the probe answered, then shows it", async () => {
    let answer!: (reference: CommunityReference | null) => void;
    communityProbe.mockReturnValue(
      new Promise<CommunityReference | null>((resolve) => {
        answer = resolve;
      }),
    );
    render(
      <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
        <AssistantBubble />
      </NextIntlClientProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Assistant" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Posez votre question…" }), {
      target: { value: "C'est quoi les communautés ?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    expect(await screen.findByText(ANSWER.answer)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Voir les communautés/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Vérifier une boutique/ })).toBeInTheDocument();

    await act(async () => {
      answer(COMMUNITY_REFERENCE);
      await waitFor(() => expect(communityReferenceResource.getSnapshot().status).toBe("ready"));
    });
    expect(screen.getByRole("link", { name: /Voir les communautés/ })).toHaveAttribute(
      "href",
      "/communities",
    );
  });

  it("keeps it when the probe fails for another reason (backend down or starting)", async () => {
    communityProbe.mockRejectedValue(
      new ApiError({ status: 0, code: "network_error", message: "fetch failed" }),
    );
    const links = await askAndReadLinks();

    expect(links()).toEqual([
      ["Voir les communautés", "/communities"],
      ["Vérifier une boutique", "/"],
    ]);
  });
});
