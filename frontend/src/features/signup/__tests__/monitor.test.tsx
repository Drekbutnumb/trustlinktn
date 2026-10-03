// @vitest-environment jsdom
/**
 * The sign-up monitor (docs/design/signup-desktop.dc.html, right column) renders the one flow
 * state: a scene per step, the system log for 1.5 s after a step change, the wrong-code flash,
 * the tilt. It never shows the number in clear, a code the user did not type, or a label.
 */
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { stubReducedMotion } from "@/components/motion/__tests__/helpers";

import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import { Monitor } from "../components/monitor/Monitor";
import { scramble } from "../components/monitor/scramble";
import { initialSignupState, type SignupActions, type SignupFlow } from "../hooks/useSignupFlow";
import { checkPassword, detectStoreLink, isValidPhone } from "../rules";
import type { SignupState } from "../types";

const flow = vi.hoisted(() => ({ current: null as unknown as SignupFlow }));
vi.mock("../hooks/useSignupFlow", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../hooks/useSignupFlow")>();
  return { ...actual, useSignupFlow: () => flow.current };
});

const PHONE = "22123456";
const FIELDS = {
  fullName: "Amira Ben Salah",
  nickname: "amira.tn",
  email: "amira@exemple.tn",
  password: "Jasmin-mer-47",
  passwordConfirm: "Jasmin-mer-47",
  storeUrl: "",
  storeName: "",
};
const CHALLENGE = {
  challenge_id: "7c1e0000-0000-4000-8000-000000000001",
  code: "TL-7F3K9M",
  expires_at: "2026-10-02T10:00:00Z",
  platform: "instagram",
  handle: "chic.store.demo",
};

/** The flow as the hook would give it: real derived values from the same rules. */
function setFlow(patch: Partial<SignupState> = {}): SignupFlow {
  const state: SignupState = { ...initialSignupState(), ...patch };
  const f = state.fields;
  flow.current = {
    state,
    derived: {
      phoneValid: isValidPhone(state.phone),
      password: checkPassword(f.password, { nickname: f.nickname, phone: state.phone }),
      passwordsMatch: f.passwordConfirm.length > 0 && f.passwordConfirm === f.password,
      emailValid: true,
      store: detectStoreLink(f.storeUrl),
      native: false,
      storeName: "empty",
      missing: [],
      formValid: false,
    },
    actions: {} as SignupActions,
  };
  return flow.current;
}

const CATALOGS = { fr, ar, en } as const;

function ui(locale: keyof typeof CATALOGS = "fr") {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={CATALOGS[locale]}
      timeZone="Africa/Tunis"
      onError={() => {}}
    >
      <Monitor />
    </NextIntlClientProvider>
  );
}

function renderMonitor(patch: Partial<SignupState> = {}, locale: keyof typeof CATALOGS = "fr") {
  setFlow(patch);
  const utils = render(ui(locale));
  return {
    ...utils,
    update: (next: Partial<SignupState>) => (setFlow(next), utils.rerender(ui(locale))),
  };
}

const monitor = () => document.querySelector<HTMLElement>('[data-slot="monitor"]')!;
const slot = (name: string) => document.querySelector<HTMLElement>(`[data-slot="${name}"]`);
const progress = () =>
  Array.from(slot("progress")!.children).map((bar) => bar.getAttribute("data-state"));

/** The label words the product never prints (docs/frontend-architecture.md section 11). */
const LABEL_WORDS = [
  /\barnaqu(e|eur|euse)s?\b/i,
  /\bescroc/i,
  /\bfraud/i,
  /\bscam/i,
  /\bcoupable\b/i,
  /\bde confiance\b/i,
  /\b(sûre?|fiable|clean|trusted|safe)\b/i,
];

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("frame", () => {
  it("is a labelled region with the live header, the footer line and three bars", () => {
    renderMonitor({ phone: "" });
    expect(screen.getByRole("region", { name: "Aperçu en direct" })).toBe(monitor());
    expect(screen.getByText("EN DIRECT")).toBeInTheDocument();
    expect(slot("screen-label")).toHaveTextContent("ÉTAPE 1/3");
    expect(
      screen.getByText("Scanner une boutique reste gratuit, sans compte."),
    ).toBeInTheDocument();
    expect(progress()).toEqual(["current", "todo", "todo"]);
  });
});

