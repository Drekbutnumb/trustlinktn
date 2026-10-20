import { reportClientError, type ClientErrorContext } from "@/lib/api/client-errors";

export const WEB_BUILD = process.env.NEXT_PUBLIC_BUILD_ID ?? process.env.NODE_ENV ?? "unknown";

export function reportWebError(context: ClientErrorContext, error: unknown): void {
  void reportClientError({
    source: "web",
    context,
    error,
    pathname: typeof window === "undefined" ? null : window.location.pathname,
    build: WEB_BUILD,
  });
}
