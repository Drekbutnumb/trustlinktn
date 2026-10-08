"use client";

/**
 * Step 1, "L'enseigne" (drawing `sp.is1`): the name and the one line, the store type (four
 * cards, a radio group), what it sells (pills, checkboxes), the shop hashtags, the real shop
 * and the logo. Done (server) = the line long enough, a type and at least one category; the
 * rest can stay empty. A store with a page elsewhere first gets "Remplir depuis ma page" (STO-8,
 * `PrefillButton`) when the page hands `prefill`.
 */
import { useLocale, useTranslations } from "next-intl";
import { useId } from "react";

import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import { storeTypeIcon, TAGLINE_MAX } from "./data";
import { HashtagsField } from "./HashtagsField";
import { LogoRow } from "./LogoRow";
import {
  chipClass,
  FieldError,
  inputClass,
  kickerClass,
  legendClass,
  noteClass,
  ringWithin,
} from "./parts";
import { PrefillButton } from "./PrefillButton";
import { charsMissing, limitOf } from "./rules";
import { ShopFields } from "./ShopFields";
import type { SetupCardProps } from "./types";
import { labelOf } from "../../data";

export function IdentityStep(props: SetupCardProps) {
  const { store, reference, details, onDetailsChange, errors } = props;
  const t = useTranslations("setup.steps.identity");
  const locale = useLocale();
  const id = useId();
  const native = store.kind === "here";
  // A store born here edits its own name (it may empty the field while typing); a store
  // with a page shows its page's name, read-only.
  const name = native ? details.name : details.name || store.profile?.name || "";
  const taglineMin = limitOf(reference, "tagline_min_length");
  const taglineLacks = charsMissing(details.tagline, taglineMin);
  const nameError = errors.name;
  const taglineError = errors.tagline;
  const noteId = `${id}-note`;
  const taglineHintId = `${id}-tagline-hint`;
  const categories = reference.categories.filter((item) => item.parent === null);

  return (
    <div data-slot="identity-step">
      {props.prefill && !native ? (
        <div className="mt-3">
          <PrefillButton store={store} prefill={props.prefill} />
        </div>
      ) : null}
      <div className="mt-3 grid grid-cols-1 gap-[10px] sm:grid-cols-[200px_minmax(0,1fr)]">
        <label className="block">
          <span className={kickerClass}>{t("name")}</span>
          <input
            type="text"
            value={name}
            readOnly={!native}
            aria-readonly={!native || undefined}
            aria-label={t("nameAria")}
            aria-describedby={noteId}
            aria-invalid={nameError ? true : undefined}
            maxLength={limitOf(reference, "name_max_length")}
            onChange={(event) => {
              if (native) onDetailsChange({ name: event.target.value });
            }}
            data-slot="name-input"
            className={cn(inputClass, "mt-[5px]")}
          />
        </label>
        <label className="block">
          <span className={kickerClass}>{t("tagline")}</span>
          <input
            type="text"
            value={details.tagline}
            maxLength={TAGLINE_MAX}
            placeholder={t("taglinePlaceholder")}
            aria-label={t("taglineAria")}
            aria-describedby={taglineLacks > 0 ? taglineHintId : undefined}
            aria-invalid={taglineError ? true : undefined}
            onChange={(event) => onDetailsChange({ tagline: event.target.value })}
            data-slot="tagline-input"
            className={cn(inputClass, "mt-[5px]")}
          />
        </label>
      </div>
      <p id={noteId} className={cn(noteClass, "m-0")}>
        {native ? t("noteHere") : t("noteFromPage")}
      </p>
      {taglineLacks > 0 ? (
        <p
          id={taglineHintId}
          data-slot="tagline-hint"
          className="m-0 mt-1 text-[12px] text-warn-text"
        >
          {t("minChars", { min: taglineMin })}
        </p>
      ) : null}
      <FieldError code={nameError} max={limitOf(reference, "name_max_length")} />
      <FieldError code={taglineError} />

      <fieldset className="m-0 mt-[14px] min-w-0 border-0 p-0" data-slot="store-types">
        <legend className={legendClass}>{t("type")}</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {reference.store_types.map((type) => {
            const checked = details.store_type === type.code;
            return (
              <label
                key={type.code}
                className={cn(
                  "flex cursor-pointer flex-col items-start gap-1.5 rounded-strip border border-line p-3 text-start text-text",
                  "transition-[border-color,background-color,transform] duration-200 ease-[ease] hover:-translate-y-px hover:border-line-hi",
                  "has-[:checked]:border-text has-[:checked]:bg-panel2 has-[:checked]:shadow-[inset_0_-3px_0_var(--sc)]",
                  ringWithin,
                )}
              >
                <input
                  type="radio"
                  name={`${id}-type`}
                  value={type.code}
                  checked={checked}
                  onChange={() => onDetailsChange({ store_type: type.code })}
                  className="sr-only"
                />
                <span aria-hidden="true" className="flex text-(--sc)">
                  <Icon name={storeTypeIcon(type.code)} size={18} strokeWidth={2.1} />
                </span>
                <span className="text-[13.5px] font-bold">{labelOf(type.name, locale)}</span>
                {type.hint ? (
                  <span className="text-[11.5px] leading-[1.35] text-muted">
                    {labelOf(type.hint, locale)}
                  </span>
                ) : null}
              </label>
            );
          })}
        </div>
        <FieldError code={errors.store_type} />
      </fieldset>

      <fieldset className="m-0 mt-[14px] min-w-0 border-0 p-0" data-slot="categories">
        <legend className={legendClass}>{t("categories")}</legend>
        <div className="flex flex-wrap gap-1.5">
          {categories.map((category) => {
            const checked = details.categories.includes(category.code);
            return (
              <label key={category.code} className={chipClass}>
                <input
                  type="checkbox"
                  value={category.code}
                  checked={checked}
                  onChange={() =>
                    onDetailsChange({
                      categories: checked
                        ? details.categories.filter((code) => code !== category.code)
                        : [...details.categories, category.code],
                    })
                  }
                  className="sr-only"
                />
                {labelOf(category.name, locale)}
              </label>
            );
          })}
        </div>
        <FieldError code={errors.categories} />
      </fieldset>

      <HashtagsField {...props} />
      <ShopFields {...props} />
      <LogoRow {...props} name={name} />
    </div>
  );
}
