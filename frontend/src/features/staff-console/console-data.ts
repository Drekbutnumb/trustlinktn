import type { IconName } from "@/components/ui";
import { moderationHref, ROUTES } from "@/lib/routes";

import {
  isAdminSection,
  MOD_SECTIONS,
  modSectionHref,
  type ModSection,
  type ModTint,
} from "./sections";

export type NavGroupId = "decide" | "members" | "commerce" | "admin";

export interface NavGroup {
  id: NavGroupId;
  tint: ModTint;
  adminOnly?: boolean;
  sections: readonly ModSection[];
}

export const NAV_HOME: ModSection = "overview";

export const NAV_GROUPS: readonly NavGroup[] = [
  { id: "decide", tint: "red", sections: ["claims", "evidence", "appeals"] },
  { id: "members", tint: "amber", sections: ["tickets", "users", "identity", "community"] },
  { id: "commerce", tint: "blue", sections: ["market", "reviews", "stores", "buyerReports"] },
  { id: "admin", tint: "mint", adminOnly: true, sections: ["staff", "ai", "system"] },
];

export type StaffRank = "admin" | "moderator";

export function rankOf(role: string | null | undefined): StaffRank | null {
  if (role === "admin" || role === "moderator") return role;
  return null;
}

export function navGroupsFor(rank: StaffRank | null): NavGroup[] {
  return NAV_GROUPS.filter((g) => !g.adminOnly || rank === "admin");
}

export function sectionVisible(id: ModSection, rank: StaffRank | null): boolean {
  return !isAdminSection(id) || rank === "admin";
}

export function currentSection(pathname: string): ModSection | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === modSectionHref(NAV_HOME)) return NAV_HOME;
  for (const s of MOD_SECTIONS) {
    if (s.id === NAV_HOME) continue;
    const href = modSectionHref(s.id);
    if (path === href || path.startsWith(`${href}/`)) return s.id;
  }
  return null;
}

export const STAFF_OPEN_PREFIXES = [
  ROUTES.stores,
  ROUTES.disputes,
  "/posts",
  "/profile",
  "/products",
] as const;

export const STAFF_CLOSED_PATHS: readonly string[] = [ROUTES.newClaim];

export function staffMayOpen(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (STAFF_CLOSED_PATHS.includes(path)) return false;
  return STAFF_OPEN_PREFIXES.some((prefix) => path.startsWith(`${prefix}/`));
}

export const CONSOLE_BARE_PATHS: readonly string[] = [ROUTES.consoleSignIn];

export function isBarePath(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, "") || "/";
  return CONSOLE_BARE_PATHS.includes(path);
}

export interface StaffAccess {
  email: string;
  nickname: string;
  display_name: string;
  role: string;
  email_code_on: boolean;
  email_code_on_at: string | null;
  password_changed_at: string | null;
  first_sign_in: boolean;
}

export type AccountMenuId = "access" | "signOut";

export interface AccountMenuItem {
  id: AccountMenuId;
  icon: IconName;
  href?: string;
}

export const ACCOUNT_MENU: readonly AccountMenuItem[] = [
  { id: "access", icon: "shield", href: ROUTES.consoleAccess },
  { id: "signOut", icon: "leave" },
];

export const AUDIT_HREF = `${moderationHref("system")}?part=audit`;
export const HEALTH_HREF = `${moderationHref("system")}?part=health`;

export function initialOf(name: string | null | undefined): string {
  const letter = (name ?? "").replace(/^@/, "").trim().charAt(0);
  return letter ? letter.toLocaleUpperCase("fr") : "";
}

export function staffNameOf(
  me: {
    display_name?: string | null;
    nickname?: string | null;
    email?: string | null;
  } | null,
): string {
  if (!me) return "";
  return me.display_name?.trim() || (me.nickname ? `@${me.nickname}` : "") || me.email || "";
}

export function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at <= 0) return email;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const shown = local.slice(0, Math.min(2, local.length));
  return `${shown}${"•".repeat(Math.max(2, local.length - shown.length))}@${domain}`;
}
