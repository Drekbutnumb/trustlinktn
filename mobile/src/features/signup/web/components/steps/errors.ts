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
