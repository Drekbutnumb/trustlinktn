import type { IconName } from "@/components/ui";
import { moderationHref, ROUTES } from "@/lib/routes";

export type ModSection =
  | "overview"
  | "claims"
  | "evidence"
  | "appeals"
  | "tickets"
  | "users"
  | "community"
  | "market"
  | "reviews"
  | "stores"
  | "identity"
  | "buyerReports"
  | "ai"
  | "system";

/** The colour groups of the tabs, as in "Ma boutique": decide, people, commerce, the platform. */
export type ModTint = "red" | "amber" | "blue" | "mint";

/**
 * The moderator's sections, in order, in their colour groups (adding one = one entry). `iconOnly`:
 * the tab shows its icon and keeps its name for screen readers and the tooltip (the overview is
 * the section's home: twelve named tabs do not fit a 1440 px screen with their counts).
 */
export const MOD_SECTIONS: readonly {
  id: ModSection;
  icon: IconName;
  tint: ModTint;
  iconOnly?: boolean;
}[] = [
  { id: "overview", icon: "home", tint: "red", iconOnly: true },
  { id: "claims", icon: "claims", tint: "red" },
  { id: "evidence", icon: "image", tint: "red" },
  { id: "appeals", icon: "scale", tint: "red" },
  { id: "tickets", icon: "flag", tint: "amber" },
  { id: "users", icon: "users", tint: "amber" },
  { id: "identity", icon: "chain", tint: "amber" },
  { id: "community", icon: "bubbles", tint: "amber" },
  { id: "market", icon: "tag", tint: "blue" },
  { id: "reviews", icon: "star", tint: "blue" },
  { id: "stores", icon: "storefront", tint: "blue" },
  { id: "buyerReports", icon: "shield", tint: "blue" },
  { id: "ai", icon: "sparkles", tint: "mint" },
  { id: "system", icon: "sliders", tint: "mint" },
];

export const MOD_TINT_VAR: Record<ModTint, string> = {
  red: "var(--red-text)",
  amber: "var(--warn-text)",
  blue: "var(--step-blue)",
  mint: "var(--green)",
};

/** A moderator or an admin (the API refuses everyone else; the pages say so instead of failing). */
export function isStaff(role: string | null | undefined): boolean {
  return role === "moderator" || role === "admin";
}

type SectionPath = Parameters<typeof moderationHref>[0];

/** The sections whose address is not their id (an id is a message key: one word). */
const SECTION_PATHS: Partial<Record<ModSection, SectionPath>> = {
  buyerReports: "buyer-reports",
};

export function modSectionHref(id: ModSection): string {
  if (id === "overview") return ROUTES.moderation;
  return moderationHref(SECTION_PATHS[id] ?? (id as SectionPath));
}

/** The tabs that carry a count (what waits for a moderator there); the others never do. */
export const COUNTED = [
  "claims",
  "appeals",
  "tickets",
  "identity",
  "buyerReports",
  "system",
] as const satisfies readonly ModSection[];
export type CountedSection = (typeof COUNTED)[number];

export function isCounted(id: ModSection): id is CountedSection {
  return (COUNTED as readonly ModSection[]).includes(id);
}

/** A tab's count as written in its pill ("99+" past 99); null = no pill. */
export function pillText(n: number | null | undefined): string | null {
  if (n == null || !Number.isFinite(n) || n <= 0) return null;
  return n > 99 ? "99+" : String(Math.floor(n));
}

/** The 40 px toolbar of every moderator page: one key per action. */
export const TOOLBAR_KEYS = { refresh: "r", help: "?" } as const;

/** A key press that belongs to a page (not typed in a field, no modifier, no window open). */
export function isPageKey(
  e: Pick<KeyboardEvent, "ctrlKey" | "metaKey" | "altKey" | "defaultPrevented" | "target">,
): boolean {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return false;
  const el = e.target;
  if (el && typeof (el as HTMLElement).closest === "function") {
    const node = el as HTMLElement;
    if (node.isContentEditable || node.closest("input, textarea, select")) return false;
  }
  if (typeof document !== "undefined") {
    const layer = document.querySelector(
      '[role="dialog"]:not([data-mod-help]), [role="alertdialog"], [aria-modal="true"]',
    );
    if (layer) return false;
  }
  return true;
}

/**
 * What the account lookup of the toolbar was given: an account id opens the account; a phone
 * number goes to the API's search (administrators); anything else is neither.
 */
export type LookupInput = { kind: "id"; id: string } | { kind: "phone"; phone: string } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function readLookup(raw: string): LookupInput {
  const text = raw.trim();
  if (!text) return null;
  if (UUID.test(text)) return { kind: "id", id: text.toLowerCase() };
  const digits = text.replace(/\D/g, "");
  if (/^\+?[\d\s().-]+$/.test(text) && digits.length >= 6 && digits.length <= 15)
    return { kind: "phone", phone: text };
  return null;
}
