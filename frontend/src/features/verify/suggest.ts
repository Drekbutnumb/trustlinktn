import { detect, type LinkPlatform } from "@/lib/scan";

export interface RecentStore {
  url: string;
  name: string;
  handle: string | null;
  tier: string;
}

export interface CarrierName {
  code: string;
  name: string;
}

export type Suggestion =
  | { id: string; group: "check"; kind: "store"; platform: LinkPlatform; value: string }
  | { id: string; group: "check"; kind: "phone"; value: string; display: string }
  | { id: string; group: "company"; code: string; name: string }
  | { id: string; group: "recent"; store: RecentStore };

export type SuggestionGroup =
  | { key: "check" | "company" | "recent"; items: Suggestion[] }
  | { key: "notHere"; query: string }
  | { key: "tip" };

export interface Suggestions {
  groups: SuggestionGroup[];
  choices: Suggestion[];
}

export const RECENT_MAX = 5;
export const COMPANY_MIN_CHARS = 3;

export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function matchCarriers(query: string, carriers: readonly CarrierName[]): CarrierName[] {
  const q = fold(query);
  if (q.replace(/ /g, "").length < COMPANY_MIN_CHARS) return [];
  const glued = q.replace(/ /g, "");
  return carriers
    .filter((c) => {
      const name = fold(c.name);
      const nameGlued = name.replace(/ /g, "");
      return (
        name.includes(q) ||
        nameGlued.includes(glued) ||
        (nameGlued.length >= COMPANY_MIN_CHARS && glued.includes(nameGlued)) ||
        fold(c.code) === q
      );
    })
    .slice(0, 3);
}

export function matchRecent(query: string, recent: readonly RecentStore[]): RecentStore[] {
  const q = fold(query);
  const rows = q
    ? recent.filter((r) => fold(`${r.name} ${r.handle ?? ""} ${r.url}`).includes(q))
    : recent;
  return rows.slice(0, RECENT_MAX);
}

export function suggest(
  query: string,
  recent: readonly RecentStore[],
  carriers: readonly CarrierName[],
): Suggestions {
  const q = query.trim();
  const found = q ? detect(q, "buyer") : null;
  const groups: SuggestionGroup[] = [];

  if (found && found.kind === "link") {
    groups.push({
      key: "check",
      items: [
        {
          id: "check",
          group: "check",
          kind: "store",
          platform: found.platform as LinkPlatform,
          value: found.value,
        },
      ],
    });
  } else if (found && found.kind === "phone") {
    groups.push({
      key: "check",
      items: [
        { id: "check", group: "check", kind: "phone", value: found.value, display: found.display },
      ],
    });
  } else if (found) {
    const companies = matchCarriers(q, carriers);
    if (companies.length > 0) {
      groups.push({
        key: "company",
        items: companies.map((c) => ({
          id: `company-${c.code}`,
          group: "company" as const,
          code: c.code,
          name: c.name,
        })),
      });
    } else groups.push({ key: "notHere", query: q });
  }

  const mine = matchRecent(q, recent);
  if (mine.length > 0) {
    groups.push({
      key: "recent",
      items: mine.map((store, i) => ({ id: `recent-${i}`, group: "recent" as const, store })),
    });
  }
  if (!q) groups.push({ key: "tip" });

  const choices = groups.flatMap((g) => ("items" in g ? g.items : []));
  return { groups, choices };
}

export function recentStores(
  checks: {
    followed: readonly {
      store: { url: string; name: string; handle: string | null };
      tier: string;
    }[];
    recent: readonly {
      store: { url: string; name: string; handle: string | null };
      tier: string;
    }[];
  } | null,
): RecentStore[] {
  if (!checks) return [];
  const seen = new Set<string>();
  const out: RecentStore[] = [];
  for (const c of [...checks.followed, ...checks.recent]) {
    if (seen.has(c.store.url)) continue;
    seen.add(c.store.url);
    out.push({ url: c.store.url, name: c.store.name, handle: c.store.handle, tier: c.tier });
  }
  return out;
}
