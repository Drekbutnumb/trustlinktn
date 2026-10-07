/**
 * Settings as data (re-exported by data.ts): how a value is edited (its kind, from the shape of the
 * default the API checks against), the unit a number reads in, the prefix groups and the areas that
 * gather them. Adding a unit, an alias or an area = one item + its words in messages/mod-system.json.
 */
import type { IconName } from "@/components/ui";

/**
 * How a setting's value is edited: a switch, a number, a text, a list of words, a list of numbers,
 * a grid of named values, a table of named rows, or raw JSON for anything deeper.
 */
export type ValueKind =
  "bool" | "int" | "float" | "text" | "words" | "numbers" | "map" | "table" | "json";

export type Scalar = string | number | boolean;

function isScalar(v: unknown): v is Scalar {
  return typeof v === "string" || typeof v === "number" || typeof v === "boolean";
}

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Settings whose default is a whole number but which take decimals (the API stores 30.0 as 30, so
 * the default alone cannot tell). A whole-number setting never gets a decimal from this page: the
 * code may count with it. Adding one = one line.
 */
export const DECIMAL_KEYS: readonly string[] = [
  "ai_assistant_rules_min_score",
  "ai_check_weights",
  "ai_real_label_weight",
  "ai_watch_spike_factor",
  "community_comment_weight",
  "community_reply_weight",
  "corroborated_score_enter",
  "corroborated_score_stay",
  "feed_affinity_cap",
  "feed_affinity_scale",
  "score_saturation",
];

/** Units that count whole things: a cell of a grid or a table named in one takes whole numbers. */
const COUNT_UNITS: readonly string[] = [
  "perDay",
  "perHour",
  "perMinute",
  "perWeek",
  "days",
  "hours",
  "minutes",
  "seconds",
  "months",
  "hourOfDay",
  "chars",
  "px",
];

/**
 * Whole numbers only? A setting whose default is whole: yes, unless it is in DECIMAL_KEYS. A cell
 * of a grid or a table (`cell` = its name): only when the name reads in a counted unit (per_day,
 * days...), since JSON has no int / float difference and the API sends a weight 1.0 back as 1.
 */
function numberKind(v: number, key: string, cell?: string): "int" | "float" {
  if (!Number.isInteger(v) || DECIMAL_KEYS.includes(key)) return "float";
  if (cell === undefined) return "int";
  return COUNT_UNITS.includes(unitOf(`_${cell}`) ?? "") ? "int" : "float";
}

/** The kind of one value of a grid or a table (`key` = the setting's key, `cell` = its name). */
export function scalarKind(v: unknown, key = "", cell?: string): "bool" | "int" | "float" | "text" {
  if (typeof v === "boolean") return "bool";
  if (typeof v === "number") return numberKind(v, key, cell);
  return "text";
}

/** How a value is edited (`cell` = the name of a grid's or a table's cell, for its numbers). */
export function valueKind(defaultValue: unknown, key = "", cell?: string): ValueKind {
  if (typeof defaultValue === "boolean") return "bool";
  if (typeof defaultValue === "number") return numberKind(defaultValue, key, cell);
  if (typeof defaultValue === "string") return "text";
  if (Array.isArray(defaultValue)) {
    if (defaultValue.every((v) => typeof v === "string")) return "words";
    if (defaultValue.every((v) => typeof v === "number")) return "numbers";
    return "json";
  }
  if (isPlainObject(defaultValue)) {
    const values = Object.values(defaultValue);
    if (values.length === 0) return "json";
    if (values.every(isScalar)) return "map";
    if (values.every((v) => isPlainObject(v) && Object.values(v).every(isScalar))) return "table";
  }
  return "json";
}

export const UNITS = [
  "perDay",
  "perHour",
  "perMinute",
  "perWeek",
  "days",
  "hours",
  "minutes",
  "seconds",
  "months",
  "hourOfDay",
  "mb",
  "chars",
  "percent",
  "px",
  "dinars",
] as const;
export type UnitId = (typeof UNITS)[number];

