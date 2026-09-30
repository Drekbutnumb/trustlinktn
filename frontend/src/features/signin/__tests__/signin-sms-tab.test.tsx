// @vitest-environment jsdom
/**
 * The "Code SMS" tab of the sign-in card (docs/design/signin-desktop.dc.html, screen "sms"):
 * the number, "Recevoir le code", the six boxes sent at the 6th digit, and every answer of
 * `POST /auth/otp/verify` (wrong code with attempts left, too many tries, no account, rate
 * limit). The API calls are mocked.
 */
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiError, PHONE, renderIn } from "./signin-sms-helpers";
import { SmsTab } from "../components/sms/SmsTab";
import type { DemoTarget } from "../components/sms/types";

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return { ...actual, usePathname: () => "/sign-in", useParams: () => ({ locale: "fr" }) };
});

const api = vi.hoisted(() => ({
  requestOtp: vi.fn(),
  verifyOtp: vi.fn(),
  getMe: vi.fn(),
}));
vi.mock("@/lib/api/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/auth")>()),
  ...api,
}));

const phoneInput = () => screen.getByLabelText<HTMLInputElement>("Numéro de téléphone");
const codeInput = () => screen.getByLabelText<HTMLInputElement>("Code reçu par SMS");
const sendButton = () => screen.getByRole("button", { name: /Recevoir le code/ });
const boxes = () => [...document.querySelectorAll<HTMLElement>('[data-slot="code-box"]')];

function setup(locale: "fr" | "ar" = "fr") {
  const onSignedIn = vi.fn();
  const targets: DemoTarget[] = [];
  const onDemoTarget = vi.fn((target: DemoTarget) => targets.push(target));
  const view = renderIn(<SmsTab onSignedIn={onSignedIn} onDemoTarget={onDemoTarget} />, locale);
  return { onSignedIn, onDemoTarget, targets, view };
}

async function openCode() {
  api.requestOtp.mockResolvedValue({ expires_in: 300 });
  const ctx = setup();
  fireEvent.change(phoneInput(), { target: { value: "22510101" } });
  fireEvent.click(sendButton());
  await screen.findByLabelText("Code reçu par SMS");
  return ctx;
}

afterEach(() => {
  vi.useRealTimers();
  for (const mock of Object.values(api)) mock.mockReset();
});

