"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";

import { useMe } from "@/lib/api";

import { followCommunity, getMyCommunities, getSuggestedCommunities, type Community } from "../api";
import { SideSection } from "./LitigesSide";

/**
 * The Communautés view's right column (drawing "Communautés view: a sidebar"): what moved for the
 * reader, their communities, communities to discover (join in one click), "il manque une
 * communauté ?" and the week's subjects. Parts fed by the communities' own endpoints are placed by
 * the screen (`extra`).
 */
export function CommunitySide({
  onPick,
  extra,
}: {
  /** Open one community in the feed. */
  onPick: (slug: string) => void;
  extra?: { forYou?: ReactNode; pulse?: ReactNode; propose?: ReactNode; subjects?: ReactNode };
}) {
  const t = useTranslations("home.side.communities");
  const { isSignedIn } = useMe();
  const [mine, setMine] = useState<Community[]>([]);
  const [discover, setDiscover] = useState<Community[]>([]);
  const [joined, setJoined] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    const controller = new AbortController();
    if (isSignedIn) getMyCommunities(controller.signal).then(setMine, () => undefined);
    getSuggestedCommunities(controller.signal).then(setDiscover, () => undefined);
    return () => controller.abort();
  }, [isSignedIn]);

  return (
    <div className="flex flex-col" data-testid="community-side">
      {extra?.forYou}
      {extra?.pulse ??
        (mine.length > 0 ? (
          <SideSection id="side-mine-communities" title={t("mine")}>
            <ul className="m-0 -mx-2 mt-1.5 flex list-none flex-col p-0">
              {mine.map((c) => (
                <li key={c.slug}>
                  <button
                    type="button"
                    onClick={() => onPick(c.slug)}
                    className="flex w-full flex-col items-start rounded-tile border-0 bg-transparent p-2 text-start text-text hover:bg-panel2"
                  >
                    <strong className="text-[13.5px]">
                      <bdi>#{c.name}</bdi>
                    </strong>
                    <span className="mt-px text-[11.5px] text-muted">
                      {t("facts", { members: c.member_count, posts: c.post_count })}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </SideSection>
        ) : null)}
      {discover.length > 0 ? (
        // drawing: right under "Vos communautés", a small label and dashed cards
        <section aria-labelledby="side-discover" className="mt-2.5 px-1">
          <h2 id="side-discover" className="m-0 text-[11.5px] font-normal text-faint">
            {t("discover")}
          </h2>
          <ul className="m-0 mt-1.5 flex list-none flex-col gap-1.5 p-0">
            {discover.slice(0, 4).map((c) => (
              <li
                key={c.slug}
                className="flex items-center gap-2.5 rounded-tile border border-dashed border-line-hi py-[7px] ps-3 pe-2"
              >
                <button
                  type="button"
                  onClick={() => onPick(c.slug)}
                  className="flex min-w-0 flex-1 flex-col items-start border-0 bg-transparent p-0 text-start text-text"
                >
                  <strong className="max-w-full truncate text-[13px]">
                    <bdi>#{c.name}</bdi>
                  </strong>
                  <span className="max-w-full truncate text-[11.5px] text-muted">
                    {t("members", { n: c.member_count })}
                  </span>
                </button>
                {isSignedIn ? (
                  <button
                    type="button"
                    disabled={joined.has(c.slug)}
                    className="h-[30px] shrink-0 cursor-pointer rounded-full border border-line-hi bg-transparent px-[11px] text-[12.5px] font-bold text-text hover:bg-panel2 disabled:cursor-default disabled:border-line disabled:text-muted"
                    onClick={async () => {
                      setJoined((prev) => new Set(prev).add(c.slug));
                      await followCommunity(c.slug).catch(() =>
                        setJoined((prev) => {
                          const copy = new Set(prev);
                          copy.delete(c.slug);
                          return copy;
                        }),
                      );
                    }}
                  >
                    {joined.has(c.slug) ? t("joined") : t("join")}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {extra?.propose}
      {extra?.subjects}
    </div>
  );
}
