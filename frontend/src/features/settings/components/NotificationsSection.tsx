"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import { getNotifications, saveNotifications, type NotificationSettings } from "../api";
import { CHANNELS, NOTIFICATION_GROUPS, QUIET_PRESETS, type Channel } from "../data";
import { dialPoint, quietLength } from "../rules";
import { DailySummaryRow } from "./StoreSections";
import { useUndo } from "./undo";

type Group = {
  code: string;
  app?: boolean;
  whatsapp?: boolean;
  email?: boolean;
  push?: boolean;
  locked?: string[];
};
type Ch = Channel;
type Body = Parameters<typeof saveNotifications>[0];

/**
 * Notifications (drawing: a mixing desk, one strip per channel; quiet hours on a 24-hour dial).
 * A dispute always shows in the app: that switch is locked on. During quiet hours WhatsApp, e-mail
 * and the phone app's notifications wait until the morning; the app's bell does not.
 */
export function NotificationsSection({ isStore }: { isStore: boolean }) {
  const t = useTranslations("settings.notifications");
  const tn = useTranslations("settings.notifications2");
  const offerUndo = useUndo();
  const [data, setData] = useState<NotificationSettings | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    getNotifications(c.signal).then(setData, () => undefined);
    return () => c.abort();
  }, []);
  const d = (data ?? {}) as {
    audience?: string;
    channels?: { code: string; available: boolean }[];
    groups?: Group[];
    quiet_hours?: { start: number; end: number } | null;
  };
  const groups = d.groups ?? [];
  const available = (c: Ch) => d.channels?.find((x) => x.code === c)?.available !== false;
  const quiet = d.quiet_hours ?? null;
  // `undo`: the body that puts back what was there (offered for five seconds)
  const save = async (body: Body, undo?: Body) => {
    try {
      setData((await saveNotifications(body)) as NotificationSettings);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1500);
      if (undo) {
        offerUndo(async () => setData((await saveNotifications(undo)) as NotificationSettings));
      }
    } catch {
      // the switch goes back with the next read
    }
  };
  const flip = (g: Group, ch: Ch) => {
    if (g.locked?.includes(ch)) return;
    void save(
      { groups: { [g.code]: { [ch]: !g[ch] } } },
      { groups: { [g.code]: { [ch]: !!g[ch] } } },
    );
  };
  const saveQuiet = (next: { start: number; end: number } | null) =>
    void save({ quiet_hours: next }, { quiet_hours: quiet });
  const store = d.audience === "store";
  const known = (code: string) =>
    (NOTIFICATION_GROUPS[store ? "store" : "buyer"] as readonly string[]).includes(code);
  return (
    <div data-testid="notifications-section">
      <div className="px-5 pt-4">
        <div className="flex items-center gap-2">
          <p className="m-0 flex-1 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("k")}
          </p>
          {saved ? (
            <span className="rounded-sm border border-green px-1.5 font-mono text-[10px] font-bold text-green uppercase">
              {t("saved")}
            </span>
          ) : null}
        </div>
        <div
          className="mt-3 grid grid-cols-[minmax(0,1fr)_repeat(var(--n),72px)] items-center gap-x-2 max-[560px]:grid-cols-[minmax(0,1fr)_repeat(var(--n),44px)]"
          style={{ "--n": CHANNELS.length } as React.CSSProperties}
          data-testid="notif-desk"
          data-guide="notifications"
        >
          <span />
          {CHANNELS.map((c) => (
            <span
              key={c.key}
              className="flex flex-col items-center gap-1 rounded-t-lg bg-panel2 pt-2 pb-1"
            >
              <span
                className="grid size-6 place-items-center rounded-md"
                style={{ color: c.color }}
              >
                <Icon name={c.icon} size={13} />
              </span>
              <span className="font-mono text-[9.5px] tracking-[0.1em] text-muted uppercase">
                {t(`channels.${c.key}`)}
              </span>
              {available(c.key) ? (
                <button
                  type="button"
                  role="switch"
                  aria-checked={groups.some((g) => !!g[c.key])}
                  aria-label={t("allOf", { channel: t(`channels.${c.key}`) })}
                  title={t("allTitle")}
                  onClick={() => {
                    const on = !groups.some((g) => !!g[c.key]);
                    const changed = groups.filter(
                      (g) => !g.locked?.includes(c.key) && !!g[c.key] !== on,
                    );
                    const body = Object.fromEntries(changed.map((g) => [g.code, { [c.key]: on }]));
                    const back = Object.fromEntries(changed.map((g) => [g.code, { [c.key]: !on }]));
                    if (changed.length) void save({ groups: body }, { groups: back });
                  }}
                  className={cn(
                    "mt-0.5 h-4 w-7 rounded-full border p-px",
                    groups.some((g) => !!g[c.key])
                      ? "border-text bg-text"
                      : "border-line-hi bg-transparent",
                  )}
                  data-testid={`notif-all-${c.key}`}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "block size-3 rounded-full motion-safe:transition-transform",
                      groups.some((g) => !!g[c.key]) ? "translate-x-3 bg-bg" : "bg-line-hi",
                    )}
                  />
                </button>
              ) : null}
            </span>
          ))}
          {groups.map((g) => [
            <span key={`${g.code}-k`} className="border-t border-line2 py-2.5">
              <strong className="block text-[13px]">
                {known(g.code)
                  ? t(`groups.${store ? "store" : "buyer"}.${g.code}.k` as never)
                  : g.code}
              </strong>
              <span className="text-[11.5px] text-muted">
                {known(g.code)
                  ? t(`groups.${store ? "store" : "buyer"}.${g.code}.sub` as never)
                  : ""}
              </span>
            </span>,
            ...CHANNELS.map((c) => {
              const on = !!g[c.key];
              const locked = !!g.locked?.includes(c.key);
              const off = !available(c.key);
              return (
                <span
                  key={`${g.code}-${c.key}`}
                  className="flex justify-center border-t border-line2 bg-panel2 py-2.5"
                >
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    aria-disabled={locked || off}
                    aria-label={`${known(g.code) ? t(`groups.${store ? "store" : "buyer"}.${g.code}.k` as never) : g.code}, ${t(`channels.${c.key}`)}`}
                    title={locked ? t("locked") : undefined}
                    onClick={() => !off && flip(g, c.key)}
                    className={cn(
                      "grid size-6 place-items-center rounded-sm border",
                      on ? "border-text bg-text text-bg" : "border-line-hi bg-transparent",
                      (locked || off) && "opacity-60",
                    )}
                    data-testid={`notif-${g.code}-${c.key}`}
                  >
                    {on ? <Icon name="check" size={12} strokeWidth={3} /> : null}
                  </button>
                </span>
              );
            }),
          ])}
        </div>
        {!available("email") ? (
          <p className="m-0 mt-2 text-[11.5px] text-muted">{t("emailNeeded")}</p>
        ) : null}
        {d.channels && !available("push") ? (
          <p className="m-0 mt-1 text-[11.5px] text-muted" data-testid="push-needed">
            {tn("pushNeeded")}
          </p>
        ) : null}
      </div>

      <div className="mt-4 border-t border-line2 px-5 py-4">
        <div className="flex items-center gap-2">
          <p className="m-0 flex-1 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("quiet.k")}
          </p>
          <button
            type="button"
            role="switch"
            aria-checked={!!quiet}
            aria-label={t("quiet.k")}
            onClick={() => saveQuiet(quiet ? null : { start: 22, end: 7 })}
            className={cn(
              "relative h-6 w-10 rounded-full border border-line-hi",
              quiet ? "bg-green" : "bg-panel2",
            )}
            data-testid="quiet-switch"
          >
            <span
              className={cn(
                "absolute top-[2px] size-[18px] rounded-full bg-text transition-[inset-inline-start] duration-normal",
                quiet ? "start-[18px]" : "start-[2px]",
              )}
            />
          </button>
        </div>
        {quiet ? (
          <div className="mt-3 flex flex-wrap items-center gap-6">
            <Dial start={quiet.start} end={quiet.end} />
            <div className="min-w-0 flex-1">
              <strong className="block font-display text-[24px]">
                {quiet.start} h → {quiet.end} h
              </strong>
              <p className="m-0 mt-1 text-[12.5px] text-muted">
                {t("quiet.text", { n: quietLength(quiet.start, quiet.end) })}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {(["start", "end"] as const).map((k) => (
                  <span
                    key={k}
                    className="inline-flex h-9 items-center gap-2 rounded-md border border-line px-2.5"
                  >
                    <span className="font-mono text-[10px] tracking-[0.1em] text-muted uppercase">
                      {t(`quiet.${k}`)}
                    </span>
                    <button
                      type="button"
                      aria-label={t("quiet.minus")}
                      className="border-0 bg-transparent px-1 text-text"
                      onClick={() => saveQuiet({ ...quiet, [k]: (quiet[k] + 23) % 24 })}
                    >
                      −
                    </button>
                    <strong className="w-9 text-center font-mono text-[13px]">{quiet[k]} h</strong>
                    <button
                      type="button"
                      aria-label={t("quiet.plus")}
                      className="border-0 bg-transparent px-1 text-text"
                      onClick={() => saveQuiet({ ...quiet, [k]: (quiet[k] + 1) % 24 })}
                    >
                      +
                    </button>
                  </span>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {QUIET_PRESETS.map(([s, e]) => (
                  <button
                    key={`${s}-${e}`}
                    type="button"
                    aria-pressed={quiet.start === s && quiet.end === e}
                    onClick={() => saveQuiet({ start: s, end: e })}
                    className={cn(
                      "h-7 rounded-full border px-3 text-[12px] font-bold",
                      quiet.start === s && quiet.end === e
                        ? "border-text bg-text text-bg"
                        : "border-line bg-transparent text-text",
                    )}
                  >
                    {s} h – {e} h
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <p className="m-0 mt-2 text-[12.5px] text-muted">{t("quiet.off")}</p>
        )}
      </div>
      {isStore ? (
        <div className="border-t border-line2">
          <DailySummaryRow />
        </div>
      ) : null}
    </div>
  );
}

/** The 24-hour dial: the night side from `start` to `end`. */
function Dial({ start, end }: { start: number; end: number }) {
  const r = 52;
  const c = 64;
  const a = dialPoint(start, r, c);
  const b = dialPoint(end, r, c);
  const large = quietLength(start, end) > 12 ? 1 : 0;
  return (
    <svg viewBox="0 0 128 128" width="150" height="150" aria-hidden>
      <circle cx={c} cy={c} r={r} fill="none" stroke="var(--line-hi)" strokeWidth="10" />
      <path
        d={`M ${a.x} ${a.y} A ${r} ${r} 0 ${large} 1 ${b.x} ${b.y}`}
        fill="none"
        stroke="var(--text)"
        strokeWidth="10"
        strokeLinecap="round"
      />
      <circle cx={a.x} cy={a.y} r="6" fill="var(--bg)" stroke="var(--text)" strokeWidth="2.5" />
      <circle cx={b.x} cy={b.y} r="6" fill="var(--green)" />
    </svg>
  );
}
