"use client";

/**
 * Step 3, "Les retours" (drawing `sp.is3`): the three ready rules as stamps (a radio group; a
 * second click on the picked one clears it) or the store's own words. The server keeps one or
 * the other, never both: picking a rule clears the words, writing words clears the rule. Done
 * (server) = a rule, or words long enough.
 */
import { useLocale, useTranslations } from "next-intl";
import { useId } from "react";

import { cn } from "@/lib/utils";

import { RETURN_TEXT_MAX } from "./data";
import { FieldError, inputClass, ringWithin } from "./parts";
import { charsMissing, limitOf } from "./rules";
import type { SetupCardProps } from "./types";
import { labelOf } from "../../data";

export function ReturnsStep({ reference, details, onDetailsChange, errors }: SetupCardProps) {
  const t = useTranslations("setup.steps");
  const locale = useLocale();
  const id = useId();
  const min = limitOf(reference, "returns_text_min_length");
  const lacks = charsMissing(details.return_policy_text, min);

  return (
    <div data-slot="returns-step">
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="sr-only">{t("list.returns.title")}</legend>
        <div className="grid grid-cols-1 gap-[10px] sm:grid-cols-3">
          {reference.return_policies.map((rule) => {
            const checked = details.return_policy === rule.code;
            return (
              <label
                key={rule.code}
                data-rule={rule.code}
                className={cn(
                  "flex cursor-pointer flex-col items-start gap-3 rounded-lg border border-line p-[13px] text-start text-text",
                  "transition-[border-color,background-color,transform] duration-200 ease-[ease] hover:-translate-y-px hover:border-line-hi",
                  "has-[:checked]:border-text has-[:checked]:bg-panel2 has-[:checked]:shadow-[inset_0_-3px_0_var(--sc)]",
                  ringWithin,
                )}
              >
                <input
                  type="radio"
                  name={`${id}-rule`}
                  value={rule.code}
                  checked={checked}
                  aria-describedby={`${id}-${rule.code}`}
                  onChange={() =>
                    onDetailsChange({ return_policy: rule.code, return_policy_text: "" })
                  }
                  onClick={() => {
                    if (checked) onDetailsChange({ return_policy: null });
                  }}
                  className="sr-only"
                />
                <span className="inline-block -rotate-[4deg] rounded-sm border-2 border-green px-2.5 pt-1.5 pb-[5px] text-center font-mono text-[11px] leading-[1.25] font-bold tracking-[0.1em] text-green uppercase">
                  {labelOf(rule.title, locale)}
                </span>
                <span id={`${id}-${rule.code}`} className="text-[12.5px] leading-[1.45] text-muted">
                  {labelOf(rule.text, locale)}
                </span>
              </label>
            );
          })}
        </div>
        <FieldError code={errors.return_policy} />
      </fieldset>
      <textarea
        rows={2}
        value={details.return_policy_text}
        placeholder={t("returns.textPlaceholder")}
        maxLength={RETURN_TEXT_MAX}
        aria-label={t("returns.textAria")}
        aria-describedby={lacks > 0 ? `${id}-short` : undefined}
        aria-invalid={errors.return_policy_text ? true : undefined}
        onChange={(event) => {
          const text = event.target.value;
          onDetailsChange(
            text.trim() && details.return_policy
              ? { return_policy_text: text, return_policy: null }
              : { return_policy_text: text },
          );
        }}
        data-slot="returns-text"
        className={cn(inputClass, "mt-[10px] min-h-[60px] resize-y")}
      />
      {lacks > 0 ? (
        <p
          id={`${id}-short`}
          data-slot="returns-hint"
          className="m-0 mt-1 text-[12px] text-warn-text"
        >
          {t("identity.minChars", { min })}
        </p>
      ) : null}
      <FieldError code={errors.return_policy_text} />
    </div>
  );
}
