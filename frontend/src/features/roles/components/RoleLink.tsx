"use client";

import type { ReactNode } from "react";

import { Link } from "@/i18n/navigation";
import { useAuth } from "@/lib/auth";

import type { RoleHref } from "../data";

type RoleLinkProps = {
  href: RoleHref;
  signedInHref?: RoleHref;
  className?: string;
  children: ReactNode;
};

export function RoleLink({ href, signedInHref, className, children }: RoleLinkProps) {
  const { isSignedIn } = useAuth();
  return (
    <Link href={isSignedIn && signedInHref ? signedInHref : href} className={className}>
      {children}
    </Link>
  );
}
