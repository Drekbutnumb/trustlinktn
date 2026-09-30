// @vitest-environment jsdom
/**
 * Step 3's body, the profile form (docs/design/signup-desktop.dc.html, "Votre profil"), fed a
 * flow value built like the real one (profile-helpers.tsx): what it shows for each state and
 * which action each gesture calls. The real flow + API end to end is profile.flow.test.tsx.
 */
import { act, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { makeFlow, FILLED, renderIntl, type SpyFlow, type TestLocale } from "./profile-helpers";
import { ProfileStep } from "../components/profile/ProfileStep";
import type { SignupState } from "../types";

const flowRef = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("../hooks/useSignupFlow", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../hooks/useSignupFlow")>()),
  useSignupFlow: () => flowRef.current,
}));

function show(flow: SpyFlow, locale: TestLocale = "fr") {
  flowRef.current = flow;
  const utils = renderIntl(<ProfileStep />, locale);
  return {
    ...utils,
    flow,
    update(next: SpyFlow) {
      flowRef.current = next;
      utils.rerender(<ProfileStep />);
    },
  };
}

const available: Partial<SignupState> = {
  nicknameCheck: { status: "available", reason: null, suggestion: null },
};

const input = (label: RegExp | string) => screen.getByLabelText(label) as HTMLInputElement;
const submitButton = () => screen.getByRole("button", { name: /Créer mon compte/ });

describe("ProfileStep: account type", () => {
  it("offers Acheteur / Boutique as a radio group, buyer picked by default", () => {
    const { flow } = show(makeFlow());
    const group = screen.getByRole("radiogroup", { name: "Vous êtes" });
    const [buyer, store] = within(group).getAllByRole("radio");
    expect(buyer).toHaveAccessibleName(/Acheteur.*Je vérifie avant de payer\./);
    expect(buyer).toHaveAttribute("aria-checked", "true");
    expect(buyer).toHaveAttribute("tabindex", "0");
    expect(store).toHaveAttribute("aria-checked", "false");
    expect(store).toHaveAttribute("tabindex", "-1");

    fireEvent.click(store);
    expect(flow.actions.setAccountType).toHaveBeenCalledWith("store");
    fireEvent.keyDown(buyer, { key: "ArrowRight" });
    expect(flow.actions.setAccountType).toHaveBeenLastCalledWith("store");
  });

  it("opens the store link only for a store, with the detected platform chip", () => {
    const { update, flow } = show(makeFlow());
    expect(screen.queryByLabelText("Lien de votre boutique")).toBeNull();

    const storeFlow = makeFlow({ accountType: "store" });
    update(storeFlow);
    const link = input("Lien de votre boutique");
    expect(link).toHaveAttribute("placeholder", "instagram.com/votre.boutique");
    expect(screen.getByText(/Juste après : un code à coller dans votre bio\./)).toBeVisible();
    expect(document.querySelector('[data-slot="store-detected"]')).toBeNull();
    fireEvent.change(link, { target: { value: "instagram.com/chic" } });
    expect(storeFlow.actions.setField).toHaveBeenCalledWith("storeUrl", "instagram.com/chic");
    fireEvent.focus(link);
    expect(storeFlow.actions.setFocus).toHaveBeenLastCalledWith("storeUrl");
    expect(flow.actions.setField).not.toHaveBeenCalled();

    update(makeFlow({ accountType: "store" }, { storeUrl: "instagram.com/chic.store.demo" }));
    const chip = document.querySelector('[data-slot="store-detected"]') as HTMLElement;
    expect(chip).toHaveTextContent("Instagram·@chic.store.demo");
  });

  it("says a server refusal of the store link under it", () => {
    show(
      makeFlow(
        { accountType: "store", fieldErrors: { storeUrl: "profile_link_needed" } },
        { storeUrl: "instagram.com/p/xyz" },
      ),
    );
    const link = input("Lien de votre boutique");
    expect(link).toHaveAttribute("aria-invalid", "true");
    expect(link).toHaveAccessibleDescription(
      "Collez le lien de la page de la boutique, pas celui d'une publication.",
    );
  });
});

