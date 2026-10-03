"use client";

/**
 * "Régler gouvernorat par gouvernorat": the 24 governorates, each with its switch (served or
 * not) and its fee in DT (the row of the drawing dashboard-desktop "Zones et frais": switch,
 * name, fee, "DT"). A fee is kept while it is typed and goes up when the field is left (or on
 * Enter); a field left empty or with something that is not a price goes back to the last fee, so
 * a served governorate always has one (server `fee_required`).
 */
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";

import { cn } from "@/lib/utils";

import { inputClass } from "./parts";
import { feeNumber, formatFee, parseFeeInput, withZoneFee, withZoneServed } from "./rules";
import styles from "./steps.module.css";
import type { SetupCardProps } from "./types";
import { labelOf } from "../../data";

export function ZonesGrid({ reference, delivery, onDeliveryChange }: SetupCardProps) {
  const t = useTranslations("setup.steps.delivery");
  const locale = useLocale();
  const id = useId();

  return (
    <fieldset className="m-0 mt-2 min-w-0 border-0 p-0" data-slot="zones">
      <legend className="sr-only">{t("perGovernorate")}</legend>
      <ul className="m-0 grid list-none grid-cols-1 gap-x-5 p-0 sm:grid-cols-2">
        {reference.governorates.map((gov) => {
          const zone = delivery.zones.find((item) => item.governorate === gov.code);
          const served = zone?.served ?? false;
          const name = labelOf(gov.name, locale);
          const nameId = `${id}-${gov.code}`;
          return (
            <li
              key={gov.code}
              data-zone={gov.code}
              data-served={served}
              className="flex items-center gap-2.5 border-t border-line2 py-1.5"
            >
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={served}
                  aria-labelledby={nameId}
                  onChange={() =>
                    onDeliveryChange(withZoneServed(delivery, gov.code, !served, reference))
                  }
                  className="sr-only"
                />
                <span aria-hidden="true" className={styles.switch} />
                <span
                  id={nameId}
                  className={cn("truncate text-[13px] font-bold", !served && "text-faint")}
                >
                  {name}
                </span>
              </label>
              <FeeInput
                value={feeNumber(zone?.fee)}
                disabled={!served}
                label={t("zoneFee", { name })}
                locale={locale}
                onCommit={(fee) => onDeliveryChange(withZoneFee(delivery, gov.code, fee))}
              />
              <span aria-hidden="true" className="text-[11px] text-faint">
                {t("currency")}
              </span>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

function FeeInput({
  value,
  disabled,
  label,
  locale,
  onCommit,
}: {
  value: number | null;
  disabled: boolean;
  label: string;
  locale: string;
  onCommit: (fee: number) => void;
}) {
  const shown = value === null ? "" : formatFee(value, locale);
  const [text, setText] = useState(shown);
  const [seen, setSeen] = useState(shown);
  if (shown !== seen) {
    setSeen(shown);
    setText(shown);
  }

  function commit() {
    const fee = parseFeeInput(text);
    if (fee === null) {
      setText(shown);
      return;
    }
    if (fee !== value) onCommit(fee);
  }

  return (
    <input
      type="text"
      inputMode="decimal"
      dir="ltr"
      value={text}
      disabled={disabled}
      aria-label={label}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          commit();
        }
      }}
      data-slot="zone-fee"
      className={cn(
        inputClass,
        "h-8 w-[56px] px-2 py-0 text-end font-mono text-[13px] font-bold disabled:opacity-45",
      )}
    />
  );
}
