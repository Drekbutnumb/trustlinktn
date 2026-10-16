"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { cn } from "@/lib/utils";

import type { AsPictured as AsPicturedData } from "../api";
import { AS_PICTURED_SQUARES, picturedSquares } from "../rules";

/**
 * "Reçu comme sur la photo : 9 acheteurs sur 10" with its ten squares (drawing home-desktop, the
 * card and the window), or "Pas encore assez de commandes" below the minimum of answers. The
 * question mark (or the link in the window) opens "D'où vient ce chiffre." The store can't change it.
 */
export function AsPicturedMeter({
  data,
  size = "sm",
  why: whyStyle = "dot",
  onBuyers,
  buyersLabel,
}: {
  data: AsPicturedData | null | undefined;
  size?: "sm" | "md";
  /** `dot`: a small "?" (the card); `link`: "D'où vient ce chiffre ?" under it (the window). */
  why?: "dot" | "link";
  /** The window: the row opens "Les acheteurs". */
  onBuyers?: () => void;
  buyersLabel?: string;
}) {
  const t = useTranslations("market.pictured");
  const [why, setWhy] = useState(false);
  const on = picturedSquares(data);
  const known = on !== null;
  const yes = data?.yes ?? 0;
  const answered = data?.answered ?? 0;
  const squares = (
    <span
      role="img"
      aria-label={known ? t("aria", { yes, answered }) : t("none")}
      className="inline-flex gap-[2px]"
    >
      {Array.from({ length: AS_PICTURED_SQUARES }, (_, i) => (
        <span
          key={i}
          className={cn(
            "rounded-[2px]",
            size === "md" ? "size-2.5" : "size-[9px]",
            known && i < (on ?? 0) ? "bg-green" : "bg-line-hi",
            !known && "opacity-60",
          )}
        />
      ))}
    </span>
  );
  const words = (
    <span className={size === "md" ? "text-[13px]" : "text-[12.5px]"}>
      <strong>{known ? t("label") : t("none")}</strong>{" "}
      <span className="text-muted">
        {known ? t("sub", { yes, answered }) : t(size === "md" ? "noneShort" : "noneSub")}
      </span>
    </span>
  );
  const explanation = why ? (
    <p
      className="m-0 mt-2 rounded-md border border-line2 bg-input px-3 py-2 text-[12.5px] leading-[1.5] text-muted"
      data-testid="pictured-why"
    >
      <strong className="text-text">{t("whyB")}</strong> {t("whyText", { n: data?.minimum ?? 3 })}
    </p>
  ) : null;
  return (
    <div data-testid="as-pictured">
      {onBuyers ? (
        <button
          type="button"
          onClick={onBuyers}
          className="-mx-2 flex w-[calc(100%+16px)] flex-wrap items-center gap-2 rounded-md border-0 bg-transparent p-2 text-start text-text hover:bg-panel2/50"
        >
          {squares}
          {words}
          <span className="flex-1" />
          {buyersLabel ? (
            <span className="text-[12.5px] font-semibold text-muted">{buyersLabel} ›</span>
          ) : null}
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {squares}
          {words}
          {whyStyle === "dot" ? (
            <button
              type="button"
              aria-expanded={why}
              aria-label={t("why")}
              title={t("why")}
              onClick={() => setWhy(!why)}
              className="grid size-5 place-items-center rounded-full border border-line-hi bg-transparent p-0 font-mono text-[11px] font-semibold text-muted"
            >
              ?
            </button>
          ) : null}
        </div>
      )}
      {whyStyle === "link" ? (
        <button
          type="button"
          aria-expanded={why}
          onClick={() => setWhy(!why)}
          className="border-0 bg-transparent p-0 text-[12.5px] font-bold text-text underline underline-offset-[3px]"
        >
          {why ? t("whyHide") : t("why")}
        </button>
      ) : null}
      {explanation}
    </div>
  );
}