describe("ProfileStep: fields", () => {
  it("draws the grid with the privacy pills of the drawing", () => {
    show(makeFlow());
    const pill = (label: string) =>
      input(label).closest('[data-slot="field"]')?.querySelector('[data-slot="privacy-pill"]');
    expect(pill("Nom complet")).toHaveAttribute("data-privacy", "private");
    expect(pill("Nom complet")).toHaveTextContent("privé");
    expect(pill("Pseudo")).toHaveAttribute("data-privacy", "public");
    expect(pill("Pseudo")).toHaveTextContent("public");
    expect(pill("E-mail")).toHaveAttribute("data-privacy", "private");
    expect(pill("Mot de passe")).toBeNull();
    expect(input("Nom complet")).toHaveAttribute("placeholder", "Prénom et nom");
    expect(input("Pseudo")).toHaveAttribute("placeholder", "amira.tn");
    expect(input("E-mail")).toHaveAccessibleDescription(
      "Un lien de confirmation vous sera envoyé. Facultatif : votre compte marche sans.",
    );
    expect(input("Mot de passe")).toHaveAttribute("type", "password");
    expect(input("Confirmer")).toHaveAttribute("autocomplete", "new-password");
  });

  it("sends every change to the flow", () => {
    const { flow } = show(makeFlow());
    fireEvent.change(input("Nom complet"), { target: { value: "Amira" } });
    fireEvent.change(input("Pseudo"), { target: { value: "@Amira" } });
    fireEvent.change(input("E-mail"), { target: { value: "a@b.tn" } });
    fireEvent.change(input("Mot de passe"), { target: { value: "x" } });
    fireEvent.change(input("Confirmer"), { target: { value: "y" } });
    expect(flow.actions.setField.mock.calls).toEqual([
      ["fullName", "Amira"],
      ["nickname", "@Amira"],
      ["email", "a@b.tn"],
      ["password", "x"],
      ["passwordConfirm", "y"],
    ]);
  });

  it("reports the focus of every field, and null only when leaving the fields", () => {
    const { flow } = show(makeFlow());
    const name = input("Nom complet");
    const nick = input("Pseudo");
    fireEvent.focus(name);
    expect(flow.actions.setFocus).toHaveBeenLastCalledWith("fullName");
    // Moving to another field: no null in between (the monitor does not flicker).
    fireEvent.blur(name, { relatedTarget: nick });
    fireEvent.focus(nick);
    expect(flow.actions.setFocus.mock.calls).toEqual([["fullName"], ["nickname"]]);
    fireEvent.blur(nick, { relatedTarget: submitButton() });
    expect(flow.actions.setFocus).toHaveBeenLastCalledWith(null);

    for (const [label, field] of [
      ["E-mail", "email"],
      ["Mot de passe", "password"],
      ["Confirmer", "passwordConfirm"],
    ] as const) {
      fireEvent.focus(input(label));
      expect(flow.actions.setFocus).toHaveBeenLastCalledWith(field);
    }
  });

  it("warns about an e-mail that does not look right once the user moved on", () => {
    const { update } = show(makeFlow({}, { email: "amira@" }));
    expect(input("E-mail")).toHaveAccessibleDescription(
      "Cette adresse e-mail ne semble pas correcte.",
    );
    update(makeFlow({ focus: "email" }, { email: "amira@" }));
    expect(input("E-mail")).toHaveAccessibleDescription(/Facultatif/);
  });

  it("says server field errors under their field", () => {
    show(
      makeFlow({ fieldErrors: { email: "email_taken", fullName: "full_name_invalid" } }, FILLED),
    );
    expect(input("E-mail")).toHaveAttribute("aria-invalid", "true");
    expect(input("E-mail")).toHaveAccessibleDescription(
      "Cette adresse e-mail est déjà utilisée par un autre compte.",
    );
    expect(input("Nom complet")).toHaveAccessibleDescription("Entre 2 et 80 caractères.");
    expect(screen.getAllByRole("alert")).toHaveLength(2);
  });
});

