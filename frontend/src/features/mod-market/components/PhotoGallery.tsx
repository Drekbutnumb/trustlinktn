"use client";

import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";

import { ProductPhoto } from "@/components/brand";
import { Chip, Mono } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import type { PhotoFacts } from "../api";
import { platformName } from "../data";

/** One photo as both APIs give it (the Marché's photos and a product in review's media). */
export interface GalleryPhoto {
  id: string;
  url: string | null;
  thumb_url?: string | null;
  facts?: PhotoFacts | null;
  /** The automatic check of a picture (review only): `flag` = a number or a face is visible. */
  check?: { state: string } | null;
}

/**
 * The product's photos as the Marché shows them (a big one, the thumbs under it) and, under them,
 * what the API knows of each photo: a registered original of a store, or seen earlier on another
 * page (facts with their link, never a verdict).
 */
export function PhotoGallery({
  photos,
  seed,
  category,
}: {
  photos: readonly GalleryPhoto[];
  seed: string;
  category?: string | null;
}) {
  const t = useTranslations("modMarket.photos");
  const [index, setIndex] = useState(0);
  const at = Math.min(index, Math.max(0, photos.length - 1));
  const current = photos[at];
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="photo-gallery">
      <div className="relative aspect-square overflow-hidden rounded-tile border border-line bg-panel2">
        <ProductPhoto
          url={current?.url ?? current?.thumb_url}
          seed={seed + at}
          category={category ?? null}
          fit="contain"
          className="block size-full"
        />
        <span className="absolute end-2 bottom-2 rounded-xs bg-bg/70 px-1.5 py-0.5 font-mono text-[11px] text-text">
          {photos.length ? `${at + 1} / ${photos.length}` : t("none")}
        </span>
      </div>
      {photos.length > 1 ? (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("thumbsAria")}>
          {photos.map((p, i) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setIndex(i)}
              aria-current={i === at ? "true" : undefined}
              aria-label={t("n", { n: i + 1 })}
              className={cn(
                "size-12 overflow-hidden rounded-sm border bg-panel2 p-0",
                i === at ? "border-text" : "border-line hover:border-line-hi",
              )}
            >
              <ProductPhoto
                url={p.thumb_url ?? p.url}
                seed={seed + i}
                category={category ?? null}
                className="block size-full"
              />
            </button>
          ))}
        </div>
      ) : null}
      <PhotoFactsList photos={photos} />
    </div>
  );
}

function PhotoFactsList({ photos }: { photos: readonly GalleryPhoto[] }) {
  const t = useTranslations("modMarket.photos");
  const format = useFormatter();
  const lines = photos.flatMap((p, i) => {
    const out: ReactNode[] = [];
    const original = p.facts?.registered_original_of;
    const seen = p.facts?.seen_earlier_on;
    if (original)
      out.push(
        <li key={`${p.id}-o`} className="flex flex-wrap items-center gap-1.5">
          <Chip variant="green">{t("n", { n: i + 1 })}</Chip>
          {t("original", { platform: platformName(original.platform) })}
          <a
            href={original.url}
            target="_blank"
            rel="noreferrer noopener"
            className="font-bold text-text"
          >
            <Mono>{original.handle ? `@${original.handle}` : platformName(original.platform)}</Mono>
          </a>
        </li>,
      );
    if (seen)
      out.push(
        <li key={`${p.id}-s`} className="flex flex-wrap items-center gap-1.5">
          <Chip variant="warn">{t("n", { n: i + 1 })}</Chip>
          {seen.first_seen
            ? t("seenOn", {
                platform: platformName(seen.platform),
                date: format.dateTime(new Date(seen.first_seen), { dateStyle: "medium" }),
              })
            : t("seenOnUndated", { platform: platformName(seen.platform) })}
          <a
            href={seen.url}
            target="_blank"
            rel="noreferrer noopener"
            className="font-bold text-text"
          >
            <Mono>{seen.handle ? `@${seen.handle}` : platformName(seen.platform)}</Mono>
          </a>
        </li>,
      );
    if (p.check?.state === "flag")
      out.push(
        <li key={`${p.id}-c`} className="flex flex-wrap items-center gap-1.5">
          <Chip variant="warn">{t("n", { n: i + 1 })}</Chip>
          {t("checkFlag")}
        </li>,
      );
    return out;
  });
  if (!lines.length) return null;
  return (
    <ul
      className="m-0 flex list-none flex-col gap-1.5 p-0 text-[12.5px] text-text-soft"
      data-testid="photo-facts"
    >
      {lines}
    </ul>
  );
}
