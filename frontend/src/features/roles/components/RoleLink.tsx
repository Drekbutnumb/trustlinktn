"use client";

import type { ReactNode } from "react";

import { Link } from "@/i18n/navigation";
import { useAuth } from "@/lib/auth";

import type { RoleHref } from "../data";

type RoleLinkProps = {
  href: RoleHref;
  /** Where the link goes once signed in (e.g. the number check instead of the sign-in page). */
  signedInHref?: RoleHref;
  className?: string;
  children: ReactNode;
};

/** A role card's link: follows the session when the card has a signed-in destination. */
export function RoleLink({ href, signedInHref, className, children }: RoleLinkProps) {
  const { isSignedIn } = useAuth();
  return (
    <Link href={isSignedIn && signedInHref ? signedInHref : href} className={className}>
      {children}
    </Link>
  );
}
