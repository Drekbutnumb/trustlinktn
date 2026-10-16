import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { Icon, Text, tick, useToast } from "@/components/ui";
import { isApiError } from "@/lib/api";
import { useLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import {
  getComment,
  hideComment,
  pinComment,
  reactComment,
  report,
  translate,
  type Comment,
  type Post,
  type Sort,
} from "../api";
import { countWith, nameOf } from "../data";
import { isMeToo, looksForeign, REPORT_REASONS, tagsOf, type Tag as TagCode } from "../post/rules";
import { CLAIM_TAB } from "./ComposerSheet";
import { DashedNote, FlatAction, Mark, MenuSheet, Picture, Tag, usePageAgo } from "./parts";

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
  /** The comment changed (pinned, hidden, its replies loaded). */
  onReplace: (c: Comment) => void;
  onAccept: (commentId: string | null) => Promise<void>;
}

/**
 * One comment and its replies (website `CommentItem`): who, the facts it says, Utile / Répondre /
 * Traduire / Accepter, and the "…" sheet (report with a reason; pin or hide for the animateur).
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
  const [upvoted, setUpvoted] = useState(c.viewer.upvoted);
  const [menu, setMenu] = useState<null | "menu" | "report" | "hide">(null);
  const [tr, setTr] = useState<string | null | undefined>(undefined);
  const { post } = ctx;

  if (c.status === "hidden" || c.status === "removed" || !c.author) {
    return <DashedNote>{t("hidden")}</DashedNote>;
  }

  const name = nameOf(c.author);
  const store = c.author.kind === "store";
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
  const canAccept =
    post.kind === "question" && post.viewer.is_author && !c.viewer.is_author && c.depth === 0;
  const fail = (e: unknown) =>
    toast.show(
      isApiError(e) && errors.has(e.code as never) ? errors(e.code as never) : t("failed"),
      "error",
    );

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

  const menuItems =
    menu === "menu"
      ? [
          {
            key: "report",
            icon: "flag" as const,
            label: t("report"),
            onPress: () => setMenu("report"),
          },
          ...(ctx.isAnimateur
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
      : REPORT_REASONS.map((r) => ({
          key: `reason-${r}`,
          label: t(`reasons.${r}`),
          onPress: async () => {
            const hiding = menu === "hide";
            setMenu(null);
            const run = hiding ? hideComment(c.id, r) : report("comment", c.id, r);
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
          <Text weight={700} size={13.5} tone={store ? "seller" : "text"} numberOfLines={1}>
            {name}
          </Text>
          {tags.map((tag) => (
            <Tag key={tag} tone={TAG_TONE[tag]} label={t(`tags.${tag}`)} />
          ))}
          <Text face="mono" size={11.5} tone="muted">
            {ago(c.created_at, ctx.now)}
          </Text>
        </View>
        {ctx.signedIn && !c.viewer.is_author ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("menu")}
            onPress={() => setMenu("menu")}
            hitSlop={8}
            style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="more" size={16} tone="muted" />
          </Pressable>
        ) : null}
      </View>

      <Text size={14.5} lineHeight={22}>
        {c.body}
      </Text>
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
      {c.media.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {c.media.map((m) => (
            <Picture key={m.id} url={m.thumb_url ?? m.url} masked={m.check?.state === "masked"} />
          ))}
        </View>
      ) : null}
      {meToo ? (
        <Text size={12.5} tone="muted" testID="me-too">
          {t("meToo")}{" "}
          <Text
            size={12.5}
            weight={700}
            onPress={() => router.push(CLAIM_TAB as Href)}
            accessibilityRole="link"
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
          disabled={!ctx.signedIn || c.viewer.is_author}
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
        title={menu === "menu" ? t("menu") : menu === "report" ? t("report") : t("hide")}
        note={menu === "report" ? t("reportWhy") : menu === "hide" ? t("hideWhy") : undefined}
        items={menuItems}
      />
    </View>
  );
}
