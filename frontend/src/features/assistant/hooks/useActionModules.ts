"use client";

import { useMemo } from "react";

import { useCommunityReference } from "@/lib/api";

import type { ActionModules } from "../data";

/**
 * Which switchable modules are on, for the action buttons (`actionHref(route, modules)`):
 * feature-detected like the header's links (api map intro). `GET /community/reference` is
 * the app's shared once-per-session probe, so this adds no request of its own; a button
 * to the communities shows only once that probe said the module is there (404 = hidden).
 */
export function useActionModules(): ActionModules {
  const communities = useCommunityReference().module === "on";
  return useMemo(() => ({ communities }), [communities]);
}
