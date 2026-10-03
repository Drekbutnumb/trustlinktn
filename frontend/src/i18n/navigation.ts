import { createNavigation } from "next-intl/navigation";
import { createElement, type ComponentProps } from "react";

import { isBuiltRoute } from "@/lib/routes";

import { LinkPendingReporter } from "./LinkPendingReporter";
import { routing } from "./routing";

const {
  Link: IntlLink,
  redirect,
  permanentRedirect,
  usePathname,
  useRouter,
  getPathname,
} = createNavigation(routing);

export { redirect, permanentRedirect, usePathname, useRouter, getPathname };

export type LinkProps = ComponentProps<typeof IntlLink>;

/**
 * Locale-aware navigation. Always use these instead of `next/link` / `next/navigation`:
 * `<Link href="/sign-in">` becomes `/sign-in`, `/ar/sign-in` or `/en/sign-in` depending on the
 * current locale, and `usePathname()` returns the path without the locale prefix.
 *
 * `Link` is next-intl's link plus an invisible `LinkPendingReporter` after its children: the
 * red scan line of the layout (`NavigationPendingLine`) runs while one of them is pending.
 * No hook here, so server components render it too; the ref goes through to the `<a>`.
 */
export function Link({ children, ...props }: LinkProps) {
  const prefetch = props.prefetch ?? prefetchFor(props.href);
  return createElement(
    IntlLink,
    { ...props, prefetch },
    children,
    createElement(LinkPendingReporter),
  );
}

/**
 * Whether a link prefetches by default: not when it points at an app page that does not exist
 * yet. Those answer the branded 404 through the `[...rest]` catch-all, and Next 16 (production)
 * prefetches a path of two or more segments there again and again, without end (seen on
 * `/settings/tickets`: thousands of requests a second). A built page keeps Next's default.
 * Paths with a dynamic part (`/stores/<slug>`) count as built once `BUILT_ROUTES` lists them.
 */
export function prefetchFor(href: LinkProps["href"]): false | undefined {
  const raw = typeof href === "string" ? href : href.pathname;
  if (!raw || !raw.startsWith("/")) return undefined; // external, or relative: Next decides
  const path = raw.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  return isBuiltRoute(path) ? undefined : false;
}
