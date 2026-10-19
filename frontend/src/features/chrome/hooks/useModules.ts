"use client";

import { useMemo } from "react";

import { useCommunityReference } from "@/lib/api";

import type { ChromeModules } from "../nav";

export function useModules(): ChromeModules {
  const communities = useCommunityReference().module;
  return useMemo(() => ({ communities }), [communities]);
}
