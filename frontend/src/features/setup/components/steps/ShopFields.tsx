"use client";

/**
 * "AVEZ-VOUS UN MAGASIN OÙ L'ON PEUT VENIR ?" (drawing `placeSeg`, `hasPlace`): yes or no, and
 * for a yes the address, the governorate (a button that opens the 24 as pills), the ready
 * opening hours and a Google Maps link. The link is checked while it is typed ("lien reconnu",
 * "pas un lien Maps") and only a real Maps link (or nothing) goes up to the page, so a half-typed
 * link never blocks the other changes of the same save.
 */
import { useLocale, useTranslations } from "next-intl";
import { useId, useRef, useState, type MouseEvent } from "react";

import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import { hoursPresets, SHOP_ADDRESS_MAX } from "./data";
import {
  FieldError,
  govClass,
  inputClass,
  kickerClass,
  labClass,
  legendClass,
  noteClass,
  segClass,
  segOptionClass,
  statusChipClass,
  chipClass,
} from "./parts";
import {
  hoursOfPreset,
  hoursPresetOf,
  mapsStateOf,
  normaliseMapsLink,
  type MapsState,
} from "./rules";
import type { SetupCardProps } from "./types";
import { labelOf } from "../../data";

const MAPS_TONE: Record<MapsState, string> = {
  empty: "text-muted",
  ok: "text-green",
  bad: "text-warn-text",
};

export function ShopFields({ reference, details, onDetailsChange, errors }: SetupCardProps) {
  const t = useTranslations("setup.steps.identity");
  const id = useId();
  const hasShop = details.has_shop;

  return (
    <div data-slot="shop">
      <fieldset className="m-0 mt-[14px] min-w-0 border-0 p-0">
        <legend className={legendClass}>{t("shop")}</legend>
        <div className={segClass}>
          {(
            [
              [true, "shopYes"],
              [false, "shopNo"],
            ] as const
          ).map(([value, key]) => (
            <label key={key} className={segOptionClass}>
              <input
                type="radio"
                name={`${id}-has-shop`}
                checked={hasShop === value}
                onChange={() => onDetailsChange({ has_shop: value })}
                className="sr-only"
              />
              {t(key)}
            </label>
          ))}
        </div>
      </fieldset>
      <FieldError code={errors.has_shop} />

      {hasShop ? (
        <div
          data-slot="shop-place"
          className="mt-[10px] tl-up rounded-lg border border-line-hi bg-input p-[14px]"
        >
          <div className="grid grid-cols-1 gap-[10px] sm:grid-cols-[minmax(0,1fr)_150px]">
            <label className="block">
              <span className={kickerClass}>{t("address")}</span>
              <input
                type="text"
                value={details.shop_address}
                placeholder={t("addressPlaceholder")}
                maxLength={SHOP_ADDRESS_MAX}
                aria-label={t("addressAria")}
                aria-invalid={errors.shop_address ? true : undefined}
                onChange={(event) => onDetailsChange({ shop_address: event.target.value })}
                data-slot="address-input"
                className={cn(inputClass, "mt-[5px]")}
              />
            </label>
            <GovernoratePicker
              reference={reference}
              value={details.shop_governorate}
              onPick={(code) => onDetailsChange({ shop_governorate: code })}
            />
          </div>
          <FieldError code={errors.shop_address} />
          <FieldError code={errors.shop_governorate} />

          <fieldset className="m-0 mt-3 min-w-0 border-0 p-0" data-slot="hours">
            <legend className={legendClass}>{t("hours")}</legend>
            <HoursChoice
              name={`${id}-hours`}
              value={hoursPresetOf(details.shop_hours)}
              onChange={(preset) =>
                onDetailsChange({ shop_hours: preset ? hoursOfPreset(preset) : null })
              }
            />
          </fieldset>
          <FieldError code={errors.shop_hours} />

          <MapsField
            value={details.maps_url}
            error={errors.maps_url}
            onChange={(maps_url) => onDetailsChange({ maps_url })}
          />
        </div>
      ) : null}
    </div>
  );
}

/** The ready opening hours, one or none (a second click on the picked one clears it). */
function HoursChoice({
  name,
  value,
  onChange,
}: {
  name: string;
  value: ReturnType<typeof hoursPresetOf>;
  onChange: (preset: ReturnType<typeof hoursPresetOf>) => void;
}) {
  const t = useTranslations("setup.steps.identity.hoursPresets");
  return (
    <div className="flex flex-wrap gap-1.5">
      {hoursPresets.map((preset) => {
        const checked = value === preset.id;
        return (
          <label key={preset.id} className={cn(chipClass, "h-[30px]")}>
            <input
              type="radio"
              name={name}
              value={preset.id}
              checked={checked}
              onChange={() => onChange(preset.id)}
              onClick={() => {
                if (checked) onChange(null);
              }}
              className="sr-only"
            />
            {t(preset.id)}
          </label>
        );
      })}
    </div>
  );
}

