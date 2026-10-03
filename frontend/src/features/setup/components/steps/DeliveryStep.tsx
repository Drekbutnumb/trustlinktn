"use client";

/**
 * Step 2, "La livraison" (drawing `sp.is2`): from which governorate (the small dot map of the 24
 * beside the pills that pick it: the pills are the map's list for the keyboard and screen
 * readers), the delivery modes (switches that are real checkboxes), the fee plan (a radio group:
 * "7 DT partout", "7 DT, 9 DT au Sud", "Je règle par gouvernorat") and "Régler gouvernorat par
 * gouvernorat", which opens the per-governorate grid. Done (server) = one mode at least and a fee
 * plan with its fees: a plan picked here always comes with them.
 */
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";

import { cn } from "@/lib/utils";

import { DESCRIBED_MODES, ZONES_PLAN, type DescribedMode } from "./data";
import { FieldError, govClass, legendClass, segClass, segOptionClass } from "./parts";
import { dotLook, dotPosition, withMode, withPlan } from "./rules";
import styles from "./steps.module.css";
import { useFeePlanLabel } from "./summaries";
import type { SetupCardProps } from "./types";
import { ZonesGrid } from "./ZonesGrid";
import { labelOf } from "../../data";

function isDescribedMode(code: string): code is DescribedMode {
  return (DESCRIBED_MODES as readonly string[]).includes(code);
}

export function DeliveryStep(props: SetupCardProps) {
  const { reference, delivery, onDeliveryChange, errors } = props;
  const t = useTranslations("setup.steps.delivery");
  const locale = useLocale();
  const id = useId();
  const feeLabel = useFeePlanLabel();
  const [gridOpen, setGridOpen] = useState(delivery.fee_plan === ZONES_PLAN);
  const showGrid = gridOpen && delivery.fee_plan === ZONES_PLAN;
  const modeOrder = reference.delivery_modes.map((mode) => mode.code);
  const feeError = errors.fee_plan ?? errors.flat_fee ?? errors.south_fee;

  function pickPlan(code: string) {
    onDeliveryChange(withPlan(delivery, code, reference));
    if (code === ZONES_PLAN) setGridOpen(true);
  }

  return (
    <div data-slot="delivery-step">
      <div className="flex items-start gap-4">
        <div className={styles.map} aria-hidden="true" data-slot="dot-map">
          {reference.governorates.map((gov) => {
            const position = dotPosition(gov.lat, gov.lng);
            return (
              <i
                key={gov.code}
                className={styles.dot}
                data-gov={gov.code}
                data-look={dotLook(gov.code, delivery)}
                style={{ left: `${position.left}%`, top: `${position.top}%` }}
              />
            );
          })}
        </div>
        <fieldset className="m-0 min-w-0 flex-1 border-0 p-0" data-slot="ships-from">
          <legend className={legendClass}>{t("shipsFrom")}</legend>
          <div className="flex flex-wrap gap-1">
            {reference.governorates.map((gov) => (
              <label key={gov.code} className={govClass}>
                <input
                  type="radio"
                  name={`${id}-from`}
                  value={gov.code}
                  checked={delivery.ships_from === gov.code}
                  onChange={() => onDeliveryChange({ ...delivery, ships_from: gov.code })}
                  className="sr-only"
                />
                {labelOf(gov.name, locale)}
              </label>
            ))}
          </div>
          <FieldError code={errors.ships_from} />
        </fieldset>
      </div>

      <div className="mt-3" data-slot="modes">
        {reference.delivery_modes.map((mode) => {
          const on = delivery.modes.includes(mode.code);
          const nameId = `${id}-mode-${mode.code}`;
          const subId = `${nameId}-sub`;
          return (
            <label
              key={mode.code}
              className="flex cursor-pointer items-center gap-3 border-t border-line2 py-[9px]"
            >
              <span className="min-w-0 flex-1">
                <span id={nameId} className="block text-[14px] font-bold">
                  {labelOf(mode.name, locale)}
                </span>
                {isDescribedMode(mode.code) ? (
                  <span id={subId} className="mt-px block text-[12.5px] leading-[1.45] text-muted">
                    {t(`modes.${mode.code}.sub`)}
                  </span>
                ) : null}
              </span>
              <input
                type="checkbox"
                value={mode.code}
                checked={on}
                aria-labelledby={nameId}
                aria-describedby={isDescribedMode(mode.code) ? subId : undefined}
                onChange={() => onDeliveryChange(withMode(delivery, mode.code, !on, modeOrder))}
                className="sr-only"
              />
              <span aria-hidden="true" className={styles.switch} />
            </label>
          );
        })}
        <FieldError code={errors.modes} />
      </div>

      <fieldset className="m-0 mt-[14px] min-w-0 border-0 p-0" data-slot="fee-plans">
        <legend className={legendClass}>{t("fees")}</legend>
        <div className={segClass}>
          {reference.fee_plans.map((plan) => (
            <label key={plan.code} className={segOptionClass}>
              <input
                type="radio"
                name={`${id}-plan`}
                value={plan.code}
                checked={delivery.fee_plan === plan.code}
                onChange={() => pickPlan(plan.code)}
                className="sr-only"
              />
              {feeLabel(plan.code, delivery, reference, locale)}
            </label>
          ))}
        </div>
        <FieldError code={feeError} />
      </fieldset>
      <button
        type="button"
        aria-expanded={showGrid}
        aria-controls={`${id}-zones`}
        onClick={() => {
          if (delivery.fee_plan !== ZONES_PLAN) pickPlan(ZONES_PLAN);
          else setGridOpen((now) => !now);
        }}
        data-slot="zones-toggle"
        className={cn(styles.link, "-ms-2.5 mt-1.5")}
      >
        {t("perGovernorate")}
      </button>
      <div id={`${id}-zones`}>{showGrid ? <ZonesGrid {...props} /> : null}</div>
      <FieldError code={errors.zones} />
    </div>
  );
}
