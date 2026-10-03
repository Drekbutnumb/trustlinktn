"use client";

/**
 * "Le code n'a pas été trouvé." (drawing `w.isNotFound`): try again, or import a screenshot of
 * the page where the code shows. "Importer" opens the real file picker; the picked file comes
 * back as a small picture, its name and its size in plain words, with "Retirer". The footer's
 * "Envoyer au modérateur" uploads it.
 */
import { useFormatter, useTranslations } from "next-intl";
import { useRef } from "react";

import { Icon } from "@/components/ui";
import { cn, focusRing } from "@/lib/utils";

import { SectionLabel } from "./bits";
import { SHOT_ACCEPT, WINDOW_ICONS } from "./data";
import type { PickedShot } from "./useWindowFlow";
import { sizeParts } from "./view";
import styles from "./window.module.css";

export interface NotFoundScreenProps {
  shot: PickedShot | null;
  /** The screenshot is going up (0..1). */
  sending: boolean;
  progress: number;
  maxMb: number;
  onPick: (file: File) => void;
  onDrop: () => void;
}

export function NotFoundScreen(props: NotFoundScreenProps) {
  const t = useTranslations("setup.window.notfound");
  return (
    <div data-screen="notfound">
      <div className="flex gap-3 rounded-strip border-[1.5px] border-dashed border-warn-text px-4 py-3.5">
        <span className="mt-0.5 flex text-warn-text">
          <Icon name={WINDOW_ICONS.notFound} size={18} strokeWidth={2.1} />
        </span>
        <span className="text-[14px] leading-[1.55]">
          <strong>{t("strong")}</strong>
          <br />
          <span className="text-muted">{t("text")}</span>
        </span>
      </div>
      <SectionLabel>{t("private")}</SectionLabel>
      <p className="m-0 text-[13.5px] leading-[1.55] text-muted">{t("shotText")}</p>
      <ShotImport {...props} />
    </div>
  );
}

function ShotImport({ shot, sending, progress, maxMb, onPick, onDrop }: NotFoundScreenProps) {
  const t = useTranslations("setup.window.shot");
  const format = useFormatter();
  const input = useRef<HTMLInputElement | null>(null);

  if (!shot) {
    return (
      <label
        data-slot="shot-import"
        className={cn(
          styles.proof,
          "relative mt-2.5 flex h-[84px] w-full cursor-pointer flex-col items-center justify-center gap-1.5 overflow-hidden rounded-strip border-[1.5px] border-dashed border-line-hi text-[12px] font-bold text-muted",
        )}
      >
        <Icon name={WINDOW_ICONS.shot} size={18} strokeWidth={2.1} />
        {t("import")}
        <span className="font-normal text-faint">
          {t("formats", { max: format.number(maxMb) })}
        </span>
        <input
          type="file"
          accept={SHOT_ACCEPT}
          ref={input}
          aria-label={t("import")}
          onChange={(event) => {
            const file = event.target.files?.[0];
            // The same file can be picked again after "Retirer".
            event.target.value = "";
            if (file) onPick(file);
          }}
          className="absolute inset-0 size-full cursor-pointer text-[0] opacity-0"
        />
      </label>
    );
  }

  const parts = sizeParts(shot.file.size);
  const size = t(parts.unit, { size: format.number(parts.value, { maximumFractionDigits: 1 }) });
  return (
    <div
      data-slot="shot-picked"
      className={cn(
        styles.picked,
        "mt-2.5 flex w-full tl-up items-center gap-3 rounded-strip border-[1.5px] p-2.5 text-[12px] font-bold text-muted",
      )}
    >
      <span
        aria-hidden="true"
        data-slot="shot-thumb"
        className="size-[52px] shrink-0 rounded-md border border-line-hi bg-panel2 bg-cover bg-center"
        style={{ backgroundImage: `url(${JSON.stringify(shot.url)})` }}
      />
      <span className="min-w-0 flex-1 text-start">
        <span className="block truncate text-[13.5px] text-text">{shot.file.name}</span>
        <span className="block font-normal" aria-live="polite">
          {sending
            ? t("sending", { size, percent: Math.round(progress * 100) })
            : t("ready", { size })}
        </span>
      </span>
      <button
        type="button"
        onClick={() => {
          onDrop();
          // The button goes away: the keyboard lands on "Importer" again.
          requestAnimationFrame(() => input.current?.focus());
        }}
        disabled={sending}
        className={cn(
          "inline-flex h-[30px] shrink-0 cursor-pointer items-center rounded-pill border border-line bg-transparent px-[9px] text-[12px] font-bold whitespace-nowrap text-muted transition-colors duration-200 hover:border-line-hi hover:bg-panel2 hover:text-text disabled:cursor-not-allowed disabled:opacity-45",
          focusRing,
        )}
      >
        {t("remove")}
      </button>
    </div>
  );
}
