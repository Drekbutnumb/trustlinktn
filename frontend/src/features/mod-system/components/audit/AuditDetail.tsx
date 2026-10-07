"use client";

import { useTranslations } from "next-intl";

import { Button, Icon, Mono } from "@/components/ui";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";

import type { AuditRow } from "../../api";
import { actionIcon, AUDIT_TARGETS, shortId } from "../../data";
import { Ago, CopyId, IdLink, Label, When } from "../common";
import { DetailHead } from "../layout";

/** Where a target opens inside "Système" (`?part=…&id=…`), or null when it is another section. */
export function systemTargetQuery(type: string, id: string): Record<string, string | null> | null {
  const link = AUDIT_TARGETS[type];
  if (!link || !("part" in link)) return null;
  return {
    part: link.part,
    list: link.list ?? null,
    id,
    state: link.part === "jobs" ? "all" : null,
  };
}

/** One line of the log in full: who, what, on what, when, the detail; filters from it. */
export function AuditDetail({
  row,
  actorName,
  onFilter,
  onOpenSystem,
}: {
  row: AuditRow;
  actorName: string | null;
  onFilter: (patch: { actor?: string; action?: string; target?: string }) => void;
  onOpenSystem: (query: Record<string, string | null>) => void;
}) {
  const t = useTranslations("modSystem.audit");
  const link = AUDIT_TARGETS[row.target_type];
  const system = systemTargetQuery(row.target_type, row.target_id);
  const family = `${row.action.split(".")[0]}.`;
  return (
    <div className="flex min-h-full flex-1 flex-col" data-testid="audit-detail">
      <DetailHead
        label={t("one")}
        title={
          <span className="inline-flex items-center gap-2">
            <Icon name={actionIcon(row.action)} size={18} className="text-muted" />
            <Mono className="text-[18px]">{row.action}</Mono>
          </span>
        }
      >
        <p className="m-0 mt-1 flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
          <When at={row.created_at} />
          <span>·</span>
          <Ago at={row.created_at} />
        </p>
      </DetailHead>
      <div className="flex flex-col gap-5 px-4 py-4">
        <dl className="m-0 grid grid-cols-2 overflow-hidden rounded-md border border-line2 text-[12.5px] max-[640px]:grid-cols-1">
          <div className="border-e border-line2 px-3 py-2.5">
            <dt className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
              {t("who")}
            </dt>
            <dd className="m-0 mt-1 flex flex-wrap items-center gap-2">
              {row.actor_id ? (
                <>
                  <Link
                    href={moderationHref("users", row.actor_id)}
                    className="font-bold text-text"
                  >
                    {actorName ?? shortId(row.actor_id)}
                  </Link>
                  <CopyId id={row.actor_id} />
                </>
              ) : (
                <span className="text-muted">{t("system")}</span>
              )}
            </dd>
          </div>
          <div className="px-3 py-2.5">
            <dt className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
              {t("target")}
            </dt>
            <dd className="m-0 mt-1 flex flex-wrap items-center gap-2">
              <Mono className="text-[12px] font-bold">{row.target_type}</Mono>
              {link && "section" in link ? (
                <IdLink to={link.section} id={row.target_id} />
              ) : system ? (
                <button
                  type="button"
                  onClick={() => onOpenSystem(system)}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-panel2 px-2 text-[12px] font-bold text-text hover:border-line-hi"
                >
                  <Mono className="text-[11.5px]">{row.target_id}</Mono>
                  <Icon name="chevronRight" size={12} className="rtl:rotate-180" />
                </button>
              ) : (
                <CopyId id={row.target_id} />
              )}
            </dd>
          </div>
        </dl>

        <section className="flex flex-col gap-1.5">
          <Label>{t("detail")}</Label>
          {row.detail ? (
            <pre
              dir="ltr"
              className="m-0 max-h-80 overflow-auto rounded-md border border-line2 bg-input px-3 py-2 font-mono text-[12px] leading-relaxed whitespace-pre-wrap"
              data-testid="audit-detail-json"
            >
              {JSON.stringify(row.detail, null, 2)}
            </pre>
          ) : (
            <p className="m-0 text-[12.5px] text-muted">{t("noDetail")}</p>
          )}
        </section>

        <section className="flex flex-col gap-1.5">
          <Label>{t("filterFrom")}</Label>
          <div className="flex flex-wrap gap-2">
            {row.actor_id ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => onFilter({ actor: row.actor_id! })}
              >
                <Icon name="user" size={14} />
                {t("sameActor")}
              </Button>
            ) : null}
            <Button size="sm" variant="outline" onClick={() => onFilter({ target: row.target_id })}>
              <Icon name="pin" size={14} />
              {t("sameTarget")}
            </Button>
            <Button size="sm" variant="outline" onClick={() => onFilter({ action: family })}>
              <Icon name={actionIcon(row.action)} size={14} />
              {t("sameFamily", { family })}
            </Button>
          </div>
        </section>
        <p className="m-0 text-[12px] text-muted">
          {t("rowId")} <CopyId id={row.id} />
        </p>
      </div>
    </div>
  );
}
