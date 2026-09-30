/**
 * The demo box's pure logic: reading the last SMS code of a number, naming a persona chip,
 * snapping and moving between corners. No React, unit-tested.
 */
import type { DevMessage } from "@/lib/api";

import { DEMO_CORNERS, LOGIN_ERROR_CODES, type DemoCorner, type LoginErrorCode } from "./data";

export interface LastSms {
  /** The six digits of the code. */
  code: string;
  /** The SMS as the app sent it ("TrustLinkTN: 482913"). */
  text: string;
  /** ISO date-time the app sent it. */
  at: string;
}

const SIX_DIGITS = /(?<!\d)(\d{6})(?!\d)/;

const digitsOf = (value: string): string => value.replace(/\D/g, "");

/**
 * The newest SMS carrying a six-digit code sent to `phone` (E.164), or `null`. The inbox is
 * newest first; WhatsApp and e-mail messages and SMS without a code are skipped.
 */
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

/** The SMS text around its code, so the code can be drawn bold: `["TrustLinkTN: ", ""]`. */
export function splitAtCode(sms: LastSms): [before: string, after: string] {
  const at = sms.text.indexOf(sms.code);
  if (at === -1) return [`${sms.text} `, ""];
  return [sms.text.slice(0, at), sms.text.slice(at + sms.code.length)];
}

/**
 * The chip's name from the persona's label: the part before its parenthesis
 * ("Chic store (honest, Instagram)" -> "Chic store"); the full label stays the tooltip.
 */
export function personaName(label: string): string {
  const at = label.indexOf(" (");
  return (at > 0 ? label.slice(0, at) : label).trim() || label;
}

/**
 * The corner nearest to where the pointer was released (the drawing's rule: which half of the
 * page, vertically and horizontally). `rtl` turns left into the inline end.
 */
export function snapCorner(
  x: number,
  y: number,
  width: number,
  height: number,
  rtl: boolean,
): DemoCorner {
  const vertical = y < height / 2 ? "t" : "b";
  const left = x < width / 2;
  const inline = left !== rtl ? "s" : "e";
  return `${vertical}${inline}`;
}

/** Arrow keys on the handle move the box to the neighbouring corner; other keys: `null`. */
export function moveCorner(corner: DemoCorner, key: string, rtl: boolean): DemoCorner | null {
  const vertical = corner[0] as "t" | "b";
  const inline = corner[1] as "s" | "e";
  switch (key) {
    case "ArrowUp":
      return `t${inline}`;
    case "ArrowDown":
      return `b${inline}`;
    case "ArrowLeft":
      return `${vertical}${rtl ? "e" : "s"}`;
    case "ArrowRight":
      return `${vertical}${rtl ? "s" : "e"}`;
    default:
      return null;
  }
}

export function isDemoCorner(value: unknown): value is DemoCorner {
  return (DEMO_CORNERS as readonly unknown[]).includes(value);
}

/** The message key of a login-as failure: its own code when the box has words for it. */
export function loginErrorKey(code: string): LoginErrorCode | "unknown" {
  return (LOGIN_ERROR_CODES as readonly string[]).includes(code)
    ? (code as LoginErrorCode)
    : "unknown";
}
