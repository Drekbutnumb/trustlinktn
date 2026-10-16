"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button, Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { ApiError } from "@/lib/api";
import { profileHref, storeHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  addComment,
  deleteComment,
  editComment,
  getComments,
  reactComment,
  type Comment,
} from "../api";
import { ReportPicker } from "./Report";

const FILTERS = ["all", "questions", "buyers"] as const;
const SORTS = ["best", "new"] as const;
type Filter = (typeof FILTERS)[number];
type Sort = (typeof SORTS)[number];

/**
 * A product's thread (decision "Marché v3"): comments, questions and buyers' words in one list,
 * filters Tous / Questions / Acheteurs, "les plus utiles / les plus récents". The store answers in its
 * colour. A message asking to pay first stays, with a warning under it; comments never change a
 * store's level.
 */
export function Thread({
  productId,
  signedIn,
  isOwner,
  publicQuestions = true,
}: {
  productId: string;
  signedIn: boolean;
  isOwner: boolean;
  /** The store takes questions privately (ACC-8): only the store writes here. */
  publicQuestions?: boolean;
}) {
  const t = useTranslations("market.thread");
  const errors = useTranslations("errors.codes");
  const format = useFormatter();
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("best");
  const [items, setItems] = useState<Comment[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loaded, setLoaded] = useState("");
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<"comment" | "question">("question");
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = `${productId}:${filter}:${sort}`;

  useEffect(() => {
    const c = new AbortController();
    getComments(productId, filter, sort, null, c.signal).then(
      (page) => {
        setItems(page.items);
        setCursor(page.next_cursor ?? null);
        setLoaded(key);
      },
      () => setLoaded(key),
    );
    return () => c.abort();
  }, [productId, filter, sort, key]);

  const send = async () => {
    if (!body.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const c = await addComment(productId, {
        body: body.trim(),
        kind: replyTo ? "comment" : kind,
        parent_id: replyTo?.id ?? null,
      });
      setBody("");
      if (replyTo) {
        setItems((prev) =>
          prev.map((x) => (x.id === replyTo.id ? { ...x, replies: [...(x.replies ?? []), c] } : x)),
        );
        setReplyTo(null);
      } else setItems((prev) => [c, ...prev]);
    } catch (e) {
      setError(
        e instanceof ApiError && errors.has(e.code as never)
          ? errors(e.code as never)
          : t("failed"),
      );
    } finally {
      setBusy(false);
    }
  };

  const more = async () => {
    if (!cursor) return;
    const page = await getComments(productId, filter, sort, cursor).catch(() => null);
    if (!page) return;
    setItems((prev) => [...prev, ...page.items]);
    setCursor(page.next_cursor ?? null);
  };

  /** A comment changed (edited, deleted): in place, a reply inside its comment. */
  const replace = (next: Comment) =>
    setItems((prev) =>
      prev.map((x) =>
        x.id === next.id
          ? { ...next, replies: next.replies?.length ? next.replies : x.replies }
          : { ...x, replies: (x.replies ?? []).map((r) => (r.id === next.id ? next : r)) },
      ),
    );

  const chip = (on: boolean) =>
    cn(
      "h-7 rounded-full border px-2.5 text-[12px] font-bold",
      on ? "border-text bg-text text-bg" : "border-line bg-transparent text-text",
    );

  return (
    <section aria-labelledby="thread-title" data-testid="product-thread">
      <div className="flex flex-wrap items-center gap-1.5">
        <h3
          id="thread-title"
          className="m-0 me-2 font-mono text-[11px] tracking-[0.12em] text-muted uppercase"
        >
          {t("title")}
        </h3>
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            className={chip(filter === f)}
            onClick={() => setFilter(f)}
          >
            {t(`filters.${f}`)}
          </button>
        ))}
        <span className="flex-1" />
        {SORTS.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={sort === s}
            className={chip(sort === s)}
            onClick={() => setSort(s)}
          >
            {t(`sorts.${s}`)}
          </button>
        ))}
      </div>

      {signedIn && !publicQuestions && !isOwner ? (
        <p className="m-0 mt-3 text-[13px] text-muted" data-testid="questions-private">
          {t("private")}
        </p>
      ) : signedIn ? (
        <form
          className="mt-3"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          {replyTo ? (
            <p className="m-0 mb-1 text-[12px] text-muted">
              {t("replyingTo", { name: replyTo.author?.display_name ?? "" })}{" "}
              <button
                type="button"
                className="border-0 bg-transparent text-[12px] font-bold text-text underline"
                onClick={() => setReplyTo(null)}
              >
                {t("cancel")}
              </button>
            </p>
          ) : !isOwner ? (
            <div role="group" aria-label={t("kindAria")} className="mb-1.5 flex gap-1.5">
              {(["question", "comment"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={kind === k}
                  className={chip(kind === k)}
                  onClick={() => setKind(k)}
                >
                  {t(`kinds.${k}`)}
                </button>
              ))}
            </div>
          ) : null}
          <div className="flex gap-2">
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value.slice(0, 1000))}
              rows={body ? 3 : 1}
              placeholder={isOwner ? t("placeholderStore") : t("placeholder")}
              aria-label={isOwner ? t("placeholderStore") : t("placeholder")}
              className="min-h-10 flex-1 resize-y rounded-md border border-line bg-input px-3 py-2 text-[14px] text-text"
              data-testid="thread-input"
            />
            <Button type="submit" variant="secondary" disabled={!body.trim() || busy}>
              {t("send")}
            </Button>
          </div>
          {error ? (
            <p className="m-0 mt-1 text-[12.5px] text-red" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      ) : (
        <p className="m-0 mt-3 text-[13px] text-muted">{t("signIn")}</p>
      )}

      {loaded !== key ? null : items.length === 0 ? (
        <p className="m-0 mt-3 text-[13px] text-muted">{t("empty")}</p>
      ) : (
        <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
          {items.map((c) => (
            <li key={c.id}>
              <Message
                comment={c}
                signedIn={signedIn}
                onReply={() => setReplyTo(c)}
                onChange={replace}
                format={format}
              />
            </li>
          ))}
        </ul>
      )}
      {cursor ? (
        <Button variant="secondary" size="sm" className="mt-2" onClick={() => void more()}>
          {t("more")}
        </Button>
      ) : null}
    </section>
  );
}

