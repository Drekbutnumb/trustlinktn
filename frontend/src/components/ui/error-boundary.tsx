"use client";

import { TriangleAlert } from "lucide-react";
import * as React from "react";

import { cn } from "@/lib/utils";

import { Button } from "./button";
import { EmptyState, type EmptyStateProps } from "./empty-state";

/**
 * ErrorBoundary — catches a render error below it and shows a fallback instead of
 * unmounting the whole page (a console widget, a feed, the assistant panel).
 * Route-level errors are handled by `src/app/[locale]/error.tsx` (Next's own
 * boundary); this one is for smaller islands.
 *
 *   <ErrorBoundary
 *     fallback={({ reset }) => (
 *       <ErrorFallback title={t("errors.generic.title")} text={t("errors.generic.text")}
 *                      retryLabel={t("common.actions.retry")} onRetry={reset} />
 *     )}
 *     resetKeys={[storeUrl]}
 *   >
 *     <ScanConsole />
 *   </ErrorBoundary>
 */
export interface ErrorFallbackRenderProps {
  error: Error;
  /** Clears the error and renders the children again. */
  reset: () => void;
}

export interface ErrorBoundaryProps {
  children?: React.ReactNode;
  fallback: React.ReactNode | ((props: ErrorFallbackRenderProps) => React.ReactNode);
  /** Log / report; called once per error with React's component stack. */
  onError?: (error: Error, info: React.ErrorInfo) => void;
  /** When any of these values changes the boundary resets by itself (new route params, a new id). */
  resetKeys?: readonly unknown[];
  /** Called after `reset()` (manual or through `resetKeys`). */
  onReset?: () => void;
}

interface ErrorBoundaryState {
  error: Error | null;
}

function keysChanged(a: readonly unknown[] = [], b: readonly unknown[] = []): boolean {
  return a.length !== b.length || a.some((value, index) => !Object.is(value, b[index]));
}

function toError(value: unknown): Error {
  if (value instanceof Error) return value;
  return new Error(typeof value === "string" ? value : "Unknown error", { cause: value });
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { error: toError(error) };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    this.props.onError?.(error, info);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.error !== null && keysChanged(prevProps.resetKeys, this.props.resetKeys)) {
      this.reset();
    }
  }

  reset = () => {
    this.setState({ error: null });
    this.props.onReset?.();
  };

  render() {
    const { error } = this.state;
    if (error === null) return this.props.children;
    const { fallback } = this.props;
    return typeof fallback === "function" ? fallback({ error, reset: this.reset }) : fallback;
  }
}

export interface ErrorFallbackProps extends Omit<
  EmptyStateProps,
  "title" | "text" | "action" | "icon"
> {
  title: React.ReactNode;
  text?: React.ReactNode;
  /** Shows a primary "retry" button (`t("common.actions.retry")`) that calls `onRetry`. */
  retryLabel?: React.ReactNode;
  onRetry?: () => void;
  /** Extra actions (a "back home" link, a "reload" button). */
  actions?: React.ReactNode;
  /** The caught error; its message is shown in mono, in development builds only. */
  error?: Error | null;
  icon?: React.ReactNode;
}

/**
 * The default fallback: an `EmptyState` with a warning icon, the generic error
 * copy from the messages and a retry button. Never shows the error text to
 * visitors in production (Next's server errors are opaque anyway).
 */
export function ErrorFallback({
  title,
  text,
  retryLabel,
  onRetry,
  actions,
  error,
  icon,
  className,
  ...props
}: ErrorFallbackProps) {
  const showDetails = process.env.NODE_ENV !== "production" && error?.message;
  return (
    <EmptyState
      role="alert"
      icon={icon ?? <TriangleAlert strokeWidth={2.2} />}
      title={title}
      text={text}
      className={cn("border-red-line", className)}
      action={
        retryLabel || actions ? (
          <>
            {retryLabel ? (
              <Button variant="primary" size="lg" onClick={onRetry} data-slot="error-retry">
                {retryLabel}
              </Button>
            ) : null}
            {actions}
          </>
        ) : undefined
      }
      {...props}
    >
      {showDetails ? (
        <pre
          data-slot="error-details"
          className="m-0 max-w-full overflow-x-auto rounded-sm border border-line2 bg-input px-3 py-2 text-start font-mono text-[11.5px] leading-[1.5] whitespace-pre-wrap text-faint"
        >
          {error?.name}: {error?.message}
        </pre>
      ) : null}
    </EmptyState>
  );
}
