"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

import { Button, Icon } from "@/components/ui";
import { ModerationFrame } from "@/features/shell";
import { useRouter } from "@/i18n";
import { moderationHref } from "@/lib/routes";

import { contentStats } from "../api";
import { PARTS, partOf, type ModStats, type PartId } from "../data";
import { AnimateursPart } from "./animateurs/AnimateursPart";
import { ContentPart } from "./content/ContentPart";
import { ProposalsPart } from "./proposals/ProposalsPart";

/**
 * Moderation › Communautés (`/moderation/community`): reported posts and comments, community
 * proposals, animateurs. The part is `?part=`, the open case `?id=` (a link opens the same case).
 */
export function CommunityModScreen() {
  const t = useTranslations("modCommunity");
  const params = useSearchParams();
  const router = useRouter();
  const part = partOf(params.get("part"));
  const id = params.get("id");
  const [stats, setStats] = useState<ModStats | null>(null);
  const [round, setRound] = useState(0);
  const [statsRound, setStatsRound] = useState(0);

  useEffect(() => {
    const c = new AbortController();
    contentStats(c.signal).then(setStats, () => undefined);
    return () => c.abort();
  }, [round, statsRound]);

  const go = useCallback(
    (next: PartId, nextId: string | null) => {
      const q = new URLSearchParams();
      if (next !== "content") q.set("part", next);
      if (nextId) q.set("id", nextId);
      const s = q.toString();
      router.replace(`${moderationHref("community")}${s ? `?${s}` : ""}`, { scroll: false });
    },
    [router],
  );

  return (
    <ModerationFrame
      section="community"
      subs={PARTS.map((p) => ({
        id: p,
        label: t(`parts.${p}`),
        count: p === "content" ? (stats?.open_items ?? undefined) : undefined,
      }))}
      sub={part}
      onSub={(p) => go(partOf(p), null)}
      actions={
        <Button
          size="sm"
          variant="outline"
          onClick={() => setRound((n) => n + 1)}
          data-testid="modc-refresh"
        >
          <Icon name="refresh" size={13} />
          {t("refresh")}
        </Button>
      }
    >
      {part === "content" ? (
        <ContentPart
          openKey={id}
          onOpen={(k) => go("content", k)}
          stats={stats}
          onChanged={() => setStatsRound((n) => n + 1)}
          reloadKey={round}
        />
      ) : part === "proposals" ? (
        <ProposalsPart
          openId={id}
          onOpen={(k) => go("proposals", k)}
          onCommunity={(cid) => go("animateurs", cid)}
          reloadKey={round}
        />
      ) : (
        <AnimateursPart openId={id} onOpen={(k) => go("animateurs", k)} reloadKey={round} />
      )}
    </ModerationFrame>
  );
}
