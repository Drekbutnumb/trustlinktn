// SYNCED FROM frontend/src/lib/masked-text.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * A public text with its masked parts (contract section 2: the server replaces every hidden part —
 * a number, an e-mail, an address, a name — with "•••" and says where, `{text, masks}`). Screens show
 * plain parts as text and each masked part as a bar the reader never sees through. Shared by every
 * screen that shows public dispute text (the dispute page, the home feed).
 */

export type MaskKind = "phone" | "email" | "address" | "name" | "other";

/** A piece of text: plain, or a part the public never sees (what it was). */
export type Segment = { kind: "text"; text: string } | { kind: "mask"; what: MaskKind };

/** The API's public text (`PublicTextOut`): null text = withheld (it used a label word). */
export interface MaskedTextIn {
  text: string | null;
  masks: { start: number; end: number; kind: MaskKind }[];
  withheld?: boolean;
}

/** A public text with its masks as segments (a withheld text gives no segment). */
export function toSegments(text: MaskedTextIn | null | undefined): Segment[] {
  if (!text?.text) return [];
  const out: Segment[] = [];
  const masks = [...text.masks].sort((a, b) => a.start - b.start);
  let at = 0;
  for (const mask of masks) {
    if (mask.start < at) continue;
    if (mask.start > at) out.push({ kind: "text", text: text.text.slice(at, mask.start) });
    out.push({ kind: "mask", what: mask.kind });
    at = mask.end;
  }
  if (at < text.text.length) out.push({ kind: "text", text: text.text.slice(at) });
  return out;
}

/** The segments as one plain string, each masked part written as `mask` ("•••"). */
export function segmentsText(segments: Segment[], mask = "•••"): string {
  return segments.map((s) => (s.kind === "text" ? s.text : mask)).join("");
}
