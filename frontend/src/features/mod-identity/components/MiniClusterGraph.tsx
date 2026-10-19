"use client";

import { useTranslations } from "next-intl";

import { Icon, Skeleton } from "@/components/ui";
import { useLoad } from "@/features/mod-stores";
import { Link } from "@/i18n";

import { getCluster } from "../api";
import { edgeGroups, groupHref } from "../data";
import { MINI_BOX, MINI_MAX_NODES } from "../graph";
import { ClusterGraph } from "./ClusterGraph";

export function MiniClusterGraph({
  clusterId,
  highlight,
}: {
  clusterId: string;
  highlight?: string;
}) {
  const t = useTranslations("modIdentity.graph.mini");
  const found = useLoad(`cluster-mini:${clusterId}`, (signal) => getCluster(clusterId, signal));
  const c = found.data;
  if (!c) {
    return found.loading ? <Skeleton className="h-40" /> : null;
  }
  const groups = edgeGroups(c.edges);
  const alone = c.members.length <= 1 && groups.live.length + groups.waiting.length === 0;
  return (
    <div className="flex flex-col gap-2" data-testid="mini-cluster-graph">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
          {t("title")}
        </span>
        <span className="text-[11.5px] text-muted">
          {t("meta", {
            members: c.members.length,
            links: groups.live.length,
            waiting: groups.waiting.length,
          })}
        </span>
        <span className="flex-1" />
        <Link
          href={groupHref(c.id)}
          className="inline-flex items-center gap-1 text-[12px] font-bold text-text"
          data-testid="mini-open-group"
        >
          {t("open")}
          <Icon name="arrowRight" size={12} className="rtl:-scale-x-100" />
        </Link>
      </div>
      {alone ? (
        <p className="m-0 text-[12px] text-muted">{t("alone")}</p>
      ) : (
        <ClusterGraph
          cluster={c}
          box={MINI_BOX}
          maxNodes={MINI_MAX_NODES}
          highlight={highlight}
          compact
          testId="mini-graph"
        />
      )}
    </div>
  );
}
