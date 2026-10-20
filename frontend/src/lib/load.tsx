"use client";

import { useTranslations } from "next-intl";
import { useCallback, useMemo, useSyncExternalStore, type ReactNode } from "react";

import { ErrorFallback, LoadState, type LoadStatus } from "@/components/ui";
import { toApiError, type ApiError } from "@/lib/api/errors";
import { useResource } from "@/lib/api/hooks";
import { outage } from "@/lib/api/outage";
import { createResource } from "@/lib/api/resource";

export interface LoadResult<T> {
  readonly status: LoadStatus;
  readonly data: T | null;
  readonly error: ApiError | null;
  retry(): void;
}

export function useLoad<T>(load: () => Promise<T>, key: string | number = 0): LoadResult<T> {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const resource = useMemo(() => createResource(load), [key]);
  const state = useResource(resource);
  const retry = useCallback(() => {
    resource.reload().catch(() => undefined);
  }, [resource]);
  const status: LoadStatus =
    state.status === "ready" ? "ready" : state.status === "error" ? "error" : "loading";
  return { status, data: state.data, error: state.error, retry };
}

export function isTransient(error: unknown): boolean {
  const e = toApiError(error);
  return e.isNetworkError || e.isRateLimited || e.status === 0 || e.status >= 500;
}

export function useLoadWords(error: unknown) {
  const t = useTranslations("errors");
  const tActions = useTranslations("common.actions");
  const e = error ? toApiError(error) : null;
  return {
    title: t("generic.title"),
    text: e?.isRateLimited
      ? t("codes.rate_limited")
      : e?.isNetworkError || e?.status === 0
        ? t("network")
        : t("generic.text"),
    retryLabel: tActions("retry"),
  };
}

export function LoadFailure({
  error,
  onRetry,
  className,
  size = "md",
}: {
  error: unknown;
  onRetry: () => void;
  className?: string;
  size?: "sm" | "md" | "lg";
}) {
  const words = useLoadWords(error);
  return (
    <ErrorFallback
      data-slot="load-error"
      className={className}
      size={size}
      title={words.title}
      text={words.text}
      retryLabel={words.retryLabel}
      onRetry={onRetry}
    />
  );
}

export function useOutage(): ApiError | null {
  return useSyncExternalStore(outage.subscribe, outage.getSnapshot, outage.getServerSnapshot).error;
}

export function reloadPage(): void {
  outage.reset();
  window.location.reload();
}

export function OutageGate({ children }: { children: ReactNode }) {
  const down = useOutage();
  if (!down) return <>{children}</>;
  return <LoadFailure error={down} onRetry={reloadPage} />;
}

export function Loaded<T>({
  load,
  skeleton,
  children,
  className,
  size,
}: {
  load: Pick<LoadResult<T>, "status" | "error" | "retry">;
  skeleton?: ReactNode;
  children?: ReactNode;
  className?: string;
  size?: "sm" | "md" | "lg";
}) {
  const words = useLoadWords(load.error);
  return (
    <LoadState
      status={load.status}
      skeleton={skeleton}
      className={className}
      size={size}
      onRetry={load.retry}
      {...words}
    >
      {children}
    </LoadState>
  );
}
