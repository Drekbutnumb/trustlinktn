"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState, type ReactNode } from "react";

import { Icon, Skeleton, type IconName } from "@/components/ui";
import { AppPage } from "@/features/shell";
import { Link, useFormatter } from "@/i18n";
import { api, unwrap, useMe, useReference, type components } from "@/lib/api";
import { RequireAuth } from "@/lib/auth/guard";
import { useLookupWords } from "@/lib/lookups";
import { segmentsText, toSegments } from "@/lib/masked-text";
import { disputeHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  answerProposal,
  deleteDraft,
  getAbout,
  getClaim,
  getCounts,
  getDrafts,
  getFiled,
  getFollowedPage,
  markAllSeen,
  markFollowedSeen,
  markSeen,
  unfollow,
  type ClaimCounts,
  type ClaimDetail,
  type ClaimDraft,
  type FollowedDispute,
  type MyClaim,
} from "../api";
import {
  draftAbout,
  draftChecks,
  emptyOf,
  FOLLOWED_STATUSES,
  followedEvents,
  groupCounts,
  groupOf,
  matches,
  nextFilter,
  nextStepOf,
  OPEN_STATUSES,
  showsGroup,
  TILES,
  type DraftData,
  type EmptyKey,
  type Filter,
  type NextStep,
  type Tab,
} from "../rules";

type Todo = components["schemas"]["TodoOut"];
type Format = ReturnType<typeof useFormatter>;
const TABS = ["all", "filed", "about", "followed"] as const satisfies readonly Tab[];
const K = "font-mono text-[10.5px] font-semibold tracking-[0.12em] uppercase";

interface Row {
  claim: MyClaim;
  mine: boolean;
  todo: Todo | null;
}

