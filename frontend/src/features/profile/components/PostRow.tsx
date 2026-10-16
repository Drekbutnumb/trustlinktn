"use client";

import { ThumbsUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { SharedProduct } from "@/components/brand";
import { Icon } from "@/components/ui";
import { Link, useFormatter } from "@/i18n";
import type { components } from "@/lib/api";
import { postHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import styles from "./Profile.module.css";

type Row = Record<string, unknown>;
type Shared = components["schemas"]["SharedProductOut"];
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" ? v : 0);
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Row) : {});

/** A post of the profile's lists (her public posts, and her own list with a moderation stamp). */
export function PostRow({ r, extra }: { r: Row; extra?: React.ReactNode }) {
  const t = useTranslations("profile");
  const format = useFormatter();
  const [now] = useState(() => Date.now());
  const community = obj(r.community);
  const author = obj(r.author);
  const counts = obj(r.counts);
  const at = str(r.created_at);
  const name = str(author.display_name);
  const href = postHref(str(r.id));
  const body = str(r.body_preview) || str(r.body) || str(r.text);
  const shared = r.shared_product as Shared | null | undefined;
  const useful = num(counts.helpful) || num(r.useful) || num(r.useful_count);
  const comments = num(counts.comments) || num(r.comments) || num(r.comment_count);
  return (
    <article className="relative rounded-xl border border-line bg-panel px-[18px] py-4">
      <div className="flex items-center gap-2.5">
        <span aria-hidden className={styles.avSm}>
          {(name || "?").slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          {name ? (
            <div className="text-[14px] font-bold">
              <bdi dir="ltr">@{name}</bdi>
            </div>
          ) : null}
          <div className="text-[12px] text-muted">
            {at ? format.relativeTime(new Date(at), now) : ""}
            {str(community.name) ? (
              <>
                {" · "}
                {t.rich("inCommunity", {
                  name: str(community.name),
                  b: (c) => <strong className="text-text">{c}</strong>,
                })}
              </>
            ) : null}
          </div>
        </div>
      </div>
      {extra}
      <Link href={href} className="mt-3 block text-text no-underline hover:underline">
        {str(r.title) ? (
          <strong className="block text-[15px]" dir="auto">
            {str(r.title)}
          </strong>
        ) : null}
        {body ? (
          <p className="m-0 mt-1 line-clamp-3 text-[15px] leading-[1.6]" dir="auto">
            {body}
          </p>
        ) : null}
      </Link>
      {shared ? <SharedProduct shared={shared} /> : null}
      <div className="mt-3 flex items-center gap-1.5">
        <span className={toolCls}>
          <ThumbsUp size={12} strokeWidth={2.2} aria-hidden />
          {t("useful", { n: useful })}
        </span>
        <Link href={href} className={cn(toolCls, "no-underline hover:text-text")}>
          <Icon name="chat" size={12} strokeWidth={2.2} />
          {t("comments", { n: comments })}
        </Link>
      </div>
    </article>
  );
}

const toolCls =
  "inline-flex h-[30px] items-center gap-[5px] rounded-pill border border-line bg-transparent px-[9px] text-[12px] font-bold whitespace-nowrap text-muted";

/** The small stamps of the profile ("achats vérifiés", "Masquée par un modérateur"). */
export const stampCls =
  "inline-flex h-[22px] shrink-0 items-center rounded-xs border-[1.5px] border-current px-2 font-mono text-[9.5px] font-bold tracking-[0.09em] whitespace-nowrap uppercase";
