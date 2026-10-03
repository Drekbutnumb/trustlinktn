"use client";

/**
 * "Votre boutique a-t-elle déjà une page ailleurs ?": the two tiles under the account-type
 * cards when the account is a store (drawing: signup-desktop, store part). "Oui, elle a une
 * page" keeps the link and the code in its bio; "Non, elle commence ici" asks for a name and
 * is verified by the e-mail. A radio group like the cards above: one tab stop, arrows switch,
 * the picked tile gets the 2px text-coloured border and the panel background.
 */
import { useTranslations } from "next-intl";
import { useId, useRef, type KeyboardEvent } from "react";

import { cn } from "@/lib/utils";

import { nextRadioIndex } from "./radioKeys";
import type { StoreKind } from "../../types";

interface StoreKindOption {
  id: StoreKind;
}

/** The tiles, in order (strings under `signup.profile.storeKind.<id>`). */
export const STORE_KINDS: readonly StoreKindOption[] = [{ id: "page" }, { id: "here" }];

export interface StoreKindTilesProps {
  value: StoreKind;
  onChange: (value: StoreKind) => void;
}

export function StoreKindTiles({ value, onChange }: StoreKindTilesProps) {
  const t = useTranslations("signup.profile.storeKind");
  const labelId = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = nextRadioIndex(event, index, STORE_KINDS.length);
    if (next === null) return;
    onChange(STORE_KINDS[next].id);
    refs.current[next]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-labelledby={labelId}
      data-slot="store-kind"
      className="flex flex-col gap-2"
    >
      <span id={labelId} className="text-[14px] font-bold">
        {t("label")}
      </span>
      <div className="grid grid-cols-2 gap-2.5">
        {STORE_KINDS.map((option, index) => {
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
              data-store-kind={option.id}
              onClick={() => onChange(option.id)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={cn(
                "flex flex-col gap-[3px] rounded-tile text-start font-sans text-text",
                "transition-[border-color,background-color] duration-normal ease-[ease]",
                // 2px border when picked: 1px less padding so the content does not move.
                selected
                  ? "border-2 border-text bg-panel2 px-[13px] py-[11px]"
                  : "border border-line bg-transparent px-3.5 py-3 hover:border-line-hi",
              )}
            >
              <span className="text-[14.5px] font-bold">{t(`${option.id}.title`)}</span>
              <span className="text-[12px] leading-[1.4] text-muted">{t(`${option.id}.text`)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
