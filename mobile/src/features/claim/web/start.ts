// SYNCED FROM frontend/src/features/claim/start.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Where the claim window starts (pure, tested in `__tests__/start.test.ts`): the address
 * (`?about=`, `?direction=`, `?order=`, `?draft=`, `?related=`, `?proofs=`: a purchase of "Mes
 * preuves" whose files come in at once) and a saved draft read back. A number never travels in the
 * address: an order's buyer comes back from the order itself.
 */
import { COMPANY_TARGETS, NUMBER_PROVIDERS, type CompanyTarget, type NumberProvider } from "./data";
import { aboutOf, type About, type StoryLine } from "./rules";

const ABOUTS: readonly About[] = ["store", "number", "company", "buyer"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface Start {
  about: About;
  draft: string | null;
  order: string | null;
  related: string | null;
  /** A purchase of "Mes preuves": its usable files join the proofs at once (no re-upload). */
  proofs: string | null;
}

/** The window's address: who (`about`, else the assistant's `direction`), and what it starts from. */
export function readStart(get: (key: string) => string | null): Start {
  const asked = get("about") as About | null;
  const about =
    (asked && ABOUTS.includes(asked) ? asked : null) ?? aboutOf(get("direction")) ?? "store";
  const id = (key: string) => {
    const v = get(key);
    return v && UUID.test(v) ? v : null;
  };
  return {
    about,
    draft: id("draft"),
    order: id("order"),
    related: id("related"),
    proofs: id("proofs"),
  };
}

/** What the window keeps in a draft (`PUT /me/claim-drafts/{id}` `data`, encrypted at rest). */
export interface DraftData {
  about: About;
  provider: NumberProvider;
  companyTarget: CompanyTarget;
  carrier: string;
  /** What was typed (a link or a number); empty when the target came from an order. */
  targetInput: string;
  title: string;
  text: string;
  /** The person's own words, kept when the helper rewrote them. */
  original: string | null;
  incidentDate: string;
  amount: string;
  type: string | null;
  timeline: StoryLine[];
  /** The order the claim starts from: its target comes back from it. */
  orderId: string | null;
  related: string | null;
  /** The file names of the proofs, by evidence id. */
  names: Record<string, string>;
  /** The proofs whose masking was gone through ("Terminé"). */
  reviewed: string[];
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const pick = <T extends string>(v: unknown, list: readonly T[], fallback: T): T =>
  typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : fallback;

/** A saved draft read back (an older draft holds only some of the fields). */
export function readDraftData(raw: Record<string, unknown> | null | undefined): DraftData {
  const d = raw ?? {};
  const lines = Array.isArray(d.timeline) ? d.timeline : [];
  const names =
    d.names && typeof d.names === "object" && !Array.isArray(d.names)
      ? Object.fromEntries(
          Object.entries(d.names as Record<string, unknown>).filter(
            (e): e is [string, string] => typeof e[1] === "string",
          ),
        )
      : {};
  return {
    about: pick(d.about, ABOUTS, "store"),
    provider: pick(d.provider, NUMBER_PROVIDERS, "phone"),
    companyTarget: pick(d.companyTarget, COMPANY_TARGETS, "company"),
    carrier: str(d.carrier),
    targetInput: str(d.targetInput),
    title: str(d.title),
    text: str(d.text),
    original: typeof d.original === "string" && d.original ? d.original : null,
    incidentDate: str(d.incidentDate),
    amount: str(d.amount),
    type: typeof d.type === "string" && d.type ? d.type : null,
    timeline: lines
      .filter((l): l is Record<string, unknown> => !!l && typeof l === "object")
      .map((l) => ({ date: str(l.date), time: str(l.time), text: str(l.text) })),
    orderId: typeof d.orderId === "string" && UUID.test(d.orderId) ? d.orderId : null,
    related: typeof d.related === "string" && UUID.test(d.related) ? d.related : null,
    names,
    reviewed: Array.isArray(d.reviewed)
      ? d.reviewed.filter((x): x is string => typeof x === "string")
      : [],
  };
}

/** Whether a draft holds anything worth keeping (closing asks first then). */
export function hasContent(d: Pick<DraftData, "title" | "text" | "targetInput">, proofs: number) {
  return !!(d.title.trim() || d.text.trim() || d.targetInput.trim() || proofs > 0);
}
