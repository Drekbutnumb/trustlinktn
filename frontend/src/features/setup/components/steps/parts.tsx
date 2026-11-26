"use client";

import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

const kickerBase = "font-mono text-[11.5px] font-bold tracking-[0.12em] text-text";

export const kickerClass = cn(kickerBase, "tl-kick");

export const labClass = cn("mt-[14px] mb-[7px] p-0 tl-kick-rule", kickerBase);

export const legendClass = cn("mb-[7px] p-0 tl-kick-rule", kickerBase);

export const ringWithin =
  "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-red";

export const inputClass = cn(
  "w-full min-w-0 rounded-tile border border-line-hi bg-input px-3 py-2.5 font-sans text-[14px] leading-[1.5] text-text outline-none",
  "placeholder:text-faint read-only:text-muted",
  "focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--st)_22%,transparent)]",
  "aria-[invalid=true]:border-red-text",
);

export const chipClass = cn(
  "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-line px-3 text-[12.5px] font-bold whitespace-nowrap text-muted",
  "transition-[color,border-color,background-color] duration-200 ease-[ease] hover:border-line-hi hover:text-text",
  "has-[:checked]:border-text has-[:checked]:bg-text has-[:checked]:text-bg",
  ringWithin,
);

export const segClass =
  "inline-flex max-w-full flex-wrap gap-[2px] rounded-tile border border-line bg-input p-[3px]";
export const segOptionClass = cn(
  "relative inline-flex h-[30px] cursor-pointer items-center gap-1.5 rounded-pill px-[11px] text-[12.5px] font-bold whitespace-nowrap text-muted",
  "transition-[color,background-color] duration-200 ease-[ease] hover:text-text",
  "has-[:checked]:bg-paper has-[:checked]:text-text has-[:checked]:shadow-[inset_0_0_0_1px_var(--line),inset_0_-2px_0_var(--st)]",
  ringWithin,
);

export const govClass = cn(
  "inline-flex h-[22px] cursor-pointer items-center rounded-xs border border-line px-[7px] text-[11px] font-semibold text-muted",
  "hover:border-text hover:text-text has-[:checked]:border-text has-[:checked]:font-bold has-[:checked]:text-text",
  ringWithin,
);

export const toolClass = cn(
  "inline-flex h-[30px] items-center gap-[5px] rounded-pill border border-line bg-transparent px-[9px] text-[12px] font-bold whitespace-nowrap text-muted no-underline",
  "hover:border-line-hi hover:bg-panel2 hover:text-text",
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red",
);

export const statusChipClass =
  "inline-flex h-6 items-center gap-[5px] rounded-[7px] border border-line px-2 text-[11.5px] font-bold whitespace-nowrap";

export const noteClass = "mt-1 text-[12px] text-faint";

export const STEP_ERROR_CODES = [
  "unknown_code",
  "too_many_hashtags",
  "hashtag_invalid",
  "phone_number_not_allowed",
  "accusation_not_allowed",
  "maps_link_invalid",
  "fee_required",
  "zone_duplicate",
  "shop_hours_invalid",
  "return_policy_conflict",
  "name_too_long",
  "name_locked",
  "store_name_taken",
  "store_name_invalid",
  "store_name_required",
  "invalid_input",
  "media_not_found",
  "invalid_file_type",
  "file_too_large",
  "store_not_verified",
  "rate_limited",
  "network",
] as const;

export type StepErrorCode = (typeof STEP_ERROR_CODES)[number];

export function stepErrorKey(code: string): StepErrorCode | "unknown" {
  if (code === "network_error") return "network";
  return (STEP_ERROR_CODES as readonly string[]).includes(code)
    ? (code as StepErrorCode)
    : "unknown";
}

export function useErrorText(): (code: string, max?: number) => string {
  const t = useTranslations("setup.steps.errors");
  return (code, max = 0) => t(stepErrorKey(code), { max });
}

export interface FieldErrorProps {
  id?: string;
  code: string | null | undefined;
  max?: number;
  className?: string;
}

export function FieldError({ id, code, max, className }: FieldErrorProps) {
  const errorText = useErrorText();
  if (!code) return null;
  return (
    <p
      id={id}
      role="alert"
      data-slot="field-error"
      data-code={code}
      className={cn(
        "m-0 mt-1.5 text-[12.5px] leading-[1.45] font-semibold text-red-text",
        className,
      )}
    >
      {errorText(code, max)}
    </p>
  );
}
