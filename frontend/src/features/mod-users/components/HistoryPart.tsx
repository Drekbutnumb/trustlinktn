"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button, EmptyState, Mono, Skeleton } from "@/components/ui";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";

import { listAudit } from "../api";
import {
  AUDIT_PAGE,
  auditFacts,
  auditKey,
  auditKind,
  ROLES,
  SANCTION_KINDS,
  shortId,
  type AuditRow,
} from "../data";
import { useErrorText } from "../hooks";
import { CopyId, SectionLabel } from "./parts";

type Page = { key: string; rows: AuditRow[]; more: boolean; error: unknown };

/**
 * "Journal" (admin): what staff did to this account, from the audit log (`GET /admin/audit`,
 * target = the account), newest first: who, when, the written reason the API kept.
 */
export function HistoryPart({ userId, round }: { userId: string; round: number }) {
  const t = useTranslations("modUsers.history");
  const errorText = useErrorText();
  const key = `${userId}|${round}`;
  const [page, setPage] = useState<Page | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    listAudit(userId, null, AUDIT_PAGE, c.signal).then(
      (rows) => setPage({ key, rows, more: rows.length === AUDIT_PAGE, error: null }),
      (err: unknown) => {
        if (!c.signal.aborted) setPage({ key, rows: [], more: false, error: err });
      },
    );
    return () => c.abort();
  }, [userId, key]);
  const current = page?.key === key ? page : null;
  const more = async () => {
    if (!current || loadingMore) return;
    const last = current.rows[current.rows.length - 1];
    if (!last) return;
    setLoadingMore(true);
    try {
      const rows = await listAudit(userId, last.created_at, AUDIT_PAGE);
      setPage({ ...current, rows: [...current.rows, ...rows], more: rows.length === AUDIT_PAGE });
    } catch (err) {
      setPage({ ...current, error: err });
    } finally {
      setLoadingMore(false);
    }
  };
  return (
    <section
      className="rounded-xl border border-line bg-panel p-4"
      aria-labelledby="history-k"
      data-testid="part-history"
    >
      <SectionLabel id="history-k" icon="clock" count={current?.rows.length}>
        {t("title")}
      </SectionLabel>
      <p className="m-0 mt-1.5 text-[12.5px] text-muted">{t("text")}</p>
      {!current ? (
        <div className="mt-3 flex flex-col gap-2">
          <Skeleton className="h-14 rounded-tile" />
          <Skeleton className="h-14 rounded-tile" />
        </div>
      ) : current.rows.length === 0 && !current.error ? (
        <EmptyState size="sm" align="start" className="mt-3" title={t("empty")} />
      ) : (
        <ol className="m-0 mt-3 flex list-none flex-col gap-0 p-0" data-testid="history-list">
          {current.rows.map((row) => (
            <HistoryRow key={row.id} row={row} />
          ))}
        </ol>
      )}
      {current?.error ? (
        <p role="alert" className="m-0 mt-3 text-[13px] text-red-text">
          {errorText(current.error)}
        </p>
      ) : null}
      {current?.more ? (
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          loading={loadingMore}
          onClick={() => void more()}
        >
          {t("more")}
        </Button>
      ) : null}
    </section>
  );
}

function HistoryRow({ row }: { row: AuditRow }) {
  const t = useTranslations("modUsers.history");
  const kinds = useTranslations("modUsers.sanction.kinds");
  const roles = useTranslations("modUsers.roles");
  const format = useFormatter();
  const key = auditKey(row.action);
  const kind = auditKind(row.action);
  const kindName =
    kind && SANCTION_KINDS.some((k) => k.id === kind)
      ? kinds(`${kind}.title` as "filing_suspended.title")
      : (kind ?? "");
  const facts = auditFacts(row.detail);
  const roleName = (r: string | null) =>
    r && (ROLES as readonly string[]).includes(r) ? roles(r as (typeof ROLES)[number]) : (r ?? "—");
  return (
    <li
      className="relative grid grid-cols-[14px_minmax(0,1fr)] gap-x-3 pb-3"
      data-testid="history-row"
    >
      <span aria-hidden className="relative">
        <span className="absolute start-[6px] top-2 bottom-[-6px] w-px bg-line2" />
        <span className="absolute start-[3px] top-1.5 size-[7px] rounded-full bg-(--tint)" />
      </span>
      <div className="min-w-0">
        <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13.5px]">
          <strong>
            {key ? (
              t(`actions.${key}` as "actions.impose", { kind: kindName })
            ) : (
              <Mono>{row.action}</Mono>
            )}
          </strong>
          <span className="text-[12px] text-muted">
            {format.dateTime(new Date(row.created_at), { dateStyle: "medium", timeStyle: "short" })}
          </span>
        </p>
        <p className="m-0 mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12.5px] text-muted">
          {t("by")}{" "}
          {row.actor_id ? (
            <Link
              href={moderationHref("users", row.actor_id)}
              className="font-mono font-bold text-text"
              title={row.actor_id}
            >
              {shortId(row.actor_id)}
            </Link>
          ) : (
            <span className="text-text">{t("automatic")}</span>
          )}
          {facts.from || facts.to ? (
            <span>
              · {roleName(facts.from)} → {roleName(facts.to)}
            </span>
          ) : null}
          {facts.days !== null ? <span>· {t("days", { n: facts.days })}</span> : null}
          {facts.sessions !== null ? <span>· {t("sessions", { n: facts.sessions })}</span> : null}
          {facts.sanctionId ? <CopyId id={facts.sanctionId} label="·" /> : null}
        </p>
        {facts.reason ? <q className="mt-1 block text-[12.5px] text-text">{facts.reason}</q> : null}
      </div>
    </li>
  );
}
