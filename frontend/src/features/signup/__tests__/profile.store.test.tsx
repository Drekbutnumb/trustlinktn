// @vitest-environment jsdom
/**
 * The store part of step 3 (docs/design/signup-desktop.dc.html, "Votre boutique a-t-elle déjà une
 * page ailleurs ?"): the two tiles, what each one asks (the link of its page, or the name of a
 * store born here with its live hint), the e-mail hint that changes, the e-mail that cannot be
 * missing and the server's words about a refused name. The flow value is built like the real one
 * (profile-helpers.tsx); the real flow + API is profile.flow.test.tsx.
 */
import { fireEvent, screen, within } from "@testing-library/react";
import type { KeyboardEvent } from "react";
import { describe, expect, it, vi } from "vitest";

import { FILLED, makeFlow, renderIntl, type SpyFlow, type TestLocale } from "./profile-helpers";
import { ProfileStep } from "../components/profile/ProfileStep";
import { nextRadioIndex } from "../components/profile/radioKeys";
import { STORE_KINDS } from "../components/profile/StoreKindTiles";
import type { SignupField, SignupState } from "../types";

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

const QUESTION = "Votre boutique a-t-elle déjà une page ailleurs ?";

/** A store account, with a page (default) or born here. */
function storeFlow(
  kind: "page" | "here",
  fields: Partial<Record<SignupField, string>> = {},
  patch: Partial<SignupState> = {},
): SpyFlow {
  return makeFlow({ accountType: "store", storeKind: kind, ...patch }, fields);
}

const tiles = () =>
  within(screen.getByRole("radiogroup", { name: QUESTION })).getAllByRole("radio");
const nameInput = () => screen.getByLabelText("Nom de votre boutique") as HTMLInputElement;
const hint = () => document.querySelector('[data-slot="store-name-status"]') as HTMLElement;

describe("the two tiles", () => {
  it("is a list of data: one tile per store kind, in order", () => {
    expect(STORE_KINDS.map((kind) => kind.id)).toEqual(["page", "here"]);
  });

  it("shows nothing for a buyer", () => {
    show(makeFlow());
    expect(screen.queryByRole("radiogroup", { name: QUESTION })).toBeNull();
    expect(screen.queryByLabelText("Nom de votre boutique")).toBeNull();
    expect(screen.queryByLabelText("Lien de votre boutique")).toBeNull();
  });

  it("opens under the account-type cards for a store, as a radio group with the drawing's words", () => {
    show(storeFlow("page"));
    const [page, here] = tiles();
    expect(page).toHaveAccessibleName(
      /Oui, elle a une page.*Facebook, Instagram, TikTok ou Tayara/,
    );
    expect(here).toHaveAccessibleName(
      /Non, elle commence ici.*vérifiée sur TrustLinkTN, par votre e-mail/,
    );
    // One tab stop: the picked tile.
    expect(page).toHaveAttribute("aria-checked", "true");
    expect(page).toHaveAttribute("tabindex", "0");
    expect(here).toHaveAttribute("aria-checked", "false");
    expect(here).toHaveAttribute("tabindex", "-1");
  });

  it("tells the flow which tile was picked, with a click or the arrows", () => {
    const { flow } = show(storeFlow("page"));
    const [page, here] = tiles();
    fireEvent.click(here);
    expect(flow.actions.setStoreKind).toHaveBeenLastCalledWith("here");
    fireEvent.click(page);
    expect(flow.actions.setStoreKind).toHaveBeenLastCalledWith("page");
    fireEvent.keyDown(page, { key: "ArrowRight" });
    expect(flow.actions.setStoreKind).toHaveBeenLastCalledWith("here");
    fireEvent.keyDown(here, { key: "ArrowDown" });
    expect(flow.actions.setStoreKind).toHaveBeenLastCalledWith("page");
    fireEvent.keyDown(page, { key: "ArrowUp" });
    expect(flow.actions.setStoreKind).toHaveBeenLastCalledWith("here");
    fireEvent.keyDown(page, { key: "a" });
    expect(flow.actions.setStoreKind).toHaveBeenCalledTimes(5);
  });

  it("flips the horizontal arrows in right-to-left, never the vertical ones", () => {
    const pick = (key: string, direction: "ltr" | "rtl", index = 0) => {
      const currentTarget = document.createElement("button");
      currentTarget.style.direction = direction;
      document.body.append(currentTarget);
      const preventDefault = vi.fn();
      const next = nextRadioIndex(
        { key, currentTarget, preventDefault } as unknown as KeyboardEvent<HTMLElement>,
        index,
        2,
      );
      currentTarget.remove();
      return { next, prevented: preventDefault.mock.calls.length === 1 };
    };
    expect(pick("ArrowRight", "ltr")).toEqual({ next: 1, prevented: true });
    expect(pick("ArrowLeft", "ltr")).toEqual({ next: 1, prevented: true });
    expect(pick("ArrowLeft", "rtl", 0)).toEqual({ next: 1, prevented: true });
    expect(pick("ArrowDown", "rtl", 0)).toEqual({ next: 1, prevented: true });
    expect(pick("ArrowUp", "rtl", 0)).toEqual({ next: 1, prevented: true });
    expect(pick("Tab", "ltr")).toEqual({ next: null, prevented: false });
  });
});

