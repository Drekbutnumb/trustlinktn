import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { Button, Icon, Input, Sheet, Text, tick, useToast } from "@/components/ui";
import { isApiError } from "@/lib/api";
import { useLocale, useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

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
  type Post,
  type Sort,
} from "../api";
import { BODY_MAX, countWith, isFile, nameOf, RESTORE_GONE } from "../data";
import { useReportReasons, useTextCheck } from "../hooks";
import { isMeToo, looksForeign, REPORT_REASONS, tagsOf, type Tag as TagCode } from "../post/rules";
import {
  AuthorName,
  BodyText,
  EditedMark,
  FileChip,
  StoreMentions,
  TextCheckLine,
} from "./community-parts";
import {
  DashedNote,
  FlatAction,
  Mark,
  MenuSheet,
  Picture,
  Tag,
  usePageAgo,
  type MenuItem,
} from "./parts";

const TAG_TONE: Record<TagCode, "warn" | "seller" | "ok" | "plain"> = {
  accepted: "ok",
  pinned: "plain",
  store: "seller",
  reporter: "warn",
  author: "plain",
  animateur: "warn",
};

/** What every comment of the page needs to know (website post `PostCtx`). */
export interface PostCtx {
  post: Post;
  animateurs: string[];
  isAnimateur: boolean;
  signedIn: boolean;
  now: number;
  sort: Sort;
  /** Open the reply sheet under this comment. */
  onReply: (c: Comment) => void;
  /** The comment changed (pinned, hidden, edited, removed, its replies loaded). */
  onReplace: (c: Comment) => void;
  onAccept: (commentId: string | null) => Promise<void>;
}

type MenuView = "menu" | "report" | "hide" | "delete";

/**
 * One comment and its replies (website `CommentItem`): who (a link to her profile or the store's
 * page), the facts it says with its cited members and stores, its pictures and file, Utile /
 * Répondre / Traduire / Accepter, and the "…" sheet: its author edits (a sheet) or deletes it,
 * anyone else reports it with a reason, the animateur pins or hides it and may take her hide back.
 */
