"use client";

import type { ReactNode } from "react";

import { usePathname } from "@/i18n/navigation";

export function HideOnRoutes({
  routes,
  children,
}: {
  routes: readonly string[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  return routes.includes(pathname) ? null : children;
}
