import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { vi, type Mock } from "vitest";

import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import {
  initialSignupState,
  type SignupActions,
  type SignupDerived,
  type SignupFlow,
} from "../hooks/useSignupFlow";
import {
  checkPassword,
  detectStoreLink,
  isValidPhone,
  looksLikeEmail,
  storeNameStatus,
} from "../rules";
import type { SignupField, SignupState } from "../types";

const CATALOGS = { fr, ar, en } as const;
export type TestLocale = keyof typeof CATALOGS;

function withIntl(ui: ReactElement, locale: TestLocale) {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={CATALOGS[locale] as typeof fr}
      timeZone="Africa/Tunis"
    >
      <div dir={locale === "ar" ? "rtl" : "ltr"}>{ui}</div>
    </NextIntlClientProvider>
  );
}

export function renderIntl(ui: ReactElement, locale: TestLocale = "fr") {
  const utils = render(withIntl(ui, locale));
  return { ...utils, rerender: (next: ReactElement) => utils.rerender(withIntl(next, locale)) };
}

export const FILLED: Record<SignupField, string> = {
  fullName: "Amira Ben Salah",
  nickname: "amira.tn",
  email: "amira@exemple.tn",
  password: "jasmin-mer-47",
  passwordConfirm: "jasmin-mer-47",
  storeUrl: "",
  storeName: "",
};

function deriveLike(state: SignupState): SignupDerived {
  const f = state.fields;
  const password = checkPassword(f.password, { nickname: f.nickname, phone: state.phone });
  const passwordsMatch = f.passwordConfirm.length > 0 && f.passwordConfirm === f.password;
  const emailValid = looksLikeEmail(f.email);
  const store = detectStoreLink(f.storeUrl);
  const native = state.accountType === "store" && state.storeKind === "here";
  const storeName = storeNameStatus(f.storeName);
  const missing: SignupField[] = [];
  if (f.fullName.trim().length < 2) missing.push("fullName");
  if (state.nicknameCheck.status !== "available") missing.push("nickname");
  if (!emailValid) missing.push("email");
  if (!password.allOk) missing.push("password");
  if (!passwordsMatch) missing.push("passwordConfirm");
  if (state.accountType === "store") {
    if (native) {
      if (storeName !== "ok") missing.push("storeName");
    } else if (!store) {
      missing.push("storeUrl");
    }
  }
  return {
    phoneValid: isValidPhone(state.phone),
    password,
    passwordsMatch,
    emailValid,
    store,
    native,
    storeName,
    missing,
    formValid: missing.length === 0,
  };
}

export type SpyActions = { [K in keyof SignupActions]: Mock<SignupActions[K]> };

export function spyActions(): SpyActions {
  return {
    setPhone: vi.fn<SignupActions["setPhone"]>(),
    sendCode: vi.fn<SignupActions["sendCode"]>(async () => {}),
    setCode: vi.fn<SignupActions["setCode"]>(),
    resendCode: vi.fn<SignupActions["resendCode"]>(async () => {}),
    changeNumber: vi.fn<SignupActions["changeNumber"]>(),
    setField: vi.fn<SignupActions["setField"]>(),
    useNicknameSuggestion: vi.fn<SignupActions["useNicknameSuggestion"]>(),
    setAccountType: vi.fn<SignupActions["setAccountType"]>(),
    setStoreKind: vi.fn<SignupActions["setStoreKind"]>(),
    setFocus: vi.fn<SignupActions["setFocus"]>(),
    submit: vi.fn<SignupActions["submit"]>(async () => {}),
    verifyStore: vi.fn<SignupActions["verifyStore"]>(async () => {}),
    withdrawStore: vi.fn<SignupActions["withdrawStore"]>(async () => {}),
    checkEmail: vi.fn<SignupActions["checkEmail"]>(async () => {}),
    chooseShot: vi.fn<SignupActions["chooseShot"]>(),
    removeShot: vi.fn<SignupActions["removeShot"]>(),
    submitShot: vi.fn<SignupActions["submitShot"]>(async () => true),
    reset: vi.fn<SignupActions["reset"]>(),
  };
}

export type SpyFlow = SignupFlow & { actions: SpyActions };

export function makeFlow(
  patch: Partial<SignupState> = {},
  fields: Partial<Record<SignupField, string>> = {},
): SpyFlow {
  const base = initialSignupState();
  const state: SignupState = {
    ...base,
    step: "profile",
    phone: "22123456",
    signupToken: "token",
    ...patch,
    fields: { ...base.fields, ...patch.fields, ...fields },
  };
  return { state, derived: deriveLike(state), actions: spyActions() };
}
