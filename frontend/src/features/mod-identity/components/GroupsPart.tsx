"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Chip, EmptyState, Icon } from "@/components/ui";
import {
  CaseSkeleton,
  ErrorLine,
  isForbidden,
  ListBody,
  ListHead,
  QueueRow,
  SplitView,
  useLoad,
  useUrlParams,
} from "@/features/mod-stores";

import { getCluster, searchIdentity, type SearchMatch } from "../api";
import { searchable } from "../data";
import { ClusterView } from "./ClusterView";
import { MemberLine } from "./parts";
import { useCodeWords, useErrorText } from "./words";

/**
 * The groups: find one (an id, a full number, a store link or @handle, a store's name, a nickname:
 * the search travels in the request body, never in the address), then read it beside the results
 * (`?cluster=`). A decision that merges or splits shows the group it left.
 */
export function GroupsPart({ round }: { round: number }) {
  const t = useTranslations("modIdentity");
  const words = useCodeWords();
  const errorText = useErrorText();
  const url = useUrlParams();
  const clusterId = url.get("cluster");
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchMatch[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cluster = useLoad(clusterId ? `cluster:${clusterId}:${round}` : null, (signal) =>
    getCluster(clusterId!, signal),
  );

  const search = async () => {
    if (!searchable(q) || busy) return;
    setBusy(true);
    setError(null);
    try {
      const found = await searchIdentity(q.trim());
      setResults(found.items);
      // one group found: open it at once
      const groups = new Set(found.items.map((m) => m.identifier.cluster_id));
      if (groups.size === 1) url.set({ cluster: found.items[0]!.identifier.cluster_id });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const list = (
    <>
      <ListHead>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void search();
          }}
          role="search"
        >
          <label className="relative block min-w-0 flex-1">
            <Icon
              name="search"
              size={15}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("groups.search")}
              aria-label={t("groups.searchAria")}
              className="h-10 w-full rounded-md border border-line-hi bg-input ps-9 pe-3 text-[13.5px] text-text outline-none placeholder:text-muted focus:border-text"
              data-testid="identity-search"
            />
          </label>
          <Button
            type="submit"
            variant="secondary"
            loading={busy}
            disabled={!searchable(q)}
            data-testid="identity-search-go"
          >
            {t("groups.go")}
          </Button>
        </form>
        <p className="m-0 text-[12px] leading-snug text-faint">{t("groups.hint")}</p>
        <ErrorLine>{error}</ErrorLine>
      </ListHead>
      {results && results.length === 0 ? (
        <p className="m-0 px-4 py-6 text-[13px] text-muted" data-testid="search-empty">
          {t("groups.none")}
        </p>
      ) : null}
      <ListBody label={t("groups.listAria")}>
        {(results ?? []).map((r) => (
          <QueueRow
            key={r.identifier.id}
            id={r.identifier.id}
            open={r.identifier.cluster_id === clusterId}
            onOpen={() => url.set({ cluster: r.identifier.cluster_id })}
          >
            <span className="min-w-0 flex-1">
              <MemberLine m={r.identifier} />
              <span className="mt-1.5 flex flex-wrap gap-1 ps-[42px]">
                <Chip>{words.matchedBy(r.matched_by)}</Chip>
                <Chip variant="neutral">
                  {t("member.groupSize", { n: r.identifier.cluster_size })}
                </Chip>
              </span>
            </span>
          </QueueRow>
        ))}
      </ListBody>
    </>
  );

  let detail: React.ReactNode;
  if (!clusterId)
    detail = (
      <EmptyState
        size="lg"
        icon={<Icon name="users" size={20} />}
        title={t("groups.empty.title")}
        text={t("groups.empty.text")}
        data-testid="groups-empty"
      />
    );
  else if (cluster.loading && !cluster.data) detail = <CaseSkeleton />;
  else if (cluster.error && !cluster.data)
    detail = (
      <div className="rounded-xl border border-line bg-panel p-5">
        <ErrorLine>{isForbidden(cluster.error) ? t("denied") : errorText(cluster.error)}</ErrorLine>
      </div>
    );
  else if (cluster.data)
    detail = (
      <ClusterView
        key={cluster.data.id}
        cluster={cluster.data}
        onBack={() => url.set({ cluster: null })}
        onChanged={(ids) => {
          const next = ids.includes(cluster.data!.id) ? cluster.data!.id : ids[0];
          if (next && next !== clusterId) url.set({ cluster: next });
          else cluster.reload();
        }}
      />
    );

  return <SplitView list={list} detail={detail} open={!!clusterId} testId="identity-groups" />;
}
