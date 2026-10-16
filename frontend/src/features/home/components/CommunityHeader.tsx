"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Icon } from "@/components/ui";
import { undoHidePost } from "@/features/post";
import { ApiError, useMe } from "@/lib/api";

import {
  getCommunityWeek,
  getHiddenPosts,
  visitCommunity,
  type Community,
  type CommunityWeek,
  type HiddenPost,
} from "../api";

/**
 * One community open in the feed (drawing "one community picked"): what it is, who animates it,
 * its week in numbers and what is new since the reader's last visit; then a line per post hidden
 * while a moderator decides (no text, no author). Opening it counts as a visit.
 */
export function CommunityHeader({ community }: { community: Community }) {
  const t = useTranslations("home.community.open");
  const { isSignedIn } = useMe();
  const [week, setWeek] = useState<CommunityWeek | null>(null);
  const [hidden, setHidden] = useState<HiddenPost[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    getCommunityWeek(community.slug, controller.signal).then(setWeek, () => undefined);
    getHiddenPosts(community.slug, controller.signal).then(setHidden, () => undefined);
    // The visit is recorded after the "new since" numbers were read, so they show once.
    const visit =
      isSignedIn && community.viewer.following
        ? window.setTimeout(() => void visitCommunity(community.slug).catch(() => undefined), 1500)
        : null;
    return () => {
      controller.abort();
      if (visit) window.clearTimeout(visit);
    };
  }, [community.slug, community.viewer.following, isSignedIn]);

  const animateurs = community.animateurs ?? [];
  return (
    <>
      <section
        aria-labelledby="community-open"
        className="mt-4 rounded-xl border border-line bg-panel px-5 py-4"
        data-testid="community-open"
      >
        <h3 id="community-open" className="m-0 font-display text-[17px] font-bold">
          <bdi>#{community.name}</bdi>
        </h3>
        {community.description ? (
          <p className="mt-1 mb-0 text-[13.5px] leading-[1.55] text-text-soft">
            {community.description}
          </p>
        ) : null}
        <p className="mt-1.5 mb-0 text-[12.5px] text-muted">
          {t("members", { n: community.member_count })}
          {animateurs.length > 0
            ? ` · ${t("animatedBy", { who: animateurs.map((a) => `@${a.nickname}`).join(", ") })}`
            : ""}
        </p>
        {week ? (
          <div className="mt-3 grid grid-cols-4 gap-2 border-t border-line2 pt-3 max-[640px]:grid-cols-2">
            {(
              [
                [week.posts, t("posts")],
                [week.replies, t("replies")],
                [week.new_members, t("newMembers")],
                [week.questions.open, t("open")],
              ] as const
            ).map(([v, k]) => (
              <div key={k}>
                <div className="font-display text-[19px] font-bold">{v}</div>
                <div className="text-[12px] text-muted">{k}</div>
              </div>
            ))}
          </div>
        ) : null}
        {week?.since_last_visit &&
        week.since_last_visit.posts + week.since_last_visit.replies > 0 ? (
          <p className="mt-2.5 mb-0 text-[13px] font-bold text-red-text">
            {t("since", {
              posts: week.since_last_visit.posts,
              replies: week.since_last_visit.replies,
            })}
          </p>
        ) : null}
      </section>
      {hidden.map((h) => (
        <HiddenLine
          key={h.post_id}
          line={h}
          onRestored={() => setHidden((prev) => prev.filter((x) => x.post_id !== h.post_id))}
        />
      ))}
    </>
  );
}

/** Codes that mean the hide is no longer hers to take back (another's, or decided). */
const RESTORE_GONE = ["not_hidden_by_you", "not_visible", "not_animateur", "conflict"];

/**
 * A post hidden while a moderator decides: one line, no text, no author. The animateur who hid it
 * may take it back ("Annuler le masquage") until a moderator decided.
 */
function HiddenLine({ line, onRestored }: { line: HiddenPost; onRestored: () => void }) {
  const t = useTranslations("home.community.open");
  const [canRestore, setCanRestore] = useState(line.can_restore);
  const [failed, setFailed] = useState(false);
  return (
    <div
      className="mt-2.5 flex flex-wrap items-center gap-2.5 rounded-md border border-dashed border-line px-4 py-2.5 text-[13px] text-muted"
      data-testid="community-hidden-line"
    >
      <Icon name="eyeOff" size={14} strokeWidth={2.2} />
      <span className="min-w-[200px] flex-1">{t(`hidden.${line.hidden_by}`)}</span>
      {canRestore ? (
        <button
          type="button"
          className="border-0 bg-transparent p-0 text-[13px] font-bold text-text underline-offset-2 hover:underline"
          onClick={async () => {
            setFailed(false);
            try {
              await undoHidePost(line.post_id);
              onRestored();
            } catch (e) {
              if (e instanceof ApiError && e.is(...RESTORE_GONE)) setCanRestore(false);
              setFailed(true);
            }
          }}
        >
          {t("restore")}
        </button>
      ) : null}
      {failed ? <span className="w-full text-[12.5px]">{t("restoreFailed")}</span> : null}
    </div>
  );
}
