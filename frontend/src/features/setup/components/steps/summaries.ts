"use client";

/**
 * The line under a step's title once the step is done (drawing `STEP`): what the store chose, in
 * a few words ("Je fabrique · Fashion · Vêtements en lin…", "depuis Tunis · un transporteur,
 * retrait · 7 DT partout", "Échange à 7 jours"). While a step is to do, its hint shows instead.
 */
import { useTranslations } from "next-intl";

import { DESCRIBED_MODES, type DescribedMode } from "./data";
import { formatFee, isPricedPlan, planFees, stepStateOf } from "./rules";
import type { DeliveryDraft, SetupCardProps, StepKey, StoreReference } from "./types";
import { labelOf } from "../../data";

const DOT = " · ";

function isDescribedMode(code: string): code is DescribedMode {
  return (DESCRIBED_MODES as readonly string[]).includes(code);
}

/** The fee plan's words ("7 DT partout"), shared by the step's form and its summary. */
export function useFeePlanLabel(): (
  code: string,
  delivery: DeliveryDraft,
  reference: StoreReference,
  locale: string,
) => string {
  const t = useTranslations("setup.steps.delivery");
  return (code, delivery, reference, locale) => {
    if (isPricedPlan(code)) {
      const fees = planFees(delivery, reference);
      return t(`plans.${code}`, {
        fee: formatFee(fees.flat, locale),
        south: formatFee(fees.south, locale),
      });
    }
    const plan = reference.fee_plans.find((item) => item.code === code);
    return plan ? labelOf(plan.name, locale) : code;
  };
}

/** A delivery mode in a few words ("un transporteur", "retrait"). */
export function useModeShort(): (
  code: string,
  reference: StoreReference,
  locale: string,
) => string {
  const t = useTranslations("setup.steps.delivery");
  return (code, reference, locale) => {
    if (isDescribedMode(code)) return t(`modes.${code}.short`);
    const mode = reference.delivery_modes.find((item) => item.code === code);
    return mode ? labelOf(mode.name, locale).toLowerCase() : code;
  };
}

export function useStepSummaries(
  { details, delivery, reference, steps }: SetupCardProps,
  locale: string,
): Record<StepKey, string | null> {
  const t = useTranslations("setup.steps.summary");
  const feeLabel = useFeePlanLabel();
  const modeShort = useModeShort();
  const done = (key: StepKey) => stepStateOf(steps, key) === "done";

  const identity = () => {
    const type = reference.store_types.find((item) => item.code === details.store_type);
    const categories = reference.categories
      .filter((item) => details.categories.includes(item.code))
      .map((item) => labelOf(item.name, locale));
    return [type ? labelOf(type.name, locale) : "", categories.join(", "), details.tagline.trim()]
      .filter(Boolean)
      .join(DOT);
  };

  const shipping = () => {
    const from = reference.governorates.find((item) => item.code === delivery.ships_from);
    const modes = delivery.modes.map((code) => modeShort(code, reference, locale));
    return [
      from ? t("from", { place: labelOf(from.name, locale) }) : "",
      modes.join(", "),
      delivery.fee_plan ? feeLabel(delivery.fee_plan, delivery, reference, locale) : "",
    ]
      .filter(Boolean)
      .join(DOT);
  };

  const returns = () => {
    const rule = reference.return_policies.find((item) => item.code === details.return_policy);
    return rule ? labelOf(rule.title, locale) : t("ownRule");
  };

  return {
    identity: done("identity") ? identity() || null : null,
    delivery: done("delivery") ? shipping() || null : null,
    returns: done("returns") ? returns() : null,
    // the product's name arrives with the product window (build map slice 6)
    first_product: null,
  };
}