describe("phone scene", () => {
  it("shows the blank number and the dotted placeholder before typing", () => {
    renderMonitor({ phone: "" });
    expect(screen.getByText("+216 __ ___ ___")).toBeInTheDocument();
    expect(slot("scramble")).toHaveTextContent("···· ···· ···· ···· ···· ····");
  });

  it("follows the typed number and scrambles it, lighting up with the focus", () => {
    const { update } = renderMonitor({ phone: "2212" });
    expect(screen.getByText("+216 22 12")).toBeInTheDocument();
    expect(slot("phone-live")).not.toHaveAttribute("data-focus");

    update({ phone: PHONE, focus: "phone" });
    expect(screen.getByText("+216 22 123 456")).toBeInTheDocument();
    expect(slot("scramble")).toHaveTextContent(scramble(PHONE));
    expect(slot("phone-live")).toHaveAttribute("data-focus", "true");
    expect(screen.getByText("Sur votre profil")).toBeInTheDocument();
    expect(screen.getAllByText("jamais")).toHaveLength(2);
    expect(
      screen.getByText(
        "Illustration : le vrai chiffrement se fait sur nos serveurs (AES-256 + HMAC).",
      ),
    ).toBeInTheDocument();
  });
});

describe("code scene", () => {
  it("shows only the typed digits in the SMS and the boxes", () => {
    const { update } = renderMonitor({ step: "code", phone: PHONE, code: "" });
    expect(slot("screen-label")).toHaveTextContent("ÉTAPE 2/3");
    expect(slot("sms")).toHaveTextContent("TrustLinkTN: ••••••");
    expect(slot("sms")!.textContent!.replace("TrustLinkTN", "")).not.toMatch(/\d/);

    update({ step: "code", phone: PHONE, code: "48" });
    expect(slot("sms")).toHaveTextContent("TrustLinkTN: 48••••");
    const boxes = Array.from(slot("mini-boxes")!.children);
    expect(boxes.map((box) => box.textContent)).toEqual(["4", "8", "", "", "", ""]);
    expect(slot("code-status")).toHaveTextContent("En attente du code");
    expect(slot("attempts")!.querySelectorAll("[data-left]")).toHaveLength(5);
    expect(slot("wrong-flash")).toBeNull();
    expect(progress()).toEqual(["done", "current", "todo"]);
  });

  it("flashes the attempts left and shakes the screen on a wrong code", () => {
    const { update } = renderMonitor({
      step: "code",
      phone: PHONE,
      code: "111111",
      codeState: "wrong",
      attemptsLeft: 3,
    });
    expect(slot("wrong-flash")).toHaveTextContent("CODE INCORRECT · 3 ESSAIS RESTANTS");
    expect(slot("wrong-flash")).toHaveAttribute("aria-hidden", "true");
    expect(slot("screen")).toHaveAttribute("data-shake", "true");
    expect(slot("code-status")).toHaveTextContent("Code incorrect");
    expect(slot("attempts")!.querySelectorAll("[data-left]")).toHaveLength(3);

    update({ step: "code", phone: PHONE, code: "222222", codeState: "wrong", attemptsLeft: 1 });
    expect(slot("wrong-flash")).toHaveTextContent("CODE INCORRECT · 1 ESSAI RESTANT");

    update({ step: "code", phone: PHONE, code: "", codeState: "idle", attemptsLeft: 1 });
    expect(slot("wrong-flash")).toBeNull();
    expect(slot("screen")).not.toHaveAttribute("data-shake");
  });

  it("says when checking, confirmed or locked", () => {
    const { update } = renderMonitor({ step: "code", phone: PHONE, codeState: "checking" });
    expect(slot("code-status")).toHaveTextContent("Vérification…");
    update({ step: "code", phone: PHONE, codeState: "ok" });
    expect(slot("code-status")).toHaveTextContent("Code confirmé");
    update({ step: "code", phone: PHONE, codeState: "locked", attemptsLeft: 0 });
    expect(slot("code-status")).toHaveTextContent("Bloqué : nouveau code nécessaire");
    expect(slot("attempts")!.querySelectorAll("[data-left]")).toHaveLength(0);
  });
});