export function CommentItem({
  comment: c,
  ctx,
  boxed = false,
}: {
  comment: Comment;
  ctx: PostCtx;
  boxed?: boolean;
}) {
  const t = useTranslations("post.comment");
  const errors = useTranslations("errors.codes");
  const theme = useTheme();
  const toast = useToast();
  const locale = useLocale();
  const ago = usePageAgo();
  const reasons = useReportReasons();
  const [upvoted, setUpvoted] = useState(c.viewer.upvoted);
  const [menu, setMenu] = useState<MenuView | null>(null);
  const [editing, setEditing] = useState(false);
  const [tr, setTr] = useState<string | null | undefined>(undefined);
  // the animateur may take her own hide back until a moderator decided (the server says no else)
  const [canRestore, setCanRestore] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const { post } = ctx;

  const words = (e: unknown) =>
    isApiError(e) && errors.has(e.code as never) ? errors(e.code as never) : t("failed");
  const fail = (e: unknown) => toast.show(words(e), "error");

  if (c.status === "removed") {
    return <DashedNote testID="comment-removed">{t("removed")}</DashedNote>;
  }
  if (c.status === "hidden" || !c.author) {
    return (
      <DashedNote
        testID="comment-hidden"
        icon="eyeOff"
        below={notice}
        action={
          ctx.isAnimateur && c.status === "hidden" && canRestore
            ? {
                label: t("restore"),
                testID: "comment-restore",
                onPress: async () => {
                  setNotice(null);
                  try {
                    await undoHideComment(c.id);
                    const full = await getComment(c.id, ctx.sort).catch(() => null);
                    ctx.onReplace(full ?? { ...c, status: "visible" });
                  } catch (e) {
                    if (isApiError(e) && RESTORE_GONE.includes(e.code)) setCanRestore(false);
                    setNotice(words(e));
                  }
                },
              }
            : undefined
        }
      >
        {t("hidden")}
      </DashedNote>
    );
  }

  const name = nameOf(c.author);
  const store = c.author.kind === "store";
  const mine = c.viewer.is_author;
  const tags = tagsOf({
    authorId: c.author.user_id ?? null,
    authorName: name,
    postAuthorId: post.author.user_id ?? null,
    animateurs: ctx.animateurs,
    disputeSide: c.dispute_side ?? null,
    isStore: store,
    accepted: c.is_accepted,
    pinned: c.pinned,
  });
  const meToo = !!post.shared_dispute && !c.dispute_side && isMeToo(c.body);
  const canAccept = post.kind === "question" && post.viewer.is_author && !mine && c.depth === 0;

  const toggleUseful = async () => {
    tick();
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
    if (full) ctx.onReplace(full);
  };

  const menuItems: MenuItem[] =
    menu === "menu"
      ? [
          ...(mine
            ? [
                {
                  key: "edit",
                  icon: "pencil" as const,
                  label: t("edit"),
                  onPress: () => {
                    setMenu(null);
                    setEditing(true);
                  },
                },
                {
                  key: "delete",
                  icon: "close" as const,
                  label: t("delete"),
                  onPress: () => setMenu("delete"),
                },
              ]
            : [
                {
                  key: "report",
                  icon: "flag" as const,
                  label: t("report"),
                  onPress: () => setMenu("report"),
                },
              ]),
          ...(ctx.isAnimateur && !mine
            ? [
                {
                  key: "pin",
                  icon: "pin" as const,
                  label: c.pinned ? t("unpin") : t("pin"),
                  onPress: async () => {
                    setMenu(null);
                    await pinComment(c.id, !c.pinned).then(
                      () => ctx.onReplace({ ...c, pinned: !c.pinned }),
                      fail,
                    );
                  },
                },
                {
                  key: "hide",
                  icon: "eyeOff" as const,
                  label: t("hide"),
                  onPress: () => setMenu("hide"),
                },
              ]
            : []),
        ]
      : menu === "delete"
        ? [
            {
              key: "delete-confirm",
              testID: "comment-delete-confirm",
              icon: "close" as const,
              danger: true,
              label: t("deleteConfirm"),
              onPress: async () => {
                setMenu(null);
                await deleteComment(c.id).then(
                  () => ctx.onReplace({ ...c, status: "removed" }),
                  fail,
                );
              },
            },
            {
              key: "keep",
              icon: "arrowLeft" as const,
              label: t("keep"),
              onPress: () => setMenu(null),
            },
          ]
        : (menu === "report"
            ? reasons
            : REPORT_REASONS.map((r) => ({ code: r, label: t(`reasons.${r}`) }))
          ).map((r) => ({
            key: `reason-${r.code}`,
            label: r.label,
            onPress: async () => {
              const hiding = menu === "hide";
              setMenu(null);
              const run = hiding ? hideComment(c.id, r.code) : report("comment", c.id, r.code);
              await run.then(
                () =>
                  hiding
                    ? ctx.onReplace({ ...c, status: "hidden" })
                    : toast.show(t("reported"), "success"),
                fail,
              );
            },
          }));

  return (
    <View
      testID="comment"
      style={{
        gap: 6,
        paddingHorizontal: 14,
        paddingVertical: 12,
        borderRadius: theme.radii.lg,
        borderWidth: 1,
        borderColor: c.is_accepted
          ? theme.colors.okLine
          : boxed
            ? theme.colors.seller
            : theme.colors.line,
        backgroundColor: theme.colors.panel,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Mark name={name} size={28} />
        <View
          style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}
        >
          <AuthorName author={c.author} label={name} size={13.5} tone={store ? "seller" : "text"} />
          {tags.map((tag) => (
            <Tag key={tag} tone={TAG_TONE[tag]} label={t(`tags.${tag}`)} />
          ))}
          <Text face="mono" size={11.5} tone="muted">
            {ago(c.created_at, ctx.now)}
          </Text>
          <EditedMark at={c.edited_at} />
        </View>
        {ctx.signedIn ? (
          <Pressable
            testID="comment-menu"
            accessibilityRole="button"
            accessibilityLabel={t("menu")}
            onPress={() => setMenu("menu")}
            hitSlop={4}
            style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="more" size={16} tone="muted" />
          </Pressable>
        ) : null}
      </View>

      <BodyText text={c.body} members={c.member_mentions ?? []} />
      {tr !== undefined ? (
        <View
          style={{ paddingStart: 10, borderStartWidth: 2, borderStartColor: theme.colors.line }}
          testID="translation"
        >
          <Text size={13.5} tone="textSoft">
            {tr === null ? t("translating") : tr || t("noTranslation")}
          </Text>
        </View>
      ) : null}
      <StoreMentions mentions={c.mentions ?? []} />
      {c.media.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {c.media.map((m) =>
            isFile(m) ? (
              <FileChip key={m.id} media={m} />
            ) : (
              <Picture key={m.id} url={m.thumb_url ?? m.url} masked={m.check?.state === "masked"} />
            ),
          )}
        </View>
      ) : null}
      {meToo ? (
        <Text size={12.5} tone="muted" testID="me-too">
          {t("meToo")}{" "}
          <Text
            size={12.5}
            weight={700}
            onPress={() => router.push(ROUTES.newClaim as Href)}
            accessibilityRole="link"
            suppressHighlighting
          >
            {t("file")} ›
          </Text>
        </Text>
      ) : null}

      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 2,
          marginStart: -8,
        }}
      >
        <FlatAction
          icon="check"
          label={t("useful", { n: countWith(c.counts.upvotes, c.viewer.upvoted, upvoted) })}
          on={upvoted}
          onTone="green"
          disabled={!ctx.signedIn || mine}
          onPress={() => void toggleUseful()}
        />
        {ctx.signedIn ? (
          <FlatAction icon="message" label={t("reply")} onPress={() => ctx.onReply(c)} />
        ) : null}
        {looksForeign(c.body, locale) ? (
          <FlatAction
            label={tr !== undefined ? t("hideTranslation") : t("translate")}
            onPress={() => void doTranslate()}
          />
        ) : null}
        {canAccept ? (
          <Pressable
            testID="accept-answer"
            accessibilityRole="button"
            onPress={() => void ctx.onAccept(c.is_accepted ? null : c.id)}
            // 34 px drawn, 44 px to the finger (as the row's other actions)
            hitSlop={{ top: 5, bottom: 5 }}
            style={{
              marginStart: "auto",
              height: 34,
              paddingHorizontal: 10,
              justifyContent: "center",
              borderRadius: theme.radii.md,
              borderWidth: 1,
              borderColor: theme.colors.okLine,
            }}
          >
            <Text size={12.5} weight={700} tone="green">
              {c.is_accepted ? t("unaccept") : t("accept")}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {(c.replies ?? []).length > 0 ? (
        <View
          style={{
            gap: 8,
            marginTop: 4,
            paddingStart: 10,
            borderStartWidth: 2,
            borderStartColor: theme.colors.line2,
          }}
        >
          {(c.replies ?? []).map((r) => (
            <CommentItem key={r.id} comment={r} ctx={ctx} />
          ))}
        </View>
      ) : null}
      {c.more_replies > 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => void moreReplies()}
          style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}
        >
          <Text size={12.5} weight={700}>
            {t("moreReplies", { n: c.more_replies })}
          </Text>
        </Pressable>
      ) : null}

      <MenuSheet
        open={menu !== null}
        onClose={() => setMenu(null)}
        title={
          menu === "report"
            ? t("report")
            : menu === "hide"
              ? t("hide")
              : menu === "delete"
                ? t("delete")
                : t("menu")
        }
        note={
          menu === "report"
            ? t("reportWhy")
            : menu === "hide"
              ? t("hideWhy")
              : menu === "delete"
                ? t("deleteWhy")
                : undefined
        }
        items={menuItems}
      />
      {mine ? (
        <CommentEditSheet
          open={editing}
          comment={c}
          onClose={() => setEditing(false)}
          onSaved={(next) => {
            ctx.onReplace({ ...next, replies: c.replies, more_replies: c.more_replies });
            setEditing(false);
          }}
        />
      ) : null}
    </View>
  );
}

