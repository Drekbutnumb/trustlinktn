import { useTranslations } from "next-intl";

import { Reveal } from "@/components/motion";
import { cn } from "@/lib/utils";

export interface TitleStripProps {
  /** id of the heading, referenced by the section's aria-labelledby. */
  titleId: string;
  className?: string;
}

/**
 * The glass strip that opens the section: red edge, "COMMENT ON VÉRIFIE"
 * label, the heading, a line fading towards the note "L'IA prépare le
 * dossier. Une personne décide. Toujours." (the only section title allowed
 * inside a card, see docs/decisions.md). Wraps on narrow screens.
 */
export function TitleStrip({ titleId, className }: TitleStripProps) {
  const t = useTranslations("journey");

  return (
    <Reveal
      data-slot="journey-strip"
      className={cn(
        "flex flex-wrap items-center gap-x-5 gap-y-3 rounded-strip border border-line bg-panel py-3.5 ps-4 pe-5 shadow-md backdrop-blur-[14px]",
        className,
      )}
    >
      <span aria-hidden="true" className="w-1 self-stretch rounded-full bg-red-gradient-v" />

      <div className="flex min-w-0 flex-col gap-1">
        <p className="m-0 text-[12px] font-bold tracking-[0.12em] text-red-text uppercase">
          {t("label")}
        </p>
        <h2
          id={titleId}
          className="m-0 font-display text-[22px] leading-[1.1] font-semibold tracking-[-0.02em] text-text md:text-[28px]"
        >
          {t("title")}
        </h2>
      </div>

      <span
        aria-hidden="true"
        className="hidden h-px min-w-6 flex-1 bg-[linear-gradient(90deg,var(--line-hi),transparent)] md:block rtl:bg-[linear-gradient(270deg,var(--line-hi),transparent)]"
      />

      <p className="m-0 text-[14px] font-medium text-muted md:whitespace-nowrap">
        {t.rich("note", {
          b: (chunks) => <b className="font-bold text-text">{chunks}</b>,
        })}
      </p>
    </Reveal>
  );
}