describe("profile scene", () => {
  it("shows the placeholder card before a nickname", () => {
    renderMonitor({ step: "profile", phone: PHONE });
    expect(slot("screen-label")).toHaveTextContent("ÉTAPE 3/3");
    expect(slot("nickname")).toHaveTextContent("@votre.pseudo");
    expect(slot("public-card")).toHaveTextContent("?");
    expect(slot("public-card")).toHaveTextContent("Acheteur");
    expect(screen.getByText("membre depuis aujourd'hui")).toBeInTheDocument();
  });

  it("fills the card and the private rows, the number masked", () => {
    renderMonitor({ step: "profile", phone: PHONE, fields: FIELDS });
    expect(slot("nickname")).toHaveTextContent("@amira.tn");
    expect(slot("public-card")).toHaveTextContent("A");
    const row = (id: string) => document.querySelector<HTMLElement>(`[data-row="${id}"]`)!;
    expect(row("name")).toHaveTextContent("Amira Ben Salah");
    expect(row("name")).toHaveTextContent("privé");
    expect(row("email")).toHaveTextContent("amira@exemple.tn");
    expect(row("phone")).toHaveTextContent("+216 •• ••• 456");
    expect(row("phone")).toHaveTextContent("jamais affiché");
    expect(row("password")).toHaveTextContent("••••••••");
    expect(row("password")).toHaveTextContent("très solide");
    expect(row("password")).toHaveTextContent("personne");
    expect(row("password")).not.toHaveTextContent(FIELDS.password);
    expect(monitor().textContent).not.toContain("22 123 456");
    expect(monitor().textContent).not.toContain(PHONE);
  });

  it("lights up the row of the focused field, the card for the nickname", () => {
    const { update } = renderMonitor({ step: "profile", phone: PHONE, focus: "email" });
    const active = () =>
      Array.from(document.querySelectorAll("[data-row][data-active]")).map((el) =>
        el.getAttribute("data-row"),
      );
    expect(active()).toEqual(["email"]);
    expect(slot("public-card")).not.toHaveAttribute("data-focus");

    update({ step: "profile", phone: PHONE, focus: "passwordConfirm" });
    expect(active()).toEqual(["password"]);

    update({ step: "profile", phone: PHONE, focus: "nickname" });
    expect(active()).toEqual([]);
    expect(slot("public-card")).toHaveAttribute("data-focus", "true");
  });

  it("badges and shakes a taken nickname", () => {
    renderMonitor({
      step: "profile",
      phone: PHONE,
      fields: { ...FIELDS, nickname: "amira" },
      nicknameCheck: { status: "unavailable", reason: "nickname_taken", suggestion: "amira.tn" },
    });
    expect(slot("taken")).toHaveTextContent("déjà pris");
    expect(slot("public-card")).toHaveAttribute("data-taken", "true");
  });

  it("does not call a reserved nickname taken", () => {
    renderMonitor({
      step: "profile",
      phone: PHONE,
      fields: { ...FIELDS, nickname: "admin" },
      nicknameCheck: { status: "invalid", reason: "nickname_reserved", suggestion: null },
    });
    expect(slot("taken")).toBeNull();
  });

  it("names a store account with the verification still to do", () => {
    renderMonitor({ step: "profile", phone: PHONE, accountType: "store" });
    expect(slot("public-card")).toHaveTextContent("Boutique · vérification à faire");
  });
});

