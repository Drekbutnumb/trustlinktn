/**
 * The monitor's illustrative "encrypted" number (docs/design/signup-desktop.dc.html, `hash()`).
 *
 * Not encryption and never sent anywhere: a deterministic scramble of the typed digits so the
 * screen can show "what we keep" changing as the user types. The real storage (AES-256 value +
 * HMAC, backend `core/crypto.py`) happens on the server; the screen says so in its caption.
 * Six FNV-1a style rounds, each salted with its index, printed as six groups of 4 hex digits.
 */

/** Shown before a digit is typed (six groups of four dots, like the scrambled string). */
export const SCRAMBLE_PLACEHOLDER = "···· ···· ···· ···· ···· ····";

const GROUPS = 6;
const FNV_OFFSET = 2166136261;
const FNV_PRIME = 16777619;

/** `22123456` -> `9f3a 01c2 …` (same digits, same string); `""` -> the dotted placeholder. */
export function scramble(digits: string): string {
  if (!digits) return SCRAMBLE_PLACEHOLDER;
  const groups: string[] = [];
  for (let k = 0; k < GROUPS; k += 1) {
    let h = FNV_OFFSET ^ (k * FNV_PRIME);
    const source = `tl:${k}:${digits}`;
    for (let i = 0; i < source.length; i += 1) {
      h ^= source.charCodeAt(i);
      h = Math.imul(h, FNV_PRIME) >>> 0;
    }
    groups.push((h >>> 16).toString(16).padStart(4, "0"));
  }
  return groups.join(" ");
}
