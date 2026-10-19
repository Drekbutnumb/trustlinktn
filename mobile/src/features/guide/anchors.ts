import { useIsFocused } from "expo-router";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { LayoutChangeEvent, View } from "react-native";

export interface AnchorEntry {
  id: number;
  anchor: string;
  view: View | null;
  focused: boolean;
  width: number;
  height: number;
  reveal: () => boolean;
}

export interface AnchorRegistry {
  add(entry: Omit<AnchorEntry, "id">): number;
  update(id: number, patch: Partial<Omit<AnchorEntry, "id" | "anchor">>): void;
  remove(id: number): void;
  get(id: number): AnchorEntry | null;
  find(anchor: string): AnchorEntry | null;
  subscribe(listener: () => void): () => void;
}

export function createAnchorRegistry(): AnchorRegistry {
  const entries = new Map<number, AnchorEntry>();
  const listeners = new Set<() => void>();
  let next = 1;
  const emit = () => {
    for (const l of listeners) l();
  };
  return {
    add(entry) {
      const id = next++;
      entries.set(id, { ...entry, id });
      emit();
      return id;
    },
    update(id, patch) {
      const now = entries.get(id);
      if (!now) return;
      entries.set(id, { ...now, ...patch });
      emit();
    },
    remove(id) {
      if (entries.delete(id)) emit();
    },
    get: (id) => entries.get(id) ?? null,
    find(anchor) {
      let best: AnchorEntry | null = null;
      for (const e of entries.values()) {
        if (e.anchor !== anchor || !e.focused || !e.view) continue;
        if (e.width < 2 || e.height < 2) continue;
        if (!best || e.id > best.id) best = e;
      }
      return best;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const anchors = createAnchorRegistry();

export function waitForAnchor(
  registry: AnchorRegistry,
  anchor: string,
  timeout: number,
  cancelled: () => boolean,
): Promise<AnchorEntry | null> {
  const now = registry.find(anchor);
  if (now || cancelled()) return Promise.resolve(now);
  return new Promise((resolve) => {
    let done = false;
    const finish = (found: AnchorEntry | null) => {
      if (done) return;
      done = true;
      unsubscribe();
      clearInterval(poll);
      clearTimeout(limit);
      resolve(found);
    };
    const check = () => {
      if (cancelled()) return finish(null);
      const found = registry.find(anchor);
      if (found) finish(found);
    };
    const unsubscribe = registry.subscribe(check);
    const poll = setInterval(check, 200);
    const limit = setTimeout(() => finish(null), timeout);
  });
}

const useFocus: () => boolean = typeof useIsFocused === "function" ? useIsFocused : () => true;

function useFocusedSafe(): boolean {
  try {
    return useFocus();
  } catch {
    return true;
  }
}

export interface GuideAnchorOptions {
  reveal?: () => void;
}

export interface GuideAnchorProps {
  ref: (view: View | null) => void;
  onLayout: (event: LayoutChangeEvent) => void;
  collapsable: false;
}

export function useGuideAnchor(anchor: string, options?: GuideAnchorOptions): GuideAnchorProps {
  return useAnchorIn(anchors, anchor, options);
}

export function useAnchorIn(
  registry: AnchorRegistry,
  anchor: string,
  options?: GuideAnchorOptions,
): GuideAnchorProps {
  const focused = useFocusedSafe();
  const own = useRef<{ id: number | null; view: View | null; width: number; height: number }>({
    id: null,
    view: null,
    width: 0,
    height: 0,
  });
  const focusedRef = useRef(focused);
  const revealRef = useRef(options?.reveal);
  const reveal = options?.reveal;
  useEffect(() => {
    focusedRef.current = focused;
    revealRef.current = reveal;
  });

  useEffect(() => {
    const me = own.current;
    me.id = registry.add({
      anchor,
      view: me.view,
      focused: focusedRef.current,
      width: me.width,
      height: me.height,
      reveal: () => {
        const reveal = revealRef.current;
        if (!reveal) return false;
        reveal();
        return true;
      },
    });
    return () => {
      if (me.id !== null) registry.remove(me.id);
      me.id = null;
    };
  }, [registry, anchor]);

  useEffect(() => {
    if (own.current.id !== null) registry.update(own.current.id, { focused });
  }, [registry, focused]);

  const ref = useCallback(
    (view: View | null) => {
      own.current.view = view;
      if (own.current.id !== null) registry.update(own.current.id, { view });
    },
    [registry],
  );
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { width, height } = event.nativeEvent.layout;
      const me = own.current;
      if (Math.abs(me.width - width) < 0.5 && Math.abs(me.height - height) < 0.5) return;
      me.width = width;
      me.height = height;
      if (me.id !== null) registry.update(me.id, { width, height });
    },
    [registry],
  );
  return useMemo(() => ({ ref, onLayout, collapsable: false as const }), [ref, onLayout]);
}