/**
 * "Mes litiges" (docs/design/disputes-desktop.dc.html, build map 2.6): the four numbers (each one
 * filters the list), what moved since the last visit, then my disputes (filed by me, about me)
 * grouped: à vous, en cours, terminés; drafts with what they still miss; the public disputes I
 * follow. A row unfolds its details right under it (what comes next, with its buttons) and opening
 * it marks it as seen. A private claim stays private here too: only its parties see it.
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
  const { me } = useMe();
  const store = me?.verified_store ?? false;
  const reference = useReference();
  const limits = (reference.data?.limits ?? {}) as Record<string, unknown>;
  const minPhotos = typeof limits.claim_min_photos === "number" ? limits.claim_min_photos : 1;
  const [rows, setRows] = useState<Row[] | null>(null);
  const [counts, setCounts] = useState<ClaimCounts | null>(null);
  const [drafts, setDrafts] = useState<ClaimDraft[]>([]);
  const [tab, setTab] = useState<Tab>("all");
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [seenAll, setSeenAll] = useState(false);
  // rows opened on this page: their "moved" dot goes, the count of moved ones with it
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set());
  const [seenMoved, setSeenMoved] = useState(0);
  const [followed, setFollowed] = useState<FollowedDispute[] | null>(null);
  const [followedNext, setFollowedNext] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  const [now] = useState(() => Date.now());
  const [today] = useState(() => new Date().toISOString().slice(0, 10));

  useEffect(() => {
    if (tab !== "followed" || followed !== null) return;
    const c = new AbortController();
    getFollowedPage(null, c.signal).then(
      (page) => {
        setFollowed(page.items);
        setFollowedNext(page.next_cursor);
      },
      () => setFollowed([]),
    );
    return () => c.abort();
  }, [tab, followed]);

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
  }, [round]);

  /** A row was opened: mark it seen once (an own claim by id, a followed one by case). */
  const markOpened = (key: string, moved: boolean, send: () => Promise<void>) => {
    if (seen.has(key)) return;
    setSeen((prev) => new Set(prev).add(key));
    if (!moved) return;
    setSeenMoved((n) => n + 1);
    void send().catch(() => undefined);
  };

  const all = rows ?? [];
  const inTab = all.filter((r) => tab === "all" || (tab === "filed" ? r.mine : !r.mine));
  // the search: the store's (or company's) name, the title, the case number
  const shown = inTab.filter((r) =>
    matches(q, r.claim.title, r.claim.case_number, r.mine ? r.claim.target?.name : null),
  );
  const inGroup = (g: "due" | "open" | "done") =>
    showsGroup(filter, g) ? shown.filter((r) => groupOf(r.claim.status, !!r.todo) === g) : [];
  const groups = { due: inGroup("due"), open: inGroup("open"), done: inGroup("done") };
  // the numbers count my disputes with the list's own rule (the server's counts until it loads)
  const tiles: Record<string, number | undefined> = {
    ...(rows ? groupCounts(all.map((r) => ({ status: r.claim.status, todo: !!r.todo }))) : counts),
    drafts: counts?.drafts ?? drafts.length,
  };
  const draftsShown =
    (filter === "all" || filter === "drafts") && tab === "all" && !q.trim() ? drafts : [];
  const listed = groups.due.length + groups.open.length + groups.done.length + draftsShown.length;
  const moved = seenAll ? 0 : Math.max(0, (counts?.moved_since_visit ?? 0) - seenMoved);
  const tabCount: Record<Tab, number | null> = {
    all: rows ? all.length : null,
    filed: rows ? all.filter((r) => r.mine).length : null,
    about: rows ? all.filter((r) => !r.mine).length : null,
    followed: counts?.followed ?? followed?.length ?? null,
  };
  const followedShown = (followed ?? []).filter((d) =>
    matches(q, d.case_number, d.respondent.name, segmentsText(toSegments(d.title))),
  );
  const empty = emptyOf({
    nothingYet: rows !== null && all.length === 0 && drafts.length === 0 && !tabCount.followed,
    query: q,
    filter,
    tab,
    tabHasAny: tab === "followed" ? (followed ?? []).length > 0 : inTab.length > 0,
    store,
  });

  const pickTile = (picked: Exclude<Filter, "all">) => {
    const next = nextFilter(filter, picked);
    setFilter(next);
    // the numbers are about my own disputes (and the drafts belong to no tab)
    if (next !== "all" && (tab === "followed" || next === "drafts")) setTab("all");
  };

  return (
    <AppPage title={t("title")} narrow>
      <div
        role="group"
        aria-label={t("tilesAria")}
        className="grid grid-cols-4 gap-3 max-[760px]:grid-cols-2"
        data-testid="my-counts"
      >
        {TILES.map((tile) => {
          const n = tiles[tile.count];
          const hot = tile.hot && !!n;
          const on = filter === tile.filter;
          return (
            <button
              key={tile.key}
              type="button"
              aria-pressed={on}
              onClick={() => pickTile(tile.filter)}
              className={cn(
                "flex min-w-0 flex-col items-start gap-0.5 rounded-lg border bg-panel px-4 py-3 text-start text-text transition-colors duration-normal hover:border-line-hi motion-reduce:transition-none",
                on ? "border-text" : "border-line",
              )}
              style={hot ? { boxShadow: "inset 3px 0 0 var(--red)" } : undefined}
              data-testid={`my-tile-${tile.key}`}
            >
              <span className="flex items-baseline gap-2">
                <span
                  className={cn("font-display text-[24px] font-bold", hot ? "text-red-text" : "")}
                >
                  {n ?? "—"}
                </span>
                <strong className="text-[14px]">{t(`tiles.${tile.key}.k`)}</strong>
              </span>
              <span className="text-[12.5px] leading-[1.4] text-pretty text-muted">
                {t(`tiles.${tile.key}.sub`)}
              </span>
            </button>
          );
        })}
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
          {TABS.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-sm border-0 px-3 text-[13px] font-bold",
                tab === k ? "bg-panel2 text-text" : "bg-transparent text-muted",
              )}
              data-testid={`my-tab-${k}`}
            >
              {k === "about" && store ? t("tabs.aboutStore") : t(`tabs.${k}`)}
              {tabCount[k] !== null ? (
                <span className="font-mono text-[11px] font-semibold text-faint">
                  {tabCount[k]}
                </span>
              ) : null}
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
        followed === null ? (
          <Skeleton className="mt-4 h-48 rounded-xl" />
        ) : followedShown.length === 0 ? (
          <EmptyCard which={empty} query={q} />
        ) : (
          <Followed
            rows={followedShown}
            format={format}
            seen={seen}
            onOpened={(d) =>
              markOpened(`case:${d.case_number}`, d.moved, () => markFollowedSeen(d.case_number))
            }
            onUnfollow={(d) => {
              setFollowed((list) => (list ?? []).filter((x) => x.case_number !== d.case_number));
              setCounts((c) => (c ? { ...c, followed: Math.max(0, c.followed - 1) } : c));
              void unfollow(d.case_number).catch(() => undefined);
            }}
            more={
              followedNext && !q.trim()
                ? () =>
                    void getFollowedPage(followedNext).then(
                      (page) => {
                        setFollowed((list) => [...(list ?? []), ...page.items]);
                        setFollowedNext(page.next_cursor);
                      },
                      () => undefined,
                    )
                : null
            }
          />
        )
      ) : rows === null ? (
        <Skeleton className="mt-4 h-48 rounded-xl" />
      ) : listed === 0 ? (
        <EmptyCard which={empty} query={q} />
      ) : (
        <div className="tl-loaded" data-testid="my-disputes" data-guide="disputes-mine">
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
                    <DisputeRow
                      key={r.claim.id}
                      row={r}
                      format={format}
                      now={now}
                      unread={r.claim.moved && !seenAll && !seen.has(r.claim.id)}
                      onOpened={() =>
                        markOpened(r.claim.id, r.claim.moved, () => markSeen(r.claim.id))
                      }
                      onChanged={reload}
                    />
                  ))}
                </ul>
              </section>
            ) : null,
          )}
          {draftsShown.length > 0 ? (
            <section aria-labelledby="group-drafts" className="mt-5">
              <h2
                id="group-drafts"
                className="m-0 mb-2 font-mono text-[11px] font-semibold tracking-[0.14em] text-faint"
              >
                {t("groups.drafts", { n: draftsShown.length })}
              </h2>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {draftsShown.map((d) => (
                  <DraftRow
                    key={d.id}
                    draft={d}
                    format={format}
                    minPhotos={minPhotos}
                    today={today}
                    onDelete={() => {
                      setDrafts((prev) => prev.filter((x) => x.id !== d.id));
                      setCounts((c) => (c ? { ...c, drafts: Math.max(0, c.drafts - 1) } : c));
                      void deleteDraft(d.id).catch(() => undefined);
                    }}
                  />
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      )}
    </AppPage>
  );
}

/** Each empty list says why in its own words; a new account gets the two ways in. */
function EmptyCard({ which, query }: { which: EmptyKey; query: string }) {
  const t = useTranslations("myDisputes");
  const title =
    which === "newAccount" ? t("empty") : t(`emptyStates.${which}.title`, { q: query.trim() });
  const text = which === "followed" ? t("followed.empty") : t(`emptyStates.${which}.text`);
  const big = which === "newAccount";
  return (
    <div
      className={cn(
        "mt-4 flex tl-up flex-col items-start gap-1.5 border border-dashed border-line-hi",
        big ? "rounded-xl px-6 py-7" : "rounded-lg px-5 py-[22px]",
      )}
      data-testid="my-empty"
      data-guide="disputes-mine"
    >
      <span className={cn(K, "text-muted")}>{t(`emptyStates.${which}.k`)}</span>
      <div
        className={cn(
          "font-display font-bold tracking-[-0.01em]",
          big ? "text-[22px]" : "text-[19px]",
        )}
      >
        {title}
      </div>
      <p className="m-0 max-w-[560px] text-[13.5px] leading-[1.55] text-muted">{text}</p>
      {big ? (
        <div className="mt-2 flex flex-wrap gap-2.5">
          <Link
            href={ROUTES.newClaim}
            className="inline-flex h-[42px] items-center rounded-md bg-red px-4 font-display text-[14.5px] font-bold text-on-red no-underline"
          >
            {t("file")}
          </Link>
          <Link
            href={ROUTES.check}
            className="inline-flex h-[42px] items-center rounded-md border border-line-hi px-4 text-[14px] font-bold text-text no-underline hover:bg-panel2"
          >
            {t("check")}
          </Link>
        </div>
      ) : null}
    </div>
  );
}

function DisputeRow({
  row,
  format,
  now,
  unread,
  onOpened,
  onChanged,
}: {
  row: Row;
  format: Format;
  now: number;
  unread: boolean;
  onOpened: () => void;
  onChanged: () => void;
}) {
  const t = useTranslations("myDisputes");
  const lookups = useLookupWords();
  const { claim, todo } = row;
  const due = todo?.deadline ?? null;
  const left = due ? Math.max(0, Date.parse(due) - now) : 0;
  const hours = Math.floor(left / 3_600_000);
  const [open, setOpen] = useState(false);
  const who = (row.mine ? claim.target?.name : null) ?? "";
  return (
    <li
      className="overflow-hidden rounded-lg border border-line bg-panel hover:border-line-hi"
      style={todo ? { boxShadow: "inset 3px 0 0 var(--red)" } : undefined}
    >
      <div className="flex items-start gap-3 px-4 py-3">
        <span
          aria-hidden
          className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-tile border border-line bg-panel2 font-mono text-[11px] font-bold"
        >
          {who ? initialsOf(who) : "·"}
        </span>
        <Link
          href={disputeHref(claim.id)}
          className="flex min-w-0 flex-1 flex-col gap-1.5 text-text no-underline"
          data-testid="my-dispute-row"
        >
          <span className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
            {unread ? (
              <span aria-label={t("movedDot")} className="size-1.5 rounded-full bg-red" />
            ) : null}
            {claim.type ? (lookups.type(claim.type) ?? claim.type) : t("untyped")}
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
                  `status.${OPEN_STATUSES.has(claim.status) ? claim.status : claim.status === "resolved_by_agreement" ? "resolved" : "closed"}` as never,
                )}
            {due
              ? ` · ${t("before", { date: format.dateTime(new Date(due), { weekday: "short", day: "numeric", month: "short" }) })}`
              : ""}
          </span>
        </Link>
        <button
          type="button"
          aria-expanded={open}
          aria-label={open ? t("row.less") : t("row.more")}
          onClick={() => {
            if (!open) onOpened();
            setOpen((v) => !v);
          }}
          className="grid size-8 shrink-0 place-items-center rounded-md border-0 bg-transparent text-muted hover:text-text"
          data-testid="my-dispute-more"
        >
          <Icon name="chevronDown" size={16} className={open ? "rotate-180" : undefined} />
        </button>
      </div>
      {open ? (
        <RowDetails
          claimId={claim.id}
          mine={row.mine}
          format={format}
          now={now}
          onChanged={onChanged}
        />
      ) : null}
    </li>
  );
}

