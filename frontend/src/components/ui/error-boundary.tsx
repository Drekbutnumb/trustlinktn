"use client";

import { TriangleAlert } from "lucide-react";
import * as React from "react";

import { isApiError } from "@/lib/api/errors";
import { reportWebError } from "@/lib/report-error";
import { cn } from "@/lib/utils";

import { Button } from "./button";
import { EmptyState, type EmptyStateProps } from "./empty-state";

export interface ErrorFallbackRenderProps {
  error: Error;
  reset: () => void;
}

export interface ErrorBoundaryProps {
  children?: React.ReactNode;
  fallback: React.ReactNode | ((props: ErrorFallbackRenderProps) => React.ReactNode);
  onError?: (error: Error, info: React.ErrorInfo) => void;
  resetKeys?: readonly unknown[];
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
    reportWebError("boundary", error);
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
  retryLabel?: React.ReactNode;
  onRetry?: () => void;
  actions?: React.ReactNode;
  error?: Error | null;
  icon?: React.ReactNode;
  referenceLabel?: React.ReactNode;
}

export function ErrorFallback({
  title,
  text,
  retryLabel,
  onRetry,
  actions,
  error,
  icon,
  referenceLabel,
  className,
  ...props
}: ErrorFallbackProps) {
  const showDetails = process.env.NODE_ENV !== "production" && error?.message;
  const reference = referenceLabel && isApiError(error) ? error.requestId : null;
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
      {reference ? (
        <p data-slot="error-reference" className="m-0 font-mono text-[11.5px] text-muted">
          {referenceLabel} <span dir="ltr">{reference}</span>
        </p>
      ) : null}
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
