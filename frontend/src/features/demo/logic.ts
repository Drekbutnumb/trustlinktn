import type { DevMessage } from "@/lib/api";

import { DEMO_CORNERS, LOGIN_ERROR_CODES, type DemoCorner, type LoginErrorCode } from "./data";

export interface LastSms {
  code: string;
  text: string;
  at: string;
}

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

export function loginErrorKey(code: string): LoginErrorCode | "unknown" {
  return (LOGIN_ERROR_CODES as readonly string[]).includes(code)
    ? (code as LoginErrorCode)
    : "unknown";
}
