"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Icon } from "@/components/ui";
import { Link, useFormatter } from "@/i18n";
import { useReference } from "@/lib/api";
import { disputeHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { myAppeals, mySanctions, type MyAppeal, type MySanction } from "../api";
import { APPEAL_STATES, APPEAL_TARGETS, SANCTION_KINDS } from "../data";
import { activeKinds, appealTargetHref } from "../rules";
import { AppealForm } from "./AppealForm";

const KICKER = "m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] uppercase";
const known = <T extends readonly string[]>(list: T, code: string): code is T[number] =>
  (list as readonly string[]).includes(code);

/**
 * "Restrictions et recours" (frontend-api-map 5.5): what limits her account now and before (kind,
 * reason, dates; never who decided), "Faire appel" on a restriction in force, and "Mes recours":
 * every appeal she made (a dispute's outcome, a refused store verification, a restriction) with the
 * answer of the moderator who decided it. Facts only: a restriction says what it stops.
 */
export function RestrictionsSection() {
  const t = useTranslations("settings.restrictions");
  const [sanctions, setSanctions] = useState<MySanction[] | null>(null);
  const [appeals, setAppeals] = useState<MyAppeal[] | null>(null);
  const [tick, setTick] = useState(0);
  const [appealing, setAppealing] = useState<string | null>(null);
  const { data: reference } = useReference();
  const windowDays = Number(
    (reference?.limits as Record<string, unknown> | undefined)?.appeal_window_days ?? 0,
  );
  useEffect(() => {
    const c = new AbortController();
    mySanctions(c.signal).then(setSanctions, () => setSanctions([]));
    myAppeals(c.signal).then(setAppeals, () => setAppeals([]));
    return () => c.abort();
  }, [tick]);
  const reload = () => setTick((n) => n + 1);
  const kinds = activeKinds(sanctions ?? []);

  return (
    <div className="divide-y divide-line2" data-testid="restrictions-section">
      <div className="px-[26px] py-4">
        {sanctions === null ? null : kinds.length ? (
          <div
            className="rounded-md border-[1.5px] border-dashed border-warn-text px-4 py-3.5"
            role="status"
            data-testid="limited-account"
          >
            <p className="m-0 flex items-center gap-2 text-[14px] font-bold text-warn-text">
              <Icon name="alert" size={15} />
              {t("limited.k")}
            </p>
            <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0 text-[13px] leading-normal">
              {kinds.map((k) => (
                <li key={k}>
                  <strong>{known(SANCTION_KINDS, k) ? t(`kinds.${k}.k`) : k}</strong>
                  {known(SANCTION_KINDS, k) ? ` · ${t(`kinds.${k}.stops`)}` : null}
                </li>
              ))}
            </ul>
            <p className="m-0 mt-2 text-[12.5px] leading-normal text-muted">{t("limited.still")}</p>
          </div>
        ) : (
          <p
            className="m-0 flex items-center gap-2 text-[13.5px] text-green"
            data-testid="no-limits"
          >
            <Icon name="check" size={14} strokeWidth={2.6} />
            {t("none")}
          </p>
        )}
      </div>

      <section className="px-[26px] py-4" aria-labelledby="restrictions-list">
        <h3 id="restrictions-list" className={cn(KICKER, "text-text")}>
          {t("listK")}
        </h3>
        {sanctions && !sanctions.length ? (
          <p className="m-0 mt-2 text-[12.5px] text-muted">{t("listNone")}</p>
        ) : null}
        <ul className="m-0 mt-2.5 flex list-none flex-col gap-2.5 p-0">
          {(sanctions ?? []).map((s) => (
            <li key={s.id}>
              <SanctionCard
                s={s}
                appealing={appealing === s.id}
                onAppeal={() => setAppealing(appealing === s.id ? null : s.id)}
                onAppealed={() => {
                  setAppealing(null);
                  reload();
                }}
              />
            </li>
          ))}
        </ul>
        <p className="m-0 mt-3 text-[12px] leading-normal text-faint">
          {windowDays > 0 ? t("window", { n: windowDays }) : t("windowSanction")}
        </p>
      </section>

      <section className="px-[26px] py-4" aria-labelledby="my-appeals">
        <h3 id="my-appeals" className={cn(KICKER, "text-text")}>
          {t("appealsK")}
        </h3>
        {appeals && !appeals.length ? (
          <p className="m-0 mt-2 text-[12.5px] text-muted">{t("appealsNone")}</p>
        ) : null}
        <ul className="m-0 mt-2.5 flex list-none flex-col gap-2.5 p-0" data-testid="my-appeals">
          {(appeals ?? []).map((a) => (
            <li key={a.id}>
              <AppealCard a={a} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function SanctionCard({
  s,
  appealing,
  onAppeal,
  onAppealed,
}: {
  s: MySanction;
  appealing: boolean;
  onAppeal: () => void;
  onAppealed: () => void;
}) {
  const t = useTranslations("settings.restrictions");
  const format = useFormatter();
  const day = (iso: string) =>
    format.dateTime(new Date(iso), { day: "numeric", month: "long", year: "numeric" });
  const kind = known(SANCTION_KINDS, s.kind) ? t(`kinds.${s.kind}.k`) : s.kind;
  const state = s.active ? "active" : s.lifted_at ? "lifted" : "ended";
  return (
    <article
      className={cn(
        "rounded-lg border bg-panel px-4 py-3",
        s.active ? "border-warn-text/60" : "border-line",
      )}
      data-testid="sanction"
    >
      <div className="flex flex-wrap items-center gap-2">
        <strong className="min-w-0 flex-1 text-[14px]">{kind}</strong>
        <span
          className={cn(
            "inline-flex h-6 items-center rounded-xs border border-line px-2 text-[11.5px] font-bold whitespace-nowrap",
            s.active ? "text-warn-text" : "text-muted",
          )}
        >
          {t(`state.${state}`)}
        </span>
      </div>
      {known(SANCTION_KINDS, s.kind) ? (
        <p className="m-0 mt-1 text-[12.5px] text-muted">{t(`kinds.${s.kind}.stops`)}</p>
      ) : null}
      <dl className="m-0 mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[12.5px]">
        <dt className="text-muted">{t("reason")}</dt>
        <dd className="m-0">{s.reason}</dd>
        <dt className="text-muted">{t("since")}</dt>
        <dd className="m-0 font-mono text-[12px]">{day(s.starts_at)}</dd>
        <dt className="text-muted">{t("until")}</dt>
        <dd className="m-0 font-mono text-[12px]">
          {s.lifted_at
            ? t("liftedOn", { date: day(s.lifted_at) })
            : s.ends_at
              ? day(s.ends_at)
              : t("untilLifted")}
        </dd>
        <dt className="text-muted">{t("source")}</dt>
        <dd className="m-0">{t(s.source === "strikes" ? "sources.strikes" : "sources.staff")}</dd>
      </dl>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {s.appeal_status ? (
          <span
            className={cn(
              "inline-flex h-6 items-center rounded-xs border border-line px-2 text-[11.5px] font-bold",
              s.appeal_status === "overturned"
                ? "text-green"
                : s.appeal_status === "upheld"
                  ? "text-muted"
                  : "text-step-blue",
            )}
            data-testid="sanction-appeal"
          >
            {known(APPEAL_STATES, s.appeal_status)
              ? t(`appealState.${s.appeal_status}`)
              : s.appeal_status}
          </span>
        ) : null}
        {s.appealable ? (
          <button
            type="button"
            aria-expanded={appealing}
            onClick={onAppeal}
            className="inline-flex h-[30px] items-center gap-1.5 rounded-pill border border-line-hi px-3 text-[12.5px] font-bold text-text hover:bg-panel2"
            data-testid="sanction-appeal-open"
          >
            <Icon name="scale" size={13} />
            {t("appeal")}
          </button>
        ) : null}
      </div>
      {appealing ? (
        <AppealForm target="sanction" id={s.id} onDone={onAppealed} onCancel={onAppeal} />
      ) : null}
    </article>
  );
}

function AppealCard({ a }: { a: MyAppeal }) {
  const t = useTranslations("settings.restrictions");
  const format = useFormatter();
  const day = (iso: string) =>
    format.dateTime(new Date(iso), { day: "numeric", month: "short", year: "numeric" });
  const href = appealTargetHref(a, { dispute: disputeHref, setup: ROUTES.setup });
  const status = known(APPEAL_STATES, a.status) ? a.status : null;
  return (
    <article className="rounded-lg border border-line bg-panel px-4 py-3" data-testid="appeal">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1">
          <span className="block font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
            {known(APPEAL_TARGETS, a.target_type) ? t(`targets.${a.target_type}`) : a.target_type}
          </span>
          <span className="text-[12px] text-muted">{t("sent", { date: day(a.created_at) })}</span>
        </span>
        <span
          className={cn(
            "-rotate-2 rounded-sm border-2 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-[0.1em] uppercase",
            status === "overturned"
              ? "border-green text-green"
              : status === "upheld"
                ? "border-line-hi text-muted"
                : "border-blue text-step-blue",
          )}
        >
          {status ? t(`appealState.${status}`) : a.status}
        </span>
      </div>
      <p className="m-0 mt-2 line-clamp-3 text-[13px] leading-normal">{a.text}</p>
      {a.decision_reason ? (
        <p className="m-0 mt-2 border-s-2 border-green ps-2.5 text-[13px] leading-normal">
          <strong className="block font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
            {t("answer")}
            {a.decided_at ? ` · ${day(a.decided_at)}` : ""}
          </strong>
          {a.decision_reason}
        </p>
      ) : status === "open" ? (
        <p className="m-0 mt-2 text-[12px] text-muted">{t("waiting")}</p>
      ) : null}
      {href ? (
        <Link href={href} className="mt-2 inline-block text-[12.5px] font-bold text-text">
          {t(a.target_type === "claim_outcome" ? "openDispute" : "openSetup")} ›
        </Link>
      ) : null}
    </article>
  );
}
