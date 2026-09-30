"use client";

/**
 * "Faits": the level strip, the claim types, the four fact tiles and the identity tree
 * (docs/design/landing-desktop.dc.html, the report's first tab).
 */
import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";

import { CountUp } from "@/components/motion";
import { Chip, Icon, Mono, VisuallyHidden } from "@/components/ui";
import type { Reference } from "@/lib/api";
import { cn } from "@/lib/utils";

import styles from "../../console.module.css";
import { COUNT_UP_DELAY_S, COUNT_UP_UNIT_S, REPORT_TILES, tierDef, type TileDef } from "../../data";
import { tierText, tileLabel, useCodeLabels } from "../../labels";
import type { LinkedIdentifier, ReportView } from "../../types";
import { LevelChip, MicroBar, Panel } from "../parts";

/** `console.report.tree.<key>` per role of a linked identifier (one entry per role). */
const TREE_ROLE_KEY = {
  former_name: "formerName",
} as const satisfies Record<LinkedIdentifier["role"], string>;

function FactTile({ tile, view }: { tile: TileDef; view: ReportView }) {
  const t = useTranslations("console");
  const tCommon = useTranslations("common");
  const value = tile.read(view);
  const text = `${value.count}${value.suffix ?? ""}`;
  return (
    <div
      data-tile={tile.id}
      data-value={text}
      className="flex flex-col gap-1 rounded-md border border-line2 bg-input px-3 py-2.5"
    >
      <span className="flex items-center justify-between">
        <span className="font-display text-[22px] font-bold" aria-hidden="true">
          <CountUp
            to={value.count}
            duration={COUNT_UP_UNIT_S * Math.max(1, value.count)}
            delay={COUNT_UP_DELAY_S}
          />
          {value.suffix}
        </span>
        <VisuallyHidden>{text}</VisuallyHidden>
        <Icon name={tile.icon} size={15} className="shrink-0 text-muted" />
      </span>
      <span className="text-xs text-muted">
        {tileLabel(t, tile.id, value.count, view, ` ${tCommon("separator")} `)}
      </span>
      <MicroBar ratio={value.ratio} className={tile.barClassName} />
    </div>
  );
}

function IdentityTree({ view }: { view: ReportView }) {
  const t = useTranslations("console");
  return (
    <Panel className="flex tl-up4 flex-col gap-2 px-3.5 py-3" data-slot="identity-tree">
      <div className="flex items-center justify-between gap-2.5">
        <Mono className="tl-pop rounded-sm bg-red px-3 py-1.5 text-[11.5px] font-semibold whitespace-nowrap text-white shadow-chip">
          {view.handle}
        </Mono>
        <span className="text-end text-[10.5px] text-faint">{t("report.tree.eyebrow")}</span>
      </div>
      <div className={styles.tree}>
        {view.linked.map((row, i) => (
          <div
            key={`${row.role}-${row.display}`}
            className="flex tl-pop items-center gap-2.5"
            style={{ animationDelay: `${0.4 + i * 0.2}s` } as CSSProperties}
          >
            <span className={styles.treeTick} aria-hidden="true" />
            <Mono className="rounded-xs border border-line-hi bg-panel2 px-2 py-1 text-[11px] font-semibold whitespace-nowrap">
              {row.display}
            </Mono>
            <span className="text-[11.5px] text-muted">
              {t(`report.tree.${TREE_ROLE_KEY[row.role]}`)}
            </span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

export function FactsTab({ view, reference }: { view: ReportView; reference: Reference | null }) {
  const t = useTranslations("console");
  const labels = useCodeLabels(reference);
  const def = tierDef(view.tier);
  const types = view.byType.length ? view.byType : view.pendingByType;
  return (
    <>
      <div
        className={cn(
          "flex tl-up2 items-center gap-3 rounded-tile border px-3.5 py-3",
          def.stripClassName,
        )}
      >
        <LevelChip tier={view.tier}>{t(`tiers.${view.tier}.label`)}</LevelChip>
        <span className="text-[13.5px] leading-[1.4]">
          {tierText(t, view.tier, view.tierCount)}
        </span>
      </div>
      {types.length ? (
        <div className="flex tl-up2 flex-wrap gap-1.5" data-slot="claim-types">
          {types.map((entry) => (
            <Chip key={entry.code} variant="neutral" size="sm">
              {t("types.count", { type: labels.type(entry.code), count: entry.count })}
            </Chip>
          ))}
        </div>
      ) : null}
      <div className="grid tl-up3 grid-cols-2 gap-2">
        {REPORT_TILES.map((tile) => (
          <FactTile key={tile.id} tile={tile} view={view} />
        ))}
      </div>
      {view.linked.length ? <IdentityTree view={view} /> : null}
    </>
  );
}
