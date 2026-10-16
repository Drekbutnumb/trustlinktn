"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Icon } from "@/components/ui";
import { Link, useFormatter } from "@/i18n";
import { postHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { postReason } from "../api";
import { moderationOf } from "../rules";
import { PostRow, stampCls } from "./PostRow";

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Row) : {});

/**
 * "Mes publications": one of her posts as the public list shows it, with the stamp of what a
 * moderator did (hidden, removed) and the moderator's reason, which the post page gives its
 * author only. Nobody else ever sees this list.
 */
export function MyPostRow({ r }: { r: Row }) {
  const mod = moderationOf(str(r.status));
  return <PostRow r={r} extra={mod ? <Moderation kind={mod} postId={str(r.id)} /> : null} />;
}

function Moderation({ kind, postId }: { kind: "hidden" | "removed"; postId?: string }) {
  const t = useTranslations("profile.own");
  const [reason, setReason] = useState<string | null>(null);
  useEffect(() => {
    if (!postId) return;
    const c = new AbortController();
    postReason(postId, c.signal).then(setReason, () => undefined);
    return () => c.abort();
  }, [postId]);
  return (
    <div
      className="mt-3 flex flex-wrap items-center gap-2 rounded-tile border border-dashed border-warn-text/50 bg-warn-bg px-3 py-2 text-[12.5px] text-warn-text"
      data-testid="own-moderation"
    >
      <span className={cn(stampCls, "text-warn-text")}>{t(`status.${kind}`)}</span>
      <span className="min-w-0 flex-1">
        {reason ? t("reason", { reason }) : t(`statusSub.${kind}`)}
      </span>
    </div>
  );
}

/** "Mes commentaires": one of her comments, its post, and what a moderator did to it. */
export function MyCommentRow({ r }: { r: Row }) {
  const t = useTranslations("profile.own");
  const format = useFormatter();
  const [now] = useState(() => Date.now());
  const post = obj(r.post);
  const mod = moderationOf(str(r.status));
  const at = str(r.created_at);
  return (
    <article className="rounded-xl border border-line bg-panel px-[18px] py-4">
      <div className="flex items-center gap-2 text-[12px] text-muted">
        <Icon name="chat" size={13} />
        <span className="min-w-0 flex-1 truncate">
          {t.rich("onPost", {
            title: str(post.title),
            community: str(obj(post.community).name),
            b: (c) => <strong className="text-text">{c}</strong>,
          })}
        </span>
        <span className="shrink-0 font-mono text-[11px]">
          {at ? format.relativeTime(new Date(at), now) : ""}
        </span>
      </div>
      {mod ? (
        <div className="mt-2.5">
          <Moderation kind={mod} />
        </div>
      ) : null}
      <Link
        href={postHref(str(post.id) || str(r.post_id))}
        className="mt-2.5 block text-text no-underline hover:underline"
      >
        <p className="m-0 line-clamp-3 text-[14.5px] leading-[1.6] whitespace-pre-line" dir="auto">
          {str(r.body)}
        </p>
      </Link>
    </article>
  );
}
