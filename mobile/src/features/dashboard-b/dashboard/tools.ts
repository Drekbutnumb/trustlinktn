// SYNCED FROM frontend/src/features/dashboard-b/../dashboard/tools.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Pure helpers of "Ma boutique" holes (2026-10-16; tested in `__tests__/tools.test.ts`): the CSV of
 * "Exporter la liste", the list "Fait aujourd'hui" kept on this device for the day, the queue's
 * keys, what "Créer ce produit" fills in, the holidays' days.
 */

/* ---- "Exporter la liste" ---- */

function cell(value: string | number | null | undefined): string {
  const text = value == null ? "" : String(value);
  return /[";,\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** A CSV (`;` between cells, as spreadsheets in French expect; a first line of column names). */
export function csvOf(header: string[], rows: (string | number | null | undefined)[][]): string {
  return [header, ...rows].map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
}

/* ---- "Fait aujourd'hui" ---- */

export interface DoneRow {
  key: string;
  title: string;
  result: string;
  at: string;
}

/** The day's storage key (a Tunis day: the list starts again every morning). */
export function doneKey(now: Date): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis" }).format(now);
  return `tl.today.done.${day}`;
}

/** The list read back (a broken or missing value reads as an empty list). */
export function readDone(raw: string | null): DoneRow[] {
  if (!raw) return [];
  try {
    const rows = JSON.parse(raw) as unknown;
    return Array.isArray(rows)
      ? rows.filter(
          (r): r is DoneRow =>
            !!r && typeof r === "object" && typeof (r as DoneRow).key === "string",
        )
      : [];
  } catch {
    return [];
  }
}

/* ---- the queue's keys ---- */

/** The task the keys move to: J the next one (the first when none is chosen yet), K the previous. */
export function moveCursor(cursor: number | null, count: number, way: "next" | "prev"): number {
  if (count === 0) return 0;
  if (cursor === null) return 0;
  const at = Math.min(cursor, count - 1);
  return way === "next" ? Math.min(count - 1, at + 1) : Math.max(0, at - 1);
}

/** A key typed in a field is the field's, never the queue's. */
export function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || el.isContentEditable;
}

/* ---- "Créer ce produit" (Marché › La demande) ---- */

/** What an empty search proposes to the product window (`?product=new&name=&tags=`): the words as
 * the name (first letter up), the longer words as hashtags (3 at most, no digits). */
export function prefillOf(q: string): { name: string; hashtags: string[] } {
  const text = q.trim();
  const name = text ? text.charAt(0).toLocaleUpperCase() + text.slice(1) : "";
  const words = text.split(/\s+/).filter(Boolean);
  const hashtags = [
    ...new Set(
      words.map((w) => w.toLocaleLowerCase()).filter((w) => w.length >= 3 && !/\d/.test(w)),
    ),
  ].slice(0, 3);
  return { name, hashtags };
}

/* ---- "Congés prévus" ---- */

/** A Tunis day as `YYYY-MM-DD`, `plus` days after `now`. */
export function dayOf(now: Date, plus = 0): string {
  const d = new Date(now.getTime() + plus * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis" }).format(d);
}

/* ---- Réputation › Litiges ---- */

export type DisputeStanding = "toAnswer" | "resolved" | "closed" | "answered" | "open";

/** Where one of the store's disputes stands, from the server's own flag (`to_answer`: the turn
 * to write is the store's), never guessed from "not answered": a dispute settled with the buyer
 * reads as settled, not as waiting for the store. */
export function disputeStanding(d: {
  to_answer: boolean;
  answered: boolean;
  status: string;
}): DisputeStanding {
  if (d.to_answer) return "toAnswer";
  if (d.status === "resolved_by_agreement") return "resolved";
  if (d.status === "closed_by_moderation") return "closed";
  return d.answered ? "answered" : "open";
}

/* ---- Stock: a cell's name ---- */

type Names = { fr: string; ar: string; en: string };

/** The words of the option values (`GET /reference/catalogue` axes) in the page's language; a code
 * the reference does not know reads as itself. */
export function valueNamer(
  axes: readonly { code: string; values: readonly { code: string; name: Names }[] }[] | undefined,
  locale: string,
): (axis: string, code: string) => string {
  const names = new Map<string, Names>();
  for (const a of axes ?? []) for (const v of a.values) names.set(`${a.code}:${v.code}`, v.name);
  return (axis, code) => {
    const n = names.get(`${axis}:${code}`);
    return n ? (n[locale as keyof Names] ?? n.fr) : code;
  };
}

/** A cell of the stock grid as the product window says it: "Beige · XL", never "beige / xl". */
export function cellLabel(
  options: Record<string, string>,
  name: (axis: string, code: string) => string,
): string {
  return Object.entries(options)
    .map(([axis, code]) => name(axis, code))
    .join(" · ");
}

/**
 * After a reception: the readers told that their cell is back (the server tells those who waited
 * for a cell that was at 0, once each, in the background), by cell key, and how many in all.
 */
export function toldOnReception(
  cells: readonly { options: Record<string, string>; stock: number; waiting: number }[],
  received: Record<number, number>,
): { keys: string[]; n: number } {
  const keys: string[] = [];
  let n = 0;
  cells.forEach((c, i) => {
    if (c.stock === 0 && (received[i] ?? 0) > 0 && c.waiting > 0) {
      keys.push(cellKey(c.options));
      n += c.waiting;
    }
  });
  return { keys, n };
}

/** One key per cell, whatever the order of its options. */
export function cellKey(options: Record<string, string>): string {
  return Object.keys(options)
    .sort()
    .map((k) => `${k}=${options[k]}`)
    .join("&");
}

/* ---- Marché › Les prix: the labels of the price line ---- */

/** Where a label sits on its mark (0–100 % along the line): near an end it runs inward, so it
 * never sticks out of the card; in the middle it is centred. */
export function labelEdge(pos: number): "start" | "center" | "end" {
  return pos < 18 ? "start" : pos > 82 ? "end" : "center";
}

/* ---- Livraison › Zones et frais ---- */

export interface ZonePlan {
  fee_plan?: string | null;
  flat_fee?: string | null;
  south_fee?: string | null;
  default_delay_days?: number | null;
  zones?: readonly {
    governorate: string;
    fee?: string | null;
    delay_days?: number | null;
    served?: boolean | null;
  }[];
}

export interface ZoneRow {
  code: string;
  region: string;
  fee: string | null;
  delay: number | null;
  served: boolean;
}

/**
 * Every governorate with what the store asks there, whatever its fee plan: one fee everywhere
 * ("flat"), another one for the South ("flat_south"), or zone by zone ("per_governorate": a
 * governorate without its zone is not served). The delay is the zone's, else the store's.
 */
export function zoneRows(
  governorates: readonly { code: string; region: string }[],
  plan: ZonePlan,
): ZoneRow[] {
  const zones = new Map((plan.zones ?? []).map((z) => [z.governorate, z]));
  const perZone = plan.fee_plan === "per_governorate";
  return governorates.map((g) => {
    const z = zones.get(g.code);
    const served = perZone ? !!z && z.served !== false : z?.served !== false;
    const fee = !served
      ? null
      : perZone
        ? (z?.fee ?? null)
        : g.region === "south" && plan.south_fee != null
          ? plan.south_fee
          : (plan.flat_fee ?? null);
    const delay = served ? (z?.delay_days ?? plan.default_delay_days ?? null) : null;
    return { code: g.code, region: g.region, fee, delay, served };
  });
}
