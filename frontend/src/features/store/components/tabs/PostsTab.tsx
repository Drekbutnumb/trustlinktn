"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { SharedProduct } from "@/components/brand";
import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { postHref, ROUTES } from "@/lib/routes";

import { Empty, More, num, obj, str, type Any } from "./parts";
import { storePosts } from "../../api";
import { usePages, type ListPage } from "../../hooks";

/** Where the store writes a post: the community composer in its store mode. */
export const COMPOSE_STORE_HREF = `${ROUTES.home}?feed=community&compose=store`;

/**
 * "Publications": the store's posts, newest first, a page at a time. Its owner (her own view)
 * sees "Écrire" (the composer as the store) and her raw numbers under each post.
 */
export function PostsTab({ profileId, owner }: { profileId: string; owner: boolean }) {
  const t = useTranslations("store.posts");
  const format = useFormatter();
  const [now] = useState(() => Date.now());
  const pages = usePages<Any, ListPage<Any>>(
    (cursor, signal) => storePosts(profileId, signal, cursor) as unknown as Promise<ListPage<Any>>,
    profileId,
  );
  const rows = pages.first ? pages.items : pages.failed ? [] : null;
  const write = owner ? (
    <Link
      href={COMPOSE_STORE_HREF}
      className="mb-3 flex items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3 text-[14px] text-muted no-underline hover:border-line-hi"
      data-testid="store-write-post"
    >
      <Icon name="pencil" size={16} />
      <span className="flex-1">{t("write")}</span>
      <strong className="text-text">{t("writeGo")} ›</strong>
    </Link>
  ) : null;
  if (rows && !rows.length)
    return (
      <>
        {write}
        <Empty text={t("none")} />
      </>
    );
  return (
    <>
      {write}
      <ul className="m-0 flex list-none flex-col gap-3 p-0" data-testid="store-posts">
        {(rows ?? []).map((p) => (
          <li key={str(p.id)}>
            <Link
              href={postHref(str(p.id))}
              className="block rounded-xl border border-line bg-panel p-4 text-text no-underline hover:border-line-hi"
            >
              <p className="m-0 text-[12px] text-muted">
                {str(p.created_at) ? format.relativeTime(new Date(str(p.created_at)), now) : ""}
                {str(obj(p.community).name) ? ` · ${str(obj(p.community).name)}` : ""}
              </p>
              <p className="m-0 mt-1 line-clamp-3 text-[14px] leading-normal">
                {str(p.title) || str(p.body_preview) || str(p.body)}
              </p>
              {owner && p.owner_stats ? (
                <p className="m-0 mt-2 font-mono text-[11.5px] text-muted">
                  {t("stats", {
                    views: num(obj(p.owner_stats).views),
                    reactions: num(obj(p.owner_stats).reactions),
                    comments: num(obj(p.owner_stats).comments),
                  })}
                </p>
              ) : null}
            </Link>
            {p.shared_product ? (
              <SharedProduct
                shared={p.shared_product as Parameters<typeof SharedProduct>[0]["shared"]}
              />
            ) : null}
          </li>
        ))}
      </ul>
      <More pagination={pages.pagination} testId="store-posts-more" />
    </>
  );
}
