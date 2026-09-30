"use client";

import { useMemo } from "react";

import { useCommunityReference } from "@/lib/api";

import type { ChromeModules } from "../nav";

/**
 * The switchable modules the chrome links to, feature-detected (api map intro and
 * section 0, "App start"): `GET /community/reference` is fetched once per session and
 * shared by the header, the menu sheet and the tab bar. A 404 means the communities
 * module is off: its links are hidden, no error shown.
 */
export function useModules(): ChromeModules {
  const communities = useCommunityReference().module;
  return useMemo(() => ({ communities }), [communities]);
}
