"use client";

import { useTranslations } from "next-intl";

import { Button, Chip, Kbd, Mono } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { Job } from "../../api";
import { ageTone, AGE_CLASS, AGE_THRESHOLDS, jobStatus, payloadLinks } from "../../data";
import { MiniLog } from "../audit/MiniLog";
import { Ago, CopyId, ErrorLine, IdLink, Label, When } from "../common";
import { ActionBar, DetailHead, KBD_ON_RED } from "../layout";

/** The dot of a job's status chip (a neutral outline with its text): green once sent. */
export const STATUS_DOT = {
  failing: "bg-red",
  waiting: "bg-muted",
  sent: "bg-green",
} as const;

/** A job's status: a neutral outline, its text and a 6 px dot. */
export function JobStatusChip({
  status,
  size,
  children,
}: {
  status: keyof typeof STATUS_DOT;
  size?: "sm" | "md";
  children: React.ReactNode;
}) {
  return (
    <Chip
      variant="neutral"
      size={size}
      dot
      dotClassName={STATUS_DOT[status]}
      className="border-line-hi bg-transparent text-text"
    >
      {children}
    </Chip>
  );
}

/** One background job: its facts, its error, its payload (ids open their page), retry (T). */
export function JobDetail({
  job,
  now,
  busy,
  error,
  onRetry,
  logVersion,
}: {
  job: Job;
  now: number;
  busy: boolean;
  error: unknown;
  onRetry: () => void;
  logVersion: number;
}) {
  const t = useTranslations("modSystem.jobs");
  const status = jobStatus(job);
  const links = payloadLinks(job.payload);
  const canRetry = status === "failing" || !job.dispatched_at;
  return (
    <div className="flex min-h-full flex-1 flex-col" data-testid="job-detail">
      <DetailHead
        label={t("one")}
        title={<Mono className="text-[18px]">{job.job_type}</Mono>}
        aside={
          <JobStatusChip status={status} size="md">
            {t(`status.${status}`)}
          </JobStatusChip>
        }
      >
        <p className="m-0 mt-1 flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
          <CopyId id={job.id} />
          <span>·</span>
          <span className={cn(AGE_CLASS[ageTone(job.created_at, now, AGE_THRESHOLDS.jobs)])}>
            {t("created")} <Ago at={job.created_at} now={now} className="text-inherit" />
          </span>
        </p>
      </DetailHead>
      <div className="flex flex-col gap-5 px-4 py-4">
        <dl className="m-0 grid grid-cols-3 overflow-hidden rounded-md border border-line2 text-[12.5px] max-[640px]:grid-cols-1">
          <div className="border-e border-line2 px-3 py-2">
            <dt className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
              {t("createdAt")}
            </dt>
            <dd className="m-0 mt-0.5">
              <When at={job.created_at} />
            </dd>
          </div>
          <div className="border-e border-line2 px-3 py-2">
            <dt className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
              {t("dispatchedAt")}
            </dt>
            <dd className="m-0 mt-0.5">
              {job.dispatched_at ? (
                <When at={job.dispatched_at} />
              ) : (
                <span className="text-muted">{t("notYet")}</span>
              )}
            </dd>
          </div>
          <div className="px-3 py-2">
            <dt className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
              {t("attempts")}
            </dt>
            <dd className="m-0 mt-0.5 font-mono font-bold">{job.attempts}</dd>
          </div>
        </dl>

        {job.last_error ? (
          <section className="flex flex-col gap-1.5" data-testid="job-error">
            <Label>{t("lastError")}</Label>
            <pre
              dir="ltr"
              className="m-0 max-h-56 overflow-auto rounded-md border border-red-line bg-red-bg px-3 py-2 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-red-text"
            >
              {job.last_error}
            </pre>
          </section>
        ) : null}

        {links.length ? (
          <section className="flex flex-col gap-1.5">
            <Label>{t("opens")}</Label>
            <div className="flex flex-wrap gap-1.5">
              {links.map((l) => (
                <IdLink key={l.field} to={l.to} id={l.id} />
              ))}
            </div>
          </section>
        ) : null}

        <section className="flex flex-col gap-1.5">
          <Label>{t("payload")}</Label>
          <pre
            dir="ltr"
            className="m-0 max-h-72 overflow-auto rounded-md border border-line2 bg-input px-3 py-2 font-mono text-[12px] leading-relaxed whitespace-pre-wrap"
            data-testid="job-payload"
          >
            {JSON.stringify(job.payload, null, 2)}
          </pre>
        </section>

        <MiniLog
          query={{ target_id: job.id, action: "job." }}
          title={t("historyK")}
          version={logVersion}
        />
        {error ? <ErrorLine error={error} /> : null}
      </div>
      <ActionBar>
        <Button
          size="sm"
          onClick={onRetry}
          disabled={!canRetry}
          loading={busy}
          data-testid="job-retry"
        >
          {t("retry")}
          <Kbd className={KBD_ON_RED}>T</Kbd>
        </Button>
        <span className="text-[12px] text-muted">{canRetry ? t("retryHint") : t("sentHint")}</span>
      </ActionBar>
    </div>
  );
}
