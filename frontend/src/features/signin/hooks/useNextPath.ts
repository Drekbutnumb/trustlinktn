"use client";

import { useSyncExternalStore } from "react";

import { NEXT_PARAM } from "@/lib/auth/guard";

import { nextPath } from "../components/card/logic";

function subscribe(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

const readNext = () => new URLSearchParams(window.location.search).get(NEXT_PARAM);
const noNext = () => null;

export function useNextPath(): string | null {
  return nextPath(useSyncExternalStore(subscribe, readNext, noNext));
}
