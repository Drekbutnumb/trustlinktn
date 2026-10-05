"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button, Icon } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

import { addComment, getComments, reactComment, type Comment } from "../api";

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
  format,
}: {
  comment: Comment;
  signedIn: boolean;
  onReply: () => void;
  format: ReturnType<typeof useFormatter>;
}) {
  const t = useTranslations("market.thread");
  const [upvoted, setUpvoted] = useState(comment.viewer.upvoted);
  const store = comment.author?.kind === "store";
  const author = comment.author?.display_name ?? "";
  const n = comment.counts.upvotes + (upvoted ? 1 : 0) - (comment.viewer.upvoted ? 1 : 0);
  if (comment.status !== "visible")
    return (
      <p className="m-0 rounded-md border border-dashed border-line px-3 py-2 text-[12.5px] text-muted">
        {t("hidden")}
      </p>
    );
  return (
    <div
      className={cn("rounded-md border px-3 py-2", store ? "border-seller/60" : "border-line")}
      data-testid="thread-message"
    >
      <p className="m-0 flex flex-wrap items-center gap-2 text-[12.5px]">
        <strong className={store ? "text-seller" : "text-text"}>
          {store ? author : `@${author.replace(/^@/, "")}`}
        </strong>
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
        </span>
      </p>
      <p className="m-0 mt-1 text-[14px] leading-[1.5] whitespace-pre-line">{comment.body}</p>
      {comment.warning === "pay_first" ? (
        <p
          className="m-0 mt-1.5 flex items-start gap-1.5 rounded-xs bg-warn-bg px-2 py-1 text-[12.5px] text-warn-text"
          data-testid="pay-first"
        >
          <Icon name="alert" size={13} className="mt-0.5" /> {t("payFirst")}
        </p>
      ) : null}
      <div className="mt-1 flex items-center gap-1 text-[12px]">
        <button
          type="button"
          aria-pressed={upvoted}
          disabled={!signedIn || comment.viewer.is_author}
          onClick={async () => {
            setUpvoted(!upvoted);
            await reactComment(comment.id, !upvoted).catch(() => setUpvoted(upvoted));
          }}
          className={cn(
            "h-7 rounded-md border-0 bg-transparent px-1.5 font-bold text-text-soft disabled:opacity-60",
            upvoted && "text-green",
          )}
        >
          {t("useful", { n })}
        </button>
        {signedIn && !comment.parent_id ? (
          <button
            type="button"
            onClick={onReply}
            className="h-7 rounded-md border-0 bg-transparent px-1.5 font-bold text-text-soft"
          >
            {t("reply")}
          </button>
        ) : null}
      </div>
      {(comment.replies ?? []).length > 0 ? (
        <ul className="m-0 mt-2 flex list-none flex-col gap-2 border-s-2 border-line2 p-0 ps-3">
          {(comment.replies ?? []).map((r) => (
            <li key={r.id}>
              <Message comment={r} signedIn={signedIn} onReply={onReply} format={format} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
