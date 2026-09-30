"use client";

import type { ReactNode } from "react";

import { usePathname } from "@/i18n/navigation";

/** Renders its (server-rendered) children except on the given routes: the sign-in page has no footer. */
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
