import { createNavigation } from "next-intl/navigation";
import { createElement, type ComponentProps } from "react";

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
  return createElement(IntlLink, props, children, createElement(LinkPendingReporter));
}
