// @vitest-environment jsdom
/**
 * The ending card's body (docs/design/signup-desktop.dc.html, "Compte créé" / "Vérifiez votre
 * boutique"): the buyer ticket (masked e-mail, resend, continue to `?next=`) and the store
 * verification (the TL code, copy, check, verified / failed / moderator review).
 */
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SignupChallenge } from "@/lib/api";
import { ROUTES } from "@/lib/routes";

import { FILLED, makeFlow, renderIntl, type SpyFlow } from "./profile-helpers";
import { maskEmail } from "../components/profile/BuyerEnding";
import { DoneStep } from "../components/profile/DoneStep";
import { COPIED_MS } from "../components/profile/StoreEnding";
import type { SignupResultView, StoreVerification } from "../types";

const search = vi.hoisted(() => ({ current: "" }));
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/sign-up",
    useParams: () => ({ locale: "fr" }),
    useSearchParams: () => new URLSearchParams(search.current),
  };
});

const flowRef = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("../hooks/useSignupFlow", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../hooks/useSignupFlow")>()),
  useSignupFlow: () => flowRef.current,
}));

// `POST /auth/email/resend` goes through the real API client, with a fake network.
const fetchMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    api: actual.createApiClient({ fetch: fetchMock, store: null, baseUrl: "http://api.test" }),
  };
});

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const CHALLENGE: SignupChallenge = {
  challenge_id: "c1",
  code: "TL-7F3K9M",
  expires_at: new Date(Date.now() + 48 * 3_600_000).toISOString(),
  platform: "instagram",
  handle: "chic.store.demo",
};

function doneFlow(
  result: Partial<SignupResultView> = {},
  verification: StoreVerification = { status: "idle", message: null },
): SpyFlow {
  return makeFlow(
    {
      step: "done",
      accountType: result.accountType ?? "buyer",
      storeVerification: verification,
      result: {
        nickname: "amira.tn",
        accountType: "buyer",
        emailSent: true,
        storeChallenge: null,
        ...result,
      },
    },
    FILLED,
  );
}

function show(flow: SpyFlow) {
  flowRef.current = flow;
  const utils = renderIntl(<DoneStep />);
  return {
    ...utils,
    flow,
    update(next: SpyFlow) {
      flowRef.current = next;
      utils.rerender(<DoneStep />);
    },
  };
}

beforeEach(() => {
  search.current = "";
});

afterEach(() => {
  vi.useRealTimers();
});

describe("maskEmail", () => {
  it("keeps the first letter and the domain", () => {
    expect(maskEmail("amira@exemple.tn")).toBe("a•••@exemple.tn");
    expect(maskEmail(" amira@exemple.tn ")).toBe("a•••@exemple.tn");
    expect(maskEmail("a@b.tn")).toBe("a@b.tn");
  });
});

