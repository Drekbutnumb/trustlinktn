"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { ApiError } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  deleteComment,
  editComment,
  getComment,
  hideComment,
  pinComment,
  reactComment,
  report,
  translate,
  undoHideComment,
  type Comment,
} from "../api";
import { useReportReasons, useTextCheck } from "../hooks";
import { isMeToo, looksForeign, REPORT_REASONS, tagsOf, type Tag } from "../rules";
import { AuthorName, BodyText, EditedMark, StoreMentions, TextCheckLine } from "./community-parts";
import { Composer } from "./Composer";
import { Chip, FileChip, initials, isFile, nameOf, Picture, useAgo, type PostCtx } from "./parts";

const TAG_TONE: Record<Tag, "warn" | "seller" | "ok" | "plain"> = {
  accepted: "ok",
  pinned: "plain",
  store: "seller",
  reporter: "warn",
  author: "plain",
  animateur: "warn",
};

/** Codes that mean "this hide is not yours to take back any more" (another animateur's, or decided). */
const RESTORE_GONE = ["not_hidden_by_you", "not_visible", "not_animateur", "conflict"];

/** One comment and its replies: who, the facts it says, Utile / Répondre / Traduire, the menu. */
export function CommentItem({
  comment,
  ctx,
  boxed = false,
}: {
  comment: Comment;
  ctx: PostCtx;
  /** The store's pinned reply, shown inside the post (drawing). */
  boxed?: boolean;
}) {
  const t = useTranslations("post.comment");
  const errors = useTranslations("errors.codes");
  const locale = useLocale();
  const ago = useAgo();
  const reasons = useReportReasons();
  const [c, setC] = useState(comment);
  const [upvoted, setUpvoted] = useState(comment.viewer.upvoted);
  const [replying, setReplying] = useState(false);
  const [menu, setMenu] = useState<null | "menu" | "report" | "hide" | "delete">(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tr, setTr] = useState<string | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  // the animateur may take her own hide back until a moderator decided (the server says no else)
  const [canRestore, setCanRestore] = useState(true);
  const { post } = ctx;

  const fail = (e: unknown) =>
    setNotice(
      e instanceof ApiError && errors.has(e.code as never) ? errors(e.code as never) : t("failed"),
    );

  if (c.status === "removed") {
    return (
      <div
        className="rounded-lg border border-dashed border-line px-4 py-3 text-[13px] text-muted"
        data-testid="comment-removed"
      >
        {t("removed")}
      </div>
    );
  }
  if (c.status === "hidden" || !c.author) {
    return (
      <div
        className="flex flex-wrap items-center gap-2.5 rounded-lg border border-dashed border-line px-4 py-3 text-[13px] text-muted"
        data-testid="comment-hidden"
      >
        <Icon name="eyeOff" size={14} strokeWidth={2.2} className="shrink-0" />
        <span className="min-w-[180px] flex-1">{t("hidden")}</span>
        {ctx.isAnimateur && c.status === "hidden" && canRestore ? (
          <button
            type="button"
            className="border-0 bg-transparent p-0 text-[13px] font-bold text-text underline-offset-2 hover:underline"
            onClick={async () => {
              try {
                await undoHideComment(c.id);
                const full = await getComment(c.id, ctx.sort).catch(() => null);
                setC(full ?? { ...c, status: "visible" });
              } catch (e) {
                if (e instanceof ApiError && e.is(...RESTORE_GONE)) setCanRestore(false);
                fail(e);
              }
            }}
          >
            {t("restore")}
          </button>
        ) : null}
        {notice ? <span className="w-full text-[12.5px]">{notice}</span> : null}
      </div>
    );
  }

  const name = nameOf(c.author);
  const tags = tagsOf({
    authorId: c.author.user_id ?? null,
    authorName: name,
    postAuthorId: post.author.user_id ?? null,
    animateurs: ctx.animateurs,
    disputeSide: c.dispute_side ?? null,
    isStore: c.author.kind === "store",
    accepted: c.is_accepted,
    pinned: c.pinned,
  });
  const upvotes = c.counts.upvotes + (upvoted ? 1 : 0) - (comment.viewer.upvoted ? 1 : 0);
  const meToo = post.shared_dispute !== null && !c.dispute_side && isMeToo(c.body);
  const canAccept =
    post.kind === "question" && post.viewer.is_author && !c.viewer.is_author && c.depth === 0;
  const mine = c.viewer.is_author;
  const reportList =
    reasons.length > 0
      ? reasons
      : REPORT_REASONS.map((r) => ({ code: r, label: t(`reasons.${r}`) }));

  const toggleUseful = async () => {
    const on = !upvoted;
    setUpvoted(on);
    await reactComment(c.id, on).catch((e: unknown) => {
      setUpvoted(!on);
      fail(e);
    });
  };
  const doTranslate = async () => {
    if (tr !== undefined) return setTr(undefined);
    setTr(null);
    const out = await translate(c.body, locale).catch(() => null);
    setTr(out ?? "");
  };
  const moreReplies = async () => {
    const full = await getComment(c.id, ctx.sort).catch(() => null);
    if (full) setC(full);
  };

  return (
    <div
      className={cn(
        "rounded-lg border bg-panel px-4 py-3",
        boxed ? "border-seller/60" : "border-line",
        c.is_accepted && "border-ok-line",
      )}
      data-testid="comment"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span
          aria-hidden
          className={cn(
            "grid size-7 place-items-center rounded-full text-[11.5px] font-bold",
            c.author.kind === "store" ? "bg-panel2 text-seller" : "bg-panel2 text-text",
          )}
        >
          {initials(name)}
        </span>
        <AuthorName
          author={c.author}
          label={name}
          className={cn("text-[13.5px]", c.author.kind === "store" ? "text-seller" : "text-text")}
        />
        {tags.map((tag) => (
          <Chip key={tag} tone={TAG_TONE[tag]}>
            {t(`tags.${tag}`)}
          </Chip>
        ))}
        <span className="font-mono text-[11.5px] text-muted">{ago(c.created_at, ctx.now)}</span>
        <EditedMark at={c.edited_at} />
        <span className="flex-1" />
        {ctx.signedIn ? (
          <button
            type="button"
            aria-label={t("menu")}
            aria-expanded={menu !== null}
            onClick={() => setMenu(menu ? null : "menu")}
            className="grid size-7 place-items-center rounded-md border-0 bg-transparent text-muted hover:bg-panel2"
          >
            <Icon name="more" size={16} />
          </button>
        ) : null}
      </div>

      {editing ? (
        <CommentEdit
          comment={c}
          onCancel={() => setEditing(false)}
          onSaved={(next) => {
            setC({ ...next, replies: c.replies, more_replies: c.more_replies });
            setEditing(false);
          }}
        />
      ) : (
        <p className="mt-1.5 mb-0 text-[14.5px] leading-[1.55] whitespace-pre-line" dir="auto">
          <BodyText text={c.body} members={c.member_mentions ?? []} />
        </p>
      )}
      {tr !== undefined ? (
        <p
          className="mt-1.5 mb-0 border-s-2 border-line ps-3 text-[13.5px] text-text-soft"
          data-testid="translation"
        >
          {tr === null ? t("translating") : tr || t("noTranslation")}
        </p>
      ) : null}
      <StoreMentions mentions={c.mentions ?? []} />
      {c.media.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {c.media.map((m) =>
            isFile(m) ? (
              <FileChip key={m.id} media={m} />
            ) : (
              <Picture key={m.id} url={m.thumb_url ?? m.url} masked={m.check?.state === "masked"} />
            ),
          )}
        </div>
      ) : null}
      {meToo ? (
        <p className="mt-2 mb-0 text-[12.5px] text-muted" data-testid="me-too">
          {t("meToo")}{" "}
          <Link href={ROUTES.newClaim} className="font-bold text-text">
            {t("file")} ›
          </Link>
        </p>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center gap-1 text-[12.5px]">
        <button
          type="button"
          aria-pressed={upvoted}
          disabled={!ctx.signedIn || c.viewer.is_author}
          onClick={() => void toggleUseful()}
          className={cn(
            "inline-flex h-7 items-center gap-1 rounded-md border-0 bg-transparent px-1.5 font-bold text-text-soft hover:bg-panel2 disabled:opacity-60",
            upvoted && "text-green",
          )}
        >
          <Icon name="check" size={13} /> {t("useful", { n: upvotes })}
        </button>
        {ctx.signedIn ? (
          <button
            type="button"
            onClick={() => setReplying(!replying)}
            className="inline-flex h-7 items-center gap-1 rounded-md border-0 bg-transparent px-1.5 font-bold text-text-soft hover:bg-panel2"
          >
            <Icon name="message" size={13} /> {t("reply")}
          </button>
        ) : null}
        {looksForeign(c.body, locale) ? (
          <button
            type="button"
            onClick={() => void doTranslate()}
            className="h-7 rounded-md border-0 bg-transparent px-1.5 font-bold text-text-soft hover:bg-panel2"
          >
            {tr !== undefined ? t("hideTranslation") : t("translate")}
          </button>
        ) : null}
        {canAccept ? (
          <button
            type="button"
            onClick={() => void ctx.onAccept(c.is_accepted ? null : c.id)}
            className="ms-auto h-7 rounded-md border border-ok-line bg-transparent px-2 font-bold text-green"
            data-testid="accept-answer"
          >
            {c.is_accepted ? t("unaccept") : t("accept")}
          </button>
        ) : null}
      </div>

      {menu ? (
        <div className="mt-2 rounded-md border border-line bg-bg p-2 text-[13px]" role="group">
          {menu === "menu" ? (
            <div className="flex flex-wrap gap-2">
              {mine ? (
                <>
                  <button
                    type="button"
                    className={MENU_BTN}
                    onClick={() => {
                      setMenu(null);
                      setEditing(true);
                    }}
                  >
                    {t("edit")}
                  </button>
                  <button type="button" className={MENU_BTN} onClick={() => setMenu("delete")}>
                    {t("delete")}
                  </button>
                </>
              ) : (
                <button type="button" className={MENU_BTN} onClick={() => setMenu("report")}>
                  {t("report")}
                </button>
              )}
              {ctx.isAnimateur && !mine ? (
                <>
                  <button
                    type="button"
                    className={MENU_BTN}
                    onClick={async () => {
                      await pinComment(c.id, !c.pinned).then(
                        () => setC({ ...c, pinned: !c.pinned }),
                        fail,
                      );
                      setMenu(null);
                    }}
                  >
                    {c.pinned ? t("unpin") : t("pin")}
                  </button>
                  <button type="button" className={MENU_BTN} onClick={() => setMenu("hide")}>
                    {t("hide")}
                  </button>
                </>
              ) : null}
            </div>
          ) : menu === "delete" ? (
            <>
              <p className="m-0 mb-2 text-muted">{t("deleteWhy")}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={cn(MENU_BTN, "border-red-line text-red-text")}
                  data-testid="comment-delete-confirm"
                  onClick={async () => {
                    await deleteComment(c.id).then(() => setC({ ...c, status: "removed" }), fail);
                    setMenu(null);
                  }}
                >
                  {t("deleteConfirm")}
                </button>
                <button type="button" className={MENU_BTN} onClick={() => setMenu(null)}>
                  {t("keep")}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="m-0 mb-2 text-muted">
                {menu === "report" ? t("reportWhy") : t("hideWhy")}
              </p>
              <div className="flex flex-wrap gap-2">
                {(menu === "report"
                  ? reportList
                  : REPORT_REASONS.map((r) => ({ code: r, label: t(`reasons.${r}`) }))
                ).map((r) => (
                  <button
                    key={r.code}
                    type="button"
                    className={MENU_BTN}
                    onClick={async () => {
                      const run =
                        menu === "report"
                          ? report("comment", c.id, r.code)
                          : hideComment(c.id, r.code);
                      await run.then(
                        () =>
                          menu === "report"
                            ? setNotice(t("reported"))
                            : setC({ ...c, status: "hidden" }),
                        fail,
                      );
                      setMenu(null);
                    }}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      ) : null}
      {notice ? <p className="mt-2 mb-0 text-[12.5px] text-muted">{notice}</p> : null}

      {replying ? (
        <div className="mt-2">
          <Composer
            postId={post.id}
            parentId={c.id}
            me={null}
            citable={ctx.citable}
            onPosted={(r) => {
              setReplying(false);
              setC((prev) => ({ ...prev, replies: [...(prev.replies ?? []), r] }));
            }}
          />
        </div>
      ) : null}

      {(c.replies ?? []).length > 0 ? (
        <ul className="m-0 mt-3 flex list-none flex-col gap-2 border-s-2 border-line2 p-0 ps-3">
          {(c.replies ?? []).map((r) => (
            <li key={r.id}>
              <CommentItem comment={r} ctx={ctx} />
            </li>
          ))}
        </ul>
      ) : null}
      {c.more_replies > 0 ? (
        <button
          type="button"
          onClick={() => void moreReplies()}
          className="mt-2 h-7 rounded-md border-0 bg-transparent px-1.5 text-[12.5px] font-bold text-text"
        >
          {t("moreReplies", { n: c.more_replies })}
        </button>
      ) : null}
    </div>
  );
}

/** The author edits her reply in place: same rules as replying, checked live. */
function CommentEdit({
  comment,
  onSaved,
  onCancel,
}: {
  comment: Comment;
  onSaved: (c: Comment) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("post.comment");
  const errors = useTranslations("errors.codes");
  const [body, setBody] = useState(comment.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const check = useTextCheck(body);
  const save = async () => {
    if (busy || !body.trim()) return;
    setBusy(true);
    setError(null);
    try {
      onSaved(await editComment(comment.id, body.trim()));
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
  return (
    <form
      className="mt-1.5"
      data-testid="comment-edit"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void save();
        }}
        rows={3}
        aria-label={t("edit")}
        className="w-full resize-y rounded-md border border-line bg-input px-3 py-2 text-[14px] leading-[1.5] text-text outline-none focus:border-line-hi"
      />
      <TextCheckLine check={check} text={body} />
      {error ? (
        <p role="alert" className="mt-1 mb-0 text-[12.5px] text-red-text">
          {error}
        </p>
      ) : null}
      <div className="mt-1.5 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="h-8 rounded-sm border-0 bg-transparent px-2.5 text-[12.5px] font-bold text-muted hover:bg-panel2 hover:text-text"
        >
          {t("cancel")}
        </button>
        <Button
          type="submit"
          size="sm"
          disabled={busy || !body.trim() || (check !== null && !check.allowed)}
        >
          {t("save")}
        </Button>
      </div>
    </form>
  );
}

const MENU_BTN =
  "h-8 rounded-md border border-line bg-transparent px-2.5 text-[12.5px] font-bold text-text hover:bg-panel2";