/** A draft (drawing disputes-desktop): a click shows "CE QUI MANQUE ENCORE", Reprendre, Supprimer. */
function DraftRow({
  draft,
  format,
  minPhotos,
  today,
  onDelete,
}: {
  draft: ClaimDraft;
  format: Format;
  minPhotos: number;
  today: string;
  onDelete: () => void;
}) {
  const t = useTranslations("myDisputes");
  const [open, setOpen] = useState(false);
  const data = (draft.data ?? {}) as DraftData;
  const about = draftAbout(data);
  // a store link or a company may be named here; a number (a person) never is, even to its writer
  const named = about === "store" || about === "company" ? (data.targetInput ?? "").trim() : "";
  const photos = (draft.evidence ?? []).filter((e) => e.mime?.startsWith("image/")).length;
  const checks = draftChecks(data, photos, minPhotos, today);
  const done = checks.filter((c) => c.ok).length;
  const title =
    typeof data.title === "string" && data.title.trim()
      ? data.title
      : named
        ? t("draft.untitledOf", { target: named })
        : t("draftUntitled");
  const saved = t("draftSaved", {
    date: format.dateTime(new Date(draft.updated_at), {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }),
  });
  return (
    <li
      className={cn(
        "overflow-hidden rounded-lg border bg-panel",
        open ? "border-line-hi" : "border-dashed border-line-hi",
      )}
      data-testid="my-draft"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 border-0 bg-transparent px-4 py-3 text-start text-text"
      >
        <Icon name="claims" size={16} strokeWidth={2.2} className="shrink-0 text-muted" />
        <span className="min-w-0 flex-1">
          <strong className="block truncate text-[14px]">{title}</strong>
          <span className="block truncate text-[12.5px] text-muted">
            {named ? `${named} · ${saved}` : saved}
          </span>
        </span>
        <span aria-hidden="true" className="inline-flex gap-[3px]">
          {checks.map((c) => (
            <span
              key={c.key}
              className={cn("h-[3px] w-2.5 rounded-bar", c.ok ? "bg-green" : "bg-line-hi")}
            />
          ))}
        </span>
        <span className="sr-only">
          {done}/{checks.length}
        </span>
        <Icon
          name="chevronDown"
          size={16}
          className={cn("shrink-0 text-muted", open ? "rotate-180" : undefined)}
        />
      </button>
      {open ? (
        <div className="flex tl-up flex-col gap-3 border-t border-line px-4 pt-3 pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className={cn(K, "text-muted")}>{t("draft.missing")}</span>
            <span aria-hidden="true" className="h-px flex-1 bg-line2" />
          </div>
          <ul
            className="m-0 grid list-none grid-cols-2 overflow-hidden rounded-md border border-line2 p-0 max-[560px]:grid-cols-1"
            data-testid="my-draft-checks"
          >
            {checks.map((c, i) => (
              <li
                key={c.key}
                className={cn(
                  "flex min-h-9 items-center gap-2.5 px-3",
                  i > 1 && "border-t border-line2",
                  i % 2 === 1 && "border-s border-line2",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn("size-2 shrink-0 rounded-full", c.ok ? "bg-green" : "bg-line-hi")}
                />
                <span
                  className={cn("text-[13px]", c.ok ? "text-muted" : "font-semibold text-text")}
                >
                  {c.key === "target"
                    ? t(`draft.checks.target.${about}`)
                    : c.key === "photo"
                      ? t("draft.checks.photo", { n: Math.max(1, minPhotos) })
                      : t(`draft.checks.${c.key}`)}
                </span>
              </li>
            ))}
          </ul>
          {done === checks.length ? (
            <p className="m-0 text-[12.5px] text-muted">{t("draft.ready")}</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Link
              href={`${ROUTES.newClaim}?draft=${draft.id}`}
              className="inline-flex h-[38px] items-center rounded-md bg-red px-4 font-display text-[14px] font-bold text-on-red no-underline"
            >
              {t("draftResume")}
            </Link>
            <button
              type="button"
              onClick={onDelete}
              className="inline-flex h-[38px] items-center rounded-md border border-line bg-transparent px-3.5 text-[13.5px] font-bold text-muted hover:text-text"
            >
              {t("draftDelete")}
            </button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

/**
 * "Suivis" (drawing disputes-desktop): public disputes I follow, masked like every public page. A
 * row unfolds its state and last events, with "Ne plus suivre"; opening it marks it as seen.
 */
function Followed({
  rows,
  format,
  seen,
  onOpened,
  onUnfollow,
  more,
}: {
  rows: FollowedDispute[];
  format: Format;
  seen: ReadonlySet<string>;
  onOpened: (d: FollowedDispute) => void;
  onUnfollow: (d: FollowedDispute) => void;
  more: (() => void) | null;
}) {
  const t = useTranslations("myDisputes");
  return (
    <>
      <ul className="m-0 mt-4 flex list-none flex-col gap-2 p-0" data-testid="followed-disputes">
        {rows.map((d) => (
          <FollowedRow
            key={d.case_number}
            d={d}
            format={format}
            unread={d.moved && !seen.has(`case:${d.case_number}`)}
            onOpened={() => onOpened(d)}
            onUnfollow={() => onUnfollow(d)}
          />
        ))}
      </ul>
      {more ? (
        <button
          type="button"
          onClick={more}
          className="mt-2.5 h-10 w-full rounded-lg border border-dashed border-line-hi bg-transparent text-[13px] font-bold text-muted hover:text-text"
          data-testid="followed-more"
        >
          {t("followed.more")}
        </button>
      ) : null}
    </>
  );
}

function FollowedRow({
  d,
  format,
  unread,
  onOpened,
  onUnfollow,
}: {
  d: FollowedDispute;
  format: Format;
  unread: boolean;
  onOpened: () => void;
  onUnfollow: () => void;
}) {
  const t = useTranslations("myDisputes.followed");
  const lookups = useLookupWords();
  const [open, setOpen] = useState(false);
  const title = segmentsText(toSegments(d.title)) || t("withheld");
  const date = (iso: string) =>
    format.dateTime(new Date(iso), { day: "2-digit", month: "2-digit" });
  return (
    <li
      className={cn(
        "overflow-hidden rounded-lg border bg-panel hover:border-line-hi",
        open ? "border-line-hi" : "border-line",
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          if (!open) onOpened();
          setOpen((v) => !v);
        }}
        className="flex w-full items-center gap-3 border-0 bg-transparent px-4 py-3 text-start text-text"
        data-testid="followed-row"
      >
        <span
          aria-label={unread ? t("moved") : undefined}
          className={cn("size-2 shrink-0 rounded-full", unread ? "bg-red" : "bg-transparent")}
        />
        <span
          aria-hidden
          className="grid size-8 shrink-0 place-items-center rounded-tile border border-line bg-panel2 font-mono text-[10.5px] font-bold"
        >
          {initialsOf(d.respondent.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-mono text-[11px] text-muted">
            {d.case_number} · {d.respondent.name}
          </span>
          <strong className="block truncate text-[14px]">{title}</strong>
        </span>
        <span className="shrink-0 rounded-full border border-line px-2.5 py-0.5 text-[12px] text-muted">
          {t(`state.${d.public_state}`)}
        </span>
        <Icon
          name="chevronDown"
          size={16}
          className={cn("shrink-0 text-muted", open ? "rotate-180" : undefined)}
        />
      </button>
      {open ? (
        <div
          className="flex tl-up flex-col gap-3 border-t border-line2 px-4 pt-3 pb-3.5"
          data-testid="followed-details"
        >
          <div className="flex flex-wrap items-center gap-2.5 text-[12px]">
            {FOLLOWED_STATUSES.includes(d.status) ? (
              <span className="inline-flex h-6 items-center rounded-xs border border-line px-2 font-bold">
                {t(`status.${d.status}` as never)}
              </span>
            ) : null}
            <span className="flex-1" />
            <button
              type="button"
              onClick={onUnfollow}
              className="border-0 bg-transparent p-0 text-[13px] font-bold text-muted underline-offset-2 hover:text-text hover:underline"
              data-testid="followed-unfollow"
            >
              {t("unfollow")}
            </button>
            <OpenLink href={disputeHref(d.case_number)} />
          </div>
          <EventsHead />
          <ul className="m-0 list-none p-0 text-[12.5px]">
            {followedEvents(d).map((e) => (
              <li key={`${e.key}-${e.at}`} className="flex gap-3 py-0.5">
                <span className="w-[44px] shrink-0 font-mono text-muted">{date(e.at)}</span>
                <span className="min-w-0 flex-1 text-text-soft">
                  {e.key === "outcome"
                    ? t("event.outcome", { outcome: lookups.outcome(e.outcome) ?? e.outcome ?? "" })
                    : e.key === "published"
                      ? t("event.published")
                      : t(`event.${e.key}`, { who: e.who, entries: e.entries, proofs: e.proofs })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </li>
  );
}

function EventsHead() {
  const t = useTranslations("myDisputes.row");
  return (
    <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
      {t("events")}
    </p>
  );
}

function OpenLink({ href }: { href: string }) {
  const t = useTranslations("myDisputes.row");
  return (
    <Link href={href} className="text-[13px] font-bold text-text">
      {t("openDispute")} ›
    </Link>
  );
}

function initialsOf(name: string): string {
  return name
    .replace(/^@/, "")
    .split(/[\s.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/** A row unfolded (drawing disputes-desktop): its state and turn, the facts, both sides, the last
 * events, the proofs, and what comes next with its buttons (Répliquer, Accepter / Refuser).
 * Read when unfolded (`GET /claims/{id}`). */
function RowDetails({
  claimId,
  mine,
  format,
  now,
  onChanged,
}: {
  claimId: string;
  mine: boolean;
  format: Format;
  now: number;
  onChanged: () => void;
}) {
  const t = useTranslations("myDisputes.row");
  const tiers = useTranslations("myDisputes.followed.state");
  const lookups = useLookupWords();
  const [d, setD] = useState<ClaimDetail | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    getClaim(claimId, c.signal).then(setD, () => undefined);
    return () => c.abort();
  }, [claimId, round]);
  if (!d) return <Skeleton className="mx-4 mb-3 h-24 rounded-md" />;
  const me = d.viewer_role;
  const entries = d.entries ?? [];
  const side = (role: string) => {
    const own = entries.filter((e) => e.role === role);
    return { n: own.length, proofs: own.reduce((k, e) => k + (e.evidence?.length ?? 0), 0) };
  };
  const other = me === "claimant" ? "respondent" : "claimant";
  const proofs = entries.flatMap((e) => e.evidence ?? []);
  const turn = d.turn;
  const span =
    turn?.started_at && turn.deadline
      ? Math.min(
          1,
          Math.max(
            0,
            (now - Date.parse(turn.started_at)) /
              (Date.parse(turn.deadline) - Date.parse(turn.started_at)),
          ),
        )
      : null;
  const date = (v: string) => format.dateTime(new Date(v), { day: "2-digit", month: "2-digit" });
  return (
    <div className="border-t border-line2 px-4 py-3" data-testid="my-dispute-details">
      {span != null ? (
        <span aria-hidden className="mb-3 block h-1 overflow-hidden rounded-bar bg-panel2">
          <span className="block h-full bg-red" style={{ width: `${Math.round(span * 100)}%` }} />
        </span>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        {d.public_state ? (
          <span className="inline-flex h-6 items-center rounded-xs border border-line px-2 font-bold">
            {tiers(d.public_state as "unverified")}
          </span>
        ) : null}
        {turn ? (
          <span className="font-mono text-muted">
            {t("turn", {
              n: (turn.turns_used as Record<string, number> | null)?.[me] ?? 0,
              of: turn.turns_per_side ?? 0,
            })}
          </span>
        ) : null}
        <span className="flex-1" />
        <OpenLink href={disputeHref(claimId)} />
      </div>
      <dl className="m-0 mt-3 grid grid-cols-4 overflow-hidden rounded-md border border-line2 text-[12.5px] max-[640px]:grid-cols-2">
        {(
          [
            ["amount", d.amount ? `${d.amount} ${d.currency ?? "DT"}` : "—"],
            ["date", d.incident_date ? date(d.incident_date) : "—"],
            ["type", d.type ? (lookups.type(d.type) ?? d.type) : "—"],
            ["number", d.case_number ?? "—"],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="border-e border-line2 px-3 py-2 last:border-e-0">
            <dt className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
              {t(`facts.${k}`)}
            </dt>
            <dd className="m-0 mt-0.5 font-mono font-bold">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 grid grid-cols-2 gap-3 text-[12.5px]">
        {(
          [
            ["you", me],
            ["other", other],
          ] as const
        ).map(([k, role]) => (
          <div key={k} className="rounded-md border border-line2 px-3 py-2">
            <strong className={k === "you" ? "text-red-text" : "text-step-blue"}>
              {t(`sides.${k}`)}
            </strong>
            <span className="block text-muted">
              {t("sides.counts", { n: side(role).n, p: side(role).proofs })}
            </span>
          </div>
        ))}
      </div>
      {entries.length ? (
        <>
          <p className="m-0 mt-3 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("events")}
          </p>
          <ul className="m-0 mt-1 list-none p-0 text-[12.5px]">
            {entries
              .slice(-3)
              .reverse()
              .map((e) => (
                <li key={e.id} className="flex gap-3 py-0.5">
                  <span className="font-mono text-muted">{date(e.created_at)}</span>
                  <span>
                    {t(
                      e.role === me
                        ? "event.you"
                        : e.role === "moderator"
                          ? "event.mod"
                          : "event.other",
                      {
                        p: e.evidence?.length ?? 0,
                      },
                    )}
                  </span>
                </li>
              ))}
          </ul>
        </>
      ) : null}
      {proofs.length ? (
        <p className="m-0 mt-3 flex flex-wrap items-center gap-1.5 text-[12px]">
          <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("proofs", { n: proofs.length })}
          </span>
          {proofs.slice(0, 8).map((p, i) => (
            <span
              key={p.id}
              className="inline-flex h-7 items-center gap-1 rounded-sm border border-line px-1.5 font-mono text-[10px]"
            >
              P{i + 1}
              <Icon name={p.mime?.startsWith("image/") ? "image" : "clipboard"} size={11} />
            </span>
          ))}
        </p>
      ) : null}
      <NextBox
        step={nextStepOf(d)}
        claimId={claimId}
        format={format}
        onAnswer={
          d.open_resolution?.can_answer
            ? async (accept) => {
                await answerProposal(claimId, d.open_resolution!.id, accept);
                setRound((n) => n + 1);
                onChanged();
              }
            : null
        }
      />
      {mine ? null : <p className="m-0 mt-2 text-[11.5px] text-muted">{t("aboutYouNote")}</p>}
    </div>
  );
}

const NEXT_LOOK: Record<NextStep["tone"], { color: string }> = {
  yours: { color: "var(--red-text)" },
  waiting: { color: "var(--muted)" },
  ending: { color: "var(--green)" },
};

/** "What comes next" (drawing disputes-desktop): who acts and until when, with its buttons. */
function NextBox({
  step,
  claimId,
  format,
  onAnswer,
}: {
  step: NextStep;
  claimId: string;
  format: Format;
  onAnswer: ((accept: boolean) => Promise<void>) | null;
}) {
  const t = useTranslations("myDisputes.row");
  const lookups = useLookupWords();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const color =
    step.key === "decided" || step.key === "removed"
      ? "var(--step-blue)"
      : NEXT_LOOK[step.tone].color;
  const icon: IconName =
    step.deal || step.key === "dealMine"
      ? "deal"
      : step.key === "resolved"
        ? "check"
        : step.tone === "ending" || step.key === "review" || step.key === "limit"
          ? "scale"
          : "clock";
  const values = {
    date: step.until
      ? format.dateTime(new Date(step.until), {
          weekday: "short",
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "",
    outcome: lookups.outcome(step.outcome) ?? step.outcome ?? "",
  };
  const kicker =
    step.tone === "yours"
      ? t("yourTurn")
      : step.tone === "ending"
        ? t("next.k.ending")
        : t("next.k.waiting");
  const text = step.key === "yourReply" ? t("replyBefore", values) : t(`next.${step.key}`, values);
  const cta: ReactNode = step.cta === "reply" ? t("reply") : step.cta ? t(`cta.${step.cta}`) : null;
  const answer = async (accept: boolean) => {
    if (!onAnswer || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await onAnswer(accept);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className="mt-3 flex flex-col gap-2.5 rounded-lg border border-line bg-input p-3"
      style={
        step.tone === "yours"
          ? { borderColor: "color-mix(in srgb, var(--red) 50%, transparent)" }
          : undefined
      }
      data-testid="my-dispute-next"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="flex size-[34px] shrink-0 items-center justify-center rounded-full border-[1.5px]"
          style={{ borderColor: color, color }}
        >
          <Icon name={icon} size={16} strokeWidth={2.3} />
        </span>
        <div className="min-w-0 flex-1">
          <div className={K} style={{ color }}>
            {kicker}
          </div>
          <div
            className={cn(
              "mt-0.5",
              step.tone === "ending"
                ? "font-display text-[18px] font-bold tracking-[-0.01em]"
                : "text-[13.5px] leading-[1.5] text-text-soft",
            )}
          >
            {text}
          </div>
        </div>
      </div>
      {(step.deal && onAnswer) || cta ? (
        <div className="flex flex-wrap items-center gap-2">
          {step.deal && onAnswer ? (
            <>
              <button
                type="button"
                onClick={() => void answer(true)}
                aria-disabled={busy}
                className="inline-flex h-[38px] items-center rounded-md border-0 bg-red px-4 font-display text-[14px] font-bold text-on-red"
                data-testid="my-dispute-accept"
              >
                {t("accept")}
              </button>
              <button
                type="button"
                onClick={() => void answer(false)}
                aria-disabled={busy}
                className="inline-flex h-[38px] items-center rounded-md border border-line-hi bg-transparent px-3.5 text-[13.5px] font-bold text-text hover:bg-panel2"
                data-testid="my-dispute-decline"
              >
                {t("decline")}
              </button>
            </>
          ) : null}
          {cta ? (
            <Link
              href={disputeHref(claimId)}
              className="inline-flex h-[38px] items-center rounded-md bg-red px-4 font-display text-[14px] font-bold text-on-red no-underline"
            >
              {cta}
            </Link>
          ) : null}
          {failed ? (
            <span role="alert" className="text-[12.5px] text-red-text">
              {t("failed")}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
