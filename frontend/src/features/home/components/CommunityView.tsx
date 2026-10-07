"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState, type FormEvent } from "react";

import { SharedProduct } from "@/components/brand";
import { Button, Skeleton } from "@/components/ui";
import { Link, useRouter } from "@/i18n";
import { ApiError, useMe } from "@/lib/api";
import { signInHref } from "@/lib/auth/guard";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  createPost,
  getSharedPreview,
  recordSharedViews,
  getCommunities,
  getCommunityFeed,
  type Community,
  type CommunityTab,
  type PostCard as Post,
} from "../api";
import { COMMUNITY_TABS, QUICK_STARTS } from "../data";
import styles from "../home.module.css";
import { CommunityHeader } from "./CommunityHeader";
import { PostCard } from "./PostCard";

/**
 * The Communautés view (drawing "community"): the composer (always open, like a feed box), the
 * communities as chips, then the posts. Sorting is the feed's own (for you = your communities and
 * what you follow; recent; unanswered; followed): never paid, never a ranking of people.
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
  const { isSignedIn } = useMe();
  const [tab, setTab] = useState<CommunityTab>(isSignedIn ? "for_you" : "latest");
  const [communities, setCommunities] = useState<Community[]>([]);
  const [attempt, setAttempt] = useState(0);
  // a subject of the week picked in the right column (`?subject=`): only its posts
  const subject = useSearchParams().get("subject");
  const key = `${tab}|${community ?? ""}|${subject ?? ""}|${attempt}`;
  const [page, setPage] = useState<{
    key: string;
    status: "ready" | "error";
    items: Post[];
    next: string | null;
  } | null>(null);
  const [now] = useState(() => new Date());

  useEffect(() => {
    const controller = new AbortController();
    getCommunities(controller.signal).then(setCommunities, () => undefined);
    return () => controller.abort();
  }, []);

  useEffect(() => {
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
  }, [key, tab, community, subject]);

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
      <div role="tablist" aria-label={t("tabsAria")} className="flex gap-5 border-b border-line2">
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
      </div>

      <Composer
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
              #{c.name}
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
          <p className="mt-6 text-[14px] text-muted">{t("empty")}</p>
        ) : (
          <div className="mt-5 flex flex-col gap-3.5" data-testid="community-feed">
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

const TITLE_MIN = 8;

/** The composer (drawing "composer: community"): always open; a question or a discussion. */
function Composer({
  communities,
  initial,
  onPosted,
}: {
  communities: Community[];
  initial: string | null;
  onPosted: (post: Post) => void;
}) {
  const t = useTranslations("home.composer");
  const errors = useTranslations("errors.codes");
  const { me, isSignedIn } = useMe();
  const [community, setCommunity] = useState<string>(initial ?? "");
  const [kind, setKind] = useState<"question" | "discussion">("question");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // "Partager dans une communauté" (dashboard-desktop, Catalogue): `?share=<product id>` opens the
  // composer with the product, as a big card or a mini line (drawing home-desktop, "compCard").
  const params = useSearchParams();
  const router = useRouter();
  const shareId = params.get("share");
  const [shape, setShape] = useState<"big" | "mini">("big");
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof getSharedPreview>> | null>(null);
  useEffect(() => {
    if (!shareId) return;
    const c = new AbortController();
    getSharedPreview(shareId, c.signal).then(setPreview, () => setPreview(null));
    return () => c.abort();
  }, [shareId]);
  const sharing = Boolean(shareId);
  const chosen = community || communities[0]?.slug || "";
  const missing = title.trim().length < TITLE_MIN;

  if (!isSignedIn) {
    return (
      <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel px-5 py-4 text-[14px] text-muted">
        <span className="flex-1">{t("signedOut")}</span>
        <Link href={signInHref(ROUTES.home)} className="font-bold text-text">
          {t("signIn")}
        </Link>
      </div>
    );
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (missing || busy || !chosen) return;
    setBusy(true);
    setError(null);
    try {
      const post = await createPost({
        community: chosen,
        kind: sharing ? "shared_product" : kind,
        title: title.trim(),
        body: body.trim(),
        ...(sharing && shareId ? { product_id: shareId, product_card: shape } : {}),
      });
      onPosted(post);
      setTitle("");
      setBody("");
      if (sharing) router.replace(`${ROUTES.home}?feed=community`, { scroll: false });
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      setError(errors.has(code as never) ? errors(code as never) : t("error"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      className="mt-5 rounded-xl border border-line bg-panel px-4 pt-3 pb-2.5"
      data-testid="composer"
    >
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="composer-community">
          {t("communityLabel")}
        </label>
        <select
          id="composer-community"
          value={chosen}
          onChange={(e) => setCommunity(e.target.value)}
          className="h-9 rounded-md border border-line bg-transparent px-2.5 text-[13.5px] font-bold text-text"
        >
          {communities.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
        {sharing ? (
          <span role="group" aria-label={t("share.shapeAria")} className={styles.viewSwitch}>
            {(["big", "mini"] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={shape === k}
                onClick={() => setShape(k)}
                data-testid={`share-shape-${k}`}
              >
                {t(`share.shape.${k}`)}
              </button>
            ))}
          </span>
        ) : (
          <span role="group" aria-label={t("kindAria")} className={styles.viewSwitch}>
            {(["question", "discussion"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
                {t(`kind.${k}`)}
              </button>
            ))}
          </span>
        )}
        <span className="flex-1" />
        {me?.nickname ? (
          <span className="text-[12.5px] text-muted">
            {t.rich("asWho", {
              who: `@${me.nickname}`,
              strong: (c) => <strong className="text-text">{c}</strong>,
            })}
          </span>
        ) : null}
      </div>
      <label className="sr-only" htmlFor="composer-title">
        {t("titleLabel")}
      </label>
      <input
        id="composer-title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={200}
        placeholder={kind === "question" ? t("titlePh.question") : t("titlePh.discussion")}
        className="mt-3 h-11 w-full border-0 border-b border-line2 bg-transparent font-display text-[18px] font-bold text-text outline-none placeholder:text-faint"
      />
      <label className="sr-only" htmlFor="composer-body">
        {t("bodyLabel")}
      </label>
      <textarea
        id="composer-body"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={2}
        placeholder={t("bodyPh")}
        className="mt-2 w-full resize-y border-0 bg-transparent text-[14.5px] leading-[1.55] text-text outline-none placeholder:text-faint"
      />
      {sharing ? (
        <div data-testid="share-preview">
          {preview ? (
            <SharedProduct
              shared={{ available: true, shape, card: preview, verified_purchase: false }}
            />
          ) : null}
          <button
            type="button"
            className="mt-2 border-0 bg-transparent p-0 text-[12.5px] font-bold text-muted underline"
            onClick={() => router.replace(`${ROUTES.home}?feed=community`, { scroll: false })}
          >
            {t("share.remove")}
          </button>
        </div>
      ) : null}
      {!title && !sharing ? (
        <div className="flex flex-wrap gap-2">
          {QUICK_STARTS.map((q) => (
            <button
              key={q}
              type="button"
              className={cn(
                styles.chip,
                "h-8 cursor-pointer bg-transparent text-[12.5px] text-text",
              )}
              onClick={() => setTitle(t(`quick.${q}`))}
            >
              {t(`quick.${q}`)}
            </button>
          ))}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 mb-0 text-[13px] text-red-text">
          {error}
        </p>
      ) : null}
      <div className="mt-2.5 flex flex-wrap items-center gap-3 border-t border-line2 pt-2.5 text-[12.5px] text-muted">
        <span className="flex-1">{t("rule")}</span>
        {missing ? <span>{t("missing")}</span> : null}
        <button
          type="submit"
          aria-disabled={missing || busy}
          className="h-9 rounded-md border border-line-hi bg-panel2 px-3.5 text-[13.5px] font-bold text-text aria-disabled:opacity-60"
        >
          {sharing
            ? t("share.send")
            : kind === "question"
              ? t("send.question")
              : t("send.discussion")}
        </button>
      </div>
    </form>
  );
}
