"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { MOD_TINT_VAR } from "@/features/shell";
import { useRouter } from "@/i18n";

import { GROUPS, QUEUES, sectionHref, stepIndex } from "../data";
import { type QueueSlots, useShortcuts } from "../hooks";
import { SectionHead } from "./parts";
import { QueueTile } from "./QueueTile";

/**
 * Every queue as a tile, in the frame's four colour groups (decide, members, commerce, platform).
 * J / K moves between the tiles, Enter opens the queue, O its oldest item.
 */
export function QueueBoard({ slots, now }: { slots: QueueSlots; now: number }) {
  const t = useTranslations("modOverview");
  const router = useRouter();
  const [active, setActive] = useState(-1);
  const tiles = useRef<(HTMLElement | null)[]>([]);

  const focus = (i: number) => {
    setActive(i);
    const el = tiles.current[i];
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "nearest" });
  };

  useShortcuts((action, e) => {
    if (action === "next" || action === "prev") {
      e.preventDefault();
      focus(stepIndex(active, action === "next" ? 1 : -1, QUEUES.length));
      return;
    }
    const q = QUEUES[active];
    if (!q) return;
    if (action === "open") {
      e.preventDefault();
      router.push(sectionHref(q.section, "part" in q ? q.part : undefined));
    } else if (action === "oldest") {
      const slot = slots[q.id];
      const oldest = slot?.state === "ready" ? slot.data.head[0] : undefined;
      if (oldest) {
        e.preventDefault();
        router.push(oldest.href);
      }
    }
  });

  return (
    <div className="flex flex-col gap-6" data-testid="queue-board">
      {GROUPS.map((g) => {
        const queues = QUEUES.filter((q) => q.group === g);
        const waiting = queues.reduce((n, q) => {
          const s = slots[q.id];
          return n + (s?.state === "ready" && q.waitsOn === "staff" ? s.data.count : 0);
        }, 0);
        return (
          <section key={g} aria-labelledby={`group-${g}`} data-testid={`queue-group-${g}`}>
            <SectionHead
              id={`group-${g}`}
              label={t(`groups.${g}`)}
              count={waiting || undefined}
              color={MOD_TINT_VAR[g]}
            />
            <div className="mt-3 grid grid-cols-2 gap-2.5 max-[760px]:grid-cols-1 min-[1500px]:grid-cols-3">
              {queues.map((q) => {
                const i = QUEUES.indexOf(q);
                return (
                  <QueueTile
                    key={q.id}
                    ref={(el) => {
                      tiles.current[i] = el;
                    }}
                    queue={q}
                    slot={slots[q.id]}
                    now={now}
                    active={i === active}
                    onPick={() => setActive(i)}
                  />
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
