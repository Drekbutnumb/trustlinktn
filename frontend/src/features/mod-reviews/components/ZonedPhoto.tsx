"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import { boxStyle, ZONE_KINDS, type MediaCheck } from "../data";

/**
 * A photo with the masking proposals of the automatic check drawn on it (boxes as fractions of
 * the picture: phone numbers in the warn colour, faces in red). The wrapper hugs the picture, so
 * the boxes stay on what they cover at any size.
 */
export function ZonedPhoto({
  src,
  check,
  zones,
  size = "md",
  onOpen,
  testId,
}: {
  src: string | null | undefined;
  check?: MediaCheck | null;
  zones: boolean;
  /** md: inside the case; lg: the large view */
  size?: "sm" | "md" | "lg";
  onOpen?: () => void;
  testId?: string;
}) {
  const t = useTranslations("modReviews");
  // the storage link is short-lived: a picture that does not load says so (the src is per case)
  const [failed, setFailed] = useState<string | null>(null);
  const maxH = size === "lg" ? "max-h-[78dvh]" : size === "sm" ? "max-h-[260px]" : "max-h-[38dvh]";
  if (!src || failed === src)
    return (
      <div
        className="grid min-h-[200px] place-items-center rounded-tile border border-dashed border-line-hi bg-panel2 text-[13px] text-muted"
        data-testid={testId}
        data-missing="true"
      >
        <span className="inline-flex items-center gap-2">
          <Icon name="image" size={16} /> {t("photo.noLink")}
        </span>
      </div>
    );
  const picture = (
    <span className="relative inline-block max-w-full align-top">
      {/* a short-lived storage link from the API (staff view) */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={t("photo.alt")}
        className={cn("block h-auto w-auto max-w-full rounded-md", maxH)}
        draggable={false}
        onError={() => setFailed(src)}
      />
      {ZONE_KINDS.map((k) =>
        (check?.[k.id] ?? []).map((b, i) => (
          <span
            key={`${k.id}-${i}`}
            aria-hidden
            className={cn(
              "pointer-events-none absolute rounded-xs border-2 motion-safe:transition-opacity motion-safe:duration-200",
              zones ? "opacity-100" : "opacity-0",
            )}
            style={{
              ...boxStyle(b),
              borderColor: k.color,
              background: `color-mix(in srgb, ${k.color} 16%, transparent)`,
            }}
            data-zone={k.id}
          >
            <span
              className="absolute -start-[9px] -top-[9px] grid size-[18px] place-items-center rounded-full text-bg"
              style={{ background: k.color }}
            >
              <Icon name={k.icon} size={10} strokeWidth={2.6} />
            </span>
          </span>
        )),
      )}
    </span>
  );
  return (
    <div
      className="flex justify-center rounded-tile border border-line bg-panel2 p-2.5"
      data-testid={testId}
    >
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          className="cursor-zoom-in border-0 bg-transparent p-0"
          aria-label={t("photo.large")}
        >
          {picture}
        </button>
      ) : (
        picture
      )}
    </div>
  );
}
