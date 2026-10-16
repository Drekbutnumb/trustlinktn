/**
 * The sign-up on the phone, as data. The website shows three steps in one accordion (Téléphone,
 * Code SMS, Profil: web/components/steps/data.ts) and the profile as one form; the phone gives one
 * screen to each part, with a progress bar:
 *
 *   phone -> code -> type -> identity -> email -> password -> done
 *
 * The profile's four pages keep the website's fields and rules; "Créer mon compte" is on the
 * last one, and a field the server refused sends the reader back to its page.
 */
import type { IconName } from "@/components/ui";
import type { DevMessage } from "@/lib/api";

import type { AccountType, SignupField, SignupStep, StoreKind } from "./web/types";

// ---------- the profile's pages ----------

export type ProfilePageId = "type" | "identity" | "email" | "password";

export interface ProfilePage {
  id: ProfilePageId;
  /** The fields of the page, in order (the first missing one takes the focus). */
  fields: readonly SignupField[];
}

/** Words: `app.signup.pages.<id>`. Adding a page = one item. */
export const PROFILE_PAGES: readonly ProfilePage[] = [
  { id: "type", fields: ["storeUrl", "storeName"] },
  { id: "identity", fields: ["fullName", "nickname"] },
  { id: "email", fields: ["email"] },
  { id: "password", fields: ["password", "passwordConfirm"] },
];

/** The website's visual order of the form (where "Créer mon compte" sends the focus). */
export const FIELD_ORDER: readonly SignupField[] = PROFILE_PAGES.flatMap((page) => page.fields);

/** The page that holds a field. */
export function pageOfField(field: SignupField): number {
  const index = PROFILE_PAGES.findIndex((page) => page.fields.includes(field));
  return index === -1 ? 0 : index;
}

/** The first field of `fields` on page `page` (missing or refused), or null. */
export function firstFieldOn(page: number, fields: readonly SignupField[]): SignupField | null {
  return PROFILE_PAGES[page]?.fields.find((field) => fields.includes(field)) ?? null;
}

/** The first field of `fields` in form order, or null. */
export function firstField(fields: readonly SignupField[]): SignupField | null {
  return FIELD_ORDER.find((field) => fields.includes(field)) ?? null;
}

// ---------- screens and progress ----------

export type ScreenId = "phone" | "code" | ProfilePageId | "done";

export const SCREENS: readonly ScreenId[] = [
  "phone",
  "code",
  ...PROFILE_PAGES.map((page) => page.id),
  "done",
];

/** The screen shown for a flow step (and, in the profile, the page). */
export function screenOf(step: SignupStep, page: number): ScreenId {
  if (step === "profile")
    return PROFILE_PAGES[Math.min(Math.max(page, 0), PROFILE_PAGES.length - 1)].id;
  return step;
}

/** 0..1: how far the bar is filled (the done screen fills it). */
export function progressOf(screen: ScreenId): number {
  const index = SCREENS.indexOf(screen);
  return (index + 1) / SCREENS.length;
}

/** The website's "étape n / 3": 1 phone, 2 code, 3 every profile page; null once done. */
export function stepNumberOf(step: SignupStep): number | null {
  return step === "phone" ? 1 : step === "code" ? 2 : step === "profile" ? 3 : null;
}

// ---------- choices ----------

/** "Vous êtes" (words `signup.profile.accountType.<id>`). */
export const ACCOUNT_TYPES: readonly { id: AccountType; icon: IconName }[] = [
  { id: "buyer", icon: "bag" },
  { id: "store", icon: "store" },
];

/** "Votre boutique a-t-elle déjà une page ailleurs ?" (words `signup.profile.storeKind.<id>`). */
export const STORE_KINDS: readonly { id: StoreKind; icon: IconName }[] = [
  { id: "page", icon: "link" },
  { id: "here", icon: "storefront" },
];

// ---------- timings (the website's) ----------

/** How long "Copié" stays on the button (drawing: 1.6 s). */
export const COPIED_MS = 1600;
export const HOUR_MS = 3_600_000;

// ---------- small helpers of the website's components ----------

/**
 * The digits after an edit of the formatted phone field (website PhoneStep `editedPhone`).
 * Deleting one of the spaces leaves the same digits (the field would look stuck), so it removes
 * the digit before the caret instead.
 */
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

/** `amira@exemple.tn` -> `a•••@exemple.tn` (website BuyerEnding `maskEmail`). */
export function maskEmail(email: string): string {
  const value = email.trim();
  const at = value.indexOf("@");
  return at > 1 ? `${value[0]}•••${value.slice(at)}` : value;
}

/** Only same-app paths for `?next=` (website `safeNextPath`): else `/`. */
export function safeNextPath(value: string | null | undefined): string {
  if (!value) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  if (/[\u0000-\u001f]/.test(value)) return "/";
  return value;
}

export type ContinueKey = "home" | "checkNumber" | "next";

/**
 * Where the buyer's "continue" goes and its word (`signup.done.buyer.continue.<key>`): the
 * `?next=` path the reader came from, else the scan. On the phone the website's landing scanner
 * is the Vérifier tab.
 */
export function continueTarget(next: string | null | undefined): {
  href: string;
  key: ContinueKey;
} {
  const href = safeNextPath(next);
  if (href === "/") return { href: "/check", key: "home" };
  const path = href.split(/[?#]/)[0];
  return { href, key: path === "/check" ? "checkNumber" : "next" };
}

/** A store's page as an address the phone can open (`instagram.com/x` -> `https://instagram.com/x`). */
export function storePageUrl(link: string): string | null {
  const value = link.trim();
  if (!value) return null;
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
}

// ---------- the demo help (website features/demo/logic.ts) ----------

export interface LastSms {
  /** The six digits of the code. */
  code: string;
  /** The SMS as the app sent it ("TrustLinkTN: 482913"). */
  text: string;
  /** ISO date-time the app sent it. */
  at: string;
}

/** The dev inbox is read every 2 s on the code screen; the newest 50 are searched. */
export const INBOX_POLL_MS = 2000;
export const INBOX_LIMIT = 50;

const SIX_DIGITS = /(?<!\d)(\d{6})(?!\d)/;
const digitsOf = (value: string): string => value.replace(/\D/g, "");

/** The newest SMS carrying a six-digit code sent to `phone` (E.164), or null. */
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

/** The SMS text around its code, so the code can be drawn bold. */
export function splitAtCode(sms: LastSms): [before: string, after: string] {
  const at = sms.text.indexOf(sms.code);
  if (at === -1) return [`${sms.text} `, ""];
  return [sms.text.slice(0, at), sms.text.slice(at + sms.code.length)];
}

/** A persona chip's name: the label before its parenthesis ("Chic store (honest)" -> "Chic store"). */
export function personaName(label: string): string {
  const at = label.indexOf(" (");
  return (at > 0 ? label.slice(0, at) : label).trim() || label;
}

/** A six-digit code inside pasted text (the clipboard), or null. */
export function codeFromText(text: string, length: number): string | null {
  const exact = new RegExp(`(?<!\\d)(\\d{${length}})(?!\\d)`).exec(text);
  if (exact) return exact[1]!;
  const digits = digitsOf(text);
  return digits.length === length ? digits : null;
}
