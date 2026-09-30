// @vitest-environment jsdom
/**
 * Part B end to end with the real flow (useSignupFlow) and the API calls mocked at the API
 * layer: number and code confirmed through the flow's own actions, then the profile form is
 * filled by typing, the live nickname check answers, "Créer mon compte" sends the form and the
 * ending card shows; a nickname taken meanwhile comes back under its field.
 */
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";

import { renderIntl } from "./profile-helpers";
import { DoneStep } from "../components/profile/DoneStep";
import { ProfileStep } from "../components/profile/ProfileStep";
import { SignupFlowProvider, useSignupFlow, type SignupFlow } from "../hooks/useSignupFlow";

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/sign-up",
    useParams: () => ({ locale: "fr" }),
    useSearchParams: () => new URLSearchParams(),
  };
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

const flowRef: { current: SignupFlow | null } = { current: null };

/** Shows step 3 or the ending, like the step stack does. */
function Harness() {
  const value = useSignupFlow();
  useEffect(() => {
    flowRef.current = value;
  });
  if (value.state.step === "profile") return <ProfileStep />;
  if (value.state.step === "done") return <DoneStep />;
  return <p data-testid="step">{value.state.step}</p>;
}

async function openProfile() {
  renderIntl(
    <SignupFlowProvider>
      <Harness />
    </SignupFlowProvider>,
  );
  act(() => flowRef.current!.actions.setPhone("22 123 456"));
  await act(() => flowRef.current!.actions.sendCode());
  act(() => flowRef.current!.actions.setCode("482913"));
  await screen.findByRole("radiogroup", {}, { timeout: 3000 });
}

const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) =>
  fireEvent.change(input(label), { target: { value } });

beforeEach(() => {
  flowRef.current = null;
  api.signupStart.mockResolvedValue({ expires_in: 300 });
  api.signupVerifyPhone.mockResolvedValue({ signup_token: "tok", expires_in: 900 });
  api.getMe.mockResolvedValue(null);
  api.nicknameAvailable.mockResolvedValue({ available: true, reason: null });
});

describe("profile form with the real flow", () => {
  it("fills, checks the nickname live, creates the account and shows the buyer ending", async () => {
    api.signup.mockResolvedValue({
      access_token: "a",
      token_type: "bearer",
      expires_in: 900,
      refresh_token: null,
      user_id: "u1",
      role: "user",
      is_new: true,
      email_verification_sent: true,
      store_challenge: null,
    });
    await openProfile();

    type("Nom complet", "Amira Ben Salah");
    type("Pseudo", "@Amira.TN");
    expect(input("Pseudo").value).toBe("amira.tn");
    await screen.findByText("Disponible");
    expect(api.nicknameAvailable).toHaveBeenCalledWith("amira.tn", expect.anything());
    type("E-mail", "amira@exemple.tn");
    fireEvent.focus(input("Mot de passe"));
    type("Mot de passe", "jasmin-mer-47");
    expect(screen.getByText("Très solide")).toBeVisible();
    type("Confirmer", "jasmin-mer-47");
    fireEvent.blur(input("Mot de passe"));

    const submit = screen.getByRole("button", { name: /Créer mon compte/ });
    expect(submit).toHaveAttribute("data-valid", "true");
    fireEvent.click(submit);

    await screen.findByText(/Vous pouvez vérifier des numéros/);
    expect(api.signup).toHaveBeenCalledWith("tok", {
      full_name: "Amira Ben Salah",
      nickname: "amira.tn",
      email: "amira@exemple.tn",
      password: "jasmin-mer-47",
      account_type: "buyer",
      store_url: null,
      language: "fr",
    });
    expect(document.querySelector('[data-slot="email-box"]')).toHaveTextContent(
      "Lien envoyé à a•••@exemple.tn",
    );
  });

  it("brings a nickname taken meanwhile back under its field, with the focus", async () => {
    api.signup.mockRejectedValue(
      new ApiError({ status: 409, code: "nickname_taken", message: "taken" }),
    );
    await openProfile();
    act(() => flowRef.current!.actions.setAccountType("store"));
    type("Lien de votre boutique", "instagram.com/chic.store.demo");
    expect(screen.getByText("@chic.store.demo")).toBeVisible();
    type("Nom complet", "Chic Store");
    type("Pseudo", "chic.store");
    await screen.findByText("Disponible");
    type("E-mail", "chic@exemple.tn");
    type("Mot de passe", "jasmin-mer-47");
    type("Confirmer", "jasmin-mer-47");

    fireEvent.click(screen.getByRole("button", { name: /Créer mon compte/ }));
    await screen.findByText("Ce pseudo vient d'être pris.");
    expect(api.signup).toHaveBeenCalledWith(
      "tok",
      expect.objectContaining({
        account_type: "store",
        store_url: "instagram.com/chic.store.demo",
      }),
    );
    await waitFor(() => expect(document.activeElement).toBe(input("Pseudo")));
    fireEvent.click(screen.getByRole("button", { name: "Prendre @chic.store.tn" }));
    expect(input("Pseudo").value).toBe("chic.store.tn");
  });
});
