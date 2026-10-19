import { usePathname } from "expo-router";
import { useEffect } from "react";

import { reportClientError, type ClientErrorContext } from "@/lib/api/client-errors";

type Handler = (error: unknown, isFatal?: boolean) => void;

export interface ErrorUtilsLike {
  getGlobalHandler(): Handler;
  setGlobalHandler(handler: Handler): void;
}

export const APP_BUILD = process.env.EXPO_PUBLIC_BUILD_ID ?? "app";

let currentPath: string | null = null;
let installed = false;

export function notePath(pathname: string | null): void {
  currentPath = pathname;
}

export function reportAppError(context: ClientErrorContext, error: unknown): void {
  void reportClientError({
    source: "app",
    context,
    error,
    pathname: currentPath,
    build: APP_BUILD,
  });
}

function globalErrorUtils(): ErrorUtilsLike | undefined {
  return (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
}

export function installGlobalErrorReports(
  utils: ErrorUtilsLike | null = globalErrorUtils() ?? null,
): boolean {
  if (installed || !utils) return false;
  const previous = utils.getGlobalHandler();
  utils.setGlobalHandler((error, isFatal) => {
    reportAppError("app_global", error);
    previous(error, isFatal);
  });
  installed = true;
  return true;
}

export function resetGlobalErrorReports(): void {
  installed = false;
  currentPath = null;
}

export function useErrorReports(): void {
  const pathname = usePathname();
  useEffect(() => {
    notePath(pathname);
  }, [pathname]);
  useEffect(() => {
    installGlobalErrorReports();
  }, []);
}
