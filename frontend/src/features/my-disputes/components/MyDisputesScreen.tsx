"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";

import { Icon, Skeleton } from "@/components/ui";
import { AppPage } from "@/features/shell";
import { Link } from "@/i18n";
import { api, unwrap, type components } from "@/lib/api";
import { RequireAuth } from "@/lib/auth/guard";
import { segmentsText, toSegments } from "@/lib/masked-text";
import { disputeHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  deleteDraft,
  getAbout,
  getCounts,
  getDrafts,
  getFiled,
  getFollowed,
  markAllSeen,
  type FollowedDispute,
  type ClaimCounts,
  type ClaimDraft,
  type MyClaim,
} from "../api";

type Todo = components["schemas"]["TodoOut"];
type Tab = "all" | "filed" | "about" | "followed";
const OPEN = new Set(["submitted", "awaiting_response", "disputed"]);

interface Row {
  claim: MyClaim;
  mine: boolean;
  todo: Todo | null;
}

/**
 * "Mes litiges" (docs/design/disputes-desktop.dc.html, build map 2.6): the four numbers, what moved since
 * the last visit, then my disputes (filed by me, about me) grouped: à vous, en cours, terminés; drafts.
 * Each row opens its dispute page. A private claim stays private here too: only its parties see it.
 */
export function MyDisputesScreen() {
  const t = useTranslations("myDisputes");
  return (
    <RequireAuth
      fallback={
        <AppPage title={t("title")} narrow>
          <Skeleton className="h-64 rounded-xl" />
        </AppPage>
      }
    >
      <Loaded />
    </RequireAuth>
  );
}

