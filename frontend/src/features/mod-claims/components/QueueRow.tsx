"use client";

import { useTranslations } from "next-intl";

import { Icon, Mono, Tooltip } from "@/components/ui";
import { Link } from "@/i18n";
import { cn } from "@/lib/utils";

import type { QueueItem, QueueStage } from "../api";
import { badgesOf, isKnown, isLate, shortId, waitingSince, type BadgeTone } from "../data";
import { useNow } from "../hooks";
import { LateWord, useLabels, When } from "./bits";

/**
 * A badge as an outline: the words stay in the text colour, the tone is only a dot or the icon's
 * colour (never a filled amber or green chip, never red).
 */
const BADGE_ICON_TONE: Record<BadgeTone, string> = {
  neutral: "text-muted",
  strong: "text-text",
  accent: "text-muted",
  green: "text-green",
  warn: "text-warn-text",
  faint: "text-faint",
};

/**
 * One claim of a queue: its number, type and how long it waits (muted; only "en retard" in red),
 * its title, the facts of the filing, then the badges the API gives (fast-track, reused evidence,
 * label words found, failed checks...). Only the open row has the red edge.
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
  const late = isLate(since, now);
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
        data-late={late ? "true" : undefined}
        className={cn(
          "relative block border-0 border-s-[3px] border-b border-b-line2 px-3.5 py-3 text-text no-underline outline-none",
          open ? "border-s-red bg-panel2" : "border-s-transparent hover:bg-panel2/60",
          cursor && !open && "bg-panel2/40 shadow-[inset_0_0_0_1px_var(--line-hi)]",
          "focus-visible:shadow-[inset_0_0_0_2px_var(--red)]",
        )}
        data-testid="mod-claims-row"
      >
        <span className="flex items-start gap-2">
          <Mono className="shrink-0 text-[11px] leading-[16px] font-bold text-text">
            {c.case_number ?? shortId(c.id)}
          </Mono>
          {/* the type wraps to a second line rather than being cut ("MAUVAISE TAILLE, CO…") */}
          <span className="min-w-0 flex-1 font-mono text-[10px] leading-[16px] tracking-[0.08em] [overflow-wrap:anywhere] text-faint uppercase">
            {type ?? t("list.unclassified")}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5 leading-[16px] text-muted">
            {late ? <LateWord /> : null}
            <When at={since} className="text-muted" />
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
          <span
            key={def.id}
            className="inline-flex h-5 shrink-0 items-center gap-1 rounded-xs border border-line px-1.5 text-[10.5px] leading-none font-bold whitespace-nowrap text-muted"
            data-testid={`badge-${def.id}`}
          >
            <Icon name={def.icon} size={11} className={BADGE_ICON_TONE[def.tone]} />
            {t(`badges.${def.id}` as "badges.reused", { n })}
            {def.id === "fast_track" && item.fast_track.ai_confidence != null ? (
              <Mono className="text-[10px] text-faint">
                {Math.round(item.fast_track.ai_confidence * 100)} %
              </Mono>
            ) : null}
          </span>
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