describe("DoneStep: buyer", () => {
  it("renders nothing before the account exists", () => {
    flowRef.current = makeFlow();
    const { container } = renderIntl(<DoneStep />);
    expect(container.textContent).toBe("");
  });

  it("says what the account can do and where the confirmation link went", () => {
    show(doneFlow());
    expect(
      screen.getByText(
        "Vous pouvez vérifier des numéros, suivre vos commandes et répondre à ce qui vous concerne.",
      ),
    ).toBeVisible();
    const box = document.querySelector('[data-slot="email-box"]') as HTMLElement;
    expect(within(box).getByText("Confirmez votre e-mail (facultatif)")).toBeVisible();
    expect(box).toHaveTextContent("Lien envoyé à a•••@exemple.tn");
    expect(box).not.toHaveTextContent("amira@exemple.tn");
  });

  it("says when the link could not leave", () => {
    show(doneFlow({ emailSent: false }));
    expect(document.querySelector('[data-slot="email-box"]')).toHaveTextContent(
      "Le lien n'a pas pu partir vers a•••@exemple.tn. Renvoyez-le.",
    );
  });

  it("goes back to the scanner, or to Mon espace", () => {
    show(doneFlow());
    expect(screen.getByRole("link", { name: "Retour au scan" })).toHaveAttribute(
      "href",
      ROUTES.home,
    );
    expect(screen.getByRole("link", { name: "Mon espace" })).toHaveAttribute(
      "href",
      ROUTES.account,
    );
  });

  it("continues to the page the visitor came from (?next=)", () => {
    search.current = `next=${encodeURIComponent(ROUTES.checkNumber)}`;
    const { unmount } = show(doneFlow());
    expect(screen.getByRole("link", { name: "Vérifier ce numéro" })).toHaveAttribute(
      "href",
      ROUTES.checkNumber,
    );
    unmount();

    search.current = `next=${encodeURIComponent("/orders?tab=open")}`;
    const second = show(doneFlow());
    expect(screen.getByRole("link", { name: "Continuer" })).toHaveAttribute(
      "href",
      "/orders?tab=open",
    );
    second.unmount();

    // Never another site.
    search.current = `next=${encodeURIComponent("https://evil.test/x")}`;
    show(doneFlow());
    expect(screen.getByRole("link", { name: "Retour au scan" })).toHaveAttribute(
      "href",
      ROUTES.home,
    );
  });

  it("sends a new link with Renvoyer", async () => {
    fetchMock.mockResolvedValueOnce(json(202, { sent: true }));
    show(doneFlow());
    fireEvent.click(screen.getByRole("button", { name: "Renvoyer" }));
    await waitFor(() =>
      expect(document.querySelector('[data-slot="email-box"]')).toHaveTextContent(
        "Nouveau lien envoyé à a•••@exemple.tn",
      ),
    );
    const request = fetchMock.mock.calls[0][0] as Request;
    expect(request.method).toBe("POST");
    expect(request.url).toBe("http://api.test/api/v1/auth/email/resend");
    // One new link per visit to this screen.
    expect(screen.getByRole("button", { name: "Renvoyer" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Renvoyer" }));
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("says why a resend was refused", async () => {
    fetchMock.mockResolvedValueOnce(
      json(429, { error: { code: "rate_limited", message: "slow down" } }),
    );
    show(doneFlow());
    fireEvent.click(screen.getByRole("button", { name: "Renvoyer" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Trop de demandes");
    expect(screen.getByRole("button", { name: "Renvoyer" })).not.toHaveAttribute("aria-disabled");
  });
});

describe("DoneStep: store", () => {
  const store = (verification?: StoreVerification) =>
    doneFlow({ accountType: "store", storeChallenge: CHALLENGE }, verification);

  it("asks to paste the code in the store's bio", () => {
    show(store());
    const ending = document.querySelector('[data-slot="store-ending"]') as HTMLElement;
    expect(ending).toHaveTextContent(
      "Collez ce code dans la bio de Instagram · @chic.store.demo, puis vérifiez. On lit votre page publique.",
    );
    const code = document.querySelector('[data-slot="store-code"]') as HTMLElement;
    expect(code).toHaveTextContent("TL-7F3K9M");
    expect(code).toHaveAttribute("data-verified", "false");
    expect(ending).toHaveTextContent(
      "Le code reste valable 48 h. Pas possible ? Envoyez une capture de votre page : un modérateur vérifie.",
    );
    expect(screen.getByRole("link", { name: "Plus tard" })).toHaveAttribute("href", ROUTES.home);
  });

  it("copies the code", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    vi.useFakeTimers();
    show(store());
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copier" }));
    });
    expect(writeText).toHaveBeenCalledWith("TL-7F3K9M");
    expect(screen.getByRole("button", { name: "Copié" })).toBeVisible();
    act(() => vi.advanceTimersByTime(COPIED_MS));
    expect(screen.getByRole("button", { name: "Copier" })).toBeVisible();
  });

  it("runs the check, with a spinner while our robot reads the page", () => {
    const { flow, update } = show(store());
    fireEvent.click(screen.getByRole("button", { name: "Vérifier maintenant" }));
    expect(flow.actions.verifyStore).toHaveBeenCalledOnce();

    const checking = store({ status: "checking", message: null });
    update(checking);
    const button = screen.getByRole("button", { name: /Lecture de votre page…/ });
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button.querySelector('[data-slot="spinner"]')).not.toBeNull();
    fireEvent.click(button);
    expect(checking.actions.verifyStore).not.toHaveBeenCalled();
  });

  it("says the store is verified once the code is found", () => {
    show(store({ status: "verified", message: "Code found in your bio" }));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Code trouvé : vous êtes propriétaire vérifié de @chic.store.demo.",
    );
    expect(document.querySelector('[data-slot="store-code"]')).toHaveAttribute(
      "data-verified",
      "true",
    );
    expect(screen.getByRole("link", { name: "Continuer vers ma boutique" })).toHaveAttribute(
      "href",
      ROUTES.account,
    );
    expect(screen.queryByRole("button", { name: "Vérifier maintenant" })).toBeNull();
  });

  it("says the code was not found, offers a retry and the screenshot route", () => {
    const { update } = show(
      store({ status: "failed", message: "We opened your page but didn't find the code." }),
    );
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(
      "Code pas encore trouvé sur votre page. Vérifiez que la bio est enregistrée et publique, puis réessayez.",
    );
    expect(
      within(alert).getByRole("link", { name: "Pas possible ? Envoyez une capture" }),
    ).toHaveAttribute("href", ROUTES.storeVerification);
    const retry = store({ status: "failed", message: "rate_limited" });
    update(retry);
    expect(screen.getByRole("alert")).toHaveTextContent("Trop de demandes");
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(retry.actions.verifyStore).toHaveBeenCalledOnce();
  });

  it("says a moderator is reviewing", () => {
    show(store({ status: "pending_review", message: null }));
    expect(screen.getByRole("status")).toHaveTextContent("Un modérateur vérifie votre capture.");
    expect(screen.getByRole("link", { name: "Continuer" })).toHaveAttribute("href", ROUTES.home);
  });

  it("falls back to the typed handle when the server has none", () => {
    show(
      makeFlow(
        {
          step: "done",
          accountType: "store",
          result: {
            nickname: "chic",
            accountType: "store",
            emailSent: true,
            storeChallenge: { ...CHALLENGE, handle: null },
          },
        },
        { ...FILLED, storeUrl: "instagram.com/chic.store.demo" },
      ),
    );
    expect(document.querySelector('[data-slot="store-ending"]')).toHaveTextContent(
      "Collez ce code dans la bio de Instagram · @chic.store.demo",
    );
  });
});
