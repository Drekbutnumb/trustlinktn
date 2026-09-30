import { createNavigation } from "next-intl/navigation";

import { routing } from "./routing";

/**
 * Locale-aware navigation. Always use these instead of `next/link` / `next/navigation`:
 * `<Link href="/sign-in">` becomes `/sign-in`, `/ar/sign-in` or `/en/sign-in` depending on the
 * current locale, and `usePathname()` returns the path without the locale prefix.
 */
export const { Link, redirect, permanentRedirect, usePathname, useRouter, getPathname } =
  createNavigation(routing);
