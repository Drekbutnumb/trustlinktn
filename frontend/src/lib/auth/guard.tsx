"use client";

/**
 * Sign-in gate for the account screens (api map sections 5-9).
 *
 * `useRequireAuth()` reads the session store; when the visitor is known to be
 * signed out it sends them to the sign-in page with `?next=<path>` so they come
 * back afterwards (api map 2.2: "go to sign-in, keep the page to come back").
 * With a `roles` / `verifiedStore` / `carrier` requirement it waits for `/me`
 * (menus come from it: `role`, `verified_store`, `represented_carriers`) and
 * answers `denied` instead of redirecting when the account lacks it.
 *
 * `next` only ever carries a path of this app (never a phone number or a lookup:
 * those travel in POST bodies) and is validated by `safeNextPath()` before use.
 *
 * TODO(auth): the sign-in route (`/sign-in`) is not built yet; SIGN_IN_PATH is
 * where the auth feature will put it.
 */
import { useEffect, useMemo, type ReactNode } from "react";

import { usePathname, useRouter } from "@/i18n/navigation";
import { useMe } from "@/lib/api/hooks";
import { ROUTES } from "@/lib/routes";

import { useAuth } from "./store";

export const SIGN_IN_PATH = ROUTES.signIn;
export const NEXT_PARAM = "next";

export interface AuthRequirement {
  /** Accepted `/me.role` values (`user`, `moderator`, `admin`); omitted = any signed-in account. */
  roles?: readonly string[];
  /** Needs `/me.verified_store` (store tools, buyer check). */
  verifiedStore?: boolean;
  /** Needs at least one `/me.represented_carriers` entry (company space). */
  carrier?: boolean;
}

export type GuardState =
  /** The refresh cookie may still restore a session (app start). */
  | "restoring"
  /** No session: the redirect to sign-in is on its way. */
  | "signed_out"
  /** Signed in, `/me` still loading (needed to check the requirement). */
  | "loading"
  /** Signed in, but the requirement is not met. */
  | "denied"
  | "allowed";

export interface UseRequireAuthOptions {
  /** Redirect to sign-in when signed out (default true). `false` = just report the state. */
  redirect?: boolean;
  /** Where to send signed-out visitors (default `SIGN_IN_PATH`). */
  signInPath?: string;
}

export interface RequireAuthResult {
  readonly state: GuardState;
  readonly isAllowed: boolean;
  /** `restoring` or `loading`: show a spinner / skeleton. */
  readonly isChecking: boolean;
  /** The `/me` profile when loaded. */
  readonly user: ReturnType<typeof useMe>["me"];
  /** The sign-in URL with `next=` set to the current page (for a manual link). */
  readonly signInHref: string;
}

/** `/claims?tab=open` -> a path the sign-in page may redirect back to; anything else -> "/". */
export function safeNextPath(value: string | null | undefined): string {
  if (!value) return "/";
  // Only same-app paths: one leading slash, no scheme, no protocol-relative `//host`.
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  if (/[\u0000-\u001f]/.test(value)) return "/";
  return value;
}

/** Builds `/sign-in?next=<path>` (the path is encoded once). */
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

  // The query string is read at redirect time (not through useSearchParams, which
  // would force a Suspense boundary on every guarded page).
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
  /** While the session restores or `/me` loads (a spinner, a skeleton). */
  fallback?: ReactNode;
  /** Signed in but the requirement is not met (an explanation, never a label). */
  denied?: ReactNode;
}

/**
 * Renders `children` for an allowed account, `fallback` while checking, `denied`
 * when the requirement fails, and nothing while a signed-out visitor is sent to
 * sign-in.
 *
 *   <RequireAuth roles={["moderator", "admin"]} fallback={<Spinner />} denied={<AdminOnly />}>
 *     <ModerationQueue />
 *   </RequireAuth>
 */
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
