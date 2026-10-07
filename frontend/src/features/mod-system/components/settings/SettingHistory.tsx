"use client";

import { useTranslations } from "next-intl";

import { Icon, Mono, Skeleton } from "@/components/ui";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";

import { readAudit } from "../../api";
import { compactValue, shortId } from "../../data";
import { Ago, ErrorLine, Label } from "../common";
import { useAccountNames, useLoad } from "../hooks";

/** What the log says about one setting: who changed it, from what to what, when. */
export function SettingHistory({ settingKey, version }: { settingKey: string; version: number }) {
  const t = useTranslations("modSystem.settings");
  const log = useLoad(
    (signal) => readAudit({ target_id: settingKey, action: "setting.", limit: 20 }, signal),
    `${settingKey}:${version}`,
  );
  const names = useAccountNames((log.data ?? []).map((r) => r.actor_id));
  return (
    <section className="flex flex-col gap-2" data-testid="setting-history">
      <Label>{t("history")}</Label>
      {log.status === "loading" && !log.data ? <Skeleton className="h-16 rounded-md" /> : null}
      {log.error ? <ErrorLine error={log.error} /> : null}
      {log.data && log.data.length === 0 ? (
        <p className="m-0 text-[12.5px] text-muted">{t("historyEmpty")}</p>
      ) : null}
      {log.data?.length ? (
        <ol className="m-0 flex list-none flex-col gap-0 p-0">
          {log.data.map((r) => {
            const d = (r.detail ?? {}) as { from?: unknown; to?: unknown };
            const reset = r.action === "setting.reset";
            return (
              <li
                key={r.id}
                className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 border-t border-line2 py-2 text-[12.5px]"
              >
                <Icon
                  name={reset ? "reset" : "pencil"}
                  size={13}
                  className="shrink-0 self-center text-muted"
                />
                <strong>{reset ? t("histReset") : t("histSet")}</strong>
                <Mono className="max-w-full truncate text-[11.5px] text-muted">
                  {compactValue(d.from, 40)}
                  {reset ? "" : ` → ${compactValue(d.to, 40)}`}
                </Mono>
                <span className="flex-1" />
                {r.actor_id ? (
                  <Link
                    href={moderationHref("users", r.actor_id)}
                    className="text-[12px] font-bold text-text"
                  >
                    {names[r.actor_id] ?? shortId(r.actor_id)}
                  </Link>
                ) : null}
                <Ago at={r.created_at} />
              </li>
            );
          })}
        </ol>
      ) : null}
    </section>
  );
}