/** The author edits her reply (website `CommentEdit`, a sheet on the phone): same rules, checked live. */
function CommentEditSheet({
  open,
  comment,
  onClose,
  onSaved,
}: {
  open: boolean;
  comment: Comment;
  onClose: () => void;
  onSaved: (c: Comment) => void;
}) {
  const t = useTranslations("post.comment");
  const errors = useTranslations("errors.codes");
  const [body, setBody] = useState(comment.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // the sheet opens on the reply as it is now
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setBody(comment.body);
      setError(null);
    }
  }
  const check = useTextCheck(body, open);
  const save = async () => {
    if (busy || !body.trim()) return;
    setBusy(true);
    setError(null);
    try {
      onSaved(await editComment(comment.id, body.trim()));
    } catch (e) {
      setError(
        isApiError(e) && errors.has(e.code as never) ? errors(e.code as never) : t("failed"),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("edit")}
      testID="comment-edit"
      footer={
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button variant="subtle" label={t("cancel")} onPress={onClose} />
          <Button
            testID="comment-edit-save"
            style={{ flex: 1 }}
            block
            label={t("save")}
            loading={busy}
            disabled={busy || !body.trim() || (check !== null && !check.allowed)}
            onPress={() => void save()}
          />
        </View>
      }
    >
      <Input
        testID="comment-edit-body"
        value={body}
        onChangeText={(v) => setBody(v.slice(0, BODY_MAX))}
        multiline
        autoFocus
        accessibilityLabel={t("edit")}
      />
      <TextCheckLine check={check} text={body} onLeave={onClose} />
      {error ? (
        <Text size={12.5} tone="redText" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </Sheet>
  );
}
