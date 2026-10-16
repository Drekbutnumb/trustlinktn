"use client";

import { Fragment, useState, type ReactNode } from "react";

import { usePresentValue } from "./usePresence";

export interface PresenceProps<T> {
  /** The layer is open while this is set (`true`, or the value it opens with: a preset, an id). */
  when: T | null | undefined | false;
  /** The layer, drawn with the value it opened with (kept while it closes). */
  children: (value: T) => ReactNode;
  /** The box around it (`display: contents`): a `span` inside a phrasing parent. */
  as?: "div" | "span";
}

/**
 * `usePresence` for a layer drawn by its own component (`{preset ? <TicketWindow …/> : null}`):
 *
 *   <Presence when={preset}>{(p) => <TicketWindow preset={p} onClose={close} />}</Presence>
 *
 * The layer stays on screen with its last value while its window classes play their exit, inside
 * a `display: contents` box that carries `data-presence` (it draws no box of its own: positions,
 * grids and stacking stay the layer's own). A new value while open goes to the same layer (the
 * next product in the product window); opened again, even while it closes, the layer starts
 * afresh (its state too), as when it unmounted at once. A portalled layer puts this inside its
 * portal. `when` must be a stable value (state), not an object made again at every render.
 */
export function Presence<T>({ when, children, as: Tag = "div" }: PresenceProps<T>) {
  const open = when !== null && when !== undefined && when !== false;
  const [wasOpen, setWasOpen] = useState(open);
  const [round, setRound] = useState(0);
  // Adjusting state while rendering (no effect): a new round each time it opens.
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
