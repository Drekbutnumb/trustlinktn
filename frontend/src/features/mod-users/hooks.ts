"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { ApiError } from "@/lib/api";

import { getAccount, listAppeals } from "./api";
import {
  actionOf,
  parseRecent,
  pushRecent,
  recentKey,
  type Account,
  type RecentAccount,
  type ShortcutAction,
  type StaffAppeal,
} from "./data";

/* ---------------------------------------------------------------- recent accounts */

// A per-viewer convenience: kept in this browser only (localStorage may throw or be empty in a
// private window, so memory is the source of truth and storage a best-effort copy).
const EMPTY: RecentAccount[] = [];
const memory = new Map<string, RecentAccount[]>();
const listeners = new Set<() => void>();

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function readRecent(key: string): RecentAccount[] {
  if (!memory.has(key)) memory.set(key, parseRecent(readStorage(key)));
  return memory.get(key) ?? EMPTY;
}

function writeRecent(key: string, rows: RecentAccount[]): void {
  memory.set(key, rows);
  try {
    if (rows.length) window.localStorage.setItem(key, JSON.stringify(rows));
    else window.localStorage.removeItem(key);
  } catch {
    // storage blocked: the list lives until the tab closes
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key && memory.has(e.key)) {
      memory.set(e.key, parseRecent(e.newValue));
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The accounts this moderator opened lately, newest first, and how to add / forget them. */
export function useRecent(viewerId: string | null | undefined) {
  const key = viewerId ? recentKey(viewerId) : null;
  const rows = useSyncExternalStore(
    subscribe,
    () => (key ? readRecent(key) : EMPTY),
    () => EMPTY,
  );
  const remember = useCallback(
    (a: Account) => {
      if (!key) return;
      writeRecent(
        key,
        pushRecent(readRecent(key), {
          id: a.id,
          name: a.display_name,
          role: a.role,
          status: a.status,
          at: Date.now(),
        }),
      );
    },
    [key],
  );
  const forget = useCallback(() => {
    if (key) writeRecent(key, []);
  }, [key]);
  return { rows, remember, forget };
}

/* ---------------------------------------------------------------- one account */

type Loaded = { key: string; account?: Account; error?: unknown };

/**
 * The account (`GET /moderation/users/{id}`, or the admin view for an admin). While it reloads
 * after a decision the last answer stays on screen; `replace` puts in an answer the API already gave
 * (the role change returns the account).
 */
export function useAccount(id: string, asAdmin: boolean) {
  const [round, setRound] = useState(0);
  const [res, setRes] = useState<Loaded | null>(null);
  const key = `${id}|${asAdmin}|${round}`;
  useEffect(() => {
    const c = new AbortController();
    getAccount(id, asAdmin, c.signal).then(
      (account) => setRes({ key, account }),
      (error: unknown) => {
        if (!c.signal.aborted) setRes({ key, error });
      },
    );
    return () => c.abort();
  }, [id, asAdmin, key]);
  const current = res?.key === key ? res : null;
  const sameAccount = res?.account?.id === id ? res.account : undefined;
  const reload = useCallback(() => setRound((n) => n + 1), []);
  const replace = useCallback((account: Account) => setRes({ key, account }), [key]);
  return {
    account: current?.account ?? sameAccount,
    error: current?.error ?? null,
    loading: !current,
    reload,
    replace,
  };
}

/* ---------------------------------------------------------------- appeals queue */

/** The appeals this viewer can decide (`GET /moderation/appeals`); null while loading. */
export function useAppeals() {
  const [round, setRound] = useState(0);
  const [res, setRes] = useState<{ round: number; rows: StaffAppeal[]; failed: boolean } | null>(
    null,
  );
  useEffect(() => {
    const c = new AbortController();
    listAppeals(c.signal).then(
      (rows) => setRes({ round, rows, failed: false }),
      () => {
        if (!c.signal.aborted) setRes({ round, rows: [], failed: true });
      },
    );
    return () => c.abort();
  }, [round]);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  return { appeals: res?.rows ?? null, failed: res?.failed ?? false, reload };
}

/* ---------------------------------------------------------------- keyboard */

function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable ||
    target.closest("[contenteditable='true']") !== null
  );
}

/**
 * One key per action (data.ts SHORTCUTS): nothing happens while typing in a field, with Ctrl /
 * Alt / Cmd held, or while a dialog is open (the dialog owns the keyboard then).
 */
export function useShortcuts(
  handlers: Partial<Record<ShortcutAction, () => void>>,
  enabled = true,
): void {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      if (document.querySelector("[aria-modal='true']")) return;
      const action = actionOf(e.key);
      const run = action ? ref.current[action] : undefined;
      if (!run) return;
      // Enter on a focused button or link keeps its own meaning
      if (
        e.key === "Enter" &&
        e.target instanceof HTMLElement &&
        e.target.closest("button, a, [role='button']")
      )
        return;
      e.preventDefault();
      run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}

/* ---------------------------------------------------------------- errors */

/** Codes of this area the shared `errors.codes` words do not have (their words: modUsers.errors). */
const OWN_ERROR_CODES = [
  "self_sanction",
  "already_lifted",
  "account_not_deleted",
  "phone_already_free",
  "reason_required",
  "last_admin",
  "invalid_role",
] as const;

/**
 * The words of an API error: this area's own codes, then the app's `errors.codes`; a plain 403
 * says "réservé aux administrateurs" (the admin calls), anything else a short generic line.
 */
export function useErrorText(): (err: unknown) => string {
  const t = useTranslations("modUsers.errors");
  const codes = useTranslations("errors.codes");
  return useCallback(
    (err: unknown) => {
      if (err instanceof ApiError) {
        if ((OWN_ERROR_CODES as readonly string[]).includes(err.code))
          return t(err.code as (typeof OWN_ERROR_CODES)[number]);
        if (err.status === 403 && err.code === "forbidden") return t("adminOnly");
        if (codes.has(err.code as never)) return codes(err.code as never);
        if (err.status === 0) return t("network");
      }
      return t("generic");
    },
    [t, codes],
  );
}

/** True when the API said the call is for admins only. */
export function isAdminOnlyError(err: unknown): boolean {
  return err instanceof ApiError && err.status === 403 && err.is("forbidden", "admin_only");
}
