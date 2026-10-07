"use client";

import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";

import { Button, Chip, EmptyState, Icon, Kbd, Mono, toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { getStats, listJobs, retryJob } from "../../api";
import {
  ageTone,
  AGE_CLASS,
  AGE_THRESHOLDS,
  JOB_LIMIT,
  JOB_STATES,
  jobStateOf,
  jobStatus,
  jobTypeCounts,
  nextAfter,
  sortJobs,
  stepId,
} from "../../data";
import { Ago, ErrorLine, FilterChip, ListSkeleton } from "../common";
import { useKeys, useLoad, useNow, useQueryState } from "../hooks";
import { ListRow, PickHint, SearchField, ShortcutBar, SplitView } from "../layout";
import { JobDetail, STATUS_CHIP } from "./JobDetail";

/**
 * Tâches de fond: the outbox (the background work queue). Filters with the counts of the
 * dashboard counters, the oldest waiting first with its age (amber, then red), a search by type;
 * the opened job (`?id=`) with its error and payload; retry with R (the next one opens).
 */
export function JobsPart() {
  const t = useTranslations("modSystem.jobs");
  const q = useQueryState();
  const state = jobStateOf(q.get("state"));
  const openId = q.get("id");
  const now = useNow();
  const stats = useLoad(getStats, "stats");
  const jobs = useLoad((signal) => listJobs(state, JOB_LIMIT, signal), `jobs:${state}`);
  const [search, setSearch] = useState("");
  const [type, setType] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [logRound, setLogRound] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);

  const sorted = useMemo(() => sortJobs(jobs.data ?? [], state), [jobs.data, state]);
  const types = useMemo(() => jobTypeCounts(sorted), [sorted]);
  const shown = sorted.filter(
    (j) =>
      (!type || j.job_type === type) &&
      (!search ||
        j.job_type.toLowerCase().includes(search.trim().toLowerCase()) ||
        j.id.startsWith(search.trim())),
  );
  const ids = shown.map((j) => j.id);
  const opened = shown.find((j) => j.id === openId) ?? sorted.find((j) => j.id === openId) ?? null;
  const queues = stats.data?.queues;

  const open = (id: string | null) => {
    setCursor(id);
    setError(null);
    q.set({ id });
  };
  const refresh = () => {
    jobs.reload();
    stats.reload();
  };

  const retry = async () => {
    if (!opened || busy) return;
    setBusy(true);
    setError(null);
    try {
      const job = await retryJob(opened.id);
      toast.success(t("retried", { type: job.job_type }), { description: job.id });
      refreshModCounts();
      setLogRound((n) => n + 1);
      const next = state === "all" ? opened.id : nextAfter(ids, opened.id);
      refresh();
      open(next);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  useKeys({
    j: () => setCursor((c) => stepId(ids, c ?? openId, 1)),
    k: () => setCursor((c) => stepId(ids, c ?? openId, -1)),
    Enter: () => (cursor ? open(cursor) : undefined),
    "/": () => searchRef.current?.focus(),
    r: opened ? () => void retry() : undefined,
    u: refresh,
  });

  return (
    <div className="flex flex-col gap-3" data-testid="system-jobs">
      <div className="flex flex-wrap items-center gap-2">
        {JOB_STATES.map((s) => (
          <FilterChip
            key={s.id}
            active={state === s.id}
            onClick={() => {
              setType(null);
              setCursor(null);
              q.set({ state: s.id, id: null });
            }}
            count={s.stat && queues ? queues[s.stat] : null}
            tone={s.id === "failing" ? "red" : "warn"}
            testId={`jobs-state-${s.id}`}
          >
            {t(`states.${s.id}`)}
          </FilterChip>
        ))}
        <span className="flex-1" />
        {queues?.evidence_failed ? (
          <Link
            href={moderationHref("evidence")}
            className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-red-text no-underline"
          >
            <Icon name="alert" size={14} />
            {t("evidenceFailed", { n: queues.evidence_failed })}
          </Link>
        ) : null}
        <Button size="sm" variant="outline" onClick={refresh} data-testid="jobs-refresh">
          <Icon name="refresh" size={14} />
          {t("refresh")}
          <Kbd className="ms-1 max-sm:hidden">U</Kbd>
        </Button>
      </div>

      {jobs.error && !jobs.data ? <ErrorLine error={jobs.error} /> : null}

      <SplitView
        opened={!!opened}
        onBack={() => open(null)}
        listWidth="w380"
        testId="jobs-split"
        list={
          <>
            <div className="flex flex-col gap-2 border-b border-line2 p-2.5">
              <SearchField
                ref={searchRef}
                value={search}
                onChange={setSearch}
                placeholder={t("search")}
                testId="jobs-search"
              />
              {types.length > 1 ? (
                <div className="flex [scrollbar-width:none] gap-1.5 overflow-x-auto">
                  {types.map((x) => (
                    <FilterChip
                      key={x.type}
                      active={type === x.type}
                      onClick={() => setType((v) => (v === x.type ? null : x.type))}
                      count={x.n}
                    >
                      <Mono className="text-[11.5px]">{x.type}</Mono>
                    </FilterChip>
                  ))}
                </div>
              ) : null}
            </div>
            <div
              className="max-h-[70vh] min-h-[320px] flex-1 overflow-y-auto"
              data-testid="jobs-list"
            >
              {jobs.status === "loading" && !jobs.data ? <ListSkeleton /> : null}
              {jobs.data && shown.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    size="sm"
                    icon={<Icon name="check" size={20} />}
                    title={t(`empty.${state}`)}
                    as="p"
                  />
                </div>
              ) : null}
              {shown.map((j) => {
                const status = jobStatus(j);
                const tone = j.dispatched_at
                  ? "ok"
                  : ageTone(j.created_at, now, AGE_THRESHOLDS.jobs);
                return (
                  <ListRow
                    key={j.id}
                    active={j.id === openId}
                    cursor={j.id === cursor}
                    onClick={() => open(j.id)}
                    testId="job-row"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <Mono className="truncate text-[12.5px] font-bold text-text">
                          {j.job_type}
                        </Mono>
                        <span className="flex-1" />
                        <span className={cn("font-mono text-[10.5px]", AGE_CLASS[tone])}>
                          <Ago at={j.created_at} now={now} className="text-inherit" />
                        </span>
                      </span>
                      <span className="mt-1 flex items-center gap-1.5">
                        <Chip variant={STATUS_CHIP[status]}>{t(`status.${status}`)}</Chip>
                        <Mono className="text-[10.5px] text-faint">
                          {t("attemptsShort", { n: j.attempts })}
                        </Mono>
                      </span>
                      {j.last_error ? (
                        <span className="mt-1 line-clamp-2 font-mono text-[11px] leading-snug text-red-text">
                          {j.last_error}
                        </span>
                      ) : null}
                    </span>
                  </ListRow>
                );
              })}
              {jobs.data && jobs.data.length >= JOB_LIMIT ? (
                <p className="m-0 px-3.5 py-2.5 text-[12px] text-muted">
                  {t("limit", { n: JOB_LIMIT })}
                </p>
              ) : null}
            </div>
            <ShortcutBar part="jobs" />
          </>
        }
        detail={
          opened ? (
            <JobDetail
              key={opened.id}
              job={opened}
              now={now}
              busy={busy}
              error={error}
              onRetry={() => void retry()}
              logVersion={logRound}
            />
          ) : (
            <PickHint text={t("pick")} />
          )
        }
      />
    </div>
  );
}