/** The unit a number reads in, from the end of its key (the first rule that matches wins). */
export const UNIT_RULES: readonly { test: RegExp; unit: UnitId }[] = [
  { test: /_summary_hour$|_at_hour$/, unit: "hourOfDay" },
  { test: /_per_(?:[a-z]+_)*day$|_day$/, unit: "perDay" },
  { test: /_per_(?:[a-z]+_)*hour$|_hour$/, unit: "perHour" },
  { test: /_per_(?:[a-z]+_)*minute$/, unit: "perMinute" },
  { test: /_per_(?:[a-z]+_)*week$|_week$/, unit: "perWeek" },
  { test: /_days$/, unit: "days" },
  { test: /_hours$/, unit: "hours" },
  { test: /_minutes$/, unit: "minutes" },
  { test: /_seconds$/, unit: "seconds" },
  { test: /_months$/, unit: "months" },
  { test: /_mb$/, unit: "mb" },
  { test: /_chars$|_length$/, unit: "chars" },
  { test: /_pct$|_percent$/, unit: "percent" },
  { test: /_px$|_side$/, unit: "px" },
  { test: /_fee$/, unit: "dinars" },
];

export function unitOf(key: string): UnitId | null {
  return UNIT_RULES.find((r) => r.test.test(key))?.unit ?? null;
}

/** Prefixes that are one group (a plural and its singular, two words for one place). */
export const GROUP_ALIASES: Readonly<Record<string, string>> = {
  claims: "claim",
  orders: "order",
  messages: "message",
  tickets: "ticket",
  strikes: "strike",
  corroboration: "corroborated",
};

/** A setting's group: the first word of its key (aliases merged). */
export function groupOf(key: string): string {
  const head = key.split("_")[0] ?? key;
  return GROUP_ALIASES[head] ?? head;
}

/**
 * The areas of the platform, each gathering prefix groups (the chips above the list). A prefix in
 * no area lands in "other", so a new setting is never hidden.
 */
export const AREAS: readonly { id: string; icon: IconName; prefixes: readonly string[] }[] = [
  {
    id: "claims",
    icon: "claims",
    prefixes: ["claim", "default", "thread", "reporter", "appeal", "dispute", "moderation"],
  },
  {
    id: "evidence",
    icon: "image",
    prefixes: ["evidence", "video", "image", "redaction", "public"],
  },
  { id: "score", icon: "scale", prefixes: ["score", "corroborated", "credibility", "strike"] },
  {
    id: "lookup",
    icon: "search",
    prefixes: ["lookup", "phone", "check", "card", "buyer", "search", "my", "label"],
  },
  {
    id: "accounts",
    icon: "user",
    prefixes: [
      "account",
      "addresses",
      "signup",
      "login",
      "password",
      "nickname",
      "otp",
      "email",
      "security",
      "hidden",
      "refresh",
      "notification",
      "profile",
      "data",
    ],
  },
  {
    id: "store",
    icon: "storefront",
    prefixes: [
      "store",
      "native",
      "business",
      "ownership",
      "ready",
      "reply",
      "bench",
      "analysis",
      "audience",
      "demand",
      "close",
    ],
  },
  { id: "market", icon: "tag", prefixes: ["market", "product", "basket", "views", "saved"] },
  {
    id: "orders",
    icon: "orders",
    prefixes: ["order", "cash", "pickup", "missed", "pay", "rating", "review", "carrier"],
  },
  { id: "conversations", icon: "chat", prefixes: ["conversation", "message", "ticket"] },
  {
    id: "community",
    icon: "bubbles",
    prefixes: ["community", "faq", "feed", "home", "suggestions"],
  },
  { id: "ai", icon: "sparkles", prefixes: ["ai"] },
];
export const OTHER_AREA = "other";
/** Every area id (the literal keys of their words: `areas.<id>`). */
export const AREA_IDS = [
  "claims",
  "evidence",
  "score",
  "lookup",
  "accounts",
  "store",
  "market",
  "orders",
  "conversations",
  "community",
  "ai",
  "other",
] as const;
export type AreaId = (typeof AREA_IDS)[number];

export function areaOf(key: string): AreaId {
  const g = groupOf(key);
  return (AREAS.find((a) => a.prefixes.includes(g))?.id ?? OTHER_AREA) as AreaId;
}

/** A search matches a key with spaces or underscores, any case ("min photos" finds claim_min_photos). */
export function matchesQuery(key: string, query: string): boolean {
  const words = query
    .trim()
    .toLowerCase()
    .split(/[\s_]+/)
    .filter(Boolean);
  return words.every((w) => key.toLowerCase().includes(w));
}

export interface SettingLike {
  key: string;
  overridden: boolean;
}

/** The settings grouped by prefix (groups and keys in order) after the search, the area and the
 * "changed only" filter. */
