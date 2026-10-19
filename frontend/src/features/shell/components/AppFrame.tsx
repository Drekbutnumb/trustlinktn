"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

import { useCounters, useMe, type Counters } from "@/lib/api";
import { SessionGate } from "@/lib/auth/gate";

import type { AccountInfo } from "./AccountButton";
import { AppTabBar } from "./AppTabBar";
import { Rail } from "./Rail";
import type { FrameAudience } from "../data";
import { useStoreKind } from "./useStoreKind";
import { TicketProvider } from "../tickets/TicketWindow";

export interface FrameState {
  audience: FrameAudience;
  account: AccountInfo | null;
  counters: Counters | null;
  reloadCounters: () => void;
  restoring: boolean;
}

const FrameContext = createContext<FrameState | null>(null);

export function useFrame(): FrameState {
  const state = useContext(FrameContext);
  if (!state) throw new Error("useFrame() is used outside <AppFrame>");
  return state;
}

export function AppFrame({ children }: { children: ReactNode }) {
  const { me, isSignedIn, loading } = useMe();
  const { counters, reload } = useCounters();
  const storeKind = useStoreKind(me?.id ?? null, me?.verified_store === true);

  const state = useMemo<FrameState>(() => {
    const isStore = me?.account_type === "store" || me?.verified_store === true;
    const audience: FrameAudience = !isSignedIn ? "guest" : isStore ? "store" : "buyer";
    const account: AccountInfo | null =
      isSignedIn && me
        ? {
            nickname: me.nickname ? `@${me.nickname}` : (me.display_name ?? me.phone),
            handle: me.nickname || null,
            kind:
              me.role === "admin"
                ? "staffAdmin"
                : me.role === "moderator"
                  ? "staffModerator"
                  : !isStore
                    ? "buyer"
                    : me.verified_store
                      ? storeKind === "native"
                        ? "storeVerifiedHere"
                        : storeKind === "social"
                          ? "storeVerified"
                          : "storeAccount"
                      : "storeUnverified",
            staff: me.role === "moderator" || me.role === "admin",
          }
        : null;
    return {
      audience,
      account,
      counters,
      reloadCounters: () => {
        void reload().catch(() => {});
      },
      restoring: loading,
    };
  }, [me, isSignedIn, loading, counters, reload, storeKind]);

  return (
    <FrameContext.Provider value={state}>
      <TicketProvider>
        <div className="relative mx-auto box-border grid w-full max-w-[1340px] flex-1 grid-cols-[252px_minmax(0,1fr)] gap-9 px-8 max-[1180px]:grid-cols-[232px_minmax(0,1fr)] max-[1180px]:gap-7 max-[900px]:grid-cols-[72px_minmax(0,1fr)] max-[900px]:gap-[18px] max-[900px]:px-4 max-[640px]:grid-cols-[minmax(0,1fr)] max-[640px]:px-3 max-[640px]:pb-16">
          {state.restoring ? (
            <div aria-hidden="true" className="max-[640px]:hidden" />
          ) : (
            <Rail audience={state.audience} counters={counters} account={state.account} />
          )}
          <SessionGate>{children}</SessionGate>
        </div>
        {state.restoring ? null : <AppTabBar audience={state.audience} account={state.account} />}
      </TicketProvider>
    </FrameContext.Provider>
  );
}
