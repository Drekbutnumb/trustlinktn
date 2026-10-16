// SYNCED FROM frontend/src/features/claim/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The claim window's rules (pure, tested in `__tests__/rules.test.ts`): what the checklist "Avant
 * l'envoi" says, and whether the claim can be sent. The server decides for real; these only guide.
 */

export type About = "store" | "number" | "company" | "buyer";

export interface ProofState {
  id: string;
  kind: string;
  image: boolean;
  /** The automatic check found something personal to mask (a number, a face). */
  toMask: boolean;
  /** The reporter drew or accepted masks on it. */
  masked: boolean;
}

export interface ClaimDraftState {
  about: About;
  /** The target is recognised (a store link, a number, a company picked). */
  targetOk: boolean;
  title: string;
  text: string;
  incidentDate: string;
  /** Label words the helper or the filters found ("arnaqueur"…). */
  labels: string[];
  /** Evidence kinds the chosen type asks for (groups: one of each group). */
  required: string[][];
  proofs: ProofState[];
  minPhotos: number;
}

export type CheckKey = "target" | "story" | "date" | "facts" | "required" | "photo" | "masking";

export interface Check {
  key: CheckKey;
  state: "ok" | "todo" | "warn";
  /** For "masking": how many captures still show something personal. */
  n?: number;
}

const TITLE_MIN = 8;
const TEXT_MIN = 30;

/** "Avant l'envoi": seven checks, in the drawing's order. */
export function checklist(s: ClaimDraftState, today: string): Check[] {
  const kinds = new Set(s.proofs.map((p) => p.kind));
  const photos = s.proofs.filter((p) => p.image).length;
  const unmasked = s.proofs.filter((p) => p.toMask && !p.masked).length;
  const dateOk = !!s.incidentDate && s.incidentDate <= today;
  return [
    { key: "target", state: s.targetOk ? "ok" : "todo" },
    {
      key: "story",
      state: s.title.trim().length >= TITLE_MIN && s.text.trim().length >= TEXT_MIN ? "ok" : "todo",
    },
    { key: "date", state: dateOk ? "ok" : "todo" },
    { key: "facts", state: s.labels.length === 0 ? "ok" : "warn" },
    {
      key: "required",
      state: s.required.every((group) => group.some((k) => kinds.has(k))) ? "ok" : "todo",
    },
    { key: "photo", state: photos >= s.minPhotos ? "ok" : "todo" },
    // Masking never blocks: a moderator checks it before anything is public.
    { key: "masking", state: unmasked === 0 ? "ok" : "warn", n: unmasked },
  ];
}

/** Ready to send: every check is ok, or only warns about masking (a moderator does it). */
export function canSend(checks: Check[]): boolean {
  return checks.every((c) => c.state === "ok" || c.key === "masking");
}

/** The API's direction for who the claim is about. */
export function directionOf(about: About): "buyer_to_seller" | "seller_to_buyer" | "to_delivery" {
  return about === "company"
    ? "to_delivery"
    : about === "buyer"
      ? "seller_to_buyer"
      : "buyer_to_seller";
}

/** A Tunisian number in a story (a hint only: the server masks for real). */
const PHONE = /(?:\+?216[\s.-]?)?\b[2-9]\d[\s.-]?\d{3}[\s.-]?\d{3}\b/g;

export function numbersIn(text: string): string[] {
  return Array.from(new Set(text.match(PHONE) ?? [])).slice(0, 4);
}
