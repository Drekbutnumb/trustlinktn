import { COMPANY_TARGETS, NUMBER_PROVIDERS, type CompanyTarget, type NumberProvider } from "./data";
import { aboutOf, type About, type StoryLine } from "./rules";

const ABOUTS: readonly About[] = ["store", "number", "company", "buyer"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface Start {
  about: About;
  draft: string | null;
  order: string | null;
  related: string | null;
  proofs: string | null;
}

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

export interface DraftData {
  about: About;
  provider: NumberProvider;
  companyTarget: CompanyTarget;
  carrier: string;
  targetInput: string;
  title: string;
  text: string;
  original: string | null;
  incidentDate: string;
  amount: string;
  type: string | null;
  timeline: StoryLine[];
  orderId: string | null;
  related: string | null;
  names: Record<string, string>;
  reviewed: string[];
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const pick = <T extends string>(v: unknown, list: readonly T[], fallback: T): T =>
  typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : fallback;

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

export function hasContent(d: Pick<DraftData, "title" | "text" | "targetInput">, proofs: number) {
  return !!(d.title.trim() || d.text.trim() || d.targetInput.trim() || proofs > 0);
}