function Message({
  comment,
  signedIn,
  onReply,
  onChange,
  format,
}: {
  comment: Comment;
  signedIn: boolean;
  onReply: () => void;
  onChange: (next: Comment) => void;
  format: ReturnType<typeof useFormatter>;
}) {
  const t = useTranslations("market.thread");
  const errors = useTranslations("errors.codes");
  const [upvoted, setUpvoted] = useState(comment.viewer.upvoted);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reported, setReported] = useState(comment.viewer.reported);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const store = comment.author?.kind === "store";
  const author = comment.author?.display_name ?? "";
  const mine = comment.viewer.is_author;
  const n = comment.counts.upvotes + (upvoted ? 1 : 0) - (comment.viewer.upvoted ? 1 : 0);
  const fail = (e: unknown) =>
    setError(
      e instanceof ApiError && errors.has(e.code as never) ? errors(e.code as never) : t("failed"),
    );
  const replies = (comment.replies ?? []).length ? (
    <ul className="m-0 mt-2 flex list-none flex-col gap-2 border-s-2 border-line2 p-0 ps-3">
      {(comment.replies ?? []).map((r) => (
        <li key={r.id}>
          <Message
            comment={r}
            signedIn={signedIn}
            onReply={onReply}
            onChange={onChange}
            format={format}
          />
        </li>
      ))}
    </ul>
  ) : null;
  if (comment.status !== "visible")
    return (
      <div>
        <p className="m-0 rounded-md border border-dashed border-line px-3 py-2 text-[12.5px] text-muted">
          {comment.status === "removed" ? t("removed") : t("hidden")}
        </p>
        {replies}
      </div>
    );
  const name = store ? author : `@${author.replace(/^@/, "")}`;
  const nickname = comment.author?.nickname;
  const slug = comment.author?.store_slug;
  const ACT =
    "h-7 rounded-md border-0 bg-transparent px-1.5 text-[12px] font-bold text-text-soft disabled:opacity-60";
  return (
    <div
      className={cn("rounded-md border px-3 py-2", store ? "border-seller/60" : "border-line")}
      data-testid="thread-message"
    >
      <p className="m-0 flex flex-wrap items-center gap-2 text-[12.5px]">
        {store && slug ? (
          <Link href={storeHref(slug)} className="font-bold text-seller no-underline">
            {name}
          </Link>
        ) : !store && nickname ? (
          <Link href={profileHref(nickname)} className="font-bold text-text no-underline">
            {name}
          </Link>
        ) : (
          <strong className={store ? "text-seller" : "text-text"}>{name}</strong>
        )}
        {comment.ordered ? (
          <span
            className="inline-flex h-5 items-center gap-1 rounded-full border border-ok-line px-2 text-[10.5px] font-bold text-green"
            data-testid="ordered-fact"
          >
            <Icon name="check" size={10} strokeWidth={3.2} />
            {comment.ordered.received_at
              ? t("ordered", {
                  date: format.dateTime(new Date(`${comment.ordered.received_at}T12:00:00`), {
                    day: "2-digit",
                    month: "2-digit",
                  }),
                })
              : t("orderedPlain")}
          </span>
        ) : null}
        {comment.kind === "question" ? (
          <span className="rounded-xs border border-line px-1.5 text-[11px] font-bold text-muted">
            {t("kinds.question")}
          </span>
        ) : null}
        <span className="font-mono text-[11px] text-muted">
          {format.dateTime(new Date(comment.created_at), {
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          })}
          {comment.edited_at ? ` · ${t("edited")}` : ""}
        </span>
      </p>
      {editing !== null ? (
        <form
          className="mt-1.5 flex flex-col gap-1.5"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!editing.trim() || busy) return;
            setBusy(true);
            setError(null);
            try {
              const next = await editComment(comment.id, editing.trim());
              onChange({ ...next, replies: comment.replies });
              setEditing(null);
            } catch (err) {
              fail(err);
            } finally {
              setBusy(false);
            }
          }}
        >
          <textarea
            value={editing}
            onChange={(e) => setEditing(e.target.value.slice(0, 1000))}
            rows={3}
            aria-label={t("editAria")}
            className="resize-y rounded-md border border-line bg-input px-3 py-2 text-[14px] text-text"
            data-testid="thread-edit-input"
          />
          <span className="flex gap-1.5">
            <Button type="submit" size="sm" disabled={!editing.trim() || busy}>
              {t("save")}
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => setEditing(null)}>
              {t("cancel")}
            </Button>
          </span>
        </form>
      ) : (
        <p dir="auto" className="m-0 mt-1 text-[14px] leading-[1.5] whitespace-pre-line">
          {comment.body}
        </p>
      )}
      {comment.warning === "pay_first" ? (
        <p
          className="m-0 mt-1.5 flex items-start gap-1.5 rounded-xs bg-warn-bg px-2 py-1 text-[12.5px] text-warn-text"
          data-testid="pay-first"
        >
          <Icon name="alert" size={13} className="mt-0.5" /> {t("payFirst")}
        </p>
      ) : null}
      <div className="mt-1 flex flex-wrap items-center gap-1 text-[12px]">
        <button
          type="button"
          aria-pressed={upvoted}
          disabled={!signedIn || mine}
          onClick={async () => {
            setUpvoted(!upvoted);
            await reactComment(comment.id, !upvoted).catch(() => setUpvoted(upvoted));
          }}
          className={cn(ACT, upvoted && "text-green")}
        >
          {t("useful", { n })}
        </button>
        {signedIn && !comment.parent_id ? (
          <button type="button" onClick={onReply} className={ACT}>
            {t("reply")}
          </button>
        ) : null}
        {mine && editing === null ? (
          <>
            <button
              type="button"
              onClick={() => setEditing(comment.body)}
              className={ACT}
              data-testid="thread-edit"
            >
              {t("edit")}
            </button>
            {confirmDelete ? (
              <span className="inline-flex items-center gap-1 text-[12px] text-muted">
                {t("confirmDelete")}
                <button
                  type="button"
                  disabled={busy}
                  className={cn(ACT, "text-red")}
                  data-testid="thread-delete-confirm"
                  onClick={async () => {
                    setBusy(true);
                    setError(null);
                    try {
                      await deleteComment(comment.id);
                      onChange({ ...comment, status: "removed", body: "", author: null });
                    } catch (err) {
                      fail(err);
                    } finally {
                      setBusy(false);
                      setConfirmDelete(false);
                    }
                  }}
                >
                  {t("delete")}
                </button>
                <button type="button" className={ACT} onClick={() => setConfirmDelete(false)}>
                  {t("cancel")}
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className={ACT}
                data-testid="thread-delete"
              >
                {t("delete")}
              </button>
            )}
          </>
        ) : null}
        {signedIn && !mine ? (
          <button
            type="button"
            disabled={reported}
            aria-expanded={reporting}
            onClick={() => setReporting(!reporting)}
            className={cn(ACT, "text-muted")}
            data-testid="thread-report"
          >
            {reported ? t("reported") : t("report")}
          </button>
        ) : null}
      </div>
      {reporting && !reported ? (
        <div className="mt-1 rounded-md border border-line-hi bg-bg p-1.5">
          <ReportPicker
            targetType="pcomment"
            targetId={comment.id}
            onCancel={() => setReporting(false)}
            onDone={() => {
              setReporting(false);
              setReported(true);
            }}
          />
        </div>
      ) : null}
      {reported && reporting === false && !comment.viewer.reported ? (
        <p className="m-0 mt-1 text-[12px] text-muted" role="status">
          {t("reportedNote")}
        </p>
      ) : null}
      {error ? (
        <p className="m-0 mt-1 text-[12.5px] text-red" role="alert">
          {error}
        </p>
      ) : null}
      {replies}
    </div>
  );
}
