"use client";

import { useTranslations } from "next-intl";

import { Chip, Icon, Mono, Tooltip } from "@/components/ui";
import { Link } from "@/i18n";
import { cn } from "@/lib/utils";

import type { QueueItem, QueueStage } from "../api";
import { ageLevel, AGE_TONE, badgesOf, isKnown, shortId, waitingSince } from "../data";
import { useNow } from "../hooks";
import { useLabels, When } from "./bits";

/** The start edge of a row says how long it waits (tokens). */
const AGE_EDGE = {
  fresh: "border-s-transparent",
  warn: "border-s-warn-text",
  late: "border-s-red",
} as const;

/**
 * One claim of a queue: its number, type and age, its title, the facts of the filing, then the
 * badges the API gives (fast-track, reused evidence, label words found, failed checks...).
 */
export function QueueRow({
  item,
  stage,
  href,
  open,
  cursor,
  onPick,
}: {
  item: QueueItem;
  stage: QueueStage;
  href: string;
  open: boolean;
  cursor: boolean;
  onPick: (id: string) => void;
}) {
  const t = useTranslations("modClaims");
  const labels = useLabels();
  const now = useNow();
  const c = item.claim;
  const since = waitingSince(item, stage);
  const level = ageLevel(since, now);
  const type = labels.type(c.type);
  return (
    <li>
      <Link
        href={href}
        scroll={false}
        onClick={() => onPick(c.id)}
        aria-current={open ? "page" : undefined}
        data-row-id={c.id}
        data-cursor={cursor ? "true" : undefined}
        className={cn(
          "relative block border-0 border-s-[3px] border-b border-b-line2 px-3.5 py-3 text-text no-underline outline-none",
          AGE_EDGE[level],
          open ? "bg-panel2" : "hover:bg-panel2/60",
          cursor && !open && "bg-panel2/40 shadow-[inset_0_0_0_1px_var(--line-hi)]",
          "focus-visible:shadow-[inset_0_0_0_2px_var(--red)]",
        )}
        data-testid="mod-claims-row"
      >
        <span className="flex items-center gap-2">
          <Mono className="text-[11px] font-bold text-text">{c.case_number ?? shortId(c.id)}</Mono>
          <span className="min-w-0 truncate font-mono text-[10px] tracking-[0.08em] text-faint uppercase">
            {type ?? t("list.unclassified")}
          </span>
          <span className="flex-1" />
          <span className={cn("inline-flex shrink-0 items-center gap-1", AGE_TONE[level])}>
            <Icon name="clock" size={11} />
            <When at={since} className={AGE_TONE[level]} />
          </span>
        </span>
        <span className="mt-1 line-clamp-2 text-[13.5px] leading-snug font-bold">{c.title}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-muted">
          {c.amount ? (
            <Mono>
              {c.amount} {c.currency}
            </Mono>
          ) : null}
          {c.platform ? <span>{labels.platform(c.platform)}</span> : null}
          <span className="inline-flex items-center gap-1">
            <Icon name="image" size={11} />
            {t("list.evidence", { n: item.evidence_count })}
          </span>
          {isKnown("directions", c.direction) ? (
            <span>
              {t(`codes.directions.${c.direction}` as "codes.directions.buyer_to_seller")}
            </span>
          ) : null}
        </span>
        <Badges item={item} />
      </Link>
    </li>
  );
}

function Badges({ item }: { item: QueueItem }) {
  const t = useTranslations("modClaims");
  const checks = useTranslations("modClaims.codes.checks");
  const badges = badgesOf(item);
  if (!badges.length) return null;
  return (
    <span className="mt-2 flex flex-wrap gap-1" data-testid="mod-claims-badges">
      {badges.map(({ def, n }) => {
        const chip = (
          <Chip key={def.id} variant={def.tone} className="gap-1" data-testid={`badge-${def.id}`}>
            <Icon name={def.icon} size={11} />
            {t(`badges.${def.id}` as "badges.reused", { n })}
            {def.id === "fast_track" && item.fast_track.ai_confidence != null ? (
              <Mono className="text-[10px] opacity-80">
                {Math.round(item.fast_track.ai_confidence * 100)} %
              </Mono>
            ) : null}
          </Chip>
        );
        if (def.id === "ai_failed")
          return (
            <Tooltip
              key={def.id}
              content={item.ai_failed_checks
                .map((code) => (checks.has(code as never) ? checks(code as never) : code))
                .join(" · ")}
            >
              {chip}
            </Tooltip>
          );
        if (def.id === "more_evidence" && item.more_evidence_note)
          return (
            <Tooltip key={def.id} content={item.more_evidence_note}>
              {chip}
            </Tooltip>
          );
        return chip;
      })}
    </span>
  );
}
