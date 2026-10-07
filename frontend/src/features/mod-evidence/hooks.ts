"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError } from "@/lib/api";

import { getReview, listToReview, type QueueItem, type Review } from "./api";
import { actionOf, OWN_ERRORS, PARTS, type Part, type ShortcutAction } from "./data";

/** A key press meant for a field (the page's keys stay quiet while one is typed in). */
function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.tagName !== "string") return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}

/**
 * The page's keys (`SHORTCUTS` in data.ts): one listener on the window, quiet while a field has
 * the focus, a dialog is open or a modifier is held. `onPart` gets the digits 1..4.
 */
export function useKeys(
  handlers: Partial<Record<ShortcutAction, () => void>>,
  options: { enabled?: boolean; onPart?: (part: Part) => void } = {},
) {
  const ref = useRef({ handlers, onPart: options.onPart });
  useEffect(() => {
    ref.current = { handlers, onPart: options.onPart };
  });
  const enabled = options.enabled ?? true;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (typing(e.target) || document.querySelector('[aria-modal="true"]')) return;
      const digit = Number(e.key);
      if (Number.isInteger(digit) && digit >= 1 && digit <= PARTS.length) {
        if (!ref.current.onPart) return;
        e.preventDefault();
        ref.current.onPart(PARTS[digit - 1]!);
        return;
      }
      const action = actionOf(e.key);
      if (!action) return;
      // Enter on a button or a link keeps its own meaning
      if (action === "open" && (e.target as HTMLElement | null)?.closest?.("button, a")) return;
      const run = ref.current.handlers[action];
      if (!run) return;
      e.preventDefault();
      run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}

type OwnError = (typeof OWN_ERRORS)[number];
const isOwnError = (code: string): code is OwnError =>
  (OWN_ERRORS as readonly string[]).includes(code);

/** The words of an API error: this page's own for its codes, else the app's, else a generic line. */
export function useErrorText() {
  const t = useTranslations("modEvidence.errors");
  const codes = useTranslations("errors.codes");
  return useCallback(
    (error: unknown): string => {
      const code = error instanceof ApiError ? error.code : "network_error";
      // each code of OWN_ERRORS has its words under modEvidence.errors (read by the code)
      if (isOwnError(code)) return t(code);
      if (codes.has(code as "forbidden")) return codes(code as "forbidden");
      return t("generic");
    },
    [t, codes],
  );
}

/** The queue (oldest first, as the API sends it); `reload()` asks again without blanking it. */
export function useQueue(enabled: boolean, limit: number) {
  const [state, setState] = useState<{ items: QueueItem[] | null; error: unknown }>({
    items: null,
    error: null,
  });
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const c = new AbortController();
    listToReview(limit, c.signal).then(
      (items) => setState({ items, error: null }),
      (error) => {
        if (!c.signal.aborted) setState((s) => ({ items: s.items, error }));
      },
    );
    return () => c.abort();
  }, [enabled, limit, round]);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  return { ...state, reload };
}

/**
 * One opened file. The API logs each opening (the original is shown), so the page opens a file
 * only when asked and keeps it while it changes it in place (`update`). A new `fresh` value (the
 * queue saw its processing end) asks for it again.
 */
export function useReview(id: string | null, enabled: boolean, fresh = "") {
  const [state, setState] = useState<{ id: string; review: Review | null; error: unknown } | null>(
    null,
  );
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!id || !enabled) return;
    const c = new AbortController();
    getReview(id, c.signal).then(
      (review) => setState({ id, review, error: null }),
      (error) => {
        if (!c.signal.aborted) setState({ id, review: null, error });
      },
    );
    return () => c.abort();
  }, [id, enabled, round, fresh]);
  const mine = state && state.id === id ? state : null;
  const update = useCallback(
    (change: (review: Review) => Review) =>
      setState((s) => (s?.review ? { ...s, review: change(s.review) } : s)),
    [],
  );
  const reload = useCallback(() => setRound((n) => n + 1), []);
  return {
    review: mine?.review ?? null,
    error: mine?.error ?? null,
    loading: !!id && !mine,
    update,
    reload,
  };
}
