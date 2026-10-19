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

export function Link({ children, ...props }: LinkProps) {
  const prefetch = props.prefetch ?? prefetchFor(props.href);
  return createElement(
    IntlLink,
    { ...props, prefetch },
    children,
    createElement(LinkPendingReporter),
  );
}

export function prefetchFor(href: LinkProps["href"]): false | undefined {
  const raw = typeof href === "string" ? href : href.pathname;
  if (!raw || !raw.startsWith("/")) return undefined;
  const path = raw.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  return isBuiltRoute(path) ? undefined : false;
}
