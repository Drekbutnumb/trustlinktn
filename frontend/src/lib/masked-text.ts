export type MaskKind = "phone" | "email" | "address" | "name" | "other";

export type Segment = { kind: "text"; text: string } | { kind: "mask"; what: MaskKind };

export interface MaskedTextIn {
  text: string | null;
  masks: { start: number; end: number; kind: MaskKind }[];
  withheld?: boolean;
}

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

export function segmentsText(segments: Segment[], mask = "•••"): string {
  return segments.map((s) => (s.kind === "text" ? s.text : mask)).join("");
}