describe("ProfileStep: nickname status", () => {
  const status = () => document.querySelector('[data-slot="nickname-status"]') as HTMLElement;

  it("shows the rule while empty, then the live check", () => {
    const { update } = show(makeFlow());
    expect(status()).toHaveTextContent("3 à 20 caractères : lettres, chiffres, point, tiret bas.");
    expect(status()).toHaveAttribute("data-tone", "faint");

    update(
      makeFlow(
        { nicknameCheck: { status: "checking", reason: null, suggestion: null } },
        { nickname: "amira.tn" },
      ),
    );
    expect(status()).toHaveTextContent("Vérification…");

    update(makeFlow(available, { nickname: "amira.tn" }));
    expect(status()).toHaveTextContent("Disponible");
    expect(status()).toHaveAttribute("data-tone", "ok");
    expect(input("Pseudo")).not.toHaveAttribute("aria-invalid");
  });

  it("explains a refused format", () => {
    const { update } = show(
      makeFlow(
        { nicknameCheck: { status: "invalid", reason: "nickname_not_allowed", suggestion: null } },
        { nickname: "amira22123456" },
      ),
    );
    expect(status()).toHaveTextContent("Pas de numéro de téléphone dans le pseudo.");
    expect(status()).toHaveAttribute("data-tone", "warn");
    expect(input("Pseudo")).toHaveAttribute("aria-invalid", "true");

    update(
      makeFlow(
        { nicknameCheck: { status: "invalid", reason: "nickname_reserved", suggestion: null } },
        { nickname: "admin.tn" },
      ),
    );
    expect(status()).toHaveTextContent("Ce pseudo est réservé.");
  });

  it("offers the suggestion when taken", () => {
    const { flow } = show(
      makeFlow(
        {
          nicknameCheck: {
            status: "unavailable",
            reason: "nickname_taken",
            suggestion: "amira.tn",
          },
        },
        { nickname: "amira" },
      ),
    );
    expect(status()).toHaveTextContent("Déjà pris.");
    expect(status()).toHaveAttribute("data-tone", "error");
    fireEvent.click(screen.getByRole("button", { name: "Prendre @amira.tn" }));
    expect(flow.actions.useNicknameSuggestion).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(input("Pseudo"));
  });

  it("says a nickname taken meanwhile (refused on submit)", () => {
    show(
      makeFlow(
        {
          fieldErrors: { nickname: "nickname_taken" },
          nicknameCheck: {
            status: "unavailable",
            reason: "nickname_taken",
            suggestion: "amira.tn.tn",
          },
        },
        { ...FILLED },
      ),
    );
    expect(status()).toHaveTextContent("Ce pseudo vient d'être pris.");
    expect(screen.getByRole("button", { name: "Prendre @amira.tn.tn" })).toBeVisible();
  });
});

describe("ProfileStep: password", () => {
  const panel = () => document.querySelector('[data-slot="password-panel"]') as HTMLElement | null;
  const compact = () => document.querySelector('[data-slot="password-compact"]');

  it("opens the panel only while the password field itself has the focus", () => {
    const { update } = show(makeFlow());
    expect(panel()).toBeNull();
    update(makeFlow({ focus: "password" }));
    expect(panel()).not.toBeNull();
    expect(within(panel()!).getByText("Solidité du mot de passe")).toBeVisible();
    expect(within(panel()!).getByText("—")).toBeVisible();
    // The confirm field does not keep it open: folding it on the next click used to move the
    // submit button under the pointer (the click was lost).
    update(makeFlow({ focus: "passwordConfirm" }));
    expect(panel()).toBeNull();
  });

  it("shows the rules red until met, the level and the bar", () => {
    const { update } = show(makeFlow({ focus: "password" }, { password: "abc" }));
    const rules = () => Array.from(panel()!.querySelectorAll("[data-rule]"));
    expect(rules().map((rule) => rule.getAttribute("data-ok"))).toEqual(["false", "true", "true"]);
    expect(rules()[0]).toHaveTextContent("Au moins 8 caractères");
    expect(rules()[0]).toHaveTextContent("pas encore respecté");
    expect(within(panel()!).getByText("Trop court")).toBeVisible();
    const bar = panel()!.querySelector('[data-slot="password-bar"]') as HTMLElement;
    expect(bar).toHaveAttribute("data-level", "too_short");
    expect(input("Mot de passe")).toHaveAttribute("aria-invalid", "true");

    update(makeFlow({ focus: "password" }, { password: "azerty123" }));
    expect(within(panel()!).getByText("Refusé")).toBeVisible();
    expect(rules()[1]).toHaveAttribute("data-ok", "false");
    expect(rules()[1]).toHaveTextContent("Pas un mot de passe courant (123456789, azerty…)");

    update(makeFlow({ focus: "password" }, { nickname: "amira.tn", password: "amiratn2024!" }));
    expect(rules()[2]).toHaveAttribute("data-ok", "false");
    expect(rules()[2]).toHaveTextContent("Ne contient ni votre pseudo ni votre numéro");

    update(makeFlow({ focus: "password" }, { password: "Jasmin-mer-47!" }));
    expect(rules().every((rule) => rule.getAttribute("data-ok") === "true")).toBe(true);
    expect(within(panel()!).getByText("Très solide")).toBeVisible();
    const strong = panel()!.querySelector('[data-slot="password-bar"]') as HTMLElement;
    expect(strong.style.width).toBe("100%");
    expect(input("Mot de passe")).not.toHaveAttribute("aria-invalid");
  });

  it("stays open while a rule fails, folds into one green line once valid and left", () => {
    const { update } = show(makeFlow({}, { password: "abc" }));
    expect(panel()).not.toBeNull();
    update(makeFlow({}, { password: "jasminmer47" }));
    expect(panel()).toBeNull();
    expect(compact()).toHaveTextContent("Mot de passe solide");
    expect(input("Mot de passe")).toHaveAccessibleDescription("Mot de passe solide");
    update(makeFlow({}, { password: "jasmin-mer-47" }));
    expect(compact()).toHaveTextContent("Mot de passe très solide");
  });

  it("marks the confirmation green when both match", () => {
    const { update } = show(makeFlow({}, { password: "jasmin-mer-47", passwordConfirm: "jas" }));
    expect(document.querySelector('[data-slot="password-match"]')).toBeNull();
    expect(input("Confirmer")).toHaveAttribute("aria-invalid", "true");
    update(makeFlow({}, { password: "jasmin-mer-47", passwordConfirm: "jasmin-mer-47" }));
    expect(document.querySelector('[data-slot="password-match"]')).not.toBeNull();
    expect(input("Confirmer")).toHaveAccessibleDescription("Les deux mots de passe correspondent.");
  });

  it("shows and hides both passwords with the eye", () => {
    show(makeFlow());
    const eye = screen.getByRole("button", { name: "Afficher le mot de passe" });
    fireEvent.click(eye);
    expect(input("Mot de passe")).toHaveAttribute("type", "text");
    expect(input("Confirmer")).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: "Masquer le mot de passe" }));
    expect(input("Mot de passe")).toHaveAttribute("type", "password");
  });
});

