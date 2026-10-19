"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type Loaded<T> =
  { status: "loading" } | { status: "done"; data: T } | { status: "failed"; error: unknown };

export type UseOnceResult<T> = Loaded<T> & {
  reload(): void;
  set(data: T): void;
};

interface Held<T> {
  key: string;
  round: number;
  value: Loaded<T>;
}

export function useOnce<T>(
  key: string | null,
  load: (key: string, signal?: AbortSignal) => Promise<T>,
): UseOnceResult<T> {
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  const pending = useRef<{ key: string; round: number; promise: Promise<T> } | null>(null);
  const [round, setRound] = useState(0);
  const [held, setHeld] = useState<Held<T> | null>(null);

  useEffect(() => {
    if (key === null) return;
    const same = pending.current?.key === key && pending.current.round === round;
    if (!same) pending.current = { key, round, promise: loadRef.current(key) };
    const mine = pending.current!;
    let live = true;
    mine.promise.then(
      (data) => {
        if (live) setHeld({ key, round, value: { status: "done", data } });
      },
      (error: unknown) => {
        if (live) setHeld({ key, round, value: { status: "failed", error } });
      },
    );
    return () => {
      live = false;
    };
  }, [key, round]);

  const reload = useCallback(() => setRound((r) => r + 1), []);
  const set = useCallback(
    (data: T) => {
      if (key !== null) setHeld({ key, round, value: { status: "done", data } });
    },
    [key, round],
  );

  const value: Loaded<T> =
    held && held.key === key && held.round === round ? held.value : { status: "loading" };
  return { ...value, reload, set };
}
