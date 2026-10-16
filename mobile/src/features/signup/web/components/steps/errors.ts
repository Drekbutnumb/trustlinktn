// SYNCED FROM frontend/src/features/signup/components/steps/errors.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Which `signup.errors.<code>` text a step error shows. The API answers with codes (api map 2.2);
 * the phone step (`phoneError`) and the current card (`formError`) can show these. Any other code
 * falls back to `unknown`, so a new backend code never prints a raw key.
 */
export const STEP_ERROR_CODES = [
  "phone_not_tunisian",
  "invalid_identifier",
  "rate_limited",
  "network_error",
  "service_unavailable",
  "internal_error",
  "invalid_input",
  "signup_token_invalid",
  "store_url_not_allowed",
] as const;

export type StepErrorKey = (typeof STEP_ERROR_CODES)[number] | "unknown";

export function stepErrorKey(code: string): StepErrorKey {
  return (STEP_ERROR_CODES as readonly string[]).includes(code)
    ? (code as StepErrorKey)
    : "unknown";
}
