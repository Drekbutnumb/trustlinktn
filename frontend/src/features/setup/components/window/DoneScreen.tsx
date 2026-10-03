"use client";

/**
 * "Votre boutique est vérifiée." (drawing `w.isDone`): the seal stamps itself, the store's badge
 * as it will show everywhere, the limits of a store born here, and what verification opens,
 * chip after chip.
 */
import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import { Kicker, SectionLabel, StoreLogo, Tick } from "./bits";
import { WINDOW_ICONS } from "./data";
import { Seal } from "./Seal";
import type { WindowKind } from "./view";
import styles from "./window.module.css";
import { UNLOCKS, unlockDelay } from "../../data";
import type { DetailsDraft, NativeLimits } from "../../types";

export interface DoneScreenProps {
  kind: WindowKind;
  name: string;
  details: DetailsDraft;
  /** The order cap of a store born here (from the settings); `null`: no note. */
  limits: NativeLimits | null;
}

export function DoneScreen({ kind, name, details, limits }: DoneScreenProps) {
  const t = useTranslations("setup.window");
  const here = kind === "here";
  return (
    <div data-screen="done">
      <div className="flex items-center gap-5 max-sm:flex-col max-sm:items-start">
        <Seal size={128} />
        <div className="min-w-0">
          <div className="font-display text-[25px] leading-[1.15] font-bold tracking-[-0.02em]">
            {t(here ? "done.title.here" : "done.title.page", { name })}
          </div>
          <p className="m-0 mt-2 text-[14px] leading-[1.6] text-muted">
            {t(here ? "done.text.here" : "done.text.page")}
          </p>
        </div>
      </div>
      <div className="mt-[18px] flex tl-up items-center gap-3 rounded-lg border border-line-hi px-[15px] py-[13px]">
        <StoreLogo name={name} details={details} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14.5px] font-bold">{name}</span>
          <Kicker>{t("done.badge")}</Kicker>
        </span>
        <span
          data-slot="badge-tag"
          className={cn(
            "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full ps-2 pe-2.5 text-[12.5px] font-bold whitespace-nowrap text-text",
            here
              ? "border-[1.5px] border-dashed border-line-hi"
              : "border border-line-hi bg-panel2",
          )}
        >
          <span className={cn("flex", here ? "text-muted" : "text-red-text")}>
            <Icon
              name={here ? WINDOW_ICONS.tagHere : WINDOW_ICONS.tagPage}
              size={14}
              strokeWidth={2.4}
            />
          </span>
          {t(here ? "done.tag.here" : "done.tag.page")}
        </span>
      </div>
      {here && limits ? (
        <div className="mt-3 flex gap-2.5 rounded-[13px] border border-dashed border-line-hi px-[13px] py-[11px] text-[12.5px] leading-[1.5] text-muted">
          <span className="mt-0.5 flex">
            <Icon name={WINDOW_ICONS.limits} size={14} strokeWidth={2.1} />
          </span>
          <span>{t("done.limits", { ...limits })}</span>
        </div>
      ) : null}
      <SectionLabel>{t("done.unlocked")}</SectionLabel>
      <ul className="m-0 flex list-none flex-wrap gap-[7px] p-0" data-slot="unlocks">
        {UNLOCKS.map((id, index) => (
          <li
            key={id}
            data-unlock={id}
            className={cn(
              styles.unlock,
              "inline-flex h-8 items-center gap-[7px] rounded-full border border-line px-3 text-[12.5px] font-bold",
            )}
            style={{ animationDelay: unlockDelay(index) }}
          >
            <Tick size={12} />
            {t(`unlocks.${id}`)}
          </li>
        ))}
      </ul>
    </div>
  );
}
