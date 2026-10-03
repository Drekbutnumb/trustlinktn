"use client";

/**
 * "Pas possible ? Importez une capture de votre page" (drawing: signup-desktop, ending of a
 * store with a page). A file is imported, never "sent" (decisions.md, "Upload wording"): the
 * whole row is a real file picker. Once a file is chosen the row shows it back (thumbnail, name,
 * size in plain words) with "Retirer" while it goes up; "Continuer" then hands it to the
 * moderators. Nothing here talks to the API: the flow's actions do (`chooseShot`, `removeShot`,
 * `submitShot`).
 */
import { useLocale, useTranslations } from "next-intl";
import type { ChangeEvent } from "react";

import { Icon, Spinner } from "@/components/ui";
import { cn } from "@/lib/utils";

import { useErrorText } from "./errors";
import { formatFileSize, SHOT_ACCEPT } from "../../rules";
import type { StoreShot } from "../../types";

export interface ShotImportProps {
  shot: StoreShot;
  /** A file was picked in the file dialog. */
  onChoose: (file: File) => void;
  onRemove: () => void;
  /** "Continuer": hand the imported screenshot to the moderators, then go on. */
  onContinue: () => void;
}

export function ShotImport({ shot, onChoose, onRemove, onContinue }: ShotImportProps) {
  const t = useTranslations("signup.done.store.shot");
  const locale = useLocale();
  const errorText = useErrorText();

  function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // The same file can be picked again after "Retirer".
    event.target.value = "";
    if (file) onChoose(file);
  }

  const error = shot.error ? (
    <p
      role="alert"
      data-slot="shot-error"
      className="m-0 flex items-start gap-2 text-[13px] leading-[1.45] font-semibold text-red-text"
    >
      {errorText(shot.error)}
    </p>
  ) : null;

  if (shot.status === "none") {
    return (
      <div data-slot="shot-import" data-state="none" className="flex flex-col gap-2">
        <label
          className={cn(
            "relative flex cursor-pointer items-center gap-3 overflow-hidden rounded-md border-[1.5px] border-dashed border-line-hi px-3.5 py-3",
            "transition-colors duration-normal ease-[ease] hover:border-text",
            "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-red",
          )}
        >
          <Icon name="image" size={20} strokeWidth={2} className="shrink-0 text-muted" />
          <span className="min-w-0 grow">
            <span className="block text-[14px] font-bold">{t("title")}</span>
            <span className="block text-[12.5px] text-muted">{t("text")}</span>
          </span>
          <span
            aria-hidden="true"
            className="flex h-9 items-center rounded-md border border-line-hi px-3 text-[13.5px] font-bold"
          >
            {t("import")}
          </span>
          <input
            type="file"
            accept={SHOT_ACCEPT}
            onChange={pick}
            aria-label={t("inputLabel")}
            data-slot="shot-input"
            className="absolute inset-0 size-full cursor-pointer text-[0px] opacity-0"
          />
        </label>
        {error}
      </div>
    );
  }

  const size = formatFileSize(shot.size, locale);
  const sizeText = t(`size.${size.unit}`, { value: size.value });
  const busy = shot.status === "uploading" || shot.status === "sending" || shot.status === "sent";
  const info =
    shot.status === "uploading"
      ? t("uploading", { size: sizeText })
      : shot.status === "ready"
        ? t("ready", { size: sizeText })
        : t("sending", { size: sizeText });

  return (
    <div data-slot="shot-import" data-state={shot.status} className="flex flex-col gap-2">
      <div className="flex tl-up flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-mint/35 bg-mint/10 px-3 py-2.5">
        <span
          aria-hidden="true"
          data-slot="shot-thumb"
          style={shot.previewUrl ? { backgroundImage: `url("${shot.previewUrl}")` } : undefined}
          className="size-11 shrink-0 rounded-sm border border-line-hi bg-input bg-cover bg-center bg-no-repeat"
        />
        <span className="min-w-0 grow basis-40">
          <span
            data-slot="shot-name"
            className="block truncate text-[14px] font-bold"
            title={shot.name}
          >
            {shot.name}
          </span>
          <span aria-live="polite" className="block text-[12.5px] text-muted">
            {info}
          </span>
        </span>
        <span className="ms-auto flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onRemove}
            disabled={shot.status === "sending" || shot.status === "sent"}
            className="h-9 shrink-0 rounded-sm border-0 bg-transparent px-2.5 font-sans text-[13px] font-bold text-muted disabled:opacity-50"
          >
            {t("remove")}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!busy) onContinue();
            }}
            aria-disabled={busy ? true : undefined}
            data-slot="shot-continue"
            className={cn(
              "flex h-9 shrink-0 items-center gap-2 rounded-md border border-line-hi bg-transparent px-3 font-sans text-[13.5px] font-bold text-text",
              busy && "opacity-60",
            )}
          >
            {shot.status === "sending" || shot.status === "sent" ? <Spinner size={14} /> : null}
            {t("continue")}
          </button>
        </span>
      </div>
      {error}
    </div>
  );
}
