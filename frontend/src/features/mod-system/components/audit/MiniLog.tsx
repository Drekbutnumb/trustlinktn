"use client";

import { useTranslations } from "next-intl";

import { Icon, Mono, Skeleton } from "@/components/ui";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";

import { readAudit, type AuditQuery } from "../../api";
import { actionIcon, compactValue, shortId } from "../../data";
import { Ago, ErrorLine, Label } from "../common";
import { useAccountNames, useLoad } from "../hooks";

/** A few lines of the log about one thing (who did what, when, the detail on one line). */
export function MiniLog({
  query,
  title,
  version = 0,
  testId,
}: {
  query: AuditQuery;
  title: string;
  version?: number;
  testId?: string;
}) {
  const t = useTranslations("modSystem.audit");
  const log = useLoad(
    (signal) => readAudit({ limit: 10, ...query }, signal),
    `${JSON.stringify(query)}:${version}`,
  );
  const names = useAccountNames((log.data ?? []).map((r) => r.actor_id));
  return (
    <section className="flex flex-col gap-2" data-testid={testId}>
      <Label>{title}</Label>
      {log.status === "loading" && !log.data ? <Skeleton className="h-14 rounded-md" /> : null}
      {log.error ? <ErrorLine error={log.error} /> : null}
      {log.data && log.data.length === 0 ? (
        <p className="m-0 text-[12.5px] text-muted">{t("none")}</p>
      ) : null}
      {log.data?.length ? (
        <ol className="m-0 list-none p-0">
          {log.data.map((r) => (
            <li
              key={r.id}
              className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 border-t border-line2 py-2 text-[12.5px]"
            >
              <Icon
                name={actionIcon(r.action)}
                size={13}
                className="shrink-0 self-center text-muted"
              />
              <Mono className="text-[11.5px] font-bold">{r.action}</Mono>
              {r.detail ? (
                <Mono className="max-w-full truncate text-[11px] text-muted">
                  {compactValue(r.detail, 60)}
                </Mono>
              ) : null}
              <span className="flex-1" />
              {r.actor_id ? (
                <Link
                  href={moderationHref("users", r.actor_id)}
                  className="text-[12px] font-bold text-text"
                >
                  {names[r.actor_id] ?? shortId(r.actor_id)}
                </Link>
              ) : (
                <span className="text-[12px] text-muted">{t("system")}</span>
              )}
              <Ago at={r.created_at} />
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
