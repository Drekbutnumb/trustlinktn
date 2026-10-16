/**
 * The phone's own rules of the link screens, beside the website's (web/rules.ts, synced): the
 * route params, the sign-in that comes back, the API's file links (QR code, story image) and the
 * trust card's check answers. Pure (tested in __tests__/logic.test.ts).
 */
import { isApiError } from "@/lib/api";
import { ROUTES } from "@/lib/routes";

import { isOrderMove, type OrderMove } from "./web/rules";

/** A route param as one decoded string (`""` when absent; a stray `%` keeps it as it came). */
export function routeParam(value: string | string[] | undefined | null): string {
  const raw = (Array.isArray(value) ? value[0] : value) ?? "";
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
}

/**
 * The sign-in that comes back to `next` (the website's `signInHref`): only a path of this app,
 * else the plain sign-in.
 */
export function signInHref(next: string): string {
  const safe =
    next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
  return safe === "/" ? ROUTES.signIn : `${ROUTES.signIn}?next=${encodeURIComponent(safe)}`;
}

/** The move carried back from the sign-in (`?do=`), else `null`. */
export function pendingMove(value: string | string[] | undefined | null): OrderMove | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return isOrderMove(raw) ? raw : null;
}

/** An API path (`/api/v1/public/cards/x/qr.png`) as a full URL on the API's origin. */
export function onApi(path: string, origin: string): string {
  if (/^(https?:|data:|blob:|file:)/i.test(path)) return path;
  return `${origin.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

/** What "Vérifier que c'est bien eux" can answer (the website's `CardCheck`). */
export type CardAnswer = "match" | "noMatch" | "unreadable" | "checkRateLimited" | "checkFailed";

/** The typed value to send, or `null` when it is too short to be a number or a link. */
export function cardCheckValue(value: string): string | null {
  const typed = value.trim();
  return typed.length < 3 ? null : typed;
}

/** `{match}` of `POST /public/cards/{slug}/check`: yes, no, or not readable (`null`). */
export function cardAnswer(match: boolean | null | undefined): CardAnswer {
  return match === true ? "match" : match === false ? "noMatch" : "unreadable";
}

/** A failed check: `gone` (the card is no longer active) or the line to show. */
export function cardCheckFailure(error: unknown): CardAnswer | "gone" {
  if (!isApiError(error)) return "checkFailed";
  if (error.status === 404) return "gone";
  if (error.isRateLimited) return "checkRateLimited";
  if (error.is("invalid_input")) return "unreadable";
  return "checkFailed";
}

/** The tone of a check's answer. */
export function cardAnswerTone(answer: CardAnswer): "ok" | "warn" | "bad" {
  return answer === "match" ? "ok" : answer === "noMatch" ? "warn" : "bad";
}

/** The e-mail token of `/verify-email?token=` (`null` when the link has none). */
export function emailToken(value: string | string[] | undefined | null): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.trim() || null;
}
