// @vitest-environment jsdom
/**
 * The ending cards of the two kinds of store (docs/design/signup-desktop.dc.html): "Confirmez
 * votre e-mail" of a store born here (masked address, "Renvoyer", "J'ai ouvert le lien", the
 * verified line, the limits it starts with) and the screenshot import under the code of a store
 * with a page ("Pas possible ? Importez une capture de votre page"). The flow value is built like
 * the real one (profile-helpers.tsx) with spy actions; the real flow is store.flow.test.tsx.
 */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SignupChallenge } from "@/lib/api";
import { ROUTES } from "@/lib/routes";

import { FILLED, makeFlow, renderIntl, type SpyFlow } from "./profile-helpers";
import { DoneStep } from "../components/profile/DoneStep";
import { EMPTY_SHOT } from "../hooks/useSignupFlow";
import type { EmailCheck, NativeStoreView, SignupResultView, StoreShot } from "../types";

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/sign-up",
    useParams: () => ({ locale: "fr" }),
    useSearchParams: () => new URLSearchParams(),
    useRouter: () => ({
      push: router.push,
      replace: vi.fn(),
      back: vi.fn(),
      forward: vi.fn(),
      refresh: vi.fn(),
      prefetch: vi.fn(),
    }),
  };
});

const flowRef = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("../hooks/useSignupFlow", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../hooks/useSignupFlow")>()),
  useSignupFlow: () => flowRef.current,
}));

// `POST /auth/email/resend` goes through the real API client, with a fake network.
// The order cap comes from GET /reference/stores (the server's settings); answered here.
vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  getNativeStoreLimits: vi.fn(() =>
    Promise.resolve({ openOrdersMax: 5, finishedOrdersToUnlock: 3 }),
  ),
}));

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

const NATIVE: NativeStoreView = {
  profileId: "p1",
  slug: "dar-jasmin",
  url: "https://trustlink.tn/stores/dar-jasmin",
  name: "Dar Jasmin",
};

function endingFlow(result: Partial<SignupResultView>): SpyFlow {
  return makeFlow(
    {
      step: "done",
      accountType: "store",
      result: {
        nickname: "amira.tn",
        accountType: "store",
        emailSent: true,
        storeKind: null,
        storeChallenge: null,
        nativeStore: null,
        ...result,
      },
    },
    FILLED,
  );
}

function show(flow: SpyFlow, locale: "fr" | "ar" | "en" = "fr") {
  flowRef.current = flow;
  const utils = renderIntl(<DoneStep />, locale);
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
  router.push.mockReset();
  fetchMock.mockReset();
});

