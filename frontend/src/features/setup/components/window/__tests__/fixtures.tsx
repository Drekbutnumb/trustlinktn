/**
 * Fixtures of the verification window's tests: a store per state (the `GET /me/store` shapes of
 * the demo's fictional stores: Chic Store on Instagram, Dar Jasmin born here), its details, and
 * a render inside next-intl with the real catalogs.
 */
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";

import ar from "../../../../../../messages/ar.json";
import en from "../../../../../../messages/en.json";
import fr from "../../../../../../messages/fr.json";
import type { StoreSetup, StoreVerification } from "../../../api";
import type { DetailsDraft } from "../../../types";

const CATALOGS = { fr, ar, en } as const;
export type TestLocale = keyof typeof CATALOGS;
export { fr };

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

export const CHALLENGE_ID = "6f1c2b7e-1d1a-4c55-9a0e-3c1f7c2d9e01";
export const CODE = "TL-7F3K9M";
export const PAGE_URL = "https://www.instagram.com/chic.store.demo";

/** 47 h 58 from now (the drawing's ticket). */
export function expiresIn(minutes = 47 * 60 + 58): string {
  return new Date(Date.now() + minutes * 60_000 + 30_000).toISOString();
}

const PENDING: StoreVerification = {
  state: "pending",
  kind: "social",
  method: "bio_code",
  challenge_id: CHALLENGE_ID,
  code: CODE,
  expires_at: null,
  attempts: 0,
  last_check_result: null,
  email_hint: null,
  verified_at: null,
  valid_until: null,
  refused_reason: null,
};

/** A store with a page elsewhere (Instagram), in the given verification state. */
export function pageStore(verification: Partial<StoreVerification> = {}): StoreSetup {
  return {
    kind: "page",
    profile: {
      profile_id: "0b5e6f3a-9a47-4f0e-8a51-6a4c7e2f1d10",
      platform: "instagram",
      handle: "chic.store.demo",
      url: PAGE_URL,
      name: "Chic Store",
    },
    verification: { ...PENDING, expires_at: expiresIn(), ...verification },
    locked_actions: ["add_product", "receive_orders"],
    available_actions: ["browse", "buy", "read", "contact_moderator"],
    steps: [
      { key: "identity", done: false, skipped: false },
      { key: "delivery", done: false, skipped: false },
      { key: "returns", done: false, skipped: false },
      { key: "first_product", done: false, skipped: false },
    ],
    ready_to_open: false,
    status: "in_preparation",
    opened_at: null,
    page_url: null,
  };
}

/** A store born here (Dar Jasmin), waiting for its e-mail, or verified. */
export function hereStore(verification: Partial<StoreVerification> = {}): StoreSetup {
  return {
    ...pageStore(),
    kind: "here",
    profile: {
      profile_id: "4d2a9c1e-7b3f-4e8a-b6d5-2f9e1c0a7b33",
      platform: "trustlinktn",
      handle: "dar-jasmin",
      url: "https://trustlink.tn/stores/dar-jasmin",
      name: "Dar Jasmin",
    },
    verification: {
      ...PENDING,
      kind: "native",
      method: "email",
      code: null,
      expires_at: null,
      email_hint: "a••••@exemple.tn",
      ...verification,
    },
  };
}

export function draft(name: string, patch: Partial<DetailsDraft> = {}): DetailsDraft {
  return {
    name,
    tagline: "",
    description: "",
    store_type: null,
    categories: [],
    hashtags: [],
    has_shop: null,
    shop_address: "",
    shop_governorate: null,
    shop_hours: null,
    maps_url: "",
    logo: null,
    tint: "prune",
    return_policy: null,
    return_policy_text: "",
    ...patch,
  };
}
