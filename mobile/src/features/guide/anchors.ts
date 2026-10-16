/**
 * The parts the guide lights up on the phone (contract section 3): a screen puts
 * `useGuideAnchor("<anchor>")`'s props on the part (`ref` + `onLayout`), the `anchor` of the step in
 * data.ts (the website's `data-guide`). The parts register here; the guide measures the one it
 * shows (`measureInWindow`).
 *
 * Tabs and screens under the one in front stay mounted: only a part of the screen in front counts
 * (`useIsFocused`), and of those the last one mounted. A part out of view is brought in by its
 * screen when it says how (`reveal`: a long list scrolls to it); in the browser build it scrolls
 * into view by itself.
 */
import { useIsFocused } from "expo-router";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { LayoutChangeEvent, View } from "react-native";

export interface AnchorEntry {
  id: number;
  anchor: string;
  view: View | null;
  /** Its screen is the one in front. */
  focused: boolean;
  /** Its last size (`onLayout`): a part with no size is not shown. */
  width: number;
  height: number;
  /**
   * Brings the part into view (its screen's list scrolls to it); `false` when its screen has no
   * way to (the guide then does what it can).
   */
  reveal: () => boolean;
}

export interface AnchorRegistry {
  add(entry: Omit<AnchorEntry, "id">): number;
  update(id: number, patch: Partial<Omit<AnchorEntry, "id" | "anchor">>): void;
  remove(id: number): void;
  get(id: number): AnchorEntry | null;
  /** The part to light for `anchor`: on the screen in front, with a size, the last mounted. */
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

/** The app's parts. */
export const anchors = createAnchorRegistry();

/**
 * The part once it is there (a screen still loading its list): looks at every change of the
 * registry and every 200 ms, gives up after `timeout` ms with `null` (or at once when `cancelled`).
 */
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

/** `useIsFocused`, or always `true` where the router is mocked without it (a test). */
const useFocus: () => boolean = typeof useIsFocused === "function" ? useIsFocused : () => true;

/** Whether the screen is in front; `true` outside a navigator (a test, a sheet's own tree). */
function useFocusedSafe(): boolean {
  try {
    return useFocus();
  } catch {
    return true;
  }
}

export interface GuideAnchorOptions {
  /** Brings the part into view when the guide shows it (a long list scrolls to it). */
  reveal?: () => void;
}

export interface GuideAnchorProps {
  ref: (view: View | null) => void;
  onLayout: (event: LayoutChangeEvent) => void;
  /** Android keeps the view (a view without style may be flattened away and not measured). */
  collapsable: false;
}

/**
 * The props of the part a step lights up: `<View {...useGuideAnchor("check-box")}>…</View>`.
 * A component that has its own `onLayout` calls the returned one from it.
 */
export function useGuideAnchor(anchor: string, options?: GuideAnchorOptions): GuideAnchorProps {
  return useAnchorIn(anchors, anchor, options);
}

/** `useGuideAnchor` on a given registry (tests). */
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
  // the latest values, for the registry (declared first: they run before the one that registers)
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