describe("Code SMS tab: the number", () => {
  it("shows the +216 box and the field, the CTA looking disabled until 8 digits", () => {
    setup();
    expect(screen.getByText("+216")).toBeInTheDocument();
    expect(phoneInput()).toHaveAttribute("type", "tel");
    expect(phoneInput()).toHaveAttribute("placeholder", "22 123 456");
    expect(sendButton()).toHaveAttribute("aria-disabled", "true");

    fireEvent.change(phoneInput(), { target: { value: "22510" } });
    expect(phoneInput()).toHaveValue("22 510");
    fireEvent.click(sendButton());
    expect(api.requestOtp).not.toHaveBeenCalled();

    // A pasted number with its prefix.
    fireEvent.change(phoneInput(), { target: { value: "+216 22 510 101" } });
    expect(phoneInput()).toHaveValue("22 510 101");
    expect(sendButton()).not.toHaveAttribute("aria-disabled");
  });

  it("tells the demo box the number once complete", () => {
    const { targets } = setup();
    expect(targets.at(-1)).toEqual({ phone: null, fillCode: null });
    fireEvent.change(phoneInput(), { target: { value: "22510101" } });
    expect(targets.at(-1)).toEqual({ phone: PHONE, fillCode: null });
  });

  it("counts down a rate limit and keeps the CTA waiting", async () => {
    api.requestOtp.mockRejectedValue(apiError(429, "rate_limited", { retryAfterSeconds: 42 }));
    setup();
    fireEvent.change(phoneInput(), { target: { value: "22510101" } });
    fireEvent.click(sendButton());
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Trop de demandes. Réessayez dans 0:42.");
    expect(sendButton()).toHaveAttribute("aria-disabled", "true");
    expect(phoneInput()).toHaveAttribute("aria-invalid", "true");
  });

  it("shows a refused number as a fact", async () => {
    api.requestOtp.mockRejectedValue(apiError(422, "invalid_identifier"));
    setup();
    fireEvent.change(phoneInput(), { target: { value: "22510101" } });
    fireEvent.click(sendButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("Numéro non reconnu : vérifiez-le.");
  });
});

describe("Code SMS tab: the code", () => {
  it("sends the code and opens the six boxes, ready to type", async () => {
    const { targets } = await openCode();
    expect(api.requestOtp).toHaveBeenCalledWith(PHONE);
    expect(document.body.textContent).toContain("Code envoyé au +216 22 510 101 · changer");
    expect(boxes()).toHaveLength(6);
    expect(codeInput()).toHaveFocus();
    expect(codeInput()).toHaveAttribute("autocomplete", "one-time-code");
    expect(codeInput()).toHaveAttribute("inputmode", "numeric");
    expect(
      screen.getByText("Collez ou tapez le code : la connexion part au 6e chiffre."),
    ).toBeInTheDocument();
    expect(targets.at(-1)?.phone).toBe(PHONE);
    expect(typeof targets.at(-1)?.fillCode).toBe("function");
  });

  it("signs in at the 6th digit: verify, load the profile, then onSignedIn", async () => {
    api.verifyOtp.mockResolvedValue({ access_token: "t" });
    api.getMe.mockResolvedValue({ id: "u" });
    const { onSignedIn } = await openCode();
    // A pasted SMS: only the digits count.
    fireEvent.change(codeInput(), { target: { value: "TrustLinkTN: 482 913" } });
    expect(boxes().map((box) => box.textContent)).toEqual(["4", "8", "2", "9", "1", "3"]);
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledTimes(1));
    expect(api.verifyOtp).toHaveBeenCalledWith(PHONE, "482913");
    expect(api.getMe).toHaveBeenCalledTimes(1);
    expect(api.getMe.mock.invocationCallOrder[0]).toBeLessThan(
      onSignedIn.mock.invocationCallOrder[0],
    );
  });

  it("fills the code from the demo box", async () => {
    api.verifyOtp.mockResolvedValue({ access_token: "t" });
    api.getMe.mockResolvedValue({ id: "u" });
    const { targets, onSignedIn } = await openCode();
    act(() => targets.at(-1)?.fillCode?.("482913"));
    await waitFor(() => expect(onSignedIn).toHaveBeenCalled());
    expect(api.verifyOtp).toHaveBeenCalledWith(PHONE, "482913");
  });

  it("turns the boxes red with the attempts left, then clears them", async () => {
    api.verifyOtp.mockRejectedValue(
      apiError(401, "otp_invalid", { details: { attempts_left: 4 } }),
    );
    const { onSignedIn } = await openCode();
    fireEvent.change(codeInput(), { target: { value: "111111" } });
    expect(await screen.findByText("Code incorrect · 4 essais restants")).toBeInTheDocument();
    expect(boxes().every((box) => box.dataset.state === "wrong")).toBe(true);
    expect(codeInput()).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(codeInput()).toHaveValue(""), { timeout: 2500 });
    expect(boxes().every((box) => box.dataset.state === "idle")).toBe(true);
    expect(onSignedIn).not.toHaveBeenCalled();
  });

  it("says one attempt in the singular", async () => {
    api.verifyOtp.mockRejectedValue(
      apiError(401, "otp_invalid", { details: { attempts_left: 1 } }),
    );
    await openCode();
    fireEvent.change(codeInput(), { target: { value: "111111" } });
    expect(await screen.findByText("Code incorrect · 1 essai restant")).toBeInTheDocument();
  });

  it("asks for a new code after too many tries, and sends one", async () => {
    api.verifyOtp.mockRejectedValue(apiError(401, "otp_locked", { details: { attempts_left: 0 } }));
    const { targets } = await openCode();
    fireEvent.change(codeInput(), { target: { value: "111111" } });
    expect(
      await screen.findByText("Trop d'essais : demandez un nouveau code."),
    ).toBeInTheDocument();
    expect(codeInput()).toHaveAttribute("readonly");
    expect(targets.at(-1)?.fillCode).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Recevoir un nouveau code" }));
    await waitFor(() => expect(api.requestOtp).toHaveBeenCalledTimes(2));
    expect(
      await screen.findByText("Collez ou tapez le code : la connexion part au 6e chiffre."),
    ).toBeInTheDocument();
    expect(codeInput()).not.toHaveAttribute("readonly");
    expect(codeInput()).toHaveValue("");
  });

  it("offers the sign-up to a number without an account", async () => {
    api.verifyOtp.mockRejectedValue(apiError(404, "no_account"));
    await openCode();
    fireEvent.change(codeInput(), { target: { value: "482913" } });
    expect(await screen.findByText("Ce numéro n'a pas de compte")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Créer un compte/ });
    expect(link).toHaveAttribute("href", "/sign-up");
    expect(link.getAttribute("href")).not.toContain("22510101");
    expect(codeInput()).toHaveAttribute("readonly");

    fireEvent.click(screen.getByRole("button", { name: "Utiliser un autre numéro" }));
    expect(phoneInput()).toHaveValue("22 510 101");
    await waitFor(() => expect(phoneInput()).toHaveFocus());
  });

  it("goes back to the number with “changer”", async () => {
    const { targets } = await openCode();
    fireEvent.click(screen.getByRole("button", { name: "Changer de numéro" }));
    expect(phoneInput()).toHaveValue("22 510 101");
    await waitFor(() => expect(phoneInput()).toHaveFocus());
    expect(targets.at(-1)).toEqual({ phone: PHONE, fillCode: null });
  });

  it("shows a network failure and lets the code be typed again", async () => {
    api.verifyOtp.mockRejectedValueOnce(apiError(0, "network_error"));
    await openCode();
    fireEvent.change(codeInput(), { target: { value: "482913" } });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Connexion impossible. Vérifiez votre réseau et réessayez.",
    );
    expect(codeInput()).toHaveValue("");
    expect(codeInput()).not.toHaveAttribute("readonly");
  });

  it("says the code expired and offers a new one", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.requestOtp.mockResolvedValue({ expires_in: 2 });
    setup();
    fireEvent.change(phoneInput(), { target: { value: "22510101" } });
    fireEvent.click(sendButton());
    await screen.findByLabelText("Code reçu par SMS");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3500);
    });
    expect(screen.getByText("Code expiré : demandez-en un nouveau.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recevoir un nouveau code" })).toBeInTheDocument();
  });
});

describe("Code SMS tab: Arabic", () => {
  it("keeps the number left to right in an Arabic page", () => {
    setup("ar");
    const input = screen.getByLabelText<HTMLInputElement>("رقم الهاتف");
    expect(input.closest('[dir="ltr"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: /استلام الرمز/ })).toBeInTheDocument();
  });
});
