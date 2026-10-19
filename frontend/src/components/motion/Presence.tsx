"use client";

import { Fragment, useState, type ReactNode } from "react";

import { usePresentValue } from "./usePresence";

export interface PresenceProps<T> {
  when: T | null | undefined | false;
  children: (value: T) => ReactNode;
  as?: "div" | "span";
}

export function Presence<T>({ when, children, as: Tag = "div" }: PresenceProps<T>) {
  const open = when !== null && when !== undefined && when !== false;
  const [wasOpen, setWasOpen] = useState(open);
  const [round, setRound] = useState(0);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setRound((n) => n + 1);
  }
  const presence = usePresentValue(when);
  const value = presence.value;
  if (!presence.mounted || value === undefined) return null;
  return (
    <Tag {...presence.props} data-slot="presence" className="contents">
      <Fragment key={round}>{children(value)}</Fragment>
    </Tag>
  );
}
