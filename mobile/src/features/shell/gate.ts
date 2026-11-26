import type { AuthStatus } from "@/lib/auth/session";
import { ROUTES } from "@/lib/routes";

const OPEN_WITHOUT_ACCOUNT: ReadonlySet<string> = new Set(["", "sign-in", "sign-up", "+not-found"]);

export function gateTarget(status: AuthStatus, firstSegment: string | undefined): string | null {
  if (status !== "signed_out") return null;
  if (OPEN_WITHOUT_ACCOUNT.has(firstSegment ?? "")) return null;
  return ROUTES.signIn;
}

export function entryTarget(status: AuthStatus): string | null {
  if (status === "unknown") return null;
  return status === "signed_in" ? "/(tabs)/home" : ROUTES.signIn;
}
