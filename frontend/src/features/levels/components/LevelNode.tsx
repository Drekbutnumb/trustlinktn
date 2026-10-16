"use client";

import { useTranslations } from "next-intl";

import type { CSSVarStyle } from "@/components/brand";
import { useThresholds } from "@/lib/thresholds";
import { cn } from "@/lib/utils";

import type { LevelTier } from "../data";
import { countTop, labelTop, pct, resultTagTop } from "../geometry";

export interface LevelNodeProps {
  tier: LevelTier;
  /** The visitor hovers or focuses this dot. */
  active: boolean;
  /** This dot is the result of the last scan (`currentTier`). */
  result: boolean;
  /** id of the explanation card, set on the active node only. */
  describedBy?: string;
  /**
   * Direction of the page language. The map itself is `dir="ltr"` (the axis), so every text
   * of a node restates the reading direction: without it an Arabic count that starts with a
   * digit ("2 أو أكثر · مؤكَّدة") is laid out as a left-to-right line and the digit jumps to
   * the wrong end.
   */
  textDir: "ltr" | "rtl";
  onEnter: () => void;
  onLeave: () => void;
}

/**
 * One dot of the horizontal map: a 44 px hit area, a soft halo (14 %; 38 % and
 * ×1.7 when active; 28 % breathing when it is the scan result), the 12 px dot
 * ringed by the page background, the label (above on the line, below on a
 * branch), the mono count under a main dot and the "résultat du scan" tag.
 * Everything is positioned in the drawing's canvas units (see geometry.ts).
 */
export function LevelNode({
  tier,
  active,
  result,
  describedBy,
  textDir,
  onEnter,
  onLeave,
}: LevelNodeProps) {
  const t = useTranslations("levels");
  // The tier's short name is shared with the scan console (`tiers.<code>.label`).
  const tTiers = useTranslations("tiers");
  const label = tTiers(`${tier.code}.label`);
  // "≥ {minReporters} indépendants": the setting of the moment (GET /reference)
  const thresholds = useThresholds();
  const left = pct(tier.x);
  const style: CSSVarStyle = { left, top: tier.y, "--tier-color": `var(${tier.color})` };
  const lit = active || result;

  return (
    <>
      <button
        type="button"
        aria-label={label}
        aria-describedby={active ? describedBy : undefined}
        data-tier={tier.code}
        data-state={active ? "active" : result ? "result" : "idle"}
        data-result={result ? "true" : undefined}
        className="absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-0 bg-transparent p-0"
        style={style}
        onMouseEnter={onEnter}
        onFocus={onEnter}
        onBlur={onLeave}
      >
        <span
          aria-hidden="true"
          data-slot="halo"
          className={cn(
            "absolute h-[30px] w-[30px] rounded-full bg-(--tier-color) transition-[opacity,scale] duration-normal ease-[ease]",
            active ? "scale-[1.7] opacity-38" : result ? "tl-breathe opacity-28" : "opacity-14",
          )}
        />
        <span
          aria-hidden="true"
          data-slot="dot"
          className="relative h-3 w-3 rounded-full bg-(--tier-color) shadow-[0_0_0_3px_var(--bg)]"
        />
      </button>
      <span
        aria-hidden="true"
        dir={textDir}
        data-slot="label"
        className={cn(
          "pointer-events-none absolute -translate-x-1/2 text-[12.5px] whitespace-nowrap transition-colors duration-normal ease-[ease]",
          lit ? "font-bold text-text" : "font-semibold text-muted",
        )}
        style={{ left, top: labelTop(tier) }}
      >
        {label}
      </span>
      {tier.kind === "main" && (
        <span
          aria-hidden="true"
          dir={textDir}
          data-slot="count"
          className="pointer-events-none absolute -translate-x-1/2 font-mono text-[10.5px] whitespace-nowrap text-faint"
          style={{ left, top: countTop(tier) }}
        >
          {t(`tiers.${tier.code}.count`, thresholds)}
        </span>
      )}
      {result && (
        <span
          dir={textDir}
          data-slot="scan-result"
          className="pointer-events-none absolute -translate-x-1/2 tl-pop rounded-xs border border-line-hi bg-panel2 px-2 py-[3px] text-[10.5px] font-bold whitespace-nowrap text-text"
          style={{ left, top: resultTagTop(tier) }}
        >
          {t("scanResult")}
        </span>
      )}
    </>
  );
}
