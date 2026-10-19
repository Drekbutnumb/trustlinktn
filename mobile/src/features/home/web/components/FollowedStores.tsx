"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { useMe } from "@/lib/api";

import { followStore } from "../api";
import { getFollowedStoreIds } from "../feed-api";

interface FollowedStores {
  ids: ReadonlySet<string>;
  follow: ((profileId: string, on: boolean) => Promise<void>) | null;
}

const EMPTY: ReadonlySet<string> = new Set();
const Context = createContext<FollowedStores>({ ids: EMPTY, follow: null });

export function FollowedStoresProvider({ children }: { children: ReactNode }) {
  const { isSignedIn } = useMe();
  const [ids, setIds] = useState<ReadonlySet<string>>(EMPTY);
  const local = useRef(new Map<string, boolean>());

  useEffect(() => {
    if (!isSignedIn) return;
    const controller = new AbortController();
    getFollowedStoreIds(controller.signal).then(
      (loaded) => {
        for (const [id, on] of local.current) {
          if (on) loaded.add(id);
          else loaded.delete(id);
        }
        setIds(loaded);
      },
      () => undefined,
    );
    return () => controller.abort();
  }, [isSignedIn]);

  const follow = useCallback(async (profileId: string, on: boolean) => {
    const flip = (want: boolean) => {
      local.current.set(profileId, want);
      setIds((prev) => {
        const next = new Set(prev);
        if (want) next.add(profileId);
        else next.delete(profileId);
        return next;
      });
    };
    flip(on);
    try {
      await followStore(profileId, on);
    } catch (error) {
      flip(!on);
      throw error;
    }
  }, []);

  const value = useMemo<FollowedStores>(
    () => ({ ids: isSignedIn ? ids : EMPTY, follow: isSignedIn ? follow : null }),
    [ids, isSignedIn, follow],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useFollowedStores(): FollowedStores {
  return useContext(Context);
}
