"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const SEP = "␟";

/**
 * One API read tied to a key (an id, the filters): `data` stays while the same key reads again
 * (`reload()`, or a new `version` such as the page's refresh round) and is dropped when the key
 * changes; `loading` is derived (no state is set inside the effect itself).
 */
export function useLoad<T>(
  key: string | null,
  fetcher: (signal: AbortSignal) => Promise<T>,
  version: number = 0,
) {
  const [round, setRound] = useState(0);
  const full = key === null ? null : `${key}${SEP}${round}:${version}`;
  const [state, setState] = useState<{ key: string; data: T | null; error: unknown }>({
    key: "",
    data: null,
    error: null,
  });
  const ref = useRef(fetcher);
  useEffect(() => {
    ref.current = fetcher;
  });
  useEffect(() => {
    if (full === null) return;
    const c = new AbortController();
    const base = full.split(SEP)[0];
    ref.current(c.signal).then(
      (data) => setState({ key: full, data, error: null }),
      (error: unknown) => {
        if (c.signal.aborted) return;
        setState((s) => ({ key: full, data: s.key.split(SEP)[0] === base ? s.data : null, error }));
      },
    );
    return () => c.abort();
  }, [full]);
  const sameKey = key !== null && state.key.split(SEP)[0] === key;
  const reload = useCallback(() => setRound((n) => n + 1), []);
  const replace = useCallback(
    (data: T) => setState((s) => ({ key: s.key, data, error: null })),
    [],
  );
  return {
    data: sameKey ? state.data : null,
    error: state.key === full ? state.error : null,
    loading: full !== null && state.key !== full,
    reload,
    replace,
  };
}
