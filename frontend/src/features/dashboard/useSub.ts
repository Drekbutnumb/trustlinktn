"use client";

import { useSearchParams } from "next/navigation";

import { subOf } from "@/features/shell";
import { usePathname, useRouter } from "@/i18n";

/** The section of a "Ma boutique" tab, kept in the address (`?sub=`) so a link can open it. */
export function useSub(tab: "delivery" | "reputation" | "settings" | "analysis" | "market") {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const sub = subOf(tab, params.get("sub"));
  const setSub = (s: string) => router.replace(`${pathname}?sub=${s}`, { scroll: false });
  return { sub, setSub };
}
