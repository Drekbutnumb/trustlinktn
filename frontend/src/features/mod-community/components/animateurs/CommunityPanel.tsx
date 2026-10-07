"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { Button, Chip, Icon, Kbd, Skeleton, toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";
import { Link } from "@/i18n";
import { ApiError } from "@/lib/api";
import { moderationHref } from "@/lib/routes";

import {
  archiveCommunity,
  listAnimateurs,
  nameAnimateur,
  removeAnimateur,
  unarchiveCommunity,
} from "../../api";
import {
  ARCHIVE_READY,
  cleanNickname,
  COMMUNITY_DECISIONS,
  NAME_KEY,
  splitAnimateurs,
  type AnimateurRow,
  type Community,
  type CommunityAction,
} from "../../data";
import { useShortcuts } from "../../hooks";
import { DecisionDialog } from "../DecisionDialog";
import {
  ActionBar,
  BackToList,
  CopyId,
  ErrorLine,
  Fact,
  SectionLabel,
  useErrorText,
  useWhen,
} from "../kit";

/** One community: its facts, its animateurs now and before, name one, take one off, archive. */
export function CommunityPanel({
  community: c,
  onChanged,
  onBack,
}: {
  community: Community;
  /** The community changed (a row from the API), or its list needs reading again (no row). */
  onChanged: (row?: Community) => void;
  onBack: () => void;
}) {
  const t = useTranslations("modCommunity.animateurs");
  const errorText = useErrorText();
  const when = useWhen();
  const [rows, setRows] = useState<AnimateurRow[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [round, setRound] = useState(0);
  const [nick, setNick] = useState("");
  const [naming, setNaming] = useState(false);
  const [nameErr, setNameErr] = useState<string | null>(null);
  const [action, setAction] = useState<{ kind: CommunityAction; row?: AnimateurRow } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const ctl = new AbortController();
    listAnimateurs(c.id, ctl.signal).then(
      (r) => {
        setRows(r);
        setError(null);
      },
      (e) => {
        if (!ctl.signal.aborted) setError(e);
      },
    );
    return () => ctl.abort();
  }, [c.id, round]);

  const admin = !(error instanceof ApiError && error.status === 403);
  const archive = COMMUNITY_DECISIONS.filter(
    (d) => d.id === (c.archived ? "unarchive" : "archive"),
  );
  const { current, past } = splitAnimateurs(rows ?? []);

  useShortcuts(
    {
      [NAME_KEY]: c.archived ? undefined : () => input.current?.focus(),
      x: () => {
        setErr(null);
        setAction({ kind: c.archived ? "unarchive" : "archive" });
      },
    },
    admin && !busy && action === null,
  );

  const name = async (e: React.FormEvent) => {
    e.preventDefault();
    const nickname = cleanNickname(nick);
    if (!nickname) return;
    setNaming(true);
    setNameErr(null);
    try {
      const row = await nameAnimateur(c.id, nickname);
      toast.success(t("named", { who: row.nickname ?? nickname, community: c.name }));
      setNick("");
      setRound((n) => n + 1);
      onChanged();
      refreshModCounts();
    } catch (e2) {
      setNameErr(errorText(e2, true));
    } finally {
      setNaming(false);
    }
  };

  const confirm = async (reason: string) => {
    if (!action) return;
    setBusy(true);
    setErr(null);
    try {
      if (action.kind === "takeOff" && action.row) {
        await removeAnimateur(c.id, action.row.user_id);
        toast.success(t("tookOff", { who: action.row.nickname ?? "", community: c.name }));
        setRound((n) => n + 1);
        onChanged();
      } else if (action.kind === "archive") {
        onChanged(await archiveCommunity(c.slug, reason || null));
        toast.success(t("archivedDone", { community: c.name }));
      } else if (action.kind === "unarchive") {
        onChanged(await unarchiveCommunity(c.slug));
        toast.success(t("unarchivedDone", { community: c.name }));
      }
      refreshModCounts();
      setAction(null);
    } catch (e2) {
      setErr(errorText(e2, true));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5" data-testid="modc-community">
      <div>
        <BackToList onBack={onBack} label={t("back")} />
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="m-0 font-display text-[22px] font-bold">{c.name}</h2>
          <Chip variant={c.archived ? "neutral" : "green"} dot>
            {c.archived ? t("archived") : t("open")}
          </Chip>
          <span className="font-mono text-[12px] text-muted">{c.slug}</span>
          <span className="flex-1" />
          <CopyId id={c.id} labelled />
        </div>
        {c.description ? (
          <p className="m-0 mt-1.5 max-w-[70ch] text-[13.5px] leading-normal text-muted">
            {c.description}
          </p>
        ) : null}
      </div>

      <dl className="m-0 grid grid-cols-4 overflow-hidden rounded-xl border border-line2 bg-input max-[760px]:grid-cols-2">
        <Fact label={t("facts.members")}>{c.member_count}</Fact>
        <Fact label={t("facts.posts")}>{c.post_count}</Fact>
        <Fact label={t("facts.category")}>{c.category ?? "—"}</Fact>
        <Fact label={t("facts.created")}>{when(c.created_at)}</Fact>
      </dl>
      {c.product_category_code ? (
        <p className="m-0 -mt-2 text-[12.5px] text-muted">
          {t("productCategory", { code: c.product_category_code })}
        </p>
      ) : null}

      <section className="flex flex-col gap-2.5" data-testid="modc-animateur-list">
        <SectionLabel
          trailing={
            rows !== null ? (
              <span className="font-mono text-[10.5px] text-faint">
                {t("currentN", { n: current.length })}
              </span>
            ) : null
          }
        >
          {t("current")}
        </SectionLabel>
        {!admin ? <ErrorLine error={error} adminOnly testId="modc-animateurs-denied" /> : null}
        {admin && error ? <ErrorLine error={error} onRetry={() => setRound((n) => n + 1)} /> : null}
        {admin && !error && rows === null ? <Skeleton className="h-24 rounded-lg" /> : null}
        {rows !== null ? (
          current.length ? (
            <ul className="m-0 flex list-none flex-col divide-y divide-line2 overflow-hidden rounded-lg border border-line bg-panel p-0">
              {current.map((r) => (
                <li
                  key={r.user_id}
                  className="flex flex-wrap items-center gap-2.5 px-3.5 py-2.5"
                  data-testid="modc-animateur"
                >
                  <Icon name="userCheck" size={15} className="text-green" />
                  <span className="min-w-0 flex-1">
                    <strong className="block text-[13.5px]">@{r.nickname ?? "—"}</strong>
                    <span className="block font-mono text-[10.5px] text-faint">
                      {t("namedAt", { at: when(r.named_at) })}
                    </span>
                  </span>
                  <Link
                    href={moderationHref("users", r.user_id)}
                    className="text-[12.5px] font-bold text-text"
                  >
                    {t("account")}
                  </Link>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setErr(null);
                      setAction({ kind: "takeOff", row: r });
                    }}
                    data-testid="modc-takeoff"
                  >
                    {t("takeOff")}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0 rounded-lg border border-dashed border-line px-3.5 py-3 text-[13px] text-muted">
              {t("none")}
            </p>
          )
        ) : null}

        {admin && !c.archived ? (
          <form
            onSubmit={name}
            className="flex flex-wrap items-center gap-2"
            data-testid="modc-name-form"
          >
            <label className="relative min-w-[220px] flex-1">
              <span className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[13.5px] text-muted">
                @
              </span>
              <input
                ref={input}
                value={nick}
                onChange={(e) => {
                  setNick(e.target.value.slice(0, 41));
                  setNameErr(null);
                }}
                placeholder={t("nickname")}
                aria-label={t("nickname")}
                className="h-10 w-full rounded-tile border border-line-hi bg-input ps-7 pe-10 text-[13.5px] text-text outline-none focus:border-text"
                data-testid="modc-nickname"
              />
              <Kbd className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2">
                {NAME_KEY.toUpperCase()}
              </Kbd>
            </label>
            <Button
              type="submit"
              size="md"
              loading={naming}
              disabled={!cleanNickname(nick) || naming}
            >
              <Icon name="plus" size={14} />
              {t("name")}
            </Button>
            {nameErr ? (
              <p
                role="alert"
                className="m-0 w-full text-[12.5px] text-red-text"
                data-testid="modc-name-error"
              >
                {nameErr}
              </p>
            ) : null}
            <p className="m-0 w-full text-[11.5px] text-faint">{t("nameNote")}</p>
          </form>
        ) : null}
      </section>

      {past.length ? (
        <section className="flex flex-col gap-2.5" data-testid="modc-animateur-history">
          <SectionLabel>{t("history")}</SectionLabel>
          <ol className="m-0 flex list-none flex-col gap-1 p-0 text-[12.5px]">
            {past.map((r, i) => (
              <li key={`${r.user_id}-${i}`} className="flex flex-wrap gap-x-3 text-muted">
                <Link href={moderationHref("users", r.user_id)} className="font-bold text-text">
                  @{r.nickname ?? "—"}
                </Link>
                <span className="font-mono">
                  {t("span", { from: when(r.named_at), to: when(r.removed_at) })}
                </span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {admin ? (
        <ActionBar
          label={t("communityActions")}
          defs={archive}
          onPick={(id) => {
            setErr(null);
            setAction({ kind: id });
          }}
          labelOf={(id) => t(`decisions.${id}.label`)}
          testId="modc-cdecide"
        />
      ) : null}

      <DecisionDialog
        open={action !== null}
        onOpenChange={(o) => {
          if (!o && !busy) setAction(null);
        }}
        title={
          action
            ? t(`decisions.${action.kind}.title`, {
                who: action.row?.nickname ?? "",
                community: c.name,
              })
            : ""
        }
        effect={
          action
            ? t(`decisions.${action.kind}.effect`, {
                who: action.row?.nickname ?? "",
                community: c.name,
              })
            : ""
        }
        ready={
          action?.kind === "archive"
            ? ARCHIVE_READY.map((code) => ({ code, text: t(`archiveReady.${code}`) }))
            : []
        }
        needsReason={false}
        optionalReason={action?.kind === "archive"}
        heavy
        confirmLabel={action ? t(`decisions.${action.kind}.confirm`) : ""}
        busy={busy}
        error={err}
        onConfirm={(reason) => void confirm(reason)}
        testId="modc-cdialog"
      />
    </div>
  );
}
