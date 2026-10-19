import type { IconName } from "@/components/ui/icons";
import { apiOrigin } from "@/lib/config";
import type { ThemeColors } from "@/theme";

export const TINTS = ["sable", "terracotta", "olive", "ocean", "prune", "ardoise"] as const;
export type TintCode = (typeof TINTS)[number];

export function tintOf(seed: string): TintCode {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length]!;
}

export function tintTokens(code: TintCode): { hi: keyof ThemeColors; deep: keyof ThemeColors } {
  const cap = code.charAt(0).toUpperCase() + code.slice(1);
  return { hi: `tint${cap}` as keyof ThemeColors, deep: `tint${cap}Deep` as keyof ThemeColors };
}

export const CATEGORY_ICONS: Record<string, IconName> = {
  fashion: "dress",
  beauty: "sparkles",
  home: "box",
  electronics: "phone",
  food_craft: "bag",
  kids: "star",
  books: "clipboard",
};

export const categoryIcon = (code: string | null | undefined): IconName =>
  (code && CATEGORY_ICONS[code]) || "tag";

export function mediaUrl(
  url: string | null | undefined,
  origin: string = apiOrigin(),
): string | null {
  if (!url) return null;
  if (/^(https?:|data:|blob:|file:)/i.test(url)) return url;
  return `${origin.replace(/\/+$/, "")}/${url.replace(/^\/+/, "")}`;
}
