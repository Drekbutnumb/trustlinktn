import {
  DISPLAY_NAME_MAX,
  DISPLAY_NAME_MIN,
  NICKNAME_MAX,
  NICKNAME_MIN,
  PASSWORD_LENGTH,
  type RoleFilter,
  type StaffAccount,
  type StaffCreateForm,
  type StatusFilter,
} from "./data";

export const NICKNAME = /^[a-z0-9._]{3,20}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

export function nicknameValid(value: string): boolean {
  return NICKNAME.test(value);
}

export function emailValid(value: string): boolean {
  return EMAIL.test(value.trim());
}

export function nicknameFrom(email: string): string {
  const local = email.trim().toLowerCase().split("@")[0] ?? "";
  const cleaned = local
    .replace(/[^a-z0-9._]+/g, ".")
    .replace(/\.{2,}/g, ".")
    .replace(/^[._]+|[._]+$/g, "");
  return cleaned.slice(0, NICKNAME_MAX);
}

export type CreateField = keyof StaffCreateForm;

export function createFieldErrors(form: StaffCreateForm): Partial<Record<CreateField, boolean>> {
  const errors: Partial<Record<CreateField, boolean>> = {};
  if (!emailValid(form.email)) errors.email = true;
  if (!nicknameValid(form.nickname)) errors.nickname = true;
  const name = form.display_name.trim();
  if (name.length < DISPLAY_NAME_MIN || name.length > DISPLAY_NAME_MAX) errors.display_name = true;
  if (form.password.length < 8) errors.password = true;
  return errors;
}

export function canCreate(form: StaffCreateForm): boolean {
  return Object.keys(createFieldErrors(form)).length === 0;
}

const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const SYMBOLS = "#@!?%&*+-=";
const ALL = UPPER + LOWER + DIGITS + SYMBOLS;

export type RandomSource = (count: number) => Uint32Array;

function defaultRandom(count: number): Uint32Array {
  const out = new Uint32Array(count);
  globalThis.crypto.getRandomValues(out);
  return out;
}

function pick(alphabet: string, r: number): string {
  return alphabet[r % alphabet.length]!;
}

export function generatePassword(
  length: number = PASSWORD_LENGTH,
  random: RandomSource = defaultRandom,
): string {
  const size = Math.max(length, 8);
  const r = random(size * 2);
  const chars = [
    pick(UPPER, r[0]!),
    pick(LOWER, r[1]!),
    pick(DIGITS, r[2]!),
    pick(SYMBOLS, r[3]!),
  ];
  for (let i = 4; i < size; i++) chars.push(pick(ALL, r[i]!));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = r[size + i]! % (i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.join("");
}

export type Strength = "weak" | "ok" | "strong";

export function passwordStrength(password: string): Strength {
  const classes = [/[A-Z]/, /[a-z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(password)).length;
  if (password.length < 8 || classes < 2) return "weak";
  if (password.length >= 12 && classes >= 3) return "strong";
  return "ok";
}

export function activeAdmins(accounts: readonly StaffAccount[]): number {
  return accounts.filter((a) => a.role === "admin" && a.status === "active").length;
}

export type GuardReason = "notYourself" | "lastAdmin" | "codeAlreadyOff";
export type Guard = { ok: true } | { ok: false; reason: GuardReason };

export interface RowGuards {
  changeRole: Guard;
  suspend: Guard;
  codeOff: Guard;
}

const OK: Guard = { ok: true };

export function rowGuards(
  account: StaffAccount,
  meId: string | null,
  accounts: readonly StaffAccount[],
): RowGuards {
  const self = meId !== null && account.id === meId;
  const lastAdmin =
    account.role === "admin" && account.status === "active" && activeAdmins(accounts) <= 1;
  const protectedRow: Guard | null = self
    ? { ok: false, reason: "notYourself" }
    : lastAdmin
      ? { ok: false, reason: "lastAdmin" }
      : null;
  return {
    changeRole: protectedRow ?? OK,
    suspend: account.status === "suspended" ? OK : (protectedRow ?? OK),
    codeOff: account.email_code_on ? OK : { ok: false, reason: "codeAlreadyOff" },
  };
}

export const CREATE_ERROR_KEYS = [
  "email_taken",
  "nickname_taken",
  "weak_password",
  "invalid_input",
  "rate_limited",
  "internal_error",
  "network_error",
  "service_unavailable",
] as const;
export type CreateErrorKey = (typeof CREATE_ERROR_KEYS)[number] | "unknown";

export function createErrorKey(code: string): CreateErrorKey {
  return (CREATE_ERROR_KEYS as readonly string[]).includes(code)
    ? (code as CreateErrorKey)
    : "unknown";
}

export const ROW_ERROR_KEYS = [
  "last_admin",
  "not_yourself",
  "not_found",
  "conflict",
  "weak_password",
  "invalid_input",
  "rate_limited",
  "internal_error",
  "network_error",
  "service_unavailable",
] as const;
export type RowErrorKey = (typeof ROW_ERROR_KEYS)[number] | "unknown";

export function rowErrorKey(code: string): RowErrorKey {
  return (ROW_ERROR_KEYS as readonly string[]).includes(code) ? (code as RowErrorKey) : "unknown";
}

export interface AccountFilters {
  role: RoleFilter;
  status: StatusFilter;
  q: string;
}

export function filterAccounts(
  accounts: readonly StaffAccount[],
  filters: AccountFilters,
): StaffAccount[] {
  const q = filters.q.trim().toLowerCase();
  return accounts.filter(
    (a) =>
      (filters.role === "all" || a.role === filters.role) &&
      (filters.status === "all" || a.status === filters.status) &&
      (q === "" ||
        a.email.toLowerCase().includes(q) ||
        a.nickname.toLowerCase().includes(q) ||
        a.display_name.toLowerCase().includes(q)),
  );
}

export function sortAccounts(accounts: readonly StaffAccount[]): StaffAccount[] {
  return [...accounts].sort((a, b) => {
    if (a.status !== b.status) return a.status === "active" ? -1 : 1;
    if (a.role !== b.role) return a.role === "admin" ? -1 : 1;
    return a.display_name.localeCompare(b.display_name, "fr");
  });
}