describe("done scenes", () => {
  it("prints the buyer's member ticket", () => {
    const { update } = renderMonitor({
      step: "done",
      phone: PHONE,
      fields: FIELDS,
      result: {
        nickname: "amira.tn",
        accountType: "buyer",
        emailSent: true,
        storeChallenge: null,
        storeKind: null,
        nativeStore: null,
      },
    });
    expect(slot("screen-label")).toHaveTextContent("TERMINÉ");
    expect(progress()).toEqual(["done", "done", "done"]);
    expect(slot("ticket")).toHaveTextContent("@amira.tn");
    expect(slot("ticket")).toHaveTextContent("téléphone confirmé");
    expect(slot("email-state")).toHaveTextContent("e-mail à confirmer");

    update({
      step: "done",
      phone: PHONE,
      fields: FIELDS,
      result: {
        nickname: "amira.tn",
        accountType: "buyer",
        emailSent: false,
        storeChallenge: null,
        storeKind: null,
        nativeStore: null,
      },
    });
    expect(slot("email-state")).toHaveTextContent("e-mail : lien non envoyé");
  });

  it("shows the store page as the robot reads it: waiting, checking, verified", () => {
    const store = {
      step: "done" as const,
      phone: PHONE,
      accountType: "store" as const,
      fields: { ...FIELDS, storeUrl: "instagram.com/chic.store.demo" },
      result: {
        nickname: "chic.store",
        accountType: "store" as const,
        emailSent: true,
        storeChallenge: CHALLENGE,
        storeKind: "page" as const,
        nativeStore: null,
      },
    };
    const { update } = renderMonitor({
      ...store,
      storeVerification: { status: "idle", message: null },
    });
    expect(slot("handle")).toHaveTextContent("@chic.store.demo");
    expect(slot("store-mock")).toHaveTextContent("Instagram · page publique");
    expect(slot("bio-code")).toHaveTextContent("en attente du code");
    expect(slot("store-status")).toHaveTextContent("En attente : collez le code dans la bio");
    expect(slot("verified")).toBeNull();
    expect(slot("beam")).toBeNull();

    update({ ...store, storeVerification: { status: "checking", message: null } });
    expect(slot("bio-code")).toHaveTextContent("TL-7F3K9M");
    expect(slot("beam")).not.toBeNull();
    expect(slot("store-status")).toHaveTextContent("Lecture de votre page publique…");

    update({ ...store, storeVerification: { status: "verified", message: null } });
    expect(slot("verified")).toHaveTextContent("Propriétaire vérifié");
    expect(slot("bio-code")).toHaveTextContent("TL-7F3K9M");
    expect(slot("store-status")).toHaveTextContent("Code trouvé : boutique vérifiée");
    expect(slot("beam")).toBeNull();

    update({ ...store, storeVerification: { status: "failed", message: "code_not_found" } });
    expect(slot("verified")).toBeNull();
    expect(slot("bio-code")).toHaveTextContent("en attente du code");
    expect(slot("store-status")).toHaveTextContent(
      "Code pas encore trouvé : vérifiez la bio, puis relancez.",
    );

    update({ ...store, storeVerification: { status: "pending_review", message: null } });
    expect(slot("store-status")).toHaveTextContent("Capture reçue : un modérateur vérifie.");
  });

  it("shows the page of a store born here: its name, no bio, the e-mail check as the status", () => {
    const native = {
      step: "done" as const,
      phone: PHONE,
      accountType: "store" as const,
      fields: { ...FIELDS, storeName: "Dar Jasmin" },
      result: {
        nickname: "dar.jasmin",
        accountType: "store" as const,
        emailSent: true,
        storeKind: "here" as const,
        storeChallenge: null,
        nativeStore: {
          profileId: "p1",
          slug: "dar-jasmin",
          url: "https://trustlink.tn/stores/dar-jasmin",
          name: "Dar Jasmin",
        },
      },
    };
    const { update } = renderMonitor({ ...native, emailCheck: { status: "idle", error: null } });
    expect(document.querySelector('[data-scene="done-store"]')).toHaveTextContent(
      "Votre page,sur TrustLinkTN.",
    );
    // The name as given, not an @handle; the page is on TrustLinkTN, not on another platform.
    expect(slot("handle")).toHaveTextContent(/^Dar Jasmin$/);
    expect(slot("store-mock")).toHaveTextContent("TrustLinkTN · page publique");
    expect(slot("store-mock")).not.toHaveTextContent("Instagram");
    // No bio, no code: nothing is read on another page.
    expect(slot("bio-code")).toBeNull();
    expect(slot("store-status")).toHaveTextContent("En attente : confirmez votre e-mail");
    expect(slot("verified")).toBeNull();
    expect(monitor()).toHaveTextContent(
      "Votre badge dira « Vérifiée sur TrustLinkTN », pour cette plateforme seulement.",
    );

    update({ ...native, emailCheck: { status: "checking", error: null } });
    expect(slot("store-status")).toHaveTextContent("Vérification de votre e-mail…");

    update({ ...native, emailCheck: { status: "verified", error: null } });
    expect(slot("verified")).toHaveTextContent("Vérifiée sur TrustLinkTN");
    expect(slot("store-status")).toHaveTextContent("E-mail confirmé : boutique vérifiée");

    // Not confirmed yet, or /me could not be read: the same line, nothing verified.
    for (const emailCheck of [
      { status: "not_yet" as const, error: null },
      { status: "failed" as const, error: "network_error" },
    ]) {
      update({ ...native, emailCheck });
      expect(slot("verified")).toBeNull();
      expect(slot("store-status")).toHaveTextContent(
        "E-mail pas encore confirmé : ouvrez le lien, puis relancez.",
      );
    }
  });

  it("says the same in Arabic and English", () => {
    const native = {
      step: "done" as const,
      phone: PHONE,
      accountType: "store" as const,
      result: {
        nickname: "dar.jasmin",
        accountType: "store" as const,
        emailSent: true,
        storeKind: "here" as const,
        storeChallenge: null,
        nativeStore: {
          profileId: "p1",
          slug: "dar-jasmin",
          url: "https://trustlink.tn/stores/dar-jasmin",
          name: "Dar Jasmin",
        },
      },
    };
    const en = renderMonitor(native, "en");
    expect(slot("store-mock")).toHaveTextContent("TrustLinkTN · public page");
    expect(slot("store-status")).toHaveTextContent("Waiting: confirm your email");
    en.unmount();
    renderMonitor(native, "ar");
    expect(slot("store-mock")).toHaveTextContent("TrustLinkTN · صفحة عامة");
    expect(slot("store-status")).toHaveTextContent("في الانتظار: أكِّد بريدك الإلكتروني");
  });
});

