"use client";

import { useEffect, useMemo, type ReactNode } from "react";

import { usePathname, useRouter } from "@/i18n/navigation";
import { useMe } from "@/lib/api/hooks";
import { ROUTES } from "@/lib/routes";

import { useAuth } from "./store";

export const SIGN_IN_PATH = ROUTES.signIn;
export const NEXT_PARAM = "next";

export interface AuthRequirement {
  roles?: readonly string[];
  verifiedStore?: boolean;
  carrier?: boolean;
}

export type GuardState = "restoring" | "signed_out" | "loading" | "denied" | "allowed";

export interface UseRequireAuthOptions {
  redirect?: boolean;
  signInPath?: string;
}

export interface RequireAuthResult {
  readonly state: GuardState;
  readonly isAllowed: boolean;
  readonly isChecking: boolean;
  readonly user: ReturnType<typeof useMe>["me"];
  readonly signInHref: string;
}

export function safeNextPath(value: string | null | undefined): string {
  if (!value) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  if (/[\u0000-\u001f]/.test(value)) return "/";
  return value;
}

export function signInHref(next: string, signInPath: string = SIGN_IN_PATH): string {
  const safe = safeNextPath(next);
  return safe === "/" ? signInPath : `${signInPath}?${NEXT_PARAM}=${encodeURIComponent(safe)}`;
}

function meetsRequirement(
  me: NonNullable<ReturnType<typeof useMe>["me"]>,
  requirement: AuthRequirement,
): boolean {
  if (requirement.roles && !requirement.roles.includes(me.role)) return false;
  if (requirement.verifiedStore && !me.verified_store) return false;
  if (requirement.carrier && me.represented_carriers.length === 0) return false;
  return true;
}

function needsProfile(requirement: AuthRequirement): boolean {
  return Boolean(requirement.roles || requirement.verifiedStore || requirement.carrier);
}

export function useRequireAuth(
  requirement: AuthRequirement = {},
  options: UseRequireAuthOptions = {},
): RequireAuthResult {
  const { redirect = true, signInPath = SIGN_IN_PATH } = options;
  const auth = useAuth();
  const { me } = useMe();
  const router = useRouter();
  const pathname = usePathname();

  const state: GuardState = (() => {
    if (auth.status === "unknown") return "restoring";
    if (auth.status === "signed_out") return "signed_out";
    if (!needsProfile(requirement)) return "allowed";
    if (!me) return "loading";
    return meetsRequirement(me, requirement) ? "allowed" : "denied";
  })();

  const href = useMemo(() => {
    const search = typeof window === "undefined" ? "" : window.location.search;
    return signInHref(`${pathname}${search}`, signInPath);
  }, [pathname, signInPath]);

  useEffect(() => {
    if (!redirect || state !== "signed_out") return;
    router.replace(signInHref(`${pathname}${window.location.search}`, signInPath));
  }, [redirect, state, router, pathname, signInPath]);

  return {
    state,
    isAllowed: state === "allowed",
    isChecking: state === "restoring" || state === "loading",
    user: me,
    signInHref: href,
  };
}

export interface RequireAuthProps extends AuthRequirement, UseRequireAuthOptions {
  children: ReactNode;
  fallback?: ReactNode;
  denied?: ReactNode;
}

export function RequireAuth({
  children,
  fallback = null,
  denied = null,
  roles,
  verifiedStore,
  carrier,
  redirect,
  signInPath,
}: RequireAuthProps) {
  const requirement = useMemo(
    () => ({ roles, verifiedStore, carrier }),
    [roles, verifiedStore, carrier],
  );
  const { state } = useRequireAuth(requirement, { redirect, signInPath });
  if (state === "allowed") return <>{children}</>;
  if (state === "denied") return <>{denied}</>;
  if (state === "signed_out") return null;
  return <>{fallback}</>;
}