function Loaded() {
  const t = useTranslations("myDisputes");
  const format = useFormatter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [counts, setCounts] = useState<ClaimCounts | null>(null);
  const [drafts, setDrafts] = useState<ClaimDraft[]>([]);
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [seenAll, setSeenAll] = useState(false);
  const [followed, setFollowed] = useState<FollowedDispute[] | null>(null);
  useEffect(() => {
    if (tab !== "followed" || followed !== null) return;
    const c = new AbortController();
    getFollowed(c.signal).then(setFollowed, () => setFollowed([]));
    return () => c.abort();
  }, [tab, followed]);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    const controller = new AbortController();
    const s = controller.signal;
    Promise.all([
      getFiled(s),
      getAbout(s),
      unwrap(api.GET("/api/v1/me/todo", { signal: s })).catch(() => null),
    ]).then(
      ([filed, about, todo]) => {
        const due = new Map(
          (todo?.items ?? []).filter((i) => i.claim_id).map((i) => [i.claim_id!, i]),
        );
        setRows([
          ...filed.map((c) => ({ claim: c, mine: true, todo: due.get(c.id) ?? null })),
          ...about.map((c) => ({ claim: c, mine: false, todo: due.get(c.id) ?? null })),
        ]);
      },
      () => setRows([]),
    );
    getCounts(s).then(setCounts, () => undefined);
    getDrafts(s).then(setDrafts, () => undefined);
    return () => controller.abort();
  }, []);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (rows ?? []).filter(
      (r) =>
        (tab === "all" || (tab === "filed" ? r.mine : !r.mine)) &&
        (!needle ||
          r.claim.title.toLowerCase().includes(needle) ||
          (r.claim.case_number ?? "").toLowerCase().includes(needle)),
    );
  }, [rows, tab, q]);
  const groups = {
    due: shown.filter((r) => r.todo),
    open: shown.filter((r) => !r.todo && OPEN.has(r.claim.status)),
    done: shown.filter((r) => !r.todo && !OPEN.has(r.claim.status)),
  };
  const moved = seenAll ? 0 : (counts?.moved_since_visit ?? 0);

  return (
    <AppPage title={t("title")} narrow>
      <div className="grid grid-cols-4 gap-3 max-[760px]:grid-cols-2" data-testid="my-counts">
        {(
          [
            ["toAnswer", counts?.to_answer, true],
            ["open", counts?.open, false],
            ["finished", counts?.finished, false],
            ["drafts", counts?.drafts ?? drafts.length, false],
          ] as const
        ).map(([k, n, red]) => (
          <div
            key={k}
            className="rounded-lg border border-line bg-panel px-4 py-3"
            style={red && n ? { boxShadow: "inset 3px 0 0 var(--red)" } : undefined}
          >
            <span
              className={cn("font-display text-[24px] font-bold", red && n ? "text-red-text" : "")}
            >
              {n ?? "—"}
            </span>{" "}
            <strong className="text-[14px]">{t(`tiles.${k}.k`)}</strong>
            <div className="text-[12.5px] text-muted">{t(`tiles.${k}.sub`)}</div>
          </div>
        ))}
      </div>

      {moved > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-panel px-4 py-3 text-[13.5px]">
          <span aria-hidden="true" className="size-2 rounded-full bg-red" />
          <strong>{t("moved.k")}</strong>
          <span className="text-muted">{t("moved.text", { n: moved })}</span>
          <span className="flex-1" />
          <button
            type="button"
            className="border-0 bg-transparent p-0 text-[13px] font-bold text-text"
            onClick={() => {
              setSeenAll(true);
              void markAllSeen().catch(() => undefined);
            }}
          >
            {t("moved.markAll")}
          </button>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <div
          role="tablist"
          aria-label={t("tabsAria")}
          className="inline-flex rounded-md border border-line bg-panel p-1"
        >
          {(["all", "filed", "about", "followed"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={cn(
                "h-8 rounded-sm border-0 px-3 text-[13px] font-bold",
                tab === k ? "bg-panel2 text-text" : "bg-transparent text-muted",
              )}
            >
              {t(`tabs.${k}`)}
            </button>
          ))}
        </div>
        <label className="flex min-w-[220px] flex-1 items-center gap-2 rounded-md border border-line bg-panel px-3">
          <Icon name="search" size={15} strokeWidth={2.2} className="text-muted" />
          <span className="sr-only">{t("search")}</span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("search")}
            className="h-10 min-w-0 flex-1 border-0 bg-transparent text-[14px] text-text outline-none placeholder:text-faint"
          />
        </label>
      </div>

      {tab === "followed" ? (
        <Followed rows={followed} />
      ) : rows === null ? (
        <Skeleton className="mt-4 h-48 rounded-xl" />
      ) : shown.length === 0 && drafts.length === 0 ? (
        <div className="mt-6 rounded-lg border border-dashed border-line px-5 py-6 text-[14px] text-muted">
          {t("empty")}{" "}
          <Link href={ROUTES.newClaim} className="font-bold text-text">
            {t("file")}
          </Link>
        </div>
      ) : (
        <div data-testid="my-disputes">
          {(["due", "open", "done"] as const).map((g) =>
            groups[g].length > 0 ? (
              <section key={g} aria-labelledby={`group-${g}`} className="mt-5">
                <h2
                  id={`group-${g}`}
                  className={cn(
                    "m-0 mb-2 font-mono text-[11px] font-semibold tracking-[0.14em]",
                    g === "due" ? "text-red-text" : "text-faint",
                  )}
                >
                  {t(`groups.${g}`, { n: groups[g].length })}
                </h2>
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {groups[g].map((r) => (
                    <DisputeRow key={r.claim.id} row={r} format={format} now={now} />
                  ))}
                </ul>
              </section>
            ) : null,
          )}
          {drafts.length > 0 ? (
            <section aria-labelledby="group-drafts" className="mt-5">
              <h2
                id="group-drafts"
                className="m-0 mb-2 font-mono text-[11px] font-semibold tracking-[0.14em] text-faint"
              >
                {t("groups.drafts", { n: drafts.length })}
              </h2>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {drafts.map((d) => (
                  <li
                    key={d.id}
                    className="flex items-center gap-3 rounded-lg border border-dashed border-line bg-panel px-4 py-3"
                  >
                    <Icon name="claims" size={16} strokeWidth={2.2} className="text-muted" />
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate text-[14px]">
                        {typeof d.data?.title === "string" && d.data.title
                          ? d.data.title
                          : t("draftUntitled")}
                      </strong>
                      <span className="text-[12.5px] text-muted">
                        {t("draftSaved", {
                          date: format.dateTime(new Date(d.updated_at), {
                            day: "numeric",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          }),
                        })}
                      </span>
                    </span>
                    <Link
                      href={`${ROUTES.newClaim}?draft=${d.id}`}
                      className="text-[13px] font-bold text-text"
                    >
                      {t("draftResume")} ›
                    </Link>
                    <button
                      type="button"
                      className="border-0 bg-transparent p-0 text-[12.5px] text-muted underline"
                      onClick={() => {
                        setDrafts((prev) => prev.filter((x) => x.id !== d.id));
                        void deleteDraft(d.id).catch(() => undefined);
                      }}
                    >
                      {t("draftDelete")}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      )}
    </AppPage>
  );
}

function DisputeRow({
  row,
  format,
  now,
}: {
  row: Row;
  format: ReturnType<typeof useFormatter>;
  now: number;
}) {
  const t = useTranslations("myDisputes");
  const types = useTranslations("claimTypes");
  const { claim, todo } = row;
  const due = todo?.deadline ?? null;
  const left = due ? Math.max(0, Date.parse(due) - now) : 0;
  const hours = Math.floor(left / 3_600_000);
  return (
    <li>
      <Link
        href={disputeHref(claim.id)}
        className="flex flex-col gap-1.5 rounded-lg border border-line bg-panel px-4 py-3 text-text no-underline hover:border-line-hi"
        style={todo ? { boxShadow: "inset 3px 0 0 var(--red)" } : undefined}
        data-testid="my-dispute-row"
      >
        <span className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
          {claim.moved ? (
            <span aria-label={t("movedDot")} className="size-1.5 rounded-full bg-red" />
          ) : null}
          {claim.type ? types(claim.type as never) : t("untyped")}
          <span>·</span>
          {row.mine ? t("byMe") : t("aboutMe")}
          {row.mine && claim.target?.name ? (
            // who it is about: a store or a company (a person is never named in a list)
            <strong className="text-text">· {claim.target.name}</strong>
          ) : null}
          {claim.case_number ? <span className="font-mono">· {claim.case_number}</span> : null}
          <span className="flex-1" />
          {due ? (
            <span className="inline-flex h-6 items-center gap-1 rounded-xs bg-warn-bg px-2 font-mono text-[11.5px] font-bold text-warn-text">
              <Icon name="clock" size={12} strokeWidth={2.4} />
              {t("left", { d: Math.floor(hours / 24), h: hours % 24 })}
            </span>
          ) : null}
        </span>
        <strong className="text-[15.5px]">{claim.title}</strong>
        <span className="text-[13px] text-text-soft">
          {todo
            ? t(`todo.${todo.kind}` as never)
            : t(
                `status.${OPEN.has(claim.status) ? claim.status : claim.status === "resolved_by_agreement" ? "resolved" : "closed"}` as never,
              )}
          {due
            ? ` · ${t("before", { date: format.dateTime(new Date(due), { weekday: "short", day: "numeric", month: "short" }) })}`
            : ""}
        </span>
      </Link>
    </li>
  );
}

/** "Suivis" (drawing disputes-desktop): public disputes I follow, masked like every public page. */
function Followed({ rows }: { rows: FollowedDispute[] | null }) {
  const t = useTranslations("myDisputes.followed");
  if (rows === null) return <Skeleton className="mt-4 h-48 rounded-xl" />;
  if (rows.length === 0)
    return (
      <p className="mt-6 rounded-lg border border-dashed border-line px-5 py-6 text-[14px] text-muted">
        {t("empty")}
      </p>
    );
  return (
    <ul className="m-0 mt-4 flex list-none flex-col gap-2 p-0" data-testid="followed-disputes">
      {rows.map((d) => (
        <li key={d.case_number}>
          <Link
            href={disputeHref(d.case_number)}
            className="flex items-center gap-3 rounded-lg border border-line bg-panel px-4 py-3 text-text no-underline hover:border-line-hi"
          >
            {d.moved ? (
              <span aria-label={t("moved")} className="size-2 shrink-0 rounded-full bg-red" />
            ) : null}
            <span className="min-w-0 flex-1">
              <span className="block font-mono text-[11px] text-muted">
                {d.case_number} · {d.respondent.name}
              </span>
              <strong className="block truncate text-[14px]">
                {segmentsText(toSegments(d.title)) || t("withheld")}
              </strong>
            </span>
            <span className="shrink-0 rounded-full border border-line px-2.5 py-0.5 text-[12px] text-muted">
              {t(`state.${d.public_state}`)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
