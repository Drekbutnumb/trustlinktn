"use client";

import { useLocale, useTranslations } from "next-intl";
import { useId, useState, type KeyboardEvent } from "react";

import { localeDir } from "@/i18n/routing";
import { useThresholds } from "@/lib/thresholds";

import { branchTiers, CANVAS, tierByCode, tiers, type LevelTierCode } from "../data";
import { ARROW, axis, branchPath, cardLeft, cardTop, CARD_WIDTH, pct } from "../geometry";
import { LevelNode } from "./LevelNode";

export interface LevelDiagramProps {
  resultCode: LevelTierCode | null;
  className?: string;
}

export function LevelDiagram({ resultCode, className }: LevelDiagramProps) {
  const t = useTranslations("levels");
  const tTiers = useTranslations("tiers");
  const thresholds = useThresholds();
  const [activeCode, setActiveCode] = useState<LevelTierCode | null>(null);
  const cardId = useId();
  const gradientId = useId();
  const textDir = localeDir(useLocale());
  const active = activeCode ? tierByCode(activeCode) : null;

  const clear = () => setActiveCode(null);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") clear();
  };

  return (
    <div
      role="group"
      aria-label={t("title")}
      dir="ltr"
      data-layout="map"
      className={className}
      style={{ height: CANVAS.height }}
      onMouseLeave={clear}
      onKeyDown={onKeyDown}
    >
      <div className="relative h-full w-full">
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${CANVAS.width} ${CANVAS.height}`}
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full overflow-visible"
        >
          <defs>
            <linearGradient
              id={gradientId}
              gradientUnits="userSpaceOnUse"
              x1={axis.x1}
              y1={axis.y}
              x2={axis.x2}
              y2={axis.y}
            >
              <stop offset="0" style={{ stopColor: "var(--line-hi)" }} />
              <stop offset="1" style={{ stopColor: "var(--red-hi)", stopOpacity: 0.85 }} />
            </linearGradient>
          </defs>
          <line
            x1={axis.x1}
            y1={axis.y}
            x2={axis.x2}
            y2={axis.y}
            stroke={`url(#${gradientId})`}
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
          />
          {branchTiers.map((branch) => (
            <path
              key={branch.code}
              d={branchPath(branch)}
              fill="none"
              strokeWidth={1.5}
              strokeDasharray="4 6"
              vectorEffect="non-scaling-stroke"
              className="tl-dash stroke-line-hi"
            />
          ))}
        </svg>

        <svg
          aria-hidden="true"
          width={ARROW.width}
          height={ARROW.height}
          viewBox={`0 0 ${ARROW.width} ${ARROW.height}`}
          className="absolute fill-red-hi opacity-85"
          style={{ left: pct(axis.x2), top: axis.y - ARROW.height / 2 }}
        >
          <polygon points={`0,0 ${ARROW.width},${ARROW.height / 2} 0,${ARROW.height}`} />
        </svg>

        <span
          aria-hidden="true"
          dir={textDir}
          className="absolute top-[70px] text-[11px] leading-none tracking-[.06em] whitespace-nowrap text-faint uppercase"
          style={{ left: pct(axis.labelStart) }}
        >
          {t("axis.less")}
        </span>
        <span
          aria-hidden="true"
          dir={textDir}
          className="absolute top-[70px] -translate-x-full text-[11px] leading-none tracking-[.06em] whitespace-nowrap text-faint uppercase"
          style={{ left: pct(axis.labelEnd) }}
        >
          {t("axis.more")}
        </span>

        {branchTiers.map((branch) => (
          <span
            key={branch.code}
            aria-hidden="true"
            dir={textDir}
            data-slot="hint"
            className="absolute top-[82px] text-[11.5px] whitespace-nowrap text-faint"
            style={{ left: pct(branch.hintX) }}
          >
            {t(`tiers.${branch.code}.hint`)}
          </span>
        ))}

        {tiers.map((tier) => (
          <LevelNode
            key={tier.code}
            tier={tier}
            active={activeCode === tier.code}
            result={resultCode === tier.code}
            describedBy={cardId}
            textDir={textDir}
            onEnter={() => setActiveCode(tier.code)}
            onLeave={clear}
          />
        ))}

        {active && (
          <div
            role="tooltip"
            id={cardId}
            dir={textDir}
            data-slot="level-card"
            className="pointer-events-none absolute z-10 -translate-x-1/2 tl-pop rounded-md border border-line-hi bg-panel px-3.5 py-2.5 text-center text-[13px] leading-[1.4] text-text shadow-md tl-glass"
            style={{ left: cardLeft(active), top: cardTop(active), width: CARD_WIDTH }}
          >
            <span className="font-bold">{tTiers(`${active.code}.label`)}</span>{" "}
            <span className="text-muted">— {t(`tiers.${active.code}.text`, thresholds)}</span>
          </div>
        )}
      </div>
    </div>
  );
}
