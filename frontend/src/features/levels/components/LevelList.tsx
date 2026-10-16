"use client";

import { useTranslations } from "next-intl";
import { Fragment } from "react";

import type { CSSVarStyle } from "@/components/brand";
import { useThresholds } from "@/lib/thresholds";
import { cn } from "@/lib/utils";

import {
  branchesOf,
  mainTiers,
  type BranchTier,
  type LevelTier,
  type LevelTierCode,
} from "../data";

export interface LevelListProps {
  resultCode: LevelTierCode | null;
  className?: string;
}

/** Column of the dots: 28 px, so the axis runs at 13 px from the start edge. */
const DOT_COLUMN = 28;
const AXIS_START = DOT_COLUMN / 2 - 1;
/** Row padding (8 px) + half the column: where a dot's centre sits in its row. */
const DOT_CENTER_Y = 8 + DOT_COLUMN / 2;
/** Branch rows are indented by one column; the connector curves across it. */
const CONNECTOR_WIDTH = DOT_COLUMN + 1;

/**
 * The same map as a vertical list for narrow screens (there is no hover on a
 * phone): each level with its count and explanation, branches indented under
 * the level they leave from with a slowly flowing dashed connector, the line
 * from grey to red running down to an arrow.
 */
export function LevelList({ resultCode, className }: LevelListProps) {
  const t = useTranslations("levels");

  return (
    <div data-layout="list" className={cn("flex flex-col", className)}>
      <span
        aria-hidden="true"
        className="text-[11px] tracking-[.06em] text-faint uppercase"
        style={{ paddingInlineStart: DOT_COLUMN + 12 }}
      >
        {t("axis.less")}
      </span>
      <div className="relative">
        <span
          aria-hidden="true"
          className="absolute bottom-0 w-[1.5px] bg-[linear-gradient(180deg,var(--line-hi),var(--red-hi))] opacity-85"
          style={{ insetInlineStart: AXIS_START, top: DOT_CENTER_Y }}
        />
        <svg
          aria-hidden="true"
          width={10}
          height={10}
          viewBox="0 0 10 10"
          className="absolute bottom-0 fill-red-hi opacity-85"
          style={{ insetInlineStart: AXIS_START - 4 }}
        >
          <polygon points="0,0 10,0 5,10" />
        </svg>
        <ol aria-label={t("title")} className="relative flex flex-col pb-[46px]">
          {mainTiers.map((tier) => (
            <Fragment key={tier.code}>
              <ListItem tier={tier} result={resultCode === tier.code} />
              {branchesOf(tier.code).map((branch) => (
                <ListItem key={branch.code} tier={branch} result={resultCode === branch.code} />
              ))}
            </Fragment>
          ))}
        </ol>
      </div>
      <span
        aria-hidden="true"
        className="pt-2 text-[11px] tracking-[.06em] text-faint uppercase"
        style={{ paddingInlineStart: DOT_COLUMN + 12 }}
      >
        {t("axis.more")}
      </span>
    </div>
  );
}

function ListItem({ tier, result }: { tier: LevelTier; result: boolean }) {
  const t = useTranslations("levels");
  const tTiers = useTranslations("tiers");
  // "≥ {minReporters} indépendants": the setting of the moment (GET /reference)
  const thresholds = useThresholds();
  const branch = tier.kind === "branch";
  const style: CSSVarStyle = { "--tier-color": `var(${tier.color})` };

  return (
    <li
      data-tier={tier.code}
      data-result={result ? "true" : undefined}
      className={cn("relative flex gap-3 py-2", branch && "ms-7")}
      style={style}
    >
      {branch && <BranchConnector tier={tier} />}
      <span
        aria-hidden="true"
        className="relative flex shrink-0 items-center justify-center"
        style={{ width: DOT_COLUMN, height: DOT_COLUMN }}
      >
        <span
          className={cn(
            "absolute h-6 w-6 rounded-full bg-(--tier-color)",
            result ? "tl-breathe opacity-28" : "opacity-14",
          )}
        />
        <span className="relative h-3 w-3 rounded-full bg-(--tier-color) shadow-[0_0_0_3px_var(--bg)]" />
      </span>
      <div className="flex min-w-0 flex-col gap-0.5 pt-[3px]">
        {branch && (
          <span className="text-[11px] tracking-[.04em] text-faint">
            {t(`tiers.${tier.code}.hint`)}
          </span>
        )}
        <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span
            className={cn(
              "text-[13px]",
              result ? "font-bold text-text" : "font-semibold text-muted",
            )}
          >
            {tTiers(`${tier.code}.label`)}
          </span>
          {tier.kind === "main" && (
            <span className="font-mono text-[10.5px] text-faint">
              {t(`tiers.${tier.code}.count`, thresholds)}
            </span>
          )}
          {result && (
            <span
              data-slot="scan-result"
              className="tl-pop rounded-xs border border-line-hi bg-panel2 px-2 py-[3px] text-[10.5px] font-bold whitespace-nowrap text-text"
            >
              {t("scanResult")}
            </span>
          )}
        </span>
        <span className="text-[12.5px] leading-[1.45] text-muted">
          {t(`tiers.${tier.code}.text`, thresholds)}
        </span>
      </div>
    </li>
  );
}

/** Dotted curve from the axis into a branch dot (the drawing's branch, turned vertical). */
function BranchConnector({ tier }: { tier: BranchTier }) {
  const w = CONNECTOR_WIDTH;
  const h = DOT_CENTER_Y;
  return (
    <svg
      aria-hidden="true"
      data-branch-from={tier.branchFrom}
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className="absolute top-0 overflow-visible rtl:-scale-x-100"
      style={{ insetInlineStart: -(DOT_COLUMN - AXIS_START), width: w, height: h }}
    >
      <path
        d={`M0,0 C0,${h * 0.7} ${w},${h * 0.35} ${w},${h}`}
        fill="none"
        strokeWidth={1.5}
        strokeDasharray="4 6"
        vectorEffect="non-scaling-stroke"
        className="tl-dash stroke-line-hi"
      />
    </svg>
  );
}
