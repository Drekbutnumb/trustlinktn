import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { vi } from "vitest";

import { ThemeProvider } from "@/components/theme";
import { communityReferenceResource, type CommunityReference } from "@/lib/api";
import { getCommunityReference } from "@/lib/api/reference";
import { AuthProvider, createAuthStore, type AuthStore, type AuthUser } from "@/lib/auth";

import fr from "../../../../messages/fr.json";

/**
 * `GET /community/reference` as the backend answers while the communities module is on. The
 * chrome only reads that an answer came; the lists matter to the communities screens.
 */
export const communityReference: CommunityReference = {
  post_kinds: [],
  reaction_kinds: [],
  report_reasons: [],
  limits: {
    max_depth: 4,
    title_max_chars: 200,
    body_max_chars: 5000,
    comment_max_chars: 2000,
    media_per_post: 10,
    media_per_comment: 4,
    files_per_comment: 1,
    file_mimes: ["application/pdf"],
    file_max_mb: 5,
    media_max_mb: 10,
    media_mimes: ["image/jpeg", "image/png"],
  },
};

/**
 * The feature detection of the communities module (api map intro), without network. The
 * test file must replace the call itself:
 *
 *   vi.mock("@/lib/api/reference", async (importOriginal) => ({
 *     ...(await importOriginal<typeof import("@/lib/api/reference")>()),
 *     getCommunityReference: vi.fn(),
 *   }));
 *
 * `communityProbe()` is that mock; the real once-per-session resource and hook run on top.
 */
export function communityProbe() {
  return vi.mocked(getCommunityReference);
}

/**
 * Starts a test with the probe already answered: `"on"` = the reference, `"off"` = the 404
 * (`null`). The links then render at once, as on every page after the first answer.
 */
export async function settleCommunities(answer: "on" | "off"): Promise<void> {
  communityProbe().mockResolvedValue(answer === "on" ? communityReference : null);
  communityReferenceResource.reset();
  await communityReferenceResource.ensure();
}

/** A signed-in demo account as `GET /me` returns it (phone already masked). */
export const demoUser: AuthUser = {
  id: "5d1c0c0e-0000-4000-8000-000000000001",
  phone: "+216 •• ••• 107",
  role: "user",
  status: "active",
  display_name: "Amira B.",
  nickname: null,
  full_name: null,
  email: null,
  email_verified: false,
  account_type: null,
  has_password: false,
  language: "fr",
  verified_store: false,
  represented_carriers: [],
  unread_notifications: 0,
  preferences: { personalization: true },
};

export interface RenderOptions {
  store?: AuthStore;
  locale?: "fr" | "ar" | "en";
}

/** Renders inside the providers the chrome needs (messages, theme, auth with a fresh store). */
export function renderChrome(ui: ReactNode, options: RenderOptions = {}) {
  const store = options.store ?? createAuthStore({ channel: false });
  const result = render(
    <NextIntlClientProvider locale={options.locale ?? "fr"} messages={fr} timeZone="Africa/Tunis">
      <ThemeProvider>
        <AuthProvider store={store} restore={false}>
          {ui}
        </AuthProvider>
      </ThemeProvider>
    </NextIntlClientProvider>,
  );
  return { store, ...result };
}

/** Puts a signed-in session in the store (no network). */
export function signIn(store: AuthStore, user: AuthUser = demoUser): void {
  store.setSession({ accessToken: "test-token", user });
}
