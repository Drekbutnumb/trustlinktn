"use client";

import { useCallback, useSyncExternalStore } from "react";

import { ApiError } from "@/lib/api";

import { listVerdicts, putVerdict, type FindingRef, type Verdict } from "./api";
import { findingKey, nextVerdict, verdictMap, type Pressed } from "./data";

const FRESH_MS = 60_000;

interface Entry {
  verdicts: Map<string, Verdict>;
  status: "idle" | "loading" | "ready" | "error" | "absent";
  loadedAt: number;
  busy: Set<string>;
  version: number;
  listeners: Set<() => void>;
}

const entries = new Map<string, Entry>();

function entryOf(claimId: string): Entry {
  let e = entries.get(claimId);
  if (!e) {
    e = {
      verdicts: new Map(),
      status: "idle",
      loadedAt: 0,
      busy: new Set(),
      version: 0,
      listeners: new Set(),
    };
    entries.set(claimId, e);
  }
  return e;
}

function emit(e: Entry) {
  e.version += 1;
  e.listeners.forEach((l) => l());
}

function load(claimId: string, e: Entry) {
  e.status = "loading";
  emit(e);
  listVerdicts(claimId).then(
    (rows) => {
      e.verdicts = verdictMap(rows);
      e.status = "ready";
      e.loadedAt = Date.now();
      emit(e);
    },
    (err: unknown) => {
      e.status = err instanceof ApiError && err.status === 404 ? "absent" : "error";
      e.loadedAt = Date.now();
      emit(e);
    },
  );
}

function subscribe(claimId: string, listener: () => void): () => void {
  const e = entryOf(claimId);
  e.listeners.add(listener);
  const stale =
    e.status === "idle" || (e.status !== "loading" && Date.now() - e.loadedAt > FRESH_MS);
  if (stale && e.listeners.size === 1) load(claimId, e);
  return () => {
    e.listeners.delete(listener);
  };
}

export async function judge(claimId: string, finding: FindingRef, pressed: Pressed): Promise<void> {
  const e = entryOf(claimId);
  const key = findingKey(finding);
  const before = e.verdicts.get(key) ?? null;
  const verdict = nextVerdict(before, pressed);
  e.busy.add(key);
  if (verdict === "cleared") e.verdicts.delete(key);
  else e.verdicts.set(key, verdict);
  emit(e);
  try {
    await putVerdict(claimId, finding, verdict);
  } catch (err) {
    if (before) e.verdicts.set(key, before);
    else e.verdicts.delete(key);
    throw err;
  } finally {
    e.busy.delete(key);
    emit(e);
  }
}

export function useFindingVerdict(claimId: string, finding: FindingRef) {
  const key = findingKey(finding);
  const sub = useCallback((l: () => void) => subscribe(claimId, l), [claimId]);
  const snap = useCallback(() => entryOf(claimId).version, [claimId]);
  useSyncExternalStore(sub, snap, () => 0);
  const e = entryOf(claimId);
  return {
    verdict: e.verdicts.get(key) ?? null,
    busy: e.busy.has(key),
    ready: e.status === "ready" || e.status === "error",
    absent: e.status === "absent",
  };
}