describe("a store with a page", () => {
  it("keeps the link of its page and the code it will get", () => {
    show(storeFlow("page"));
    const link = screen.getByLabelText("Lien de votre boutique");
    expect(link).toHaveAttribute("placeholder", "instagram.com/votre.boutique");
    expect(screen.getByText(/Juste après : un code à coller dans votre bio\./)).toBeVisible();
    expect(screen.queryByLabelText("Nom de votre boutique")).toBeNull();
    expect(screen.getByLabelText("E-mail")).toHaveAccessibleDescription(
      "Un lien de confirmation vous sera envoyé. Facultatif : votre compte marche sans.",
    );
  });
});

describe("a store born here", () => {
  it("asks for its name instead of a link, and says what comes right after", () => {
    show(storeFlow("here"));
    const [page, here] = tiles();
    expect(here).toHaveAttribute("aria-checked", "true");
    expect(page).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByLabelText("Lien de votre boutique")).toBeNull();
    const name = nameInput();
    expect(name).toHaveAttribute("placeholder", "Dar Jasmin");
    expect(name).toHaveAttribute("maxlength", "40");
    expect(name).toHaveAccessibleDescription(
      /C'est le nom affiché sur votre page\..*Juste après : confirmez votre e-mail\. Votre badge dira « Vérifiée sur TrustLinkTN », pour cette plateforme seulement\./,
    );
  });

  it("sends every change of the name to the flow, and its focus to the monitor", () => {
    const { flow } = show(storeFlow("here"));
    fireEvent.change(nameInput(), { target: { value: "Dar Jasmin" } });
    expect(flow.actions.setField).toHaveBeenCalledWith("storeName", "Dar Jasmin");
    fireEvent.focus(nameInput());
    expect(flow.actions.setFocus).toHaveBeenLastCalledWith("storeName");
    fireEvent.blur(nameInput());
    expect(flow.actions.setFocus).toHaveBeenLastCalledWith(null);
  });

  it("hints while typing: empty, under three letters, then free", () => {
    const { update } = show(storeFlow("here"));
    expect(hint()).toHaveTextContent("C'est le nom affiché sur votre page.");
    expect(hint()).toHaveAttribute("data-tone", "faint");
    expect(nameInput()).not.toHaveAttribute("aria-invalid");

    update(storeFlow("here", { storeName: "Da" }));
    expect(hint()).toHaveTextContent("Trois lettres au moins.");
    expect(hint()).toHaveAttribute("data-tone", "warn");
    expect(nameInput()).toHaveAttribute("aria-invalid", "true");

    update(storeFlow("here", { storeName: "Dar Jasmin" }));
    expect(hint()).toHaveTextContent(/Bon nom pour l'instant./);
    expect(hint()).toHaveAttribute("data-tone", "ok");
    expect(nameInput()).not.toHaveAttribute("aria-invalid");
  });

  it("changes the e-mail hint: it is the store's verification", () => {
    show(storeFlow("here"));
    expect(screen.getByLabelText("E-mail")).toHaveAccessibleDescription(
      "Obligatoire pour une boutique qui commence ici : confirmer cet e-mail, c'est sa vérification.",
    );
  });

  it("cannot be created without a valid e-mail, nor without a name of three letters", () => {
    const complete = { ...FILLED, storeName: "Dar Jasmin" };
    const nicknameFree: Partial<SignupState> = {
      nicknameCheck: { status: "available", reason: null, suggestion: null },
    };
    const ok = storeFlow("here", complete, nicknameFree);
    const { update, flow } = show(ok);
    const submit = () => screen.getByRole("button", { name: /Créer mon compte/ });
    expect(flow.derived.missing).toEqual([]);
    expect(submit()).toHaveAttribute("data-valid", "true");

    const noEmail = storeFlow("here", { ...complete, email: "" }, nicknameFree);
    update(noEmail);
    expect(noEmail.derived.missing).toEqual(["email"]);
    expect(submit()).toHaveAttribute("data-valid", "false");
    expect(submit()).toHaveAttribute("aria-disabled", "true");
    // The first field that is missing takes the focus.
    fireEvent.click(submit());
    expect(document.activeElement).toBe(screen.getByLabelText("E-mail"));
    expect(noEmail.actions.submit).not.toHaveBeenCalled();

    const shortName = storeFlow("here", { ...complete, storeName: "Da" }, nicknameFree);
    update(shortName);
    expect(shortName.derived.missing).toEqual(["storeName"]);
    fireEvent.click(submit());
    expect(document.activeElement).toBe(nameInput());

    // A store born here never needs the link of a page.
    const noLink = storeFlow("here", { ...complete, storeUrl: "" }, nicknameFree);
    expect(noLink.derived.missing).not.toContain("storeUrl");
    // ... and a store with a page never needs the name.
    const pageStore = storeFlow("page", { ...complete, storeName: "" }, nicknameFree);
    expect(pageStore.derived.missing).toEqual(["storeUrl"]);
  });
});

