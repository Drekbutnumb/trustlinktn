import { isApiError } from "@/lib/api";
import { ROUTES } from "@/lib/routes";

import { isOrderMove, type OrderMove } from "./web/rules";

export function routeParam(value: string | string[] | undefined | null): string {
  const raw = (Array.isArray(value) ? value[0] : value) ?? "";
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
}

export function signInHref(next: string): string {
  const safe =
    next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
  return safe === "/" ? ROUTES.signIn : `${ROUTES.signIn}?next=${encodeURIComponent(safe)}`;
}

export function pendingMove(value: string | string[] | undefined | null): OrderMove | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return isOrderMove(raw) ? raw : null;
}

export function onApi(path: string, origin: string): string {
  if (/^(https?:|data:|blob:|file:)/i.test(path)) return path;
  return `${origin.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

export type CardAnswer = "match" | "noMatch" | "unreadable" | "checkRateLimited" | "checkFailed";

export function cardCheckValue(value: string): string | null {
  const typed = value.trim();
  return typed.length < 3 ? null : typed;
}

export function cardAnswer(match: boolean | null | undefined): CardAnswer {
  return match === true ? "match" : match === false ? "noMatch" : "unreadable";
}

export function cardCheckFailure(error: unknown): CardAnswer | "gone" {
  if (!isApiError(error)) return "checkFailed";
  if (error.status === 404) return "gone";
  if (error.isRateLimited) return "checkRateLimited";
  if (error.is("invalid_input")) return "unreadable";
  return "checkFailed";
}

export function cardAnswerTone(answer: CardAnswer): "ok" | "warn" | "bad" {
  return answer === "match" ? "ok" : answer === "noMatch" ? "warn" : "bad";
}

export function emailToken(value: string | string[] | undefined | null): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.trim() || null;
}
