// @vitest-environment jsdom
/**
 * "Mot de passe oublié" (docs/design/signin-desktop.dc.html, screen "forgot"): the back
 * button, the three progress bars and the eyebrow "étape n/3", then the number
 * (`passwordResetStart`), the code (`passwordResetVerify`) and the new password
 * (`passwordReset`, then `getMe`, then `onSignedIn`). The API calls are mocked.
 */
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiError, PHONE, renderIn } from "./signin-sms-helpers";
import { ForgotFlow } from "../components/forgot/ForgotFlow";
import type { DemoTarget } from "../components/sms/types";

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return { ...actual, usePathname: () => "/sign-in", useParams: () => ({ locale: "fr" }) };
});

const api = vi.hoisted(() => ({
  passwordResetStart: vi.fn(),
  passwordResetVerify: vi.fn(),
  passwordReset: vi.fn(),
  getMe: vi.fn(),
}));
vi.mock("@/lib/api/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/auth")>()),
  ...api,
}));

const STRONG = "Jasmin-Mer#47";

const phoneInput = () => screen.getByLabelText<HTMLInputElement>("Numéro de téléphone du compte");
const codeInput = () => screen.getByLabelText<HTMLInputElement>("Code reçu par SMS");
const passwordInput = () => screen.getByLabelText<HTMLInputElement>("Nouveau mot de passe");
const saveButton = () => screen.getByRole("button", { name: /Enregistrer et me connecter/ });
const heading = () => screen.getByRole("heading", { level: 1 });
const bars = () =>
  [...document.querySelectorAll<HTMLElement>('[data-slot="forgot-progress"] > span')].map(
    (bar) => bar.dataset.state,
  );
const rule = (id: string) => document.querySelector<HTMLElement>(`li[data-rule="${id}"]`)!;

function setup() {
  const onSignedIn = vi.fn();
  const onBack = vi.fn();
  const targets: DemoTarget[] = [];
  const onDemoTarget = vi.fn((target: DemoTarget) => targets.push(target));
  renderIn(<ForgotFlow onSignedIn={onSignedIn} onBack={onBack} onDemoTarget={onDemoTarget} />);
  return { onSignedIn, onBack, targets };
}

async function toCode() {
  api.passwordResetStart.mockResolvedValue({ expires_in: 300 });
  const ctx = setup();
  fireEvent.change(phoneInput(), { target: { value: "22510101" } });
  fireEvent.click(screen.getByRole("button", { name: /Recevoir un code/ }));
  await screen.findByRole("heading", { name: "Le code reçu par SMS" });
  return ctx;
}

async function toNewPassword() {
  const ctx = await toCode();
  api.passwordResetVerify.mockResolvedValue({ reset_token: "reset-token-123", expires_in: 900 });
  fireEvent.change(codeInput(), { target: { value: "482913" } });
  await screen.findByRole("heading", { name: "Un nouveau mot de passe" }, { timeout: 2000 });
  return ctx;
}

afterEach(() => {
  for (const mock of Object.values(api)) mock.mockReset();
});

