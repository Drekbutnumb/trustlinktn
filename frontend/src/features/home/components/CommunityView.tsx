"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";

import { TabInk } from "@/components/motion";
import { Button, Skeleton } from "@/components/ui";
import { useMe } from "@/lib/api";
import { cn } from "@/lib/utils";

import {
  recordSharedViews,
  getCommunities,
  getCommunityFeed,
  type Community,
  type CommunityTab,
  type PostCard as Post,
} from "../api";
import { COMMUNITY_TABS } from "../data";
import styles from "../home.module.css";
import { CommunityComposer } from "./CommunityComposer";
import { CommunityHeader } from "./CommunityHeader";
import { PostCard } from "./PostCard";

/**
 * The Communautés view (drawing "community"): the composer (always open, like a feed box), the
 * communities as chips, then the posts. Sorting is the feed's own (for you = your communities and
 * what you follow; recent; unanswered; shared disputes; followed): never paid, never a ranking of
 * people.
 */
export function CommunityView({
  community,
  onCommunity,
}: {
  /** The community open in the feed (null: all). */
  community: string | null;
  onCommunity: (slug: string | null) => void;
}) {
  const t = useTranslations("home.community");
  // the feed waits for the session: a first request without it would be the signed-out feed
  // (posts of the accounts she hid included); a signed-in reader opens on "Pour vous"
  const { isSignedIn, loading: restoring } = useMe();
  const [picked, setTab] = useState<CommunityTab | null>(null);
  const tab: CommunityTab = picked ?? (isSignedIn ? "for_you" : "latest");
  const [communities, setCommunities] = useState<Community[]>([]);
  const [attempt, setAttempt] = useState(0);
  // a subject of the week picked in the right column (`?subject=`): only its posts
  const subject = useSearchParams().get("subject");
  const key = `${tab}|${community ?? ""}|${subject ?? ""}|${isSignedIn ? "in" : "out"}|${attempt}`;
  const [page, setPage] = useState<{
    key: string;
    status: "ready" | "error";
    items: Post[];
    next: string | null;
  } | null>(null);
  const [now] = useState(() => new Date());

  useEffect(() => {
    if (restoring) return;
    const controller = new AbortController();
    getCommunities(controller.signal).then(setCommunities, () => undefined);
    return () => controller.abort();
  }, [restoring, isSignedIn]);

  useEffect(() => {
    if (restoring) return;
    const controller = new AbortController();
    getCommunityFeed(tab, community, null, controller.signal, subject).then(
      (p) => {
        setPage({ key, status: "ready", items: p.items, next: p.next });
        recordSharedViews(p.items);
      },
      () => {
        if (!controller.signal.aborted) setPage({ key, status: "error", items: [], next: null });
      },
    );
    return () => controller.abort();
  }, [key, tab, community, subject, restoring]);

  const loading = page?.key !== key;
  const open = communities.find((c) => c.slug === community) ?? null;
  const animated = useMemo(
    () => new Set(communities.filter((c) => c.viewer.is_animateur).map((c) => c.slug)),
    [communities],
  );
  const items = useMemo(() => (page?.key === key ? page.items : []), [page, key]);
  const next = page?.key === key ? page.next : null;

  return (
    <>
      <div role="tablist" aria-label={t("tabsAria")} className="relative mt-3 flex flex-wrap gap-0.5">
        {COMMUNITY_TABS.filter((k) => isSignedIn || (k !== "for_you" && k !== "following")).map(
          (k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              className={styles.tab}
              onClick={() => setTab(k)}
            >
              {t(`tabs.${k}`)}
            </button>
          ),
        )}
        <TabInk className="h-[3px] rounded-bar bg-red" inset={14} drop={1} />
      </div>

      <CommunityComposer
        communities={communities}
        initial={community}
        onPosted={(post) =>
          setPage((prev) =>
            prev && prev.key === key ? { ...prev, items: [post, ...prev.items] } : prev,
          )
        }
      />

      <section aria-labelledby="community-title" className="mt-7">
        <div className="flex items-baseline justify-between gap-3 border-b border-line2 pb-2.5">
          <h2
            id="community-title"
            className="m-0 font-display text-[19px] font-bold tracking-[-0.01em]"
          >
            {t("title", { tab: t(`tabs.${tab}`) })}
          </h2>
          <span className="font-mono text-[12px] text-faint">
            {loading ? t("loading") : t("count", { n: items.length })}
          </span>
        </div>
        <div role="group" aria-label={t("chipsAria")} className="mt-3.5 flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={community === null}
            className={styles.pill}
            onClick={() => onCommunity(null)}
          >
            {t("all")}
          </button>
          {communities.map((c) => (
            <button
              key={c.slug}
              type="button"
              aria-pressed={community === c.slug}
              className={cn(styles.pill, "inline-flex items-center gap-1.5")}
              onClick={() => onCommunity(c.slug)}
            >
              <bdi>#{c.name}</bdi>
              <span className="font-mono text-[11.5px] font-medium opacity-70">{c.post_count}</span>
            </button>
          ))}
        </div>

        {open ? <CommunityHeader key={open.slug} community={open} /> : null}

        {loading ? (
          <div
            role="status"
            aria-busy="true"
            aria-label={t("loading")}
            className="mt-5 flex flex-col gap-3.5"
          >
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-[200px] rounded-xl" />
            ))}
          </div>
        ) : page?.status === "error" ? (
          <div className="mt-6 flex items-center gap-3 text-[14px] text-muted">
            {t("error")}
            <Button variant="secondary" size="sm" onClick={() => setAttempt((n) => n + 1)}>
              {t("retry")}
            </Button>
          </div>
        ) : items.length === 0 ? (
          <p className="mt-6 text-[14px] text-muted" data-guide="communities">
            {tab === "shared" ? t("emptyShared") : t("empty")}
          </p>
        ) : (
          <div
            className="mt-5 flex tl-loaded flex-col gap-3.5"
            data-testid="community-feed"
            data-guide="communities"
          >
            {items.map((p) => (
              <PostCard
                key={p.id}
                post={p}
                now={now}
                signedIn={isSignedIn}
                animateur={animated.has(p.community.slug)}
              />
            ))}
            {next ? (
              <div className="flex justify-center">
                <Button
                  variant="secondary"
                  onClick={async () => {
                    const more = await getCommunityFeed(
                      tab,
                      community,
                      next,
                      undefined,
                      subject,
                    ).catch(() => null);
                    if (more)
                      setPage((prev) =>
                        prev && prev.key === key
                          ? { ...prev, items: [...prev.items, ...more.items], next: more.next }
                          : prev,
                      );
                  }}
                >
                  {t("more")}
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </>
  );
}
