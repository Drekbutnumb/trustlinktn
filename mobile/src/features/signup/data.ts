import type { IconName } from "@/components/ui";
import type { DevMessage } from "@/lib/api";

import type { AccountType, SignupField, SignupStep, StoreKind } from "./web/types";

export type ProfilePageId = "type" | "identity" | "email" | "password";

export interface ProfilePage {
  id: ProfilePageId;
  fields: readonly SignupField[];
}

export const PROFILE_PAGES: readonly ProfilePage[] = [
  { id: "type", fields: ["storeUrl", "storeName"] },
  { id: "identity", fields: ["fullName", "nickname"] },
  { id: "email", fields: ["email"] },
  { id: "password", fields: ["password", "passwordConfirm"] },
];

export const FIELD_ORDER: readonly SignupField[] = PROFILE_PAGES.flatMap((page) => page.fields);

export function pageOfField(field: SignupField): number {
  const index = PROFILE_PAGES.findIndex((page) => page.fields.includes(field));
  return index === -1 ? 0 : index;
}

export function firstFieldOn(page: number, fields: readonly SignupField[]): SignupField | null {
  return PROFILE_PAGES[page]?.fields.find((field) => fields.includes(field)) ?? null;
}

export function firstField(fields: readonly SignupField[]): SignupField | null {
  return FIELD_ORDER.find((field) => fields.includes(field)) ?? null;
}

export type ScreenId = "phone" | "code" | ProfilePageId | "done";

export const SCREENS: readonly ScreenId[] = [
  "phone",
  "code",
  ...PROFILE_PAGES.map((page) => page.id),
  "done",
];

export function screenOf(step: SignupStep, page: number): ScreenId {
  if (step === "profile")
    return PROFILE_PAGES[Math.min(Math.max(page, 0), PROFILE_PAGES.length - 1)].id;
  return step;
}

export function progressOf(screen: ScreenId): number {
  const index = SCREENS.indexOf(screen);
  return (index + 1) / SCREENS.length;
}

export function stepNumberOf(step: SignupStep): number | null {
  return step === "phone" ? 1 : step === "code" ? 2 : step === "profile" ? 3 : null;
}

export const ACCOUNT_TYPES: readonly { id: AccountType; icon: IconName }[] = [
  { id: "buyer", icon: "bag" },
  { id: "store", icon: "store" },
];

export const STORE_KINDS: readonly { id: StoreKind; icon: IconName }[] = [
  { id: "page", icon: "link" },
  { id: "here", icon: "storefront" },
];

export const COPIED_MS = 1600;
export const HOUR_MS = 3_600_000;

export function editedPhone(
  previous: string,
  raw: string,
  caret: number | null,
  clean: (raw: string) => string,
  format: (digits: string) => string,
): string {
  const digits = clean(raw);
  if (digits !== previous || raw.length >= format(previous).length) return digits;
  const before = raw.slice(0, caret ?? raw.length).replace(/\D/g, "").length;
  if (before === 0) return digits;
  return previous.slice(0, before - 1) + previous.slice(before);
}

export function maskEmail(email: string): string {
  const value = email.trim();
  const at = value.indexOf("@");
  return at > 1 ? `${value[0]}•••${value.slice(at)}` : value;
}

export function safeNextPath(value: string | null | undefined): string {
  if (!value) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  if (/[\u0000-\u001f]/.test(value)) return "/";
  return value;
}

export type ContinueKey = "home" | "checkNumber" | "next";

export function continueTarget(next: string | null | undefined): {
  href: string;
  key: ContinueKey;
} {
  const href = safeNextPath(next);
  if (href === "/") return { href: "/check", key: "home" };
  const path = href.split(/[?#]/)[0];
  return { href, key: path === "/check" ? "checkNumber" : "next" };
}

export function storePageUrl(link: string): string | null {
  const value = link.trim();
  if (!value) return null;
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
}

export interface LastSms {
  code: string;
  text: string;
  at: string;
}

export const INBOX_POLL_MS = 2000;
export const INBOX_LIMIT = 50;

const SIX_DIGITS = /(?<!\d)(\d{6})(?!\d)/;
const digitsOf = (value: string): string => value.replace(/\D/g, "");

export function latestSms(messages: readonly DevMessage[], phone: string): LastSms | null {
  const wanted = digitsOf(phone);
  if (wanted === "") return null;
  for (const message of messages) {
    if (message.channel !== "sms" || digitsOf(message.to) !== wanted) continue;
    const match = SIX_DIGITS.exec(message.text);
    if (match) return { code: match[1]!, text: message.text, at: message.at };
  }
  return null;
}

export function splitAtCode(sms: LastSms): [before: string, after: string] {
  const at = sms.text.indexOf(sms.code);
  if (at === -1) return [`${sms.text} `, ""];
  return [sms.text.slice(0, at), sms.text.slice(at + sms.code.length)];
}

export function personaName(label: string): string {
  const at = label.indexOf(" (");
  return (at > 0 ? label.slice(0, at) : label).trim() || label;
}

export function codeFromText(text: string, length: number): string | null {
  const exact = new RegExp(`(?<!\\d)(\\d{${length}})(?!\\d)`).exec(text);
  if (exact) return exact[1]!;
  const digits = digitsOf(text);
  return digits.length === length ? digits : null;
}
