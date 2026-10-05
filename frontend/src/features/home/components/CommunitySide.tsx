"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui";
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
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {mine.map((c) => (
                <li key={c.slug}>
                  <button
                    type="button"
                    onClick={() => onPick(c.slug)}
                    className="flex w-full flex-col items-start rounded-md border-0 bg-transparent px-1 py-1.5 text-start text-text hover:bg-panel2"
                  >
                    <strong className="text-[14px]">#{c.name}</strong>
                    <span className="text-[12.5px] text-muted">
                      {t("facts", { members: c.member_count, posts: c.post_count })}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </SideSection>
        ) : null)}
      {discover.length > 0 ? (
        <SideSection id="side-discover" title={t("discover")}>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {discover.slice(0, 4).map((c) => (
              <li
                key={c.slug}
                className="flex items-center gap-3 rounded-md border border-line px-3 py-2.5"
              >
                <button
                  type="button"
                  onClick={() => onPick(c.slug)}
                  className="flex min-w-0 flex-1 flex-col items-start border-0 bg-transparent p-0 text-start text-text"
                >
                  <strong className="truncate text-[14px]">#{c.name}</strong>
                  <span className="text-[12.5px] text-muted">
                    {t("members", { n: c.member_count })}
                  </span>
                </button>
                {isSignedIn ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={joined.has(c.slug)}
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
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </SideSection>
      ) : null}
      {extra?.propose}
      {extra?.subjects}
    </div>
  );
}