describe("Mot de passe oublié: step 1", () => {
  it("draws the back button, the bars, the eyebrow and the number step", () => {
    const { onBack } = setup();
    expect(screen.getByText("Mot de passe oublié · étape 1/3")).toBeInTheDocument();
    expect(heading()).toHaveTextContent("Votre numéro");
    expect(
      screen.getByText("Le numéro de votre compte. On vous envoie un code par SMS."),
    ).toBeInTheDocument();
    expect(bars()).toEqual(["current", "next", "next"]);
    // Opened from the password tab: the focus moves into the flow.
    expect(phoneInput()).toHaveFocus();
    expect(screen.getByRole("button", { name: /Recevoir un code/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );

    fireEvent.click(screen.getByRole("button", { name: "Retour à la connexion" }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("refuses a foreign number with the API's reason", async () => {
    api.passwordResetStart.mockRejectedValue(apiError(422, "phone_not_tunisian"));
    setup();
    fireEvent.change(phoneInput(), { target: { value: "22510101" } });
    fireEvent.click(screen.getByRole("button", { name: /Recevoir un code/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Numéros tunisiens uniquement (+216).",
    );
  });
});

describe("Mot de passe oublié: step 2", () => {
  it("sends the code and says where and for how long", async () => {
    const { targets } = await toCode();
    expect(api.passwordResetStart).toHaveBeenCalledWith(PHONE);
    expect(screen.getByText("Mot de passe oublié · étape 2/3")).toBeInTheDocument();
    expect(bars()).toEqual(["done", "current", "next"]);
    expect(document.body.textContent).toContain(
      "Envoyé au +216 22 510 101 · changer. Il ne marche qu'une fois, 5 minutes.",
    );
    expect(codeInput()).toHaveFocus();
    expect(targets.at(-1)?.phone).toBe(PHONE);
    expect(typeof targets.at(-1)?.fillCode).toBe("function");
  });

  it("goes back to the number with “changer”", async () => {
    await toCode();
    fireEvent.click(screen.getByRole("button", { name: "Changer de numéro" }));
    expect(heading()).toHaveTextContent("Votre numéro");
    expect(bars()).toEqual(["current", "next", "next"]);
  });

  it("offers a new code a minute after the last one", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await toCode();
    const resend = () => screen.getByRole("button", { name: /nouveau code/i });
    expect(resend()).toHaveTextContent(/Nouveau code dans (1:00|0:59)/);
    expect(resend()).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(resend());
    expect(api.passwordResetStart).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(61_000);
    });
    expect(resend()).toHaveTextContent("Recevoir un nouveau code");
    expect(resend()).not.toHaveAttribute("aria-disabled");
    fireEvent.click(resend());
    await waitFor(() => expect(api.passwordResetStart).toHaveBeenCalledTimes(2));
    vi.useRealTimers();
  });

  it("shows the attempts left on a wrong code", async () => {
    await toCode();
    api.passwordResetVerify.mockRejectedValue(
      apiError(401, "otp_invalid", { details: { attempts_left: 2 } }),
    );
    fireEvent.change(codeInput(), { target: { value: "000000" } });
    expect(await screen.findByText("Code incorrect · 2 essais restants")).toBeInTheDocument();
    expect(heading()).toHaveTextContent("Le code reçu par SMS");
  });

  it("offers the sign-up when the number has no account", async () => {
    await toCode();
    api.passwordResetVerify.mockRejectedValue(apiError(404, "no_account"));
    fireEvent.change(codeInput(), { target: { value: "482913" } });
    expect(await screen.findByText("Ce numéro n'a pas de compte")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Créer un compte/ })).toHaveAttribute(
      "href",
      "/sign-up",
    );
  });

  it("confirms the code, then opens the new password step", async () => {
    const { targets } = await toCode();
    api.passwordResetVerify.mockResolvedValue({ reset_token: "reset-token-123", expires_in: 900 });
    fireEvent.change(codeInput(), { target: { value: "482913" } });
    expect(await screen.findByText("Code confirmé")).toBeInTheDocument();
    expect(api.passwordResetVerify).toHaveBeenCalledWith(PHONE, "482913");
    await screen.findByRole("heading", { name: "Un nouveau mot de passe" }, { timeout: 2000 });
    expect(screen.getByText("Mot de passe oublié · étape 3/3")).toBeInTheDocument();
    expect(bars()).toEqual(["done", "done", "current"]);
    expect(targets.at(-1)).toEqual({ phone: PHONE, fillCode: null });
  });
});

describe("Mot de passe oublié: step 3", () => {
  it("keeps every rule red until met, then green, and the CTA waiting", async () => {
    await toNewPassword();
    expect(passwordInput()).toHaveFocus();
    expect(passwordInput()).toHaveAttribute("autocomplete", "new-password");
    expect(saveButton()).toHaveAttribute("aria-disabled", "true");
    expect(rule("length")).toHaveTextContent("Au moins 8 caractères");
    expect(rule("common")).toHaveTextContent("Pas un mot de passe courant");
    expect(rule("personal")).toHaveTextContent("Ni votre pseudo ni votre numéro");
    expect(rule("length")).toHaveAttribute("data-ok", "false");

    fireEvent.change(passwordInput(), { target: { value: "azerty123" } });
    expect(rule("length")).toHaveAttribute("data-ok", "true");
    expect(rule("common")).toHaveAttribute("data-ok", "false");
    expect(saveButton()).toHaveAttribute("aria-disabled", "true");

    fireEvent.change(passwordInput(), { target: { value: "moi22510101" } });
    expect(rule("personal")).toHaveAttribute("data-ok", "false");

    fireEvent.change(passwordInput(), { target: { value: STRONG } });
    for (const id of ["length", "common", "personal"]) {
      expect(rule(id)).toHaveAttribute("data-ok", "true");
    }
    expect(document.querySelector('[data-slot="password-strength"]')!.getAttribute("data-ok")).toBe(
      "true",
    );
    expect(saveButton()).not.toHaveAttribute("aria-disabled");
  });

  it("shows and hides the new password with the eye", async () => {
    await toNewPassword();
    expect(passwordInput()).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Afficher le mot de passe" }));
    expect(passwordInput()).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: "Masquer le mot de passe" }));
    expect(passwordInput()).toHaveAttribute("type", "password");
  });

  it("saves, loads the profile and signs in", async () => {
    api.passwordReset.mockResolvedValue({ access_token: "t" });
    api.getMe.mockResolvedValue({ id: "u" });
    const { onSignedIn } = await toNewPassword();
    fireEvent.change(passwordInput(), { target: { value: STRONG } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledTimes(1));
    expect(api.passwordReset).toHaveBeenCalledWith("reset-token-123", STRONG);
    expect(api.getMe).toHaveBeenCalledTimes(1);
  });

  it("shows the server's refusal under the field", async () => {
    api.passwordReset.mockRejectedValue(apiError(422, "password_contains_personal"));
    const { onSignedIn } = await toNewPassword();
    fireEvent.change(passwordInput(), { target: { value: "amira-jasmin-47" } });
    fireEvent.click(saveButton());
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Le mot de passe contient votre pseudo ou votre numéro.");
    expect(passwordInput()).toHaveAttribute("aria-invalid", "true");
    expect(onSignedIn).not.toHaveBeenCalled();

    // Typing again clears it.
    fireEvent.change(passwordInput(), { target: { value: STRONG } });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("goes back to step 1 when the reset session expired", async () => {
    api.passwordReset.mockRejectedValue(apiError(401, "reset_token_invalid"));
    await toNewPassword();
    fireEvent.change(passwordInput(), { target: { value: STRONG } });
    fireEvent.click(saveButton());
    await screen.findByRole("heading", { name: "Votre numéro" });
    expect(screen.getByRole("alert")).toHaveTextContent("Session expirée, recommencez.");
    expect(phoneInput()).toHaveValue("22 510 101");
    expect(bars()).toEqual(["current", "next", "next"]);

    // A new send clears the notice.
    api.passwordResetStart.mockResolvedValue({ expires_in: 300 });
    fireEvent.click(screen.getByRole("button", { name: /Recevoir un code/ }));
    await screen.findByRole("heading", { name: "Le code reçu par SMS" });
    expect(within(document.body).queryByText("Session expirée, recommencez.")).toBeNull();
  });
});