describe("system log", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("covers the screen for 1.5 s after a step change, then shows the scene", () => {
    renderMonitor({ step: "code", phone: PHONE, transition: { key: "code", at: Date.now() } });
    const log = slot("system-log")!;
    expect(log).toHaveAttribute("data-log", "code");
    expect(log).toHaveTextContent("numéro reçu : +216 •• ••• 456");
    expect(log).toHaveTextContent("code envoyé par SMS");
    expect(log).toHaveTextContent("en attente du code");
    expect(document.querySelector("[data-scene]")).toBeNull();

    act(() => vi.advanceTimersByTime(1499));
    expect(slot("system-log")).not.toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(slot("system-log")).toBeNull();
    expect(document.querySelector('[data-scene="code"]')).not.toBeNull();
  });

  it("types the lines of each transition", () => {
    const { update } = renderMonitor({
      step: "profile",
      phone: PHONE,
      transition: { key: "profile", at: Date.now() },
    });
    expect(slot("system-log")).toHaveTextContent("code vérifié");
    expect(slot("system-log")).toHaveTextContent("numéro confirmé et chiffré");
    expect(slot("system-log")).toHaveTextContent("profil à remplir");

    update({
      step: "done",
      phone: PHONE,
      result: {
        nickname: "amira.tn",
        accountType: "buyer",
        emailSent: false,
        storeChallenge: null,
        storeKind: null,
        nativeStore: null,
      },
      transition: { key: "done", at: Date.now() },
    });
    expect(slot("system-log")).toHaveTextContent("profil enregistré");
    expect(slot("system-log")).toHaveTextContent("e-mail : lien non envoyé");
    expect(slot("system-log")).toHaveTextContent("accès prêt");

    update({
      step: "done",
      phone: PHONE,
      accountType: "store",
      result: {
        nickname: "chic",
        accountType: "store",
        emailSent: true,
        storeChallenge: CHALLENGE,
        storeKind: "page" as const,
        nativeStore: null,
      },
      transition: { key: "done", at: Date.now() + 1 },
    });
    expect(slot("system-log")).toHaveTextContent("e-mail : lien de confirmation envoyé");
    expect(slot("system-log")).toHaveTextContent("code de boutique créé");

    update({
      step: "done",
      phone: PHONE,
      accountType: "store",
      result: {
        nickname: "dar.jasmin",
        accountType: "store",
        emailSent: true,
        storeChallenge: null,
        storeKind: "here" as const,
        nativeStore: null,
      },
      transition: { key: "done", at: Date.now() + 2 },
    });
    // A store born here has no code to paste: its e-mail is still to confirm.
    expect(slot("system-log")).toHaveTextContent("e-mail : lien de confirmation envoyé");
    expect(slot("system-log")).toHaveTextContent("boutique créée : e-mail à confirmer");
    expect(slot("system-log")).not.toHaveTextContent("code de boutique créé");
  });

  it("stays off when the announced step is no longer the current one", () => {
    renderMonitor({ step: "phone", phone: PHONE, transition: { key: "code", at: Date.now() } });
    expect(slot("system-log")).toBeNull();
    expect(document.querySelector('[data-scene="phone"]')).not.toBeNull();
  });
});

