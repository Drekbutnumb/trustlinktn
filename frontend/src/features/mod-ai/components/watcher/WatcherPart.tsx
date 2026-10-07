"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Icon, Kbd, LoadMore, Skeleton, toast, useCursorPagination } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";

import { listAlerts, runWatcher, type WatcherAlert } from "../../api";
import {
  ALERT_KINDS,
  ALERT_STATUSES,
  alertCounts,
  alertStatusOf,
  neighbour,
  nextAfter,
  sortAlerts,
} from "../../data";
import { ErrorLine, FilterChip, KeysLegend, useErrorText } from "../bits";
import { useKindTitle } from "../names";
import { PickHint, SplitView } from "../SplitView";
import { useAiQuery } from "../useAiQuery";
import { useListKeys } from "../useListKeys";
import { useLoad } from "../useLoad";
import { AlertDetail } from "./AlertDetail";
import { AlertRow } from "./AlertRow";
import { ResolveDialog } from "./ResolveDialog";

/**
 * "IA › Veille": the watcher's findings (spikes, vote rings, new accounts filing together, jobs,
 * backlogs), open ones oldest first with their age. Each finding is facts and ids; the moderator
 * looks, acts where it says, then marks it handled with a written note. "Lancer maintenant" runs
 * the watcher at once (it also runs every hour).
 */
export function WatcherPart({ round, onChanged }: { round: number; onChanged: () => void }) {
  const t = useTranslations("modAi.watcher");
  const kinds = useTranslations("modAi.watcher.kinds");
  const common = useTranslations("modAi.common");
  const kindTitle = useKindTitle();
  const errorText = useErrorText();
  const q = useAiQuery();
  const status = alertStatusOf(q.get("status"));
  const kind = q.get("kind");
  const id = q.get("id");
  const [version, setVersion] = useState(0);
  const all = useLoad(
    "alerts-all",
    (s) => listAlerts({ status: "all" }, null, s, 200),
    round + version,
  );
  const list = useCursorPagination(
    (cursor, signal) => listAlerts({ status, kind }, cursor, signal),
    {
      key: `${status}|${kind ?? ""}|${round}|${version}`,
    },
  );
  const items = sortAlerts(list.items, status);
  const ids = items.map((a) => a.id);
  const counts = alertCounts(all.data?.items ?? []);
  const plus = all.data?.next_cursor ? "+" : "";
  const current: WatcherAlert | null =
    items.find((a) => a.id === id) ?? all.data?.items.find((a) => a.id === id) ?? null;
  const [focus, setFocus] = useState<string | null>(null);
  const [resolving, setResolving] = useState<WatcherAlert | null>(null);
  const [running, setRunning] = useState(false);

  const open = (next: string | null) => {
    setFocus(next);
    q.set({ id: next });
  };
  const changed = () => {
    setVersion((n) => n + 1);
    refreshModCounts();
    onChanged();
  };
  const run = async () => {
    if (running) return;
    setRunning(true);
    try {
      const r = await runWatcher();
      toast.success(t("ran", { raised: r.raised, updated: r.updated, resolved: r.resolved }), {
        description: t("ranText", { n: r.findings }),
      });
      changed();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setRunning(false);
    }
  };
  const move = (step: number) => {
    const next = neighbour(ids, focus ?? id, step);
    setFocus(next);
    if (next) document.getElementById(`ai-alert-${next}`)?.scrollIntoView({ block: "nearest" });
  };
  useListKeys("watcher", {
    next: () => move(1),
    prev: () => move(-1),
    open: () => open(focus ?? ids[0] ?? null),
    close: () => open(null),
    resolve: () => current && !current.resolved_at && setResolving(current),
    run: () => void run(),
  });
  const setFilter = (patch: Record<string, string | null>) => q.set({ ...patch, id: null });

  const listSide = (
    <>
      {list.status === "error" ? (
        <div className="p-3">
          <ErrorLine error={list.error} onRetry={() => void list.reload()} />
        </div>
      ) : null}
      <ul className="m-0 list-none p-0" data-testid="ai-alerts-list" aria-label={t("listAria")}>
        {list.loading && !items.length
          ? [0, 1, 2].map((i) => (
              <li key={i} className="border-b border-line2 px-3.5 py-3">
                <Skeleton className="h-12 w-full" />
              </li>
            ))
          : null}
        {list.status === "ready" && !items.length ? (
          <li className="px-4 py-10 text-center" data-testid="ai-alerts-empty">
            <p className="m-0 font-display text-[18px] font-bold">{t(`empty.${status}`)}</p>
            <p className="m-0 mt-1 text-[13px] text-muted">{t("emptyText")}</p>
          </li>
        ) : null}
        {items.map((a) => (
          <AlertRow
            key={a.id}
            a={a}
            open={a.id === id}
            focused={a.id === focus}
            onOpen={() => open(a.id)}
          />
        ))}
      </ul>
      <div className="p-3">
        <LoadMore
          pagination={list}
          label={common("more")}
          loadingLabel={common("loading")}
          errorLabel={common("failed")}
          retryLabel={common("retry")}
        />
      </div>
    </>
  );

  return (
    <div className="flex flex-col gap-3" data-testid="ai-watcher">
      <div className="flex flex-wrap items-center gap-2">
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label={t("statusAria")}
        >
          {ALERT_STATUSES.map((s) => (
            <FilterChip
              key={s}
              active={status === s}
              onClick={() => setFilter({ status: s === "open" ? null : s })}
              count={all.data ? `${counts[s]}${plus}` : null}
              testId={`ai-alert-status-${s}`}
            >
              {t(`status.${s}`)}
            </FilterChip>
          ))}
        </div>
        <span className="flex-1" />
        <Button
          size="sm"
          variant="secondary"
          loading={running}
          onClick={() => void run()}
          className="gap-1.5"
          data-testid="ai-watcher-run"
        >
          <Icon name="refresh" size={14} />
          {t("run")}
          <Kbd className="ms-1 hidden md:inline-flex" aria-hidden>
            U
          </Kbd>
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("kindsAria")}>
        <FilterChip
          active={!kind}
          onClick={() => setFilter({ kind: null })}
          testId="ai-alert-kind-all"
        >
          {t("allKinds")}
        </FilterChip>
        {ALERT_KINDS.filter((k) => counts.kinds[k.kind] || kind === k.kind).map((k) => (
          <FilterChip
            key={k.kind}
            active={kind === k.kind}
            onClick={() => setFilter({ kind: kind === k.kind ? null : k.kind })}
            count={counts.kinds[k.kind] ?? 0}
            testId={`ai-alert-kind-${k.kind}`}
          >
            <Icon name={k.icon} size={13} />
            {kinds(`${k.kind}.title` as "claim_spike.title")}
          </FilterChip>
        ))}
      </div>
      <KeysLegend part="watcher" />
      <SplitView
        testId="ai-watcher-split"
        open={!!id}
        onBack={() => open(null)}
        backLabel={t("back")}
        list={listSide}
        detail={
          current ? (
            <AlertDetail key={current.id} a={current} onResolve={() => setResolving(current)} />
          ) : (
            <PickHint>{id && list.status === "ready" ? t("notInList") : t("pick")}</PickHint>
          )
        }
      />
      <ResolveDialog
        alert={resolving}
        onClose={() => setResolving(null)}
        onDone={(a) => {
          setResolving(null);
          toast.success(t("resolved", { kind: kindTitle(a.kind) }), {
            description: t("resolvedText"),
          });
          const next = status === "resolved" ? a.id : nextAfter(ids, a.id);
          setFocus(next);
          q.set({ id: next });
          changed();
        }}
      />
    </div>
  );
}
