"use client";

/**
 * "LOGO" (drawing `logoSm`, `tints`, `logoUpLabel`): the small logo (the initials on the tint, or
 * the imported picture), the six tints of the page (a radio group of swatches), "Importer un
 * logo" (a real file picker: the page uploads the file and sets it) and, once there is a logo,
 * "Changer le logo" and "Retirer". A file is imported, never "sent" (decisions.md "Upload
 * wording").
 */
import { useTranslations } from "next-intl";
import { useId, useState, type ChangeEvent, type CSSProperties } from "react";

import { Icon, Spinner } from "@/components/ui";
import { isApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

import { LOGO_ACCEPT, NAMED_TINTS, type NamedTint } from "./data";
import { FieldError, kickerClass, toolClass } from "./parts";
import type { SetupCardProps } from "./types";
import { DEFAULT_TINT, initialsOf } from "../../data";

type Upload = { status: "idle" } | { status: "busy" } | { status: "error"; code: string };

function isNamedTint(code: string): code is NamedTint {
  return (NAMED_TINTS as readonly string[]).includes(code);
}

export function LogoRow({
  reference,
  details,
  onDetailsChange,
  onImportLogo,
  errors,
  name,
}: SetupCardProps & { name: string }) {
  const t = useTranslations("setup.steps.identity");
  const id = useId();
  const [upload, setUpload] = useState<Upload>({ status: "idle" });
  const tints = reference.tints.length > 0 ? reference.tints : [DEFAULT_TINT];
  const tint = details.tint && tints.includes(details.tint) ? details.tint : tints[0];
  const logoUrl = details.logo?.url ?? null;
  const busy = upload.status === "busy";

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // the same file can be picked again after "Retirer"
    event.target.value = "";
    if (!file) return;
    setUpload({ status: "busy" });
    try {
      await onImportLogo(file);
      setUpload({ status: "idle" });
    } catch (error) {
      setUpload({ status: "error", code: isApiError(error) ? error.code : "network" });
    }
  }

  const tintName = (code: string) => (isNamedTint(code) ? t(`tints.${code}`) : code);

  return (
    <div data-slot="logo">
      <div className="mt-[14px] flex flex-wrap items-center gap-2">
        <span className={kickerClass}>{t("logo")}</span>
        <span
          aria-hidden="true"
          data-slot="logo-preview"
          style={
            logoUrl
              ? ({
                  background: `center / cover no-repeat url(${JSON.stringify(logoUrl)})`,
                } as CSSProperties)
              : undefined
          }
          className={cn(
            "flex size-[38px] shrink-0 items-center justify-center rounded-tile font-display text-[13px] font-bold",
            logoUrl
              ? "text-transparent"
              : "bg-[linear-gradient(150deg,var(--st),color-mix(in_srgb,var(--st)_55%,var(--screen)))] text-white",
          )}
        >
          {initialsOf(name)}
        </span>
        <div role="radiogroup" aria-label={t("tintsAria")} className="flex items-center gap-2">
          {tints.map((code) => (
            <label
              key={code}
              title={tintName(code)}
              data-tint={code}
              style={
                {
                  background: `linear-gradient(135deg, var(--tint-${code}, var(--line-hi)), var(--tint-${code}-deep, var(--line-hi)))`,
                } as CSSProperties
              }
              className={cn(
                "size-6 cursor-pointer rounded-full border-2 border-transparent",
                "has-[:checked]:border-text has-[:checked]:shadow-[inset_0_0_0_2px_var(--bg)]",
                "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-red",
              )}
            >
              <input
                type="radio"
                name={`${id}-tint`}
                value={code}
                checked={tint === code}
                aria-label={tintName(code)}
                onChange={() => onDetailsChange({ tint: code })}
                className="sr-only"
              />
            </label>
          ))}
        </div>
        <label
          className={cn(
            toolClass,
            "relative cursor-pointer overflow-hidden",
            "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-red",
            busy && "pointer-events-none opacity-70",
          )}
        >
          {busy ? <Spinner size={12} /> : <Icon name="picture" size={12} strokeWidth={2.1} />}
          {busy ? t("logoImporting") : logoUrl ? t("logoChange") : t("logoImport")}
          <input
            type="file"
            accept={LOGO_ACCEPT}
            onChange={pick}
            disabled={busy}
            aria-label={logoUrl ? t("logoChange") : t("logoImport")}
            data-slot="logo-input"
            className="absolute inset-0 size-full cursor-pointer text-[0px] opacity-0"
          />
        </label>
        {logoUrl && !busy ? (
          <button
            type="button"
            onClick={() => onDetailsChange({ logo: null })}
            data-slot="logo-remove"
            className="h-[30px] cursor-pointer rounded-sm border border-transparent bg-transparent px-2.5 text-[13px] font-semibold text-muted hover:border-line hover:bg-panel2 hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red"
          >
            {t("logoRemove")}
          </button>
        ) : null}
      </div>
      <FieldError
        code={upload.status === "error" ? upload.code : (errors.logo_media_id ?? errors.tint)}
      />
    </div>
  );
}
