"use client";

import { useFormatter, useTranslations } from "next-intl";

import { Button, Chip, Icon, Kbd, Mono } from "@/components/ui";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";

import type { WatcherAlert } from "../../api";
import {
  ALERT_DETAIL_ELSEWHERE,
  ALERT_DETAIL_KEYS,
  alertHint,
  alertKindLook,
  alertLinks,
  alertValues,
} from "../../data";
import { CopyId, DateTime, When } from "../bits";
import { useKindTitle } from "../names";
import { Block } from "../predictions/OutputView";
import { ActionBar } from "../SplitView";

/**
 * One finding: what the watcher saw (its numbers, as the API gives them), the claims and accounts it
 * names (staff pages), where to act, and its history. Never a verdict on anyone.
 */
export function AlertDetail({ a, onResolve }: { a: WatcherAlert; onResolve: () => void }) {
  const t = useTranslations("modAi.watcher");
  const kinds = useTranslations("modAi.watcher.kinds");
  const sections = useTranslations("shell.moderation.sections");
  const kindTitle = useKindTitle();
  const look = alertKindLook(a.kind);
  const v = alertValues(a);
  const links = alertLinks(a);
  const hint = alertHint(a);
  const detail = (a.detail ?? {}) as Record<string, unknown>;
  const note = typeof detail.resolution_note === "string" ? detail.resolution_note : null;
  const lastSeen = typeof detail.last_seen === "string" ? detail.last_seen : null;
  const facts = Object.entries(detail).filter(
    ([k]) => !(ALERT_DETAIL_ELSEWHERE as readonly string[]).includes(k),
  );
  const done = !!a.resolved_at;
  return (
    <article className="flex min-h-full flex-1 flex-col" data-testid="ai-alert">
      <header className="flex flex-col gap-2 border-b border-line2 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <Chip variant={a.severity === "attention" ? "accent" : "neutral"} dot>
            {a.severity === "attention" ? t("severity.attention") : t("severity.info")}
          </Chip>
          <Chip variant={done ? "green" : "warn"}>
            {done ? (a.auto_resolved ? t("auto") : t("done")) : t("status.open")}
          </Chip>
          <span className="flex-1" />
          <When at={a.created_at} />
          <CopyId id={a.id} testId="ai-alert-id" />
        </div>
        <h2 className="m-0 flex items-center gap-2 font-display text-[22px] leading-tight font-bold">
          <Icon name={look?.icon ?? "alert"} size={18} className="text-(--tint)" />
          {kindTitle(a.kind)}
        </h2>
        <p className="m-0 text-[14px] leading-normal" data-testid="ai-alert-fact">
          {look ? kinds(`${a.kind}.fact` as "claim_spike.fact", v) : a.kind}
        </p>
        <p className="m-0 flex items-start gap-2 rounded-md bg-panel2 px-3 py-2 text-[12.5px] leading-snug text-muted">
          <Icon name="info" size={14} className="mt-px shrink-0" />
          {t("factsOnly")}
        </p>
      </header>

      <div className="flex flex-col gap-5 px-5 py-5">
        <Block title={t("numbers")} testId="ai-alert-numbers">
          <dl className="m-0 flex flex-col divide-y divide-line2">
            {facts.map(([k, value]) => (
              <div
                key={k}
                className="grid grid-cols-[200px_minmax(0,1fr)] gap-3 py-2 max-[600px]:grid-cols-1"
              >
                <dt className="text-[12.5px] text-muted">
                  {(ALERT_DETAIL_KEYS as readonly string[]).includes(k)
                    ? t(`detail.${k}` as "detail.target")
                    : k}
                </dt>
                <dd className="m-0 min-w-0">
                  <DetailValue value={value} />
                </dd>
              </div>
            ))}
            {a.subject_type ? (
              <div className="grid grid-cols-[200px_minmax(0,1fr)] gap-3 py-2 max-[600px]:grid-cols-1">
                <dt className="text-[12.5px] text-muted">{t("subject")}</dt>
                <dd className="m-0 flex flex-wrap items-center gap-2">
                  <Chip variant="strong">
                    {t.has(`subjects.${a.subject_type}` as "subjects.user")
                      ? t(`subjects.${a.subject_type}` as "subjects.user")
                      : a.subject_type}
                  </Chip>
                  {a.subject_id ? <CopyId id={a.subject_id} /> : null}
                </dd>
              </div>
            ) : null}
          </dl>
        </Block>

        {hint ? (
          <Block title={t("hint")} testId="ai-alert-hint">
            <p className="m-0 text-[13px] leading-normal">{t(`hints.${hint.code}`)}</p>
            {hint.command ? (
              <Mono className="block w-fit max-w-full rounded-md border border-line2 bg-input px-2.5 py-1.5 text-[12px] [overflow-wrap:anywhere]">
                {hint.command}
              </Mono>
            ) : null}
          </Block>
        ) : null}

        {links.claims.length ? (
          <Block title={t("claims", { n: links.claims.length })} testId="ai-alert-claims">
            <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
              {links.claims.map((id) => (
                <li
                  key={id}
                  className="inline-flex items-center gap-1 rounded-md border border-line bg-input ps-2.5"
                >
                  <Link
                    href={moderationHref("claims", id)}
                    className="inline-flex items-center gap-1 text-[12.5px] font-bold text-text no-underline hover:underline"
                  >
                    <Icon name="claims" size={13} />
                    {t("openClaim")}
                  </Link>
                  <CopyId id={id} />
                </li>
              ))}
            </ul>
          </Block>
        ) : null}

        {links.users.length ? (
          <Block title={t("accounts", { n: links.users.length })} testId="ai-alert-accounts">
            <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
              {links.users.map((id) => (
                <li
                  key={id}
                  className="inline-flex items-center gap-1 rounded-md border border-line bg-input ps-2.5"
                >
                  <Link
                    href={moderationHref("users", id)}
                    className="inline-flex items-center gap-1 text-[12.5px] font-bold text-text no-underline hover:underline"
                  >
                    <Icon name="user" size={13} />
                    {t("openAccount")}
                  </Link>
                  <CopyId id={id} />
                </li>
              ))}
            </ul>
            <p className="m-0 text-[11.5px] text-faint">{t("accountsNote")}</p>
          </Block>
        ) : null}

        <Block title={t("history")} testId="ai-alert-history">
          <ol className="m-0 flex list-none flex-col gap-2 p-0 text-[13px]">
            <li className="flex flex-wrap items-center gap-2">
              <span aria-hidden className="size-2 rounded-full bg-(--tint)" />
              {t("raised")} <DateTime at={a.created_at} />
            </li>
            {lastSeen ? (
              <li className="flex flex-wrap items-center gap-2">
                <span aria-hidden className="size-2 rounded-full bg-line-hi" />
                {t("lastSeen")} <DateTime at={lastSeen} />
              </li>
            ) : null}
            {a.resolved_at ? (
              <li className="flex flex-wrap items-center gap-2" data-testid="ai-alert-resolved">
                <span aria-hidden className="size-2 rounded-full bg-green" />
                {a.auto_resolved ? t("autoAt") : t("doneAt")} <DateTime at={a.resolved_at} />
                {a.resolved_by ? (
                  <Link
                    href={moderationHref("users", a.resolved_by)}
                    className="font-bold text-text no-underline hover:underline"
                  >
                    {t("by")}
                  </Link>
                ) : null}
              </li>
            ) : null}
            {note ? (
              <li className="ms-4 rounded-md border-s-2 border-line-hi bg-input px-3 py-2 text-[13px] leading-normal [overflow-wrap:anywhere]">
                {note}
              </li>
            ) : null}
          </ol>
        </Block>
      </div>

      <ActionBar testId="ai-alert-actions">
        {!done ? (
          <Button size="sm" onClick={onResolve} className="gap-1.5" data-testid="ai-alert-resolve">
            <Icon name="check" size={14} />
            {t("resolve")}
            <Kbd className="ms-1 hidden border-on-red/40 text-on-red md:inline-flex" aria-hidden>
              R
            </Kbd>
          </Button>
        ) : (
          <span className="text-[12.5px] text-muted">{t("alreadyDone")}</span>
        )}
        {look ? (
          <Button asChild size="sm" variant="secondary">
            <Link href={moderationHref(look.section)}>
              {t("goSection", { section: sections(look.section) })}
            </Link>
          </Button>
        ) : null}
      </ActionBar>
    </article>
  );
}

function DetailValue({ value }: { value: unknown }) {
  const format = useFormatter();
  if (value === null || value === undefined) return <span className="text-faint">—</span>;
  if (typeof value === "number")
    return (
      <Mono className="text-[13px] font-semibold">
        {format.number(value, { maximumFractionDigits: 2 })}
      </Mono>
    );
  if (typeof value === "boolean") return <Mono className="text-[12.5px]">{String(value)}</Mono>;
  if (typeof value === "string")
    return <span className="text-[13px] [overflow-wrap:anywhere]">{value}</span>;
  if (Array.isArray(value)) return <Mono className="text-[12.5px]">{value.length}</Mono>;
  if (typeof value === "object")
    return (
      <span className="flex flex-wrap gap-1.5">
        {Object.entries(value as Record<string, unknown>).map(([k, n]) => (
          <Chip key={k} variant="neutral" className="font-mono">
            {k}: {String(n)}
          </Chip>
        ))}
      </span>
    );
  return <span>{String(value)}</span>;
}
