"use client";

import type { ReactNode } from "react";

import { LoadFailure } from "@/lib/load";

import { useSessionRestore } from "./provider";
import { useAuth } from "./store";

export function SessionGate({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const { failure, retry } = useSessionRestore();
  if (status === "unknown" && failure)
    return (
      <main id="main" className="flex min-w-0 flex-1 flex-col items-center px-4 py-16">
        <LoadFailure error={failure} onRetry={retry} className="w-full max-w-md" size="lg" />
      </main>
    );
  return <>{children}</>;
}
