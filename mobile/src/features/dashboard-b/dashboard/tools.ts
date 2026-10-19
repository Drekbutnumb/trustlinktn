function cell(value: string | number | null | undefined): string {
  const text = value == null ? "" : String(value);
  return /[";,\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function csvOf(header: string[], rows: (string | number | null | undefined)[][]): string {
  return [header, ...rows].map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
}

export interface DoneRow {
  key: string;
  title: string;
  result: string;
  at: string;
}

export function doneKey(now: Date): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis" }).format(now);
  return `tl.today.done.${day}`;
}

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

export function moveCursor(cursor: number | null, count: number, way: "next" | "prev"): number {
  if (count === 0) return 0;
  if (cursor === null) return 0;
  const at = Math.min(cursor, count - 1);
  return way === "next" ? Math.min(count - 1, at + 1) : Math.max(0, at - 1);
}

export function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || el.isContentEditable;
}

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

export function dayOf(now: Date, plus = 0): string {
  const d = new Date(now.getTime() + plus * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis" }).format(d);
}

export type DisputeStanding = "toAnswer" | "resolved" | "closed" | "answered" | "open";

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

type Names = { fr: string; ar: string; en: string };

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

export function cellLabel(
  options: Record<string, string>,
  name: (axis: string, code: string) => string,
): string {
  return Object.entries(options)
    .map(([axis, code]) => name(axis, code))
    .join(" · ");
}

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

export function cellKey(options: Record<string, string>): string {
  return Object.keys(options)
    .sort()
    .map((k) => `${k}=${options[k]}`)
    .join("&");
}

export function labelEdge(pos: number): "start" | "center" | "end" {
  return pos < 18 ? "start" : pos > 82 ? "end" : "center";
}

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
