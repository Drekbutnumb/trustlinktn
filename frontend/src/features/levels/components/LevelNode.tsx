"use client";

import { useTranslations } from "next-intl";

import type { CSSVarStyle } from "@/components/brand";
import { useThresholds } from "@/lib/thresholds";
import { cn } from "@/lib/utils";

import type { LevelTier } from "../data";
import { countTop, labelTop, pct, resultTagTop } from "../geometry";

export interface LevelNodeProps {
  tier: LevelTier;
  active: boolean;
  result: boolean;
  describedBy?: string;
  textDir: "ltr" | "rtl";
  onEnter: () => void;
  onLeave: () => void;
}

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
  const tTiers = useTranslations("tiers");
  const label = tTiers(`${tier.code}.label`);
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
