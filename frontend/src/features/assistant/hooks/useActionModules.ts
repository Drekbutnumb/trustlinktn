"use client";

import { useMemo } from "react";

import { useCommunityReference } from "@/lib/api";

import type { ActionModules } from "../data";

export function useActionModules(): ActionModules {
  const communities = useCommunityReference().module === "on";
  return useMemo(() => ({ communities }), [communities]);
}
