"use client";

import * as React from "react";

import { ErrorFallback } from "./error-boundary";

export type LoadStatus = "loading" | "error" | "ready";

export interface LoadStateProps {
  status: LoadStatus;
  skeleton?: React.ReactNode;
  children?: React.ReactNode;
  title: React.ReactNode;
  text?: React.ReactNode;
  retryLabel: React.ReactNode;
  onRetry: () => void;
  className?: string;
  size?: "sm" | "md" | "lg";
}

export function LoadState({
  status,
  skeleton = null,
  children = null,
  title,
  text,
  retryLabel,
  onRetry,
  className,
  size = "md",
}: LoadStateProps) {
  if (status === "loading") return <>{skeleton}</>;
  if (status === "error")
    return (
      <ErrorFallback
        data-slot="load-error"
        className={className}
        size={size}
        title={title}
        text={text}
        retryLabel={retryLabel}
        onRetry={onRetry}
      />
    );
  return <>{children}</>;
}