export function groupSettings<T extends SettingLike>(
  settings: readonly T[],
  query: string,
  onlyChanged: boolean,
  area: AreaId | null = null,
): { group: string; items: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const s of settings) {
    if (onlyChanged && !s.overridden) continue;
    if (query && !matchesQuery(s.key, query)) continue;
    if (area && areaOf(s.key) !== area) continue;
    const g = groupOf(s.key);
    groups.set(g, [...(groups.get(g) ?? []), s]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([group, items]) => ({
      group,
      items: items.sort((a, b) => a.key.localeCompare(b.key)),
    }));
}

/** Every area that holds settings, with how many and how many changed (the area chips). */
export function areaCounts(
  settings: readonly SettingLike[],
): { area: AreaId; total: number; changed: number }[] {
  const counts = new Map<AreaId, { total: number; changed: number }>();
  for (const s of settings) {
    const a = areaOf(s.key);
    const c = counts.get(a) ?? { total: 0, changed: 0 };
    c.total += 1;
    if (s.overridden) c.changed += 1;
    counts.set(a, c);
  }
  return AREA_IDS.filter((a) => counts.has(a)).map((area) => ({ area, ...counts.get(area)! }));
}

/** Same value, whatever the key order of its objects. */
export function sameValue(a: unknown, b: unknown): boolean {
  return stableJson(a) === stableJson(b);
}

export function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  if (isPlainObject(v))
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableJson(v[k])}`)
      .join(",")}}`;
  return JSON.stringify(v) ?? "null";
}

/** A value on one short line (cut after `max` characters). */
export function compactValue(v: unknown, max = 60): string {
  const text = typeof v === "string" ? v : JSON.stringify(v);
  if (text === undefined) return "—";
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * Is an edited value ready to send: numbers finite (whole where the default is whole), texts not
 * blank where the default has text, every cell of a grid or a table filled. The API checks again.
 */
export function validDraft(
  defaultValue: unknown,
  value: unknown,
  key = "",
  cell?: string,
): boolean {
  if (value === undefined) return false;
  if (
    typeof value === "number" &&
    typeof defaultValue === "number" &&
    value < 0 &&
    defaultValue >= 0
  )
    return false;
  switch (valueKind(defaultValue, key, cell)) {
    case "bool":
      return typeof value === "boolean";
    case "int":
      return typeof value === "number" && Number.isInteger(value);
    case "float":
      return typeof value === "number" && Number.isFinite(value);
    case "text":
      return typeof value === "string" && (defaultValue === "" || value.trim() !== "");
    case "words":
      return Array.isArray(value) && value.every((w) => typeof w === "string" && w.trim() !== "");
    case "numbers": {
      const first = (defaultValue as number[])[0] ?? 0;
      return (
        Array.isArray(value) &&
        value.every(
          (n) =>
            typeof n === "number" &&
            (Number.isInteger(first) ? Number.isInteger(n) : Number.isFinite(n)) &&
            !(n < 0 && first >= 0),
        )
      );
    }
    case "map": {
      if (!isPlainObject(value)) return false;
      const d = defaultValue as Record<string, unknown>;
      const sample = Object.values(d)[0];
      return Object.entries(value).every(
        ([k, v]) => k.trim() !== "" && validDraft(k in d ? d[k] : sample, v, key, k),
      );
    }
    case "table": {
      if (!isPlainObject(value)) return false;
      const d = defaultValue as Record<string, Record<string, unknown>>;
      const sample = Object.values(d)[0] ?? {};
      return Object.entries(value).every(
        ([k, row]) => k.trim() !== "" && validDraft(d[k] ?? sample, row, key),
      );
    }
    default:
      return value !== null;
  }
}

/** The words of a "words" setting from a typed text: one per line or separated by commas. */
export function parseWords(text: string): string[] {
  return text
    .split(/[\n,]+/)
    .map((w) => w.trim())
    .filter(Boolean);
}

/** "7, 30, 90" -> [7, 30, 90]; `null` when one part is not a number. */
export function parseNumbers(text: string): number[] | null {
  const parts = text
    .split(/[\s,;]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const nums = parts.map(Number);
  return nums.every(Number.isFinite) ? nums : null;
}

/** A typed number: "" or "1e" -> null, "0,5" -> 0.5 (a French comma). */
export function parseNumber(text: string, integer: boolean): number | null {
  const t = text.trim().replace(",", ".");
  if (t === "" || !/^-?\d*(?:\.\d+)?$/.test(t) || t === "-" || t === ".") return null;
  const n = Number(t);
  if (!Number.isFinite(n)) return null;
  return integer && !Number.isInteger(n) ? null : n;
}

/** JSON typed in a box; `undefined` when it does not parse. */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}
