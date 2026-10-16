"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Icon } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import type { Comment, Post, Sort } from "../api";
import { agoOf } from "../rules";

/** What every comment of the page needs to know. */
export type PostCtx = {
  post: Post;
  animateurs: string[];
  isAnimateur: boolean;
  signedIn: boolean;
  now: number;
  sort: Sort;
  /** Names the "@" button may cite (already on the page; never a suggestion of anyone else). */
  citable: string[];
  onPosted: (c: Comment) => void;
  onAccept: (commentId: string | null) => Promise<void>;
};

/** "il y a 35 min", "il y a 3 h", then a date. */
export function useAgo() {
  const t = useTranslations("post.ago");
  const format = useFormatter();
  return (at: string, now: number) => {
    const a = agoOf(at, now);
    if (a.key === "now") return t("now");
    if (a.key === "date") return format.dateTime(a.values.date, { day: "numeric", month: "short" });
    return t(a.key, a.values);
  };
}

export function Chip({
  tone,
  children,
}: {
  tone: "warn" | "seller" | "red" | "ok" | "plain";
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded-xs border px-1.5 text-[11px] font-bold",
        tone === "warn" && "border-warn-text text-warn-text",
        tone === "seller" && "border-seller text-seller",
        tone === "red" && "border-red text-red",
        tone === "ok" && "border-ok-line text-green",
        tone === "plain" && "border-line text-muted",
      )}
    >
      {children}
    </span>
  );
}

export function initials(name: string): string {
  const words = name.replace(/^@/, "").trim().split(/\s+/);
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 1)).toUpperCase();
}

export function Picture({
  url,
  masked = false,
}: {
  url: string | null | undefined;
  masked?: boolean;
}) {
  const t = useTranslations("post");
  return (
    <span className="relative inline-block h-[88px] w-[120px] overflow-hidden rounded-md border border-line bg-panel2">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- presigned storage URLs
        <img src={url} alt="" className="size-full object-cover" />
      ) : null}
      {masked ? (
        <span className="absolute inset-x-0 bottom-0 bg-bg/80 py-0.5 text-center text-[11px] font-bold">
          {t("maskedPicture")}
        </span>
      ) : null}
    </span>
  );
}

/** A reply's file (a PDF), not a picture. */
export function isFile(media: { mime: string }): boolean {
  return !media.mime.startsWith("image/");
}

/** A file of a reply (a PDF): its name and kind, opened in a new tab. */
export function FileChip({
  media,
  onRemove,
}: {
  media: { id: string; mime: string; url?: string | null };
  /** In the composer: "Retirer". */
  onRemove?: () => void;
}) {
  const t = useTranslations("post.composer");
  const kind =
    media.mime === "application/pdf" ? "PDF" : media.mime.split("/").pop()?.toUpperCase();
  const inner = (
    <>
      <span
        aria-hidden
        className="grid size-[30px] shrink-0 place-items-center rounded-sm border border-line2 text-muted"
      >
        <Icon name="clipboard" size={15} />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[12.5px] font-bold">{t("file")}</span>
        <span className="block text-[11px] text-muted">{kind}</span>
      </span>
    </>
  );
  const box =
    "relative flex h-[52px] max-w-[220px] items-center gap-2 rounded-md border border-line bg-panel2 ps-2 pe-3 text-text no-underline";
  return (
    <span className="relative inline-flex" data-testid="file-chip">
      {media.url && !onRemove ? (
        <a href={media.url} target="_blank" rel="noopener noreferrer" className={box}>
          {inner}
        </a>
      ) : (
        <span className={box}>{inner}</span>
      )}
      {onRemove ? <RemoveButton onClick={onRemove} /> : null}
    </span>
  );
}

/** The small "×" on an attachment in a composer (drawing "Retirer"). */
export function RemoveButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations("post.composer");
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t("remove")}
      title={t("remove")}
      className="absolute end-1 top-1 grid size-5 place-items-center rounded-full border-0 bg-mask/80 text-on-photo"
    >
      <Icon name="close" size={10} strokeWidth={3.2} />
    </button>
  );
}

/** A member reads as "@nickname"; a store keeps its name. */
export function nameOf(author: { kind: string; display_name: string }): string {
  return author.kind === "user" && !author.display_name.startsWith("@")
    ? `@${author.display_name}`
    : author.display_name;
}