/**
 * "GOUVERNORAT": a button with the pin and the picked name; it opens the governorates as pills
 * (a radio group). A mouse pick closes the list and gives the focus back to the button; the
 * keyboard moves through the pills with the arrows and leaves with Escape.
 */
function GovernoratePicker({
  reference,
  value,
  onPick,
}: {
  reference: SetupCardProps["reference"];
  value: string | null;
  onPick: (code: string) => void;
}) {
  const t = useTranslations("setup.steps.identity");
  const locale = useLocale();
  const id = useId();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const picked = reference.governorates.find((gov) => gov.code === value);
  const pickedName = picked ? labelOf(picked.name, locale) : "";

  function close() {
    setOpen(false);
    button.current?.focus();
  }

  return (
    <div className="contents">
      <div className="block">
        <span className={kickerClass}>{t("governorate")}</span>
        <button
          ref={button}
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-label={
            pickedName ? t("governorateValue", { name: pickedName }) : t("governorateAria")
          }
          onClick={() => setOpen((now) => !now)}
          data-slot="shop-governorate"
          className={cn(
            inputClass,
            "mt-[5px] flex cursor-pointer items-center gap-[7px] text-start",
          )}
        >
          <Icon name="mapPin" size={13} strokeWidth={2.2} aria-hidden="true" className="shrink-0" />
          <span className="flex-1 truncate">{pickedName}</span>
        </button>
      </div>
      {open ? (
        <fieldset
          id={`${id}-list`}
          className="m-0 mt-2 flex min-w-0 tl-up flex-wrap gap-1 border-0 p-0 sm:col-span-2"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              close();
            }
          }}
        >
          <legend className="sr-only">{t("governorateAria")}</legend>
          {reference.governorates.map((gov) => (
            <label
              key={gov.code}
              className={govClass}
              onClick={(event: MouseEvent<HTMLLabelElement>) => {
                // a pointer pick closes the list; a keyboard pick (detail 0) keeps it open
                if (event.detail > 0) {
                  onPick(gov.code);
                  close();
                }
              }}
            >
              <input
                type="radio"
                name={`${id}-gov`}
                value={gov.code}
                checked={value === gov.code}
                onChange={() => onPick(gov.code)}
                className="sr-only"
              />
              {labelOf(gov.name, locale)}
            </label>
          ))}
        </fieldset>
      ) : null}
    </div>
  );
}

/** "LIEN GOOGLE MAPS": the field and its chip ("facultatif", "lien reconnu ✓", "pas un lien Maps"). */
function MapsField({
  value,
  error,
  onChange,
}: {
  value: string;
  error: string | undefined;
  onChange: (url: string) => void;
}) {
  const t = useTranslations("setup.steps.identity");
  const id = useId();
  // What is typed stays here; only a Maps link (or nothing) goes up. A new value from the page
  // (another tab, a reload) replaces the text, unless it is the one this field just sent.
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  const [sent, setSent] = useState<string | null>(null);
  if (value !== seen) {
    setSeen(value);
    if (value !== sent) setText(value);
  }
  const state = mapsStateOf(text);

  return (
    <div data-slot="maps">
      <label htmlFor={`${id}-maps`} className={cn(labClass, "mt-3")}>
        {t("maps")}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={`${id}-maps`}
          type="url"
          dir="ltr"
          inputMode="url"
          value={text}
          placeholder={t("mapsPlaceholder")}
          aria-label={t("mapsAria")}
          aria-describedby={`${id}-maps-state`}
          aria-invalid={state === "bad" || error ? true : undefined}
          onChange={(event) => {
            const next = event.target.value;
            setText(next);
            const nextState = mapsStateOf(next);
            if (nextState === "bad") return;
            const url = nextState === "ok" ? normaliseMapsLink(next) : "";
            setSent(url);
            onChange(url);
          }}
          data-slot="maps-input"
          className={cn(inputClass, "font-mono text-[13px]")}
        />
        <span
          id={`${id}-maps-state`}
          data-slot="maps-state"
          data-state={state}
          className={cn(statusChipClass, MAPS_TONE[state])}
        >
          {t(`mapsState.${state}`)}
        </span>
      </div>
      <FieldError code={error} />
      <p className={cn(noteClass, "m-0 mt-1.5")}>{t("mapsNote")}</p>
    </div>
  );
}