describe("the server's word about the name", () => {
  const refused = (code: string, name = "Chic Store") =>
    storeFlow("here", { storeName: name }, { fieldErrors: { storeName: code } });

  it("says a name that looks like a verified store with the drawing's sentence", () => {
    show(refused("store_name_taken"));
    expect(hint()).toHaveTextContent(
      "Ce nom ressemble à une boutique déjà vérifiée : choisissez-en un autre.",
    );
    expect(hint()).toHaveAttribute("data-tone", "warn");
    expect(nameInput()).toHaveAttribute("aria-invalid", "true");
    // The live "free" hint never overrides the server.
    expect(screen.queryByText(/Bon nom pour l'instant/)).toBeNull();
  });

  it.each([
    ["store_name_required", "Donnez un nom à votre boutique."],
    ["phone_number_not_allowed", "Pas de numéro de téléphone dans le nom d'une boutique."],
    [
      "accusation_not_allowed",
      "Ce nom contient un mot qui juge une personne : choisissez-en un autre.",
    ],
  ])("says %s", (code, text) => {
    show(refused(code));
    expect(hint()).toHaveTextContent(text);
  });

  it("speaks Arabic and English too", () => {
    const { unmount } = show(refused("store_name_taken"), "ar");
    expect(hint()).toHaveTextContent("هذا الاسم يشبه اسم متجر موثَّق بالفعل: اختر اسمًا آخر.");
    unmount();
    show(refused("store_name_taken"), "en");
    expect(hint()).toHaveTextContent(
      "This name looks like a store that is already verified: pick another one.",
    );
  });

  it("gives the focus to the name after a refused submit", () => {
    const submitting = storeFlow(
      "here",
      { ...FILLED, storeName: "Chic Store" },
      {
        submitting: true,
      },
    );
    const { update } = show(submitting);
    update(
      storeFlow(
        "here",
        { ...FILLED, storeName: "Chic Store" },
        { submitting: false, fieldErrors: { storeName: "store_name_taken" } },
      ),
    );
    expect(document.activeElement).toBe(nameInput());
  });
});

describe("the whole store part in Arabic", () => {
  it("draws the tiles and the name field with the Arabic words", () => {
    show(storeFlow("here"), "ar");
    expect(screen.getByRole("radiogroup", { name: "هل لمتجرك صفحة في مكان آخر؟" })).toBeVisible();
    expect(screen.getByLabelText("اسم متجرك")).toHaveAttribute("dir", "auto");
    expect(screen.getByLabelText("البريد الإلكتروني")).toHaveAccessibleDescription(
      "إلزامي لمتجر يبدأ من هنا: تأكيد هذا البريد هو توثيقه.",
    );
  });
});
