"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Icon } from "@/components/ui";
import { useMe } from "@/lib/api";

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
          #{community.name}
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
        <div
          key={h.post_id}
          className="mt-2.5 flex items-center gap-2.5 rounded-md border border-dashed border-line px-4 py-2.5 text-[13px] text-muted"
        >
          <Icon name="eyeOff" size={14} strokeWidth={2.2} />
          {t(`hidden.${h.hidden_by}`)}
        </div>
      ))}
    </>
  );
}
