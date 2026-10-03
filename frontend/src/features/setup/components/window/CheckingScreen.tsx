"use client";

/**
 * "Nous lisons votre page." (drawing `w.isChecking`): what the scanner does, line by line, while
 * the beam passes over the page copy on the right. Readable as text, still under reduced motion.
 */
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Tick } from "./bits";
import { READS } from "./data";

/** Handles and codes keep their own direction inside an Arabic sentence. */
const isolate = (chunks: ReactNode) => <bdi dir="ltr">{chunks}</bdi>;

export function CheckingScreen({ pageText, code }: { pageText: string; code: string }) {
  const t = useTranslations("setup.window.checking");
  return (
    <div data-screen="checking" className="pt-16 pb-2.5 max-sm:pt-6">
      <div className="font-display text-[24px] font-bold tracking-[-0.02em]">{t("title")}</div>
      <p className="m-0 mt-2 max-w-[420px] text-[14.5px] leading-[1.6] text-muted">
        {t.rich("text", { page: pageText, code, ltr: isolate })}
        <span className="max-[1100px]:hidden"> {t("look")}</span>
      </p>
      <ul className="m-0 mt-[22px] flex list-none flex-col gap-2.5 p-0">
        {READS.map((read) => (
          <li
            key={read.id}
            data-read={read.id}
            className="flex tl-up items-center gap-2.5 text-[13.5px] text-text"
            style={{ animationDelay: read.delay }}
          >
            <Tick />
            <span>{t.rich(`reads.${read.id}`, { code, ltr: isolate })}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