describe("ProfileStep: submit", () => {
  it("looks disabled while something is missing and sends the focus there", () => {
    const { flow } = show(makeFlow({}, { fullName: "Amira Ben Salah" }));
    const button = submitButton();
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveAttribute("data-valid", "false");
    expect(button).toHaveAccessibleDescription("4 champs à compléter");
    fireEvent.click(button);
    expect(flow.actions.submit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input("Pseudo"));
  });

  it("creates the account when the form is valid", () => {
    const { flow } = show(makeFlow(available, FILLED));
    const button = submitButton();
    expect(button).not.toHaveAttribute("aria-disabled");
    expect(button).toHaveAttribute("data-valid", "true");
    fireEvent.click(button);
    expect(flow.actions.submit).toHaveBeenCalledOnce();
  });

  it("submits with Enter from a field", () => {
    const { flow } = show(makeFlow(available, FILLED));
    fireEvent.submit(input("Confirmer").form!);
    expect(flow.actions.submit).toHaveBeenCalledOnce();
  });

  it("shows a spinner while creating and never submits twice", () => {
    const { flow } = show(makeFlow({ ...available, submitting: true }, FILLED));
    const button = screen.getByRole("button", { name: /Création du compte…/ });
    expect(button.querySelector('[data-slot="spinner"]')).not.toBeNull();
    expect(button).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(button);
    expect(flow.actions.submit).not.toHaveBeenCalled();
  });

  it("gives the focus to the field the server refused and shakes a taken nickname", () => {
    const submitting = makeFlow({ ...available, submitting: true }, FILLED);
    const { update } = show(submitting);
    act(() =>
      update(
        makeFlow(
          {
            fieldErrors: { nickname: "nickname_taken" },
            nicknameCheck: {
              status: "unavailable",
              reason: "nickname_taken",
              suggestion: "amira.tn.tn",
            },
          },
          FILLED,
        ),
      ),
    );
    expect(document.activeElement).toBe(input("Pseudo"));
    expect(input("Pseudo")).toHaveAttribute("aria-invalid", "true");
  });
});

describe("ProfileStep: languages", () => {
  it("renders in Arabic and English", () => {
    const { unmount } = show(makeFlow({ accountType: "store" }), "ar");
    expect(screen.getByRole("radiogroup", { name: "أنت" })).toBeVisible();
    expect(screen.getByRole("button", { name: /إنشاء حسابي/ })).toBeVisible();
    expect(screen.getByLabelText("رابط متجرك")).toBeVisible();
    unmount();
    show(makeFlow({ focus: "password" }), "en");
    expect(screen.getByText("Password strength")).toBeVisible();
    expect(screen.getByRole("button", { name: /Create my account/ })).toBeVisible();
  });
});
