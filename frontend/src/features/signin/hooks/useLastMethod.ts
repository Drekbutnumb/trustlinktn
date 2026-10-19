"use client";

import { useCallback, useSyncExternalStore } from "react";

import { isSigninMethod, LAST_METHOD_KEY, type SigninMethod } from "../components/card/logic";

const listeners = new Set<() => void>();

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === LAST_METHOD_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function readLastMethod(): SigninMethod | null {
  try {
    const value = window.localStorage.getItem(LAST_METHOD_KEY);
    return isSigninMethod(value) ? value : null;
  } catch {
    return null;
  }
}

export function saveLastMethod(method: SigninMethod): void {
  try {
    window.localStorage.setItem(LAST_METHOD_KEY, method);
  } catch {}
  listeners.forEach((listener) => listener());
}

const noMethod = () => null;

export function useLastMethod(): [SigninMethod | null, (method: SigninMethod) => void] {
  const last = useSyncExternalStore(subscribe, readLastMethod, noMethod);
  const save = useCallback((method: SigninMethod) => saveLastMethod(method), []);
  return [last, save];
}
