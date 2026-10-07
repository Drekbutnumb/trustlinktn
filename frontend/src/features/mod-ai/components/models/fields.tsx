"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import type { AiModel } from "../../api";
import { useLabelWords } from "../names";

/** A labelled native select in the app's input look. */
export function SelectField({
  label,
  value,
  onChange,
  children,
  testId,
}: {
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[12.5px] font-bold">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 max-w-full min-w-[160px] rounded-md border border-line bg-input px-2.5 text-[13px] text-text"
        data-testid={testId}
      >
        {children}
      </select>
    </label>
  );
}

/** The model's classes in words (code), else code — the API's description. */
export function LabelSelect({
  model,
  value,
  onChange,
}: {
  model: AiModel;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("modAi.models.examples");
  const labelWords = useLabelWords();
  return (
    <SelectField label={t("label")} value={value} onChange={onChange} testId="ai-label-select">
      <option value="">{t("pickLabel")}</option>
      {model.labels.map((l) => {
        const words = labelWords(model.name, l.code);
        return (
          <option key={l.code} value={l.code}>
            {words ? `${words} (${l.code})` : `${l.code} — ${l.description}`}
          </option>
        );
      })}
    </SelectField>
  );
}
