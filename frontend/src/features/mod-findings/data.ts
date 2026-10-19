import type { FindingKind, FindingRef, FindingVerdictRow, Verdict } from "./api";

export const LIST_SECTIONS = ["differences", "missing", "questions"] as const;
export const FILE_GROUPS = ["shows", "does_not_show", "notes"] as const;
export const PRECISION_DAYS = [30, 90, 365] as const;
export const DEFAULT_DAYS = 90;
export const CHECK_STATES = ["passed", "not_passed", "not_run"] as const;
export const SECTIONS = ["checks", ...LIST_SECTIONS, ...FILE_GROUPS.map((g) => `file.${g}`)];
export const CHECK_CODES = [
  "target_in_evidence",
  "required_evidence",
  "evidence_not_reused",
  "reporter_in_good_standing",
  "facts_only_wording",
  "dates_consistent",
  "amount_in_evidence",
  "no_edit_signs",
  "type_confident",
] as const;

export type ListSection = (typeof LIST_SECTIONS)[number];
export type FileGroup = (typeof FILE_GROUPS)[number];
export type Pressed = "right" | "wrong";

interface ItemLike {
  code?: string | null;
  cites?: readonly string[];
  text: string;
}

const SEP = "\u001f";

function ref(section: FindingRef["section"], item: ItemLike, cites: readonly string[]): FindingRef {
  const code = item.code || null;
  return { section, code, cites: [...cites].sort(), text: code ? null : item.text };
}

export function checkFinding(code: string): FindingRef {
  return { section: "checks", code, cites: [], text: null };
}

export function briefFinding(section: ListSection, item: ItemLike): FindingRef {
  return ref(section, item, item.cites ?? []);
}

export function fileFinding(group: FileGroup, evidenceId: string, item: ItemLike): FindingRef {
  return ref(`file.${group}`, item, [`evidence:${evidenceId}`]);
}

export function findingKey(f: {
  section: string;
  code?: string | null;
  cites?: readonly string[];
  text?: string | null;
}): string {
  const cites = [...(f.cites ?? [])].sort();
  return [f.section, f.code ?? "", cites.join(","), f.code ? "" : (f.text ?? "")].join(SEP);
}

export function verdictMap(rows: readonly FindingVerdictRow[]): Map<string, Verdict> {
  const out = new Map<string, Verdict>();
  for (const row of rows) {
    if (row.verdict !== "cleared") out.set(findingKey(row.finding), row.verdict);
  }
  return out;
}

export function nextVerdict(current: Verdict | null, pressed: Pressed): Verdict {
  return current === pressed ? "cleared" : pressed;
}

export function kindGroup(kind: Pick<FindingKind, "source" | "section">): string {
  if (kind.source === "check") return "checks";
  return kind.section.startsWith("file.") ? "files" : kind.section;
}

export function sortKinds(kinds: readonly FindingKind[]): FindingKind[] {
  const order = ["checks", ...LIST_SECTIONS, "files"];
  return [...kinds].sort(
    (a, b) =>
      order.indexOf(kindGroup(a)) - order.indexOf(kindGroup(b)) ||
      (a.precision ?? 2) - (b.precision ?? 2) ||
      b.right + b.wrong - (a.right + a.wrong) ||
      a.kind.localeCompare(b.kind),
  );
}

export function isKnownState(
  state: string | null | undefined,
): state is (typeof CHECK_STATES)[number] {
  return (CHECK_STATES as readonly string[]).includes(state ?? "");
}
