// @vitest-environment jsdom
/**
 * The step stack of the sign-up page (docs/design/signup-desktop.dc.html, left column): the
 * accordion, the phone step and the code step, driven by the real flow (useSignupFlow) with the
 * API calls mocked. The profile and ending cards (part B) are stand-ins here: they only expose
 * the flow's actions so the stack can be taken to its end.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";
import { ROUTES } from "@/lib/routes";

import ar from "../../../../messages/ar.json";
import fr from "../../../../messages/fr.json";
import { StepStack } from "../components/StepStack";
import { SignupFlowProvider } from "../hooks/useSignupFlow";

// next-intl's Link: pretend we are on the French sign-up page.
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return { ...actual, usePathname: () => "/sign-up", useParams: () => ({ locale: "fr" }) };
});

const api = vi.hoisted(() => ({
  signupStart: vi.fn(),
  signupVerifyPhone: vi.fn(),
  signup: vi.fn(),
  getMe: vi.fn(),
  nicknameAvailable: vi.fn(),
}));
vi.mock("@/lib/api/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/auth")>()),
  ...api,
}));

// Part B's cards: stand-ins that fill the profile and submit through the real flow.
vi.mock("../components/profile/ProfileStep", async () => {
  const { useSignupFlow } = await import("../hooks/useSignupFlow");
  function ProfileStep() {
    const { actions, derived } = useSignupFlow();
    const fill = (store: boolean) => {
      actions.setField("fullName", "Amira Ben Salah");
      actions.setField("nickname", "amira.tn");
      actions.setField("email", "amira@exemple.tn");
      actions.setField("password", "jasmin-mer-47");
      actions.setField("passwordConfirm", "jasmin-mer-47");
      if (store) {
        actions.setAccountType("store");
        actions.setField("storeUrl", "instagram.com/chic.store.demo");
      }
    };
    return (
      <div data-testid="profile-step" data-valid={derived.formValid}>
        <button type="button" onClick={() => fill(false)}>
          fill buyer
        </button>
        <button type="button" onClick={() => fill(true)}>
          fill store
        </button>
        <button
          type="button"
          onClick={() => {
            fill(false);
            actions.setAccountType("store");
            actions.setStoreKind("here");
            actions.setField("storeName", "Dar Jasmin");
          }}
        >
          fill store here
        </button>
        <button type="button" onClick={() => void actions.submit()}>
          submit
        </button>
      </div>
    );
  }
  return { ProfileStep };
});
vi.mock("../components/profile/DoneStep", () => ({
  DoneStep: () => <div data-testid="done-step" />,
}));

const PHONE = "+21622123456";

function renderStack(messages: typeof fr = fr, locale: "fr" | "ar" = "fr") {
  return render(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="Africa/Tunis">
      <SignupFlowProvider>
        <StepStack />
      </SignupFlowProvider>
    </NextIntlClientProvider>,
  );
}

const item = (step: string) => document.querySelector<HTMLElement>(`li[data-step="${step}"]`)!;
const phoneInput = () => screen.getByLabelText<HTMLInputElement>("Numéro de téléphone");
const codeInput = () => screen.getByLabelText<HTMLInputElement>("Code reçu par SMS");
const sendButton = () => screen.getByRole("button", { name: /Recevoir le code par SMS/ });

function apiError(status: number, code: string, extra: Partial<ApiError> = {}) {
  return new ApiError({
    status,
    code,
    message: code,
    details: extra.details ? { ...extra.details } : {},
    retryAfterSeconds: extra.retryAfterSeconds ?? null,
  });
}

async function openCodeStep() {
  api.signupStart.mockResolvedValue({ expires_in: 300 });
  renderStack();
  fireEvent.change(phoneInput(), { target: { value: "22123456" } });
  fireEvent.click(sendButton());
  await screen.findByRole("heading", { name: "Le code reçu par SMS" });
}

async function openProfileStep() {
  await openCodeStep();
  api.signupVerifyPhone.mockResolvedValue({ signup_token: "tok", expires_in: 900 });
  fireEvent.change(codeInput(), { target: { value: "482913" } });
  await screen.findByRole("heading", { name: "Votre profil" }, { timeout: 2000 });
}

beforeEach(() => {
  api.nicknameAvailable.mockResolvedValue({ available: true, reason: null });
  api.getMe.mockResolvedValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const mock of Object.values(api)) mock.mockReset();
});

describe("step stack", () => {
  it("shows the three steps on arrival: the phone card open, the others dashed and locked", () => {
    renderStack();
    expect(screen.getByText("Créer un compte")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Créez votre compte.");

    const phone = item("phone");
    expect(phone).toHaveAttribute("data-status", "active");
    expect(phone).toHaveAttribute("aria-current", "step");
    expect(within(phone).getByRole("heading", { name: "Votre numéro" })).toBeInTheDocument();
    expect(within(phone).getByText("étape 1 / 3")).toBeInTheDocument();

    expect(item("code")).toHaveAttribute("data-status", "next");
    expect(within(item("code")).getByText("Code SMS")).toBeInTheDocument();
    expect(within(item("code")).getByText("après votre numéro")).toBeInTheDocument();
    expect(item("profile")).toHaveAttribute("data-status", "next");
    expect(
      within(item("profile")).getByText("nom, pseudo, e-mail, mot de passe"),
    ).toBeInTheDocument();
    expect(document.querySelector('li[data-step="done"]')).toBeNull();

    const connectors = document.querySelectorAll('[data-slot="step-connector"]');
    expect([...connectors].map((line) => line.getAttribute("data-done"))).toEqual([
      "false",
      "false",
    ]);
    // First arrival: the field waits for the visitor, no focus stolen.
    expect(phoneInput()).not.toHaveFocus();
  });

  it("formats the number as typed and enables the CTA at 8 digits", () => {
    renderStack();
    expect(sendButton()).toHaveAttribute("aria-disabled", "true");
    fireEvent.change(phoneInput(), { target: { value: "22123" } });
    expect(phoneInput()).toHaveValue("22 123");
    expect(screen.queryByText("Numéro complet")).toBeNull();

    // A pasted number with its prefix.
    fireEvent.change(phoneInput(), { target: { value: "+216 22 123 456" } });
    expect(phoneInput()).toHaveValue("22 123 456");
    expect(screen.getByText("Numéro complet")).toBeInTheDocument();
    expect(sendButton()).not.toHaveAttribute("aria-disabled");
  });

  it("does not send an incomplete number", () => {
    renderStack();
    fireEvent.change(phoneInput(), { target: { value: "2212" } });
    fireEvent.click(sendButton());
    expect(api.signupStart).not.toHaveBeenCalled();
  });

  it("sends the code and opens step 2 with the number folded into a green strip", async () => {
    await openCodeStep();
    expect(api.signupStart).toHaveBeenCalledWith(PHONE);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Presque là.");

    const phone = item("phone");
    expect(phone).toHaveAttribute("data-status", "done");
    expect(within(phone).getByText("+216 22 123 456")).toBeInTheDocument();
    expect(within(phone).getByText("chiffré")).toBeInTheDocument();
    expect(within(phone).getByRole("button", { name: "Modifier le numéro" })).toBeInTheDocument();

    const code = item("code");
    expect(code).toHaveAttribute("data-status", "active");
    expect(within(code).getByText("étape 2 / 3")).toBeInTheDocument();
    expect(code.textContent).toContain("Envoyé au +216 22 123 456.");
    expect(code.querySelector('[data-slot="step-connector"]')).toHaveAttribute("data-done", "true");
    expect(item("profile").querySelector('[data-slot="step-connector"]')).toHaveAttribute(
      "data-done",
      "false",
    );

    // Ready to type or paste the SMS code.
    expect(codeInput()).toHaveFocus();
    expect(codeInput()).toHaveAttribute("autocomplete", "one-time-code");
    expect(document.querySelectorAll('[data-slot="code-box"]')).toHaveLength(6);
    expect(document.querySelector('[data-slot="code-box"][data-active="true"]')).not.toBeNull();
    expect(screen.getByText("5:00")).toBeInTheDocument();
    expect(
      screen.getByText("Collez ou tapez le code : il part tout seul au 6e chiffre."),
    ).toBeInTheDocument();
    const resend = screen.getByRole("button", { name: "Renvoyer (1:00)" });
    expect(resend).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(resend);
    expect(api.signupStart).toHaveBeenCalledTimes(1);
  });

  it("says when the number is not Tunisian", async () => {
    api.signupStart.mockRejectedValue(apiError(422, "phone_not_tunisian"));
    renderStack();
    fireEvent.change(phoneInput(), { target: { value: "22123456" } });
    fireEvent.click(sendButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Numéros tunisiens uniquement (+216).",
    );
    expect(phoneInput()).toHaveAttribute("aria-invalid", "true");
    expect(item("phone")).toHaveAttribute("data-status", "active");
  });

  it("counts down a rate limit and keeps the CTA off meanwhile", async () => {
    api.signupStart.mockRejectedValue(apiError(429, "rate_limited", { retryAfterSeconds: 30 }));
    renderStack();
    fireEvent.change(phoneInput(), { target: { value: "22123456" } });
    fireEvent.click(sendButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Trop de demandes. Réessayez dans 0:30.",
    );
    expect(sendButton()).toHaveAttribute("aria-disabled", "true");
  });

  it("falls back to a generic line for an unknown error code", async () => {
    api.signupStart.mockRejectedValue(apiError(418, "teapot"));
    renderStack();
    fireEvent.change(phoneInput(), { target: { value: "22123456" } });
    fireEvent.click(sendButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Une erreur est survenue. Réessayez.",
    );
  });

  it("sends the code by itself at the 6th digit, pasted with spaces too", async () => {
    await openCodeStep();
    api.signupVerifyPhone.mockReturnValue(new Promise(() => {}));
    fireEvent.change(codeInput(), { target: { value: "482" } });
    expect(api.signupVerifyPhone).not.toHaveBeenCalled();
    expect(document.querySelectorAll('[data-slot="code-box"][data-filled="true"]')).toHaveLength(3);

    fireEvent.change(codeInput(), { target: { value: "482 913" } });
    expect(api.signupVerifyPhone).toHaveBeenCalledWith(PHONE, "482913");
    expect(await screen.findByText("Vérification…")).toBeInTheDocument();
    expect(codeInput()).toHaveAttribute("readonly");
  });

  it("shows a wrong code with the attempts left, then the lock", async () => {
    await openCodeStep();
    api.signupVerifyPhone.mockRejectedValueOnce(
      apiError(401, "otp_invalid", { details: { attempts_left: 4 } }),
    );
    fireEvent.change(codeInput(), { target: { value: "111111" } });
    expect(await screen.findByText("Code incorrect · 4 essais restants")).toBeInTheDocument();
    expect(document.querySelector('[data-slot="code-boxes"]')).toHaveAttribute(
      "data-state",
      "wrong",
    );
    expect(codeInput()).toHaveAttribute("aria-invalid", "true");

    api.signupVerifyPhone.mockRejectedValueOnce(apiError(401, "otp_locked"));
    fireEvent.change(codeInput(), { target: { value: "222222" } });
    expect(
      await screen.findByText("Trop d'essais : demandez un nouveau code."),
    ).toBeInTheDocument();
    expect(codeInput()).toHaveAttribute("readonly");
  });

  it("confirms the number and opens step 3", async () => {
    await openCodeStep();
    api.signupVerifyPhone.mockResolvedValue({ signup_token: "tok", expires_in: 900 });
    fireEvent.change(codeInput(), { target: { value: "482913" } });
    expect(await screen.findByText("Numéro confirmé")).toBeInTheDocument();
    expect(document.querySelector('[data-slot="code-boxes"]')).toHaveAttribute("data-state", "ok");

    await screen.findByRole("heading", { name: "Votre profil" }, { timeout: 2000 });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Plus qu'une étape.");
    expect(item("code")).toHaveAttribute("data-status", "done");
    expect(within(item("code")).getByText("confirmé")).toBeInTheDocument();
    expect(within(item("profile")).getByText("étape 3 / 3")).toBeInTheDocument();
    expect(screen.getByTestId("profile-step")).toBeInTheDocument();
    // The number can still be changed from its strip.
    expect(screen.getByRole("button", { name: "Modifier le numéro" })).toBeInTheDocument();
  });

  it("offers sign-in when the number already has an account", async () => {
    await openCodeStep();
    api.signupVerifyPhone.mockRejectedValue(apiError(409, "account_exists"));
    fireEvent.change(codeInput(), { target: { value: "482913" } });

    expect(await screen.findByText("Ce numéro a déjà un compte")).toBeInTheDocument();
    const signIn = screen.getByRole("link", { name: /Se connecter/ });
    expect(signIn).toHaveAttribute("href", ROUTES.signIn);
    // The number never travels in the link.
    expect(signIn.getAttribute("href")).not.toContain("22123456");
    expect(screen.queryByText("Expire dans")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Utiliser un autre numéro" }));
    expect(item("phone")).toHaveAttribute("data-status", "active");
    expect(phoneInput()).toHaveValue("22 123 456");
    expect(phoneInput()).toHaveFocus();
  });

  it("goes back to the number from 'Ce n'est pas mon numéro' and from 'Modifier'", async () => {
    await openCodeStep();
    fireEvent.click(screen.getByRole("button", { name: "Ce n'est pas mon numéro" }));
    expect(item("phone")).toHaveAttribute("data-status", "active");
    expect(item("code")).toHaveAttribute("data-status", "next");
    expect(phoneInput()).toHaveFocus();

    fireEvent.click(sendButton());
    await screen.findByRole("heading", { name: "Le code reçu par SMS" });
    fireEvent.click(screen.getByRole("button", { name: "Modifier le numéro" }));
    expect(item("phone")).toHaveAttribute("data-status", "active");
  });

  it("unlocks 'Renvoyer le code' after 60 s and says when the code expired", async () => {
    await openCodeStep();
    const realNow = Date.now.bind(Date);
    vi.spyOn(Date, "now").mockImplementation(() => realNow() + 301_000);

    const resend = await screen.findByRole(
      "button",
      { name: "Renvoyer le code" },
      // The countdown ticks once a second: leave room for a loaded machine.
      { timeout: 5000 },
    );
    expect(resend).not.toHaveAttribute("aria-disabled");
    expect(screen.getByText("Code expiré : demandez-en un nouveau.")).toBeInTheDocument();

    fireEvent.click(resend);
    await waitFor(() => expect(api.signupStart).toHaveBeenCalledTimes(2));
    // a new countdown starts (a loaded machine may already show the next second)
    expect(
      await screen.findByRole("button", { name: /^Renvoyer \((1:00|0:5\d)\)$/ }),
    ).toBeInTheDocument();
    expect(screen.getByText(/^(5:00|4:5\d)$/)).toBeInTheDocument();
  });

  it("takes the buyer to the ending card with the profile folded", async () => {
    await openProfileStep();
    api.signup.mockResolvedValue({
      access_token: "a",
      email_verification_sent: true,
      store_challenge: null,
    });
    fireEvent.click(screen.getByRole("button", { name: "fill buyer" }));
    await waitFor(() =>
      expect(screen.getByTestId("profile-step")).toHaveAttribute("data-valid", "true"),
    );
    fireEvent.click(screen.getByRole("button", { name: "submit" }));

    await screen.findByRole("heading", { name: "Compte créé" });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Bienvenue, @amira.tn.");
    const ending = item("done");
    expect(ending).toHaveAttribute("aria-current", "step");
    expect(within(ending).getByText("terminé")).toBeInTheDocument();
    expect(within(ending).getByTestId("done-step")).toBeInTheDocument();
    expect(ending.querySelector('[data-slot="step-connector"]')).toHaveAttribute(
      "data-done",
      "true",
    );
    expect(item("profile").textContent).toContain("@amira.tn · acheteur");
    // Done: the number can no longer be changed.
    expect(screen.queryByRole("button", { name: "Modifier le numéro" })).toBeNull();
  });

  it("titles the ending card for a store", async () => {
    await openProfileStep();
    api.signup.mockResolvedValue({
      access_token: "a",
      email_verification_sent: true,
      store_challenge: null,
    });
    fireEvent.click(screen.getByRole("button", { name: "fill store" }));
    await waitFor(() =>
      expect(screen.getByTestId("profile-step")).toHaveAttribute("data-valid", "true"),
    );
    fireEvent.click(screen.getByRole("button", { name: "submit" }));

    await screen.findByRole("heading", { name: "Vérifiez votre boutique" });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Dernière étape : votre boutique.",
    );
    expect(item("profile").textContent).toContain("@amira.tn · boutique");
  });

  it("titles the ending card of a store born here with the e-mail to confirm", async () => {
    await openProfileStep();
    api.signup.mockResolvedValue({
      access_token: "a",
      email_verification_sent: true,
      store_challenge: null,
      native_store: { profile_id: "p1", slug: "dar-jasmin", url: "u", name: "Dar Jasmin" },
    });
    fireEvent.click(screen.getByRole("button", { name: "fill store here" }));
    await waitFor(() =>
      expect(screen.getByTestId("profile-step")).toHaveAttribute("data-valid", "true"),
    );
    fireEvent.click(screen.getByRole("button", { name: "submit" }));

    await screen.findByRole("heading", { name: "Confirmez votre e-mail" });
    expect(screen.queryByRole("heading", { name: "Vérifiez votre boutique" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Dernière étape : votre boutique.",
    );
    expect(item("profile").textContent).toContain("@amira.tn · boutique");
    expect(api.signup.mock.calls[0][1]).toMatchObject({
      store_kind: "here",
      store_name: "Dar Jasmin",
    });
  });

  it("brings an expired sign-up session back to step 1 with its message", async () => {
    await openProfileStep();
    api.signup.mockRejectedValue(apiError(401, "signup_token_invalid"));
    fireEvent.click(screen.getByRole("button", { name: "fill buyer" }));
    await waitFor(() =>
      expect(screen.getByTestId("profile-step")).toHaveAttribute("data-valid", "true"),
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "submit" }));
    });

    expect(await screen.findByText("Session expirée, recommencez.")).toBeInTheDocument();
    expect(item("phone")).toHaveAttribute("data-status", "active");
    expect(phoneInput()).toHaveValue("22 123 456");
  });

  it("renders in Arabic with the number kept left to right", () => {
    renderStack(ar as unknown as typeof fr, "ar");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("أنشئ حسابك.");
    const input = screen.getByLabelText("رقم الهاتف");
    expect(input.closest("[dir]")).toHaveAttribute("dir", "ltr");
  });
});
