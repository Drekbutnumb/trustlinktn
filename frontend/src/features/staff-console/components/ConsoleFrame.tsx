"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { Skeleton } from "@/components/ui";
import { usePathname } from "@/i18n";
import { checkHealth, useMe, type Health } from "@/lib/api";
import { SessionGate } from "@/lib/auth/gate";
import { useRequireAuth } from "@/lib/auth/guard";
import { ROUTES } from "@/lib/routes";

import { useStaffAccess } from "../access-store";
import { isBarePath, rankOf, staffNameOf } from "../console-data";
import { ConsoleContext, type ConsoleState } from "../context";
import { useModCounts } from "../counts";
import { HEALTH_POLL_MS, healthState } from "../health";
import { NoAccess } from "./NoAccess";
import { Sidebar } from "./Sidebar";
import { TopStrip } from "./TopStrip";

export function ConsoleFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (isBarePath(pathname)) return <>{children}</>;
  return <Guarded>{children}</Guarded>;
}

function useHealth(enabled: boolean): Health | null {
  const [health, setHealth] = useState<Health | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const controller = new AbortController();
    const ask = () => {
      checkHealth({ signal: controller.signal }).then(
        (h) => {
          if (alive) setHealth(h);
        },
        () => {},
      );
    };
    ask();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") ask();
    }, HEALTH_POLL_MS);
    return () => {
      alive = false;
      controller.abort();
      window.clearInterval(id);
    };
  }, [enabled]);
  return health;
}

function Guarded({ children }: { children: ReactNode }) {
  const { state } = useRequireAuth({}, { signInPath: ROUTES.consoleSignIn });
  const { me } = useMe();
  const rank = rankOf(me?.role);
  const health = useHealth(state === "allowed" && rank !== null);
  const counts = useModCounts(undefined, me?.id ?? null, me?.role ?? null);
  const { access } = useStaffAccess(state === "allowed" && rank !== null);

  const value = useMemo<ConsoleState | null>(
    () =>
      me && rank
        ? { me, rank, name: staffNameOf(me), access, health: healthState(health) }
        : null,
    [me, rank, access, health],
  );

  if (state === "signed_out") return null;
  if (state === "restoring" || state === "loading" || !me) return <Restoring />;
  if (!value) return <NoAccess />;

  return (
    <ConsoleContext.Provider value={value}>
      <div className="flex min-h-svh flex-1 flex-col bg-bg" data-testid="console">
        <TopStrip name={value.name} rank={value.rank} access={access} health={value.health} />
        <div className="flex flex-1 items-stretch">
          <Sidebar name={value.name} rank={value.rank} access={access} counts={counts} />
          <SessionGate>
            <main
              id="main"
              className="min-w-0 flex-1 px-7 pt-6 pb-24 max-[900px]:px-4 max-[900px]:pt-4"
            >
              {children}
            </main>
          </SessionGate>
        </div>
      </div>
    </ConsoleContext.Provider>
  );
}

function Restoring() {
  const t = useTranslations("staffConsole");
  return (
    <div
      className="flex min-h-svh flex-1 flex-col bg-bg"
      aria-busy="true"
      aria-label={t("loading")}
      data-testid="console-restoring"
    >
      <div className="flex h-[54px] items-center gap-3 border-b border-line2 bg-header px-4">
        <Skeleton className="h-7 w-40" />
        <span className="flex-1" />
        <Skeleton className="h-8 w-28" />
        <Skeleton className="h-9 w-44" />
      </div>
      <div className="flex flex-1">
        <div className="flex w-[248px] flex-col gap-2 border-e border-line2 bg-paper p-2.5 max-[900px]:w-[64px]">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="mt-2 h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
        <SessionGate>
          <main id="main" className="min-w-0 flex-1 px-7 pt-6">
            <Skeleton className="h-9 w-72 max-w-full" />
          </main>
        </SessionGate>
      </div>
    </div>
  );
}
