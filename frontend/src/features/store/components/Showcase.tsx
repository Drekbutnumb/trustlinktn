"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { Link } from "@/i18n";
import { postHref } from "@/lib/routes";

import type { StorePage } from "../api";
import { blockOrder } from "../rules";
import { ProductCard } from "./ProductCard";

type Any = Record<string, unknown>;
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Any) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const list = (v: unknown) => (Array.isArray(v) ? (v as Any[]) : []);

/**
 * "Vitrine" (drawing store-desktop): the blocks the store puts forward, in its order — "À la une"
 * (its pins, a big card and two), "Nouveautés", "Les plus commandés" (a numbered list), "Dernières
 * publications". Every number is a fact; nothing is paid, nothing is "recommended".
 */
export function Showcase({
  page,
  onAll,
  onPosts,
}: {
  page: StorePage;
  onAll: () => void;
  onPosts: () => void;
}) {
  const t = useTranslations("store.showcase");
  const format = useFormatter();
  const [now] = useState(() => Date.now());
  const s = obj((page as unknown as Any).showcase);
  const names = Object.fromEntries(
    list((page as unknown as Any).categories).map((c) => [str(c.code), c.name]),
  );
  const order = blockOrder(list(s.blocks).map((b) => String(b)));
  const pinned = list(s.pinned);
  const fresh = list(s.new);
  const top = list(s.most_ordered);
  const posts = list(s.latest_posts);
  const empty = !pinned.length && !fresh.length && !top.length && !posts.length;
  if (empty)
    return (
      <p
        className="m-0 rounded-lg border border-dashed border-line p-6 text-center text-[13.5px] text-muted"
        data-testid="showcase-empty"
      >
        {t("empty")}
      </p>
    );
  return (
    <div className="flex flex-col gap-7" data-testid="showcase">
      {order.map((b) =>
        b === "pinned" && pinned.length ? (
          <Block key={b} k={t("pinned")}>
            <div className="grid grid-cols-[1.25fr_1fr] gap-3 max-[700px]:grid-cols-1">
              <ProductCard names={names} p={pinned[0]!} size="lg" badge={t("pinBadge")} />
              <div className="grid gap-3">
                {pinned.slice(1, 3).map((p) => (
                  <ProductCard
                    names={names}
                    key={str(p.id)}
                    p={p}
                    size="wide"
                    badge={t("pinBadge")}
                  />
                ))}
              </div>
            </div>
          </Block>
        ) : b === "new" && fresh.length ? (
          <Block key={b} k={t("new")} action={t("allProducts")} onAction={onAll}>
            <div className="grid grid-cols-3 gap-3 max-[700px]:grid-cols-2">
              {fresh.slice(0, 3).map((p) => (
                <ProductCard names={names} key={str(p.id)} p={p} badge={t("newBadge")} />
              ))}
            </div>
          </Block>
        ) : b === "most_ordered" && top.length ? (
          <Block key={b} k={t("mostOrdered")}>
            <ol className="m-0 list-none overflow-hidden rounded-xl border border-line bg-panel p-0">
              {top.slice(0, 3).map((p, i) => (
                <li
                  key={str(p.id)}
                  className="flex items-center gap-3 border-t border-line2 px-3 first:border-t-0"
                >
                  <span className="w-7 font-mono text-[18px] text-muted">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <div className="min-w-0 flex-1">
                    <ProductCard names={names} p={p} size="row" />
                  </div>
                </li>
              ))}
            </ol>
          </Block>
        ) : b === "latest_posts" && posts.length ? (
          <Block key={b} k={t("latestPosts")} action={t("allPosts")} onAction={onPosts}>
            {/* the latest one, whole, as drawn: its words and the product it shares */}
            {posts.slice(0, 1).map((p) => (
              <article
                key={str(p.id)}
                className="rounded-xl border border-line bg-panel px-[18px] py-4 text-text"
              >
                <p className="m-0 text-[12px] text-muted">
                  {str(p.created_at) ? format.relativeTime(new Date(str(p.created_at)), now) : ""}
                  {str(obj(p.community).name) ? ` · ${str(obj(p.community).name)}` : ""}
                </p>
                <Link
                  href={postHref(str(p.id))}
                  className="mt-1 block font-display text-[16px] font-bold text-text no-underline hover:underline"
                >
                  {str(p.title) || str(p.body_preview)}
                </Link>
                {str(p.title) && str(p.body_preview) ? (
                  <p className="m-0 mt-1.5 line-clamp-3 text-[14.5px] leading-[1.55]">
                    {str(p.body_preview)}
                  </p>
                ) : null}
                {obj(p.shared_product).available === true && obj(obj(p.shared_product).card).id ? (
                  <div className="mt-3">
                    <ProductCard
                      names={names}
                      p={obj(obj(p.shared_product).card)}
                      size="post"
                    />
                  </div>
                ) : null}
              </article>
            ))}
          </Block>
        ) : null,
      )}
    </div>
  );
}

function Block({
  k,
  action,
  onAction,
  children,
}: {
  k: string;
  action?: string;
  onAction?: () => void;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="mb-3.5 flex items-center gap-2.5">
        <span aria-hidden className="size-[7px] shrink-0 rounded-[2px] bg-(--st)" />
        <h2 className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase">
          {k}
        </h2>
        <span aria-hidden className="h-px flex-1 bg-linear-to-r from-line to-transparent" />
        {action ? (
          <button
            type="button"
            onClick={onAction}
            className="border-0 bg-transparent p-0 text-[12.5px] font-bold text-text"
          >
            {action} ›
          </button>
        ) : null}
      </div>
      {children}
    </section>
  );
}
