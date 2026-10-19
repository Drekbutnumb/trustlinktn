import type { HTMLAttributes } from "react";

import { cn } from "@/lib/utils";

import { resolveLevelTier } from "../data";
import { LevelDiagram } from "./LevelDiagram";
import { LevelLegend } from "./LevelLegend";
import { LevelList } from "./LevelList";
import { OwnerBadgeLine } from "./OwnerBadgeLine";

export interface LevelMapProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  currentTier?: string | null;
}

export function LevelMap({ currentTier = null, className, ...rest }: LevelMapProps) {
  const resultCode = resolveLevelTier(currentTier)?.code ?? null;

  return (
    <div
      data-feature="levels"
      data-current-tier={resultCode ?? undefined}
      className={cn("flex flex-col gap-3 pt-[22px]", className)}
      {...rest}
    >
      <div className="flex justify-end">
        <OwnerBadgeLine />
      </div>
      <div className="mt-[26px] flex flex-col gap-[18px] rounded-lg border border-line px-4 pt-6 pb-[18px] md:px-[26px]">
        <LevelDiagram resultCode={resultCode} className="hidden md:mt-[46px] md:block" />
        <LevelList resultCode={resultCode} className="md:hidden" />
        <LevelLegend />
      </div>
    </div>
  );
}