describe("tilt", () => {
  function box(el: HTMLElement) {
    vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 520,
      height: 660,
      right: 520,
      bottom: 660,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
  }

  it("tilts the frame and moves the glare under the mouse, back to flat on leave", () => {
    renderMonitor({ phone: "" });
    const frame = monitor();
    box(frame);
    fireEvent.mouseMove(frame, { clientX: 520, clientY: 0 });
    expect(frame.style.getPropertyValue("--tilt-y")).toBe("2.50deg");
    expect(frame.style.getPropertyValue("--tilt-x")).toBe("2.00deg");
    expect(frame.style.getPropertyValue("--glare-x")).toBe("65.0px");

    fireEvent.mouseLeave(frame);
    expect(frame.style.getPropertyValue("--tilt-x")).toBe("");
    expect(frame.style.getPropertyValue("--tilt-y")).toBe("");
    expect(frame.style.getPropertyValue("--glare-x")).toBe("");
  });

  it("stays flat under reduced motion", () => {
    stubReducedMotion(true);
    renderMonitor({ phone: "" });
    const frame = monitor();
    box(frame);
    fireEvent.mouseMove(frame, { clientX: 520, clientY: 0 });
    expect(frame.style.getPropertyValue("--tilt-y")).toBe("");
  });
});

describe("languages and wording", () => {
  it("renders in Arabic and English with the right plurals", () => {
    const wrong = {
      step: "code" as const,
      phone: PHONE,
      code: "111111",
      codeState: "wrong" as const,
      attemptsLeft: 3,
    };
    const { unmount } = renderMonitor(wrong, "ar");
    expect(screen.getByText("مباشر")).toBeInTheDocument();
    expect(slot("wrong-flash")).toHaveTextContent("رمز خاطئ · بقيت 3 محاولات");
    unmount();

    renderMonitor(wrong, "en");
    expect(screen.getByText("LIVE")).toBeInTheDocument();
    expect(slot("screen-label")).toHaveTextContent("STEP 2/3");
    expect(slot("wrong-flash")).toHaveTextContent("WRONG CODE · 3 ATTEMPTS LEFT");
  });

  it("keeps the number and the code digits left to right in Arabic", () => {
    renderMonitor({ step: "code", phone: PHONE, code: "48" }, "ar");
    expect(slot("mini-boxes")).toHaveAttribute("dir", "ltr");
    expect(within(slot("sms")!).getByText("48••••")).toHaveAttribute("dir", "ltr");
  });

  it("never prints a label word, in any scene", () => {
    const scenes: Partial<SignupState>[] = [
      { phone: PHONE },
      { step: "code", phone: PHONE, codeState: "wrong", attemptsLeft: 2 },
      { step: "profile", phone: PHONE, fields: FIELDS, accountType: "store" },
      {
        step: "done",
        phone: PHONE,
        result: {
          nickname: "amira.tn",
          accountType: "buyer",
          emailSent: true,
          storeChallenge: null,
          storeKind: null,
          nativeStore: null,
        },
      },
      {
        step: "done",
        phone: PHONE,
        accountType: "store",
        result: {
          nickname: "chic",
          accountType: "store",
          emailSent: true,
          storeChallenge: CHALLENGE,
          storeKind: "page" as const,
          nativeStore: null,
        },
        storeVerification: { status: "verified", message: null },
      },
      {
        step: "done",
        phone: PHONE,
        accountType: "store",
        result: {
          nickname: "dar.jasmin",
          accountType: "store",
          emailSent: true,
          storeChallenge: null,
          storeKind: "here" as const,
          nativeStore: null,
        },
        emailCheck: { status: "verified", error: null },
      },
    ];
    for (const locale of ["fr", "en"] as const) {
      for (const scene of scenes) {
        const { unmount } = renderMonitor(scene, locale);
        const text = monitor().textContent ?? "";
        for (const word of LABEL_WORDS) expect(text).not.toMatch(word);
        unmount();
      }
    }
  });
});
