"use client";

/**
 * "Vous êtes": the two account-type cards of step 3 (Acheteur / Boutique). A radio group:
 * one tab stop, arrows switch, the picked card gets the neutral selected look of the drawing
 * (2px text-coloured border, panel2, shadow; never red) and the filled radio dot.
 */
import { useTranslations } from "next-intl";
import { useRef, type KeyboardEvent } from "react";

import { Icon, type IconName } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { AccountType } from "../../types";

interface AccountTypeOption {
  id: AccountType;
  icon: IconName;
}

/** The cards, in order (strings under `signup.profile.accountType.<id>`). */
export const ACCOUNT_TYPES: readonly AccountTypeOption[] = [
  { id: "buyer", icon: "bag" },
  { id: "store", icon: "store" },
];

const ARROWS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);

export interface ChoiceCardsProps {
  value: AccountType;
  onChange: (value: AccountType) => void;
}

export function ChoiceCards({ value, onChange }: ChoiceCardsProps) {
  const t = useTranslations("signup.profile.accountType");
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (!ARROWS.has(event.key)) return;
    event.preventDefault();
    const forward = event.key === "ArrowRight" || event.key === "ArrowDown";
    // Visual order flips in RTL for the horizontal arrows.
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const horizontal = event.key === "ArrowLeft" || event.key === "ArrowRight";
    const step = (forward ? 1 : -1) * (horizontal && rtl ? -1 : 1);
    const next = (index + step + ACCOUNT_TYPES.length) % ACCOUNT_TYPES.length;
    onChange(ACCOUNT_TYPES[next].id);
    refs.current[next]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label={t("label")}
      data-slot="account-type"
      className="grid grid-cols-2 gap-3"
    >
      {ACCOUNT_TYPES.map((option, index) => {
        const selected = option.id === value;
        return (
          <button
            key={option.id}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            data-account-type={option.id}
            onClick={() => onChange(option.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              "flex items-start gap-3 rounded-strip text-start font-sans text-text",
              "transition-[border-color,background-color,box-shadow] duration-normal ease-[ease]",
              // 2px border when picked: 1px less padding so the content does not move.
              selected
                ? "border-2 border-text bg-panel2 p-[15px] shadow-md"
                : "border border-line bg-transparent p-4 hover:border-line-hi",
            )}
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-[11px] bg-panel2">
              <Icon name={option.icon} size={19} strokeWidth={2.1} />
            </span>
            <span className="flex grow flex-col gap-[3px]">
              <span className="text-[15.5px] font-bold">{t(`${option.id}.title`)}</span>
              <span className="text-[12.5px] leading-[1.4] text-muted">
                {t(`${option.id}.text`)}
              </span>
            </span>
            <span
              aria-hidden="true"
              className={cn(
                "flex size-5 shrink-0 items-center justify-center rounded-full border-2",
                selected ? "border-text" : "border-line-hi",
              )}
            >
              {selected ? <span className="size-2.5 tl-pop rounded-full bg-text" /> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}
