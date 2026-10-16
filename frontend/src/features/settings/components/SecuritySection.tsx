"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button, Icon } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import {
  listSessions,
  revokeOthers,
  revokeSession,
  saveSecurity,
  type SessionRow,
  type Settings,
} from "../api";
import { deviceLabel, SESSIONS_SHOWN } from "../rules";

/** Sécurité: her devices on a time line, "déconnecter partout ailleurs", the new-sign-in alert. */
export function SecuritySection({
  s,
  onChanged,
  store = false,
}: {
  s: Settings | null;
  onChanged: () => void;
  /** a store: its sensitive actions always ask an SMS code (drawn as a locked row) */
  store?: boolean;
}) {
  const t = useTranslations("settings.security");
  const format = useFormatter();
  const [rows, setRows] = useState<SessionRow[] | null>(null);
  const [tick, setTick] = useState(0);
  const [now] = useState(() => Date.now());
  const [all, setAll] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    listSessions(c.signal).then(
      (r) => setRows(r.items),
      () => setRows([]),
    );
    return () => c.abort();
  }, [tick]);
  const reload = () => setTick((n) => n + 1);
  const [alertOn, setAlertOn] = useState<boolean | null>(null);
  const alert =
    alertOn ??
    ((s as { protection?: { alert?: boolean } } | null)?.protection?.alert ?? true) === true;
  const current = (rows ?? []).find((r) => (r as { current?: boolean }).current);
  // the current device first, then the newest: a long list (scripts, old sign-ins) folds
  const ordered = [...(rows ?? [])].sort(
    (a, b) =>
      Number(!!(b as { current?: boolean }).current) -
      Number(!!(a as { current?: boolean }).current),
  );
  const shown = all ? ordered : ordered.slice(0, SESSIONS_SHOWN);
  return (
    <div data-testid="security-section">
      <div className="px-5 pt-4">
        <div className="flex items-center gap-2">
          <p className="m-0 flex-1 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("devices")}
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void revokeOthers().then(reload)}
            data-testid="revoke-others"
          >
            {t("revokeOthers")}
          </Button>
        </div>
        <ol className="m-0 mt-3 list-none p-0">
          {shown.map((r) => {
            const row = r as {
              id: string;
              current?: boolean;
              device?: { platform?: string; browser?: string; system?: string };
              last_used_at?: string | null;
              first_seen?: string | null;
            };
            const phone = /android|ios|iphone/i.test(
              `${row.device?.system ?? ""} ${row.device?.platform ?? ""}`,
            );
            const at = row.last_used_at ?? row.first_seen;
            return (
              <li
                key={row.id}
                className="relative flex items-center gap-3 border-s border-dashed border-line-hi py-2.5 ps-5"
                data-testid="session"
              >
                <i
                  className={cn(
                    "absolute -start-[5px] size-[9px] rounded-full",
                    row.current ? "bg-green" : "bg-line-hi",
                  )}
                />
                <span
                  className={cn(
                    "grid size-11 place-items-center rounded-tile border",
                    row.current
                      ? "border-green bg-[color-mix(in_srgb,var(--green)_12%,transparent)]"
                      : "border-line",
                  )}
                >
                  <Icon name={phone ? "phone" : "box"} size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <strong className="block text-[13.5px]">
                    {(() => {
                      const name = deviceLabel(row.device);
                      return t(name.key, name.values);
                    })()}
                  </strong>
                  <span className="font-mono text-[11px] text-muted">
                    {row.current ? t("now") : at ? format.relativeTime(new Date(at), now) : ""}
                  </span>
                </span>
                {row.current ? (
                  <span className="rounded-sm border border-green px-1.5 font-mono text-[10px] font-bold text-green uppercase">
                    {t("thisDevice")}
                  </span>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void revokeSession(row.id).then(reload)}
                  >
                    {t("revoke")}
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
        {ordered.length > SESSIONS_SHOWN ? (
          <button
            type="button"
            aria-expanded={all}
            onClick={() => setAll((x) => !x)}
            className="mt-1 mb-2 border-0 bg-transparent p-0 text-[13px] font-bold text-text"
            data-testid="sessions-more"
          >
            {all ? t("fewer") : t("more", { n: ordered.length - SESSIONS_SHOWN })}
          </button>
        ) : null}
        <p className="m-0 mt-2 text-[12px] text-muted">{t("unknown")}</p>
      </div>
      <div className="mt-3 flex items-center gap-3 border-t border-line2 px-5 py-3.5">
        <span className="min-w-0 flex-1">
          <strong className="block text-[14px]">{t("alert.k")}</strong>
          <span className="text-[12.5px] text-muted">{t("alert.sub")}</span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={alert}
          aria-label={t("alert.k")}
          onClick={() =>
            void saveSecurity(!alert).then((r) => {
              setAlertOn((r as { alert_new_sign_in: boolean }).alert_new_sign_in);
              onChanged();
            })
          }
          className={cn(
            "relative h-6 w-10 rounded-full border border-line-hi",
            alert ? "bg-green" : "bg-panel2",
          )}
          data-testid="alert-switch"
        >
          <span
            className={cn(
              "absolute top-[2px] size-[18px] rounded-full bg-text transition-[inset-inline-start] duration-normal",
              alert ? "start-[18px]" : "start-[2px]",
            )}
          />
        </button>
      </div>
      {store ? (
        <div
          className="flex items-center gap-3 border-t border-line2 px-5 py-3.5"
          data-testid="sms-sensitive"
        >
          <span className="min-w-0 flex-1">
            <strong className="block text-[14px]">{t("sms.k")}</strong>
            <span className="text-[12.5px] text-muted">{t("sms.sub")}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-muted">
            <Icon name="padlock" size={12} />
            {t("sms.always")}
          </span>
        </div>
      ) : null}
      <div className="flex items-center gap-3 border-t border-line2 px-5 py-3.5">
        <span className="min-w-0 flex-1">
          <strong className="block text-[14px]">{t("last.k")}</strong>
          <span className="text-[12.5px] text-muted">{t("last.sub")}</span>
        </span>
        <span className="font-mono text-[12.5px] font-bold">
          {(current as { last_used_at?: string } | undefined)?.last_used_at
            ? format.dateTime(new Date((current as { last_used_at: string }).last_used_at), {
                dateStyle: "short",
                timeStyle: "short",
              })
            : "—"}
        </span>
      </div>
    </div>
  );
}