describe("DoneStep: a store born here", () => {
  const native = (
    emailCheck: EmailCheck = { status: "idle", error: null },
    result: Partial<SignupResultView> = {},
  ): SpyFlow => {
    const flow = endingFlow({ storeKind: "here", nativeStore: NATIVE, ...result });
    flow.state.emailCheck = emailCheck;
    return flow;
  };

  const ending = () => document.querySelector('[data-slot="native-ending"]') as HTMLElement;

  it("says the e-mail is the store's verification, with the address masked", () => {
    show(native());
    expect(ending()).toHaveTextContent(
      "Votre boutique Dar Jasmin commence ici : sa vérification, c'est votre e-mail. Ouvrez le lien que nous venons d'envoyer.",
    );
    const card = document.querySelector('[data-slot="native-email"]') as HTMLElement;
    expect(card).toHaveTextContent("a•••@exemple.tn");
    expect(card).not.toHaveTextContent("amira@exemple.tn");
    expect(card).toHaveAttribute("data-verified", "false");
    expect(ending()).toHaveAttribute("data-status", "idle");
    // No code to paste, nothing to import: this store has no page elsewhere.
    expect(document.querySelector('[data-slot="store-code"]')).toBeNull();
    expect(screen.queryByLabelText("Importer une capture de ma page")).toBeNull();
  });

  it("says the badge is for TrustLinkTN only, and the limits it starts with", async () => {
    show(native());
    await waitFor(() =>
      expect(ending()).toHaveTextContent(
        "Ce badge vaut pour TrustLinkTN seulement. Pour commencer : 5 commandes en cours au plus, jusqu'à 3 commandes terminées.",
      ),
    );
  });

  it("says the limits in English and in Arabic", async () => {
    const { unmount } = show(native(), "en");
    await waitFor(() =>
      expect(ending()).toHaveTextContent(
        "This badge is valid on TrustLinkTN only. To begin: 5 open orders at most, until 3 orders are finished.",
      ),
    );
    unmount();
    show(native(), "ar");
    await waitFor(() =>
      expect(ending()).toHaveTextContent(
        "هذه الشارة صالحة على TrustLinkTN فقط. للبدء: 5 طلبات جارية على الأكثر، إلى حين إنهاء 3 طلبات.",
      ),
    );
  });

  it('asks the flow to read the account again with "J\'ai ouvert le lien"', () => {
    const { flow } = show(native());
    fireEvent.click(screen.getByRole("button", { name: "J'ai ouvert le lien" }));
    expect(flow.actions.checkEmail).toHaveBeenCalledOnce();
    expect(screen.getByRole("link", { name: "Plus tard" })).toHaveAttribute("href", ROUTES.setup);
  });

  it("shows a spinner while the check runs, and ignores a second click", () => {
    const checking = native({ status: "checking", error: null });
    show(checking);
    const button = screen.getByRole("button", { name: /Vérification…/ });
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button.querySelector('[data-slot="spinner"]')).not.toBeNull();
    fireEvent.click(button);
    expect(checking.actions.checkEmail).not.toHaveBeenCalled();
  });

  it("says the store is verified on TrustLinkTN once the e-mail is confirmed", () => {
    show(native({ status: "verified", error: null }));
    expect(screen.getByRole("status")).toHaveTextContent(
      "E-mail confirmé : Dar Jasmin est vérifiée sur TrustLinkTN.",
    );
    expect(document.querySelector('[data-slot="native-email"]')).toHaveAttribute(
      "data-verified",
      "true",
    );
    expect(screen.getByRole("link", { name: "Continuer vers ma boutique" })).toHaveAttribute(
      "href",
      ROUTES.setup,
    );
    expect(screen.queryByRole("button", { name: "J'ai ouvert le lien" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Plus tard" })).toBeNull();
  });

  it("says when the link was not opened yet, with the retry still there", () => {
    show(native({ status: "not_yet", error: null }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Pas encore confirmé : ouvrez le lien de l'e-mail que nous venons d'envoyer, puis réessayez.",
    );
    expect(screen.getByRole("button", { name: "J'ai ouvert le lien" })).toBeVisible();
  });

  it("says why the check failed, by code", () => {
    show(native({ status: "failed", error: "network_error" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Connexion impossible. Vérifiez votre réseau et réessayez.",
    );
  });

  it("sends a new link with Renvoyer, once per visit", async () => {
    fetchMock.mockResolvedValueOnce(json(202, { sent: true }));
    show(native());
    fireEvent.click(screen.getByRole("button", { name: "Renvoyer" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Envoyé ✓" })).toHaveAttribute(
        "aria-disabled",
        "true",
      ),
    );
    expect((fetchMock.mock.calls[0][0] as Request).url).toBe(
      "http://api.test/api/v1/auth/email/resend",
    );
    fireEvent.click(screen.getByRole("button", { name: "Envoyé ✓" }));
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("says why a resend was refused", async () => {
    fetchMock.mockResolvedValueOnce(
      json(503, { error: { code: "email_unavailable", message: "smtp" } }),
    );
    show(native());
    fireEvent.click(screen.getByRole("button", { name: "Renvoyer" }));
    expect(
      await screen.findByText("L'e-mail n'a pas pu partir. Réessayez dans un moment."),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Renvoyer" })).not.toHaveAttribute("aria-disabled");
  });

  it("says when the first link could not leave", () => {
    show(native(undefined, { emailSent: false }));
    expect(document.querySelector('[data-slot="native-not-sent"]')).toHaveTextContent(
      "Le lien n'a pas pu partir. Renvoyez-le.",
    );
  });

  it("falls back to the typed name when the API sent none", () => {
    const flow = native(undefined, { nativeStore: null });
    flow.state.fields.storeName = "  Dar Jasmin ";
    show(flow);
    expect(ending()).toHaveTextContent("Votre boutique Dar Jasmin commence ici");
  });
});

describe("DoneStep: the screenshot import of a store with a page", () => {
  const withShot = (shot: Partial<StoreShot>): SpyFlow => {
    const flow = endingFlow({ storeKind: "page", storeChallenge: CHALLENGE });
    flow.state.shot = { ...EMPTY_SHOT, ...shot };
    return flow;
  };
  const row = () => document.querySelector('[data-slot="shot-import"]') as HTMLElement;

  it("gives the picked file to the flow, and lets the same one be picked again", () => {
    const { flow } = show(withShot({}));
    const input = screen.getByLabelText("Importer une capture de ma page") as HTMLInputElement;
    const file = new File(["x"], "bio.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [file] } });
    expect(flow.actions.chooseShot).toHaveBeenCalledWith(file);
    expect(input.value).toBe("");
  });

  it("shows the file back: name, size in plain words, Retirer, Continuer", () => {
    const { flow } = show(
      withShot({ status: "ready", name: "bio.png", size: 348 * 1024, evidenceId: "ev1" }),
    );
    expect(row()).toHaveAttribute("data-state", "ready");
    expect(row()).toHaveTextContent("bio.png");
    expect(row()).toHaveTextContent(
      "348 Ko · importée ✓ · un modérateur vérifie, en moins de 24 heures",
    );
    expect(screen.queryByLabelText("Importer une capture de ma page")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retirer" }));
    expect(flow.actions.removeShot).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    expect(flow.actions.submitShot).toHaveBeenCalledOnce();
  });

  it("goes to the set-up page once the screenshot went", async () => {
    const flow = withShot({ status: "ready", name: "bio.png", size: 10, evidenceId: "e" });
    show(flow);
    flow.actions.submitShot.mockResolvedValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledOnce());
    expect(router.push.mock.calls[0][0]).toBe(ROUTES.setup);
  });

  it("stays when the hand-over did not go, and says why", async () => {
    const flow = withShot({
      status: "ready",
      name: "bio.png",
      size: 10,
      evidenceId: "e",
      error: "evidence_invalid",
    });
    show(flow);
    flow.actions.submitShot.mockResolvedValue(false);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Cette capture n'a pas pu être utilisée : importez-la à nouveau.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    await waitFor(() => expect(flow.actions.submitShot).toHaveBeenCalledOnce());
    expect(router.push).not.toHaveBeenCalled();
  });

  it("keeps Continuer and Retirer still while the file goes up or is handed over", () => {
    const { update } = show(withShot({ status: "uploading", name: "bio.png", size: 10 }));
    expect(row()).toHaveTextContent("1 Ko · importation…");
    const uploading = screen.getByRole("button", { name: "Continuer" });
    expect(uploading).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(uploading);

    const sending = withShot({ status: "sending", name: "bio.png", size: 10, evidenceId: "e" });
    update(sending);
    expect(row()).toHaveTextContent("1 Ko · envoi au modérateur…");
    expect(screen.getByRole("button", { name: "Retirer" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    expect(sending.actions.submitShot).not.toHaveBeenCalled();
  });

  it("speaks English and Arabic", () => {
    const { unmount } = show(withShot({}), "en");
    expect(screen.getByLabelText("Import a screenshot of my page")).toBeInTheDocument();
    expect(row()).toHaveTextContent("Not possible? Import a screenshot of your page");
    unmount();
    show(withShot({}), "ar");
    expect(screen.getByLabelText("استيراد لقطة شاشة لصفحتي")).toBeInTheDocument();
  });
});
