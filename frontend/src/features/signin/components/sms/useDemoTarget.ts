"use client";

import { useEffect, useRef } from "react";

import type { OnDemoTarget } from "./types";

export function useDemoTarget(
  onDemoTarget: OnDemoTarget,
  phone: string | null,
  fillCode: ((code: string) => void) | null,
): void {
  const callback = useRef(onDemoTarget);
  useEffect(() => {
    callback.current = onDemoTarget;
  });
  useEffect(() => {
    callback.current({ phone, fillCode });
  }, [phone, fillCode]);
  useEffect(() => () => callback.current({ phone: null, fillCode: null }), []);
}
