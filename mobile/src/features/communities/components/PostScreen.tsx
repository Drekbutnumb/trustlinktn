import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { SharedProduct } from "@/components/brand";
import {
  Button,
  Card,
  EmptyState,
  Header,
  Icon,
  Input,
  Pill,
  Screen,
  SectionLabel,
  Sheet,
  Skeleton,
  Text,
  tick,
  Title,
  useToast,
} from "@/components/ui";
import { isApiError, useMe } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { postHref, ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  acceptAnswer,
  deletePost,
  editPost,
  followCommunity,
  followPost,
  getComments,
  getCommunity,
  getPost,
  getRelated,
  reactPost,
  report,
  type Comment,
  type Community,
  type Post,
  type PostCard,
  type Sort,
} from "../api";
import {
  addReply,
  citableOf,
  COUNT_LINES,
  countWith,
  editChanges,
  GOOD_LINES,
  markAccepted,
  nameOf,
  namesOf,
  postBadge,
  replaceComment,
  RULES,
  SORTS,
  splitPinned,
} from "../data";
import { useReportReasons, useTextCheck } from "../hooks";
import { peopleOf } from "../post/rules";
import { CommentItem, type PostCtx } from "./CommentItem";
import { AuthorName, EditedMark, StoreMentions, TextCheckLine } from "./community-parts";
import {
  copyPostLink,
  FlatAction,
  Mark,
  MenuSheet,
  Picture,
  sharePost,
  Tag,
  usePageAgo,
  type MenuItem,
} from "./parts";
import { ReplySheet } from "./ReplySheet";
import { SharedDispute } from "./SharedDispute";

/**
 * One community post (website `PostScreen`, drawing post-desktop) on the phone: the post, its
 * answers (best or newest first, replies under each), then what counts, the community and its
 * rules, and the posts around it. "Répondre" stays at the bottom and opens the reply sheet; the "…"
 * of the post reports it (a reason, never free blame), copies or shares its link; its author edits
 * it (a sheet, also opened by `?edit=1` from the feed's "Modifier") or deletes it.
 */
export function PostScreen({ id }: { id: string }) {
  const t = useTranslations("post");
  const tCommon = useTranslations("common.actions");
  const theme = useTheme();
  const { me } = useMe();
  const auth = useAuth();
  const ready = !auth.isRestoring;
  const who = auth.isSignedIn;
  // "Modifier" in the feed's menu opens the page with `?edit=1` (only the author gets the sheet)
  const params = useLocalSearchParams<{ edit?: string }>();
  const [editing, setEditing] = useState(params.edit === "1");
  const [deleted, setDeleted] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [post, setPost] = useState<Post | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [community, setCommunity] = useState<Community | null>(null);
  const [related, setRelated] = useState<PostCard[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>("best");
  const [loaded, setLoaded] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [replyTo, setReplyTo] = useState<{ parent: Comment | null } | null>(null);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    getPost(id, controller.signal).then(
      (p) => {
        setFailed(null);
        setPost(p);
        setRefreshing(false);
        getCommunity(p.community.slug, controller.signal).then(setCommunity, () => undefined);
        getRelated(p.community.slug, controller.signal).then(
          (items) => setRelated(items.filter((x) => x.id !== p.id).slice(0, 3)),
          () => undefined,
        );
      },
      (e: unknown) => {
        if (controller.signal.aborted) return;
        setRefreshing(false);
        setFailed(isApiError(e) ? e.code : "error");
      },
    );
    return () => controller.abort();
  }, [id, ready, who, attempt]);

  const key = `${id}:${sort}:${who}:${attempt}`;
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    getComments(id, sort, null, controller.signal).then(
      (page) => {
        setComments(page.items);
        setCursor(page.next_cursor ?? null);
        setLoaded(key);
      },
      () => setLoaded(key),
    );
    return () => controller.abort();
  }, [id, sort, key, ready]);

  const more = async () => {
    if (!cursor) return;
    const page = await getComments(id, sort, cursor).catch(() => null);
    if (!page) return;
    setComments((prev) => [...prev, ...page.items]);
    setCursor(page.next_cursor ?? null);
  };

  const onPosted = useCallback((c: Comment) => {
    setComments((prev) => addReply(prev, c));
    setPost((p) => (p ? { ...p, counts: { ...p.counts, comments: p.counts.comments + 1 } } : p));
  }, []);

  if (failed) {
    return (
      <Screen edges={["top", "bottom"]} testID="post-screen">
        <Header
          back
          backLabel={t("back")}
          fallback="/communities"
          title={t("title")}
          titleSize={22}
        />
        <EmptyState
          icon="info"
          title={failed === "post_not_found" ? t("missing") : t("failed")}
          action={
            failed === "post_not_found" ? undefined : (
              <Button
                variant="secondary"
                label={tCommon("retry")}
                onPress={() => {
                  setFailed(null);
                  setAttempt((n) => n + 1);
                }}
              />
            )
          }
        />
      </Screen>
    );
  }

  if (!post) {
    return (
      <Screen edges={["top", "bottom"]} testID="post-screen">
        <Header
          back
          backLabel={t("back")}
          fallback="/communities"
          title={t("title")}
          titleSize={22}
        />
        <Skeleton height={260} radius={theme.radii.xl} />
        <Skeleton height={90} radius={theme.radii.lg} />
      </Screen>
    );
  }

  const signedIn = me !== null;
  const myName = me ? `@${(me.nickname ?? me.display_name ?? "").replace(/^@/, "")}` : "";
  const join = async (on: boolean) => {
    if (!community) return;
    tick();
    const was = community;
    setCommunity({ ...was, viewer: { ...was.viewer, following: on } });
    await followCommunity(post.community.slug, on).catch(() => setCommunity(was));
  };
  const animateurs = (community?.animateurs ?? []).map((a) => a.nickname.replace(/^@/, ""));
  const { pinned, rest } = splitPinned(comments);
  const people = peopleOf(post.author.display_name, namesOf(comments));
  // the "@" of the reply sheet cites names already on the page, never a suggestion of anyone else
  const citable = citableOf(post, animateurs, me?.nickname ?? "");

  if (deleted) {
    return (
      <Screen edges={["top", "bottom"]} testID="post-screen">
        <Header
          back
          backLabel={t("back")}
          fallback="/communities"
          title={t("title")}
          titleSize={22}
        />
        <View
          testID="post-deleted"
          accessibilityRole="alert"
          style={{
            gap: 12,
            paddingHorizontal: 18,
            paddingVertical: 22,
            borderRadius: theme.radii.xl,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: theme.colors.lineHi,
          }}
        >
          <Text size={14} tone="muted">
            {t("own.deleted")}
          </Text>
          <Button
            variant="secondary"
            label={`${t("own.back")} ›`}
            style={{ alignSelf: "flex-start" }}
            onPress={() => router.replace(ROUTES.communities as Href)}
          />
        </View>
      </Screen>
    );
  }

  const ctx: PostCtx = {
    post,
    animateurs,
    isAnimateur: community?.viewer.is_animateur ?? false,
    signedIn,
    now,
    sort,
    onReply: (c) => setReplyTo({ parent: c }),
    onReplace: (c) => setComments((prev) => replaceComment(prev, c)),
    onAccept: async (commentId) => {
      const next = await acceptAnswer(post.id, commentId).catch(() => null);
      if (next) {
        setPost(next);
        setComments((prev) => markAccepted(prev, next.accepted_comment_id));
      }
    },
  };

  return (
    <Screen
      edges={["top", "bottom"]}
      testID="post-screen"
      onRefresh={() => {
        setRefreshing(true);
        setNow(Date.now());
        setAttempt((n) => n + 1);
      }}
      refreshing={refreshing}
      footer={
        signedIn ? (
          <Pressable
            testID="reply-open"
            accessibilityRole="button"
            accessibilityLabel={t("composer.placeholder", { me: myName })}
            onPress={() => setReplyTo({ parent: null })}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              minHeight: 48,
              paddingHorizontal: 10,
              borderRadius: theme.radii.md,
              borderWidth: 1,
              borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
              backgroundColor: theme.colors.input,
            })}
          >
            <Mark name={myName} me size={30} />
            <Text tone="faint" size={14.5} numberOfLines={1} style={{ flex: 1 }}>
              {t("composer.placeholder", { me: myName })}
            </Text>
            <Text weight={700} size={13.5}>
              {t("composer.send")}
            </Text>
          </Pressable>
        ) : (
          <Button
            block
            label={t("signInToReply")}
            onPress={() =>
              router.push(`${ROUTES.signIn}?next=${encodeURIComponent(postHref(post.id))}` as Href)
            }
          />
        )
      }
    >
      <Header
        back
        backLabel={t("back")}
        fallback="/communities"
        title={t("title")}
        titleSize={22}
        sub={
          <Text size={13} tone="muted" numberOfLines={1}>
            {t("in")}{" "}
            <Text size={13} weight={700}>
              #{post.community.name}
            </Text>
          </Text>
        }
        end={
          signedIn && community ? (
            <Button
              testID="post-join"
              size="sm"
              variant={community.viewer.following ? "subtle" : "outline"}
              label={community.viewer.following ? t("member") : t("join")}
              onPress={() => void join(!community.viewer.following)}
            />
          ) : null
        }
      />

      <Card padded={false} testID="post">
        <PostHead
          post={post}
          now={now}
          signedIn={signedIn}
          onEdit={() => setEditing(true)}
          onDeleted={() => setDeleted(true)}
        />
        <View style={{ paddingHorizontal: 14, paddingBottom: 6, gap: 10 }}>
          {post.title ? (
            <Title size={23} style={{ marginTop: 14 }}>
              {post.title}
            </Title>
          ) : null}
          {post.body ? (
            <Text
              size={post.title ? 15.5 : 19}
              lineHeight={post.title ? 25 : 28}
              tone={post.title ? "textSoft" : "text"}
            >
              {post.body}
            </Text>
          ) : null}
          <StoreMentions mentions={post.mentions} />
          {post.shared_product ? <SharedProduct shared={post.shared_product} /> : null}
          {post.price ? (
            <Text face="mono" weight={700} size={15}>
              {post.price} {post.currency}
            </Text>
          ) : null}
          {post.media.length > 0 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {post.media.map((m) => (
                <Picture key={m.id} url={m.thumb_url ?? m.url} width={150} height={110} />
              ))}
            </View>
          ) : null}
          {post.shared_dispute ? <SharedDispute shared={post.shared_dispute} /> : null}
          {pinned.map((c) => (
            <CommentItem key={c.id} comment={c} ctx={ctx} boxed />
          ))}
          <PostActions post={post} people={people} signedIn={signedIn} />
        </View>
      </Card>

      <View style={{ gap: 10 }} testID="comments">
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingBottom: 8,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.line2,
          }}
        >
          <Title size={19} style={{ flex: 1 }}>
            {post.shared_dispute
              ? t("comments.titleShared", { n: post.counts.comments })
              : t("comments.title", { n: post.counts.comments })}
          </Title>
          {SORTS.map((s) => (
            <Pill
              key={s}
              size="sm"
              label={t(`comments.sort.${s}`)}
              on={sort === s}
              onPress={() => setSort(s)}
            />
          ))}
        </View>
        {loaded !== key ? (
          <Skeleton height={90} radius={theme.radii.lg} />
        ) : rest.length === 0 && pinned.length === 0 ? (
          <View
            testID="comments-empty"
            style={{
              paddingVertical: 30,
              paddingHorizontal: 20,
              borderRadius: theme.radii.xl,
              borderWidth: 1,
              borderStyle: "dashed",
              borderColor: theme.colors.lineHi,
            }}
          >
            <Text size={14.5} tone="muted" align="center">
              {t("comments.empty")}
            </Text>
          </View>
        ) : (
          rest.map((c) => <CommentItem key={c.id} comment={c} ctx={ctx} />)
        )}
        {cursor ? (
          <Button
            variant="secondary"
            style={{ alignSelf: "center" }}
            label={t("comments.more")}
            onPress={() => void more()}
          />
        ) : null}
      </View>

      <Aside
        post={post}
        community={community}
        related={related}
        people={people}
        signedIn={signedIn}
        now={now}
      />
      {signedIn ? (
        <ReplySheet
          open={replyTo !== null}
          onClose={() => setReplyTo(null)}
          postId={post.id}
          parent={replyTo?.parent ?? null}
          me={myName}
          citable={citable}
          onPosted={onPosted}
        />
      ) : null}
      {post.viewer.is_author && post.status === "visible" ? (
        <PostEditSheet
          open={editing}
          post={post}
          onClose={() => setEditing(false)}
          onSaved={(next) => {
            setPost(next);
            setEditing(false);
          }}
        />
      ) : null}
    </Screen>
  );
}

function PostHead({
  post,
  now,
  signedIn,
  onEdit,
  onDeleted,
}: {
  post: Post;
  now: number;
  signedIn: boolean;
  onEdit: () => void;
  onDeleted: () => void;
}) {
  const t = useTranslations("post");
  const tc = useTranslations("post.comment");
  const theme = useTheme();
  const toast = useToast();
  const ago = usePageAgo();
  const reasons = useReportReasons();
  const [menu, setMenu] = useState<null | "menu" | "report" | "delete">(null);
  const isStore = post.author.kind === "store";
  const badge = postBadge(post);
  const role = post.shared_dispute?.poster_role;
  const mine = signedIn && post.viewer.is_author;
  const items: MenuItem[] =
    menu === "report"
      ? reasons.map((r) => ({
          key: `reason-${r.code}`,
          label: r.label,
          onPress: async () => {
            setMenu(null);
            await report("post", post.id, r.code).then(
              () => toast.show(tc("reported"), "success"),
              () => toast.show(tc("failed"), "error"),
            );
          },
        }))
      : menu === "delete"
        ? [
            {
              key: "delete-confirm",
              testID: "post-delete-confirm",
              icon: "close" as const,
              danger: true,
              label: t("own.deleteConfirm"),
              onPress: async () => {
                setMenu(null);
                await deletePost(post.id).then(onDeleted, () => toast.show(tc("failed"), "error"));
              },
            },
            {
              key: "keep",
              icon: "arrowLeft" as const,
              label: t("own.keep"),
              onPress: () => setMenu("menu"),
            },
          ]
        : [
            ...(mine && post.status === "visible"
              ? [
                  {
                    key: "edit",
                    icon: "pencil" as const,
                    label: t("own.edit"),
                    onPress: () => {
                      setMenu(null);
                      onEdit();
                    },
                  },
                ]
              : []),
            ...(mine
              ? [
                  {
                    key: "delete",
                    icon: "close" as const,
                    label: t("own.delete"),
                    onPress: () => setMenu("delete"),
                  },
                ]
              : []),
            ...(signedIn && !post.viewer.is_author
              ? [
                  {
                    key: "report",
                    icon: "flag" as const,
                    label: tc("report"),
                    onPress: () => setMenu("report"),
                  },
                ]
              : []),
            {
              key: "copy",
              icon: "copy" as const,
              label: t("copyLink"),
              onPress: async () => {
                setMenu(null);
                await copyPostLink(post.id).then(
                  () => toast.show(t("linkCopied"), "success"),
                  () => undefined,
                );
              },
            },
            {
              key: "share",
              icon: "share" as const,
              label: t("actions.share"),
              onPress: async () => {
                setMenu(null);
                const out = await sharePost(post.id, post.title || post.body_preview);
                if (out === "copied") toast.show(t("linkCopied"), "success");
              },
            },
          ];
  return (
    <View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingStart: 14,
          paddingEnd: 10,
          paddingVertical: 8,
          backgroundColor: theme.colors.bandHead,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.line2,
        }}
      >
        <Text caps size={10.5} weight={600}>
          {t("kicker")}
        </Text>
        <Text caps size={10.5} weight={600} tone="text" numberOfLines={1} style={{ flexShrink: 1 }}>
          · #{post.community.name}
        </Text>
        <Text face="mono" size={11.5} tone="faint">
          · {ago(post.created_at, now)}
        </Text>
        <EditedMark at={post.edited_at} />
        <View style={{ flex: 1 }} />
        {badge ? (
          <View
            testID="post-badge"
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              height: 24,
              paddingHorizontal: 7,
              borderRadius: theme.radii.xs,
              borderWidth: 1,
              borderColor: badge === "accepted" ? theme.colors.okLine : theme.colors.lineHi,
              flexShrink: 1,
            }}
          >
            {badge === "shared" || badge === "accepted" ? (
              <Icon
                name={badge === "shared" ? "clipboard" : "check"}
                size={12}
                tone={badge === "accepted" ? "green" : "text"}
              />
            ) : null}
            <Text
              size={11}
              weight={700}
              tone={badge === "accepted" ? "green" : "text"}
              numberOfLines={1}
            >
              {t(`badge.${badge}`)}
            </Text>
          </View>
        ) : null}
      </View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          paddingHorizontal: 14,
          paddingTop: 14,
        }}
      >
        <Mark
          name={post.author.display_name}
          store={isStore}
          me={post.viewer.is_author && !isStore}
          size={42}
          ring={isStore ? "seller" : "buyer"}
        />
        <View style={{ flex: 1, gap: 3 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            <AuthorName
              author={post.author}
              label={nameOf(post.author)}
              size={15.5}
              tone={isStore ? "seller" : "buyer"}
            />
            {role === "reporter" ? <Tag tone="warn" label={t("role.reporter")} /> : null}
            {role === "store" ? <Tag tone="seller" label={t("role.store")} /> : null}
            {post.viewer.is_author ? <Tag tone="red" label={t("yours")} /> : null}
          </View>
          {post.shared_dispute || post.kind === "question" ? (
            <Text size={12.5} tone="muted">
              {post.shared_dispute ? t("sharedLine") : t("asks")}
            </Text>
          ) : null}
        </View>
        <Pressable
          testID="post-menu"
          accessibilityRole="button"
          accessibilityLabel={tc("menu")}
          onPress={() => setMenu("menu")}
          hitSlop={4}
          style={{
            width: 44,
            height: 44,
            alignItems: "center",
            justifyContent: "center",
            alignSelf: "flex-start",
          }}
        >
          <Icon name="more" size={18} tone="muted" />
        </Pressable>
      </View>
      <MenuSheet
        open={menu !== null}
        onClose={() => setMenu(null)}
        title={menu === "report" ? tc("report") : menu === "delete" ? t("own.delete") : tc("menu")}
        note={
          menu === "report" ? tc("reportWhy") : menu === "delete" ? t("own.deleteWhy") : undefined
        }
        items={items}
      />
    </View>
  );
}

/**
 * The author edits her post (website `PostEdit`, a sheet on the phone): the title, the text, the
 * price of a store post; same rules as publishing, checked live. A post hidden by moderators can't
 * be edited (`post_not_editable`).
 */
function PostEditSheet({
  open,
  post,
  onClose,
  onSaved,
}: {
  open: boolean;
  post: Post;
  onClose: () => void;
  onSaved: (p: Post) => void;
}) {
  const t = useTranslations("post.edit");
  const errors = useTranslations("errors.codes");
  const [title, setTitle] = useState(post.title);
  const [body, setBody] = useState(post.body);
  const [price, setPrice] = useState(post.price ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // the sheet opens on the post as it is now
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setTitle(post.title);
      setBody(post.body);
      setPrice(post.price ?? "");
      setError(null);
    }
  }
  const isStorePost = post.kind === "store_post";
  const check = useTextCheck(`${title}\n${body}`, open);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      onSaved(await editPost(post.id, editChanges(post, { title, body, price })));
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
      title={t("title")}
      testID="post-edit"
      footer={
        <View style={{ gap: 6 }}>
          <Text size={12} tone="faint">
            {t("note")}
          </Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button variant="subtle" label={t("cancel")} onPress={onClose} />
            <Button
              testID="post-edit-save"
              style={{ flex: 1 }}
              block
              label={t("save")}
              loading={busy}
              disabled={busy || (check !== null && !check.allowed)}
              onPress={() => void save()}
            />
          </View>
        </View>
      }
    >
      {post.title || !post.shared_dispute ? (
        <Input
          testID="post-edit-title"
          label={t("title")}
          value={title}
          onChangeText={setTitle}
          maxLength={200}
          style={{ fontSize: 17 }}
        />
      ) : null}
      <Input
        testID="post-edit-body"
        label={t("body")}
        value={body}
        onChangeText={setBody}
        multiline
      />
      {isStorePost ? (
        <Input
          testID="post-edit-price"
          label={t("price")}
          value={price}
          onChangeText={setPrice}
          keyboardType="decimal-pad"
          mono
        />
      ) : null}
      <TextCheckLine check={check} title={title} text={`${title}\n${body}`} onLeave={onClose} />
      {error ? (
        <Text size={13} tone="redText" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </Sheet>
  );
}

function PostActions({
  post,
  people,
  signedIn,
}: {
  post: Post;
  people: number;
  signedIn: boolean;
}) {
  const t = useTranslations("post.actions");
  const theme = useTheme();
  const toast = useToast();
  const [upvoted, setUpvoted] = useState(post.viewer.upvoted);
  const [saved, setSaved] = useState(post.viewer.saved);
  const [copied, setCopied] = useState(false);
  const toggle = async (kind: "upvote" | "save", on: boolean, set: (v: boolean) => void) => {
    tick();
    set(on);
    await reactPost(post.id, kind, on).catch(() => set(!on));
  };
  const share = async () => {
    const out = await sharePost(post.id, post.title);
    if (out === "none") return;
    if (out === "copied") {
      setCopied(true);
      toast.show(t("copied"), "success");
    }
    if (signedIn) await reactPost(post.id, "share", true).catch(() => undefined);
  };
  return (
    <View
      style={{
        gap: 6,
        marginTop: 4,
        paddingTop: 6,
        borderTopWidth: 1,
        borderTopColor: theme.colors.line2,
      }}
    >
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
          testID="post-useful"
          icon="check"
          label={t("useful", { n: countWith(post.counts.upvotes, post.viewer.upvoted, upvoted) })}
          on={upvoted}
          disabled={!signedIn || post.viewer.is_author}
          onPress={() => void toggle("upvote", !upvoted, setUpvoted)}
        />
        <FlatAction
          icon="bookmark"
          label={saved ? t("saved") : t("save")}
          on={saved}
          disabled={!signedIn}
          onPress={() => void toggle("save", !saved, setSaved)}
        />
        <FlatAction
          icon="share"
          label={copied ? t("copied") : t("share")}
          onPress={() => void share()}
        />
      </View>
      <Text face="mono" size={12} tone="faint">
        {post.shared_dispute
          ? t("count", { comments: post.counts.comments, people })
          : t("countAnswers", { comments: post.counts.comments, people })}
      </Text>
    </View>
  );
}

function Aside({
  post,
  community,
  related,
  people,
  signedIn,
  now,
}: {
  post: Post;
  community: Community | null;
  related: PostCard[];
  people: number;
  signedIn: boolean;
  now: number;
}) {
  const t = useTranslations("post.aside");
  const theme = useTheme();
  const format = useFormatter();
  const ago = usePageAgo();
  const [following, setFollowing] = useState(post.viewer.following || post.viewer.is_author);
  const [rules, setRules] = useState(false);
  const toggle = async () => {
    tick();
    const next = !following;
    setFollowing(next);
    const out = await followPost(post.id, next).catch(() => null);
    if (out) setFollowing(out.following);
    else setFollowing(!next);
  };
  const lines =
    post.kind === "question"
      ? GOOD_LINES.map((l) => ({ ...l, b: t(`good.${l.key}.b`), text: t(`good.${l.key}.text`) }))
      : COUNT_LINES.map((l) => ({
          ...l,
          b: t(`counts.${l.key}.b`),
          text: t(`counts.${l.key}.text`),
        }));
  return (
    <View style={{ gap: 20 }} testID="post-aside">
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Text caps size={10.5} weight={600} tone="redText" style={{ flex: 1 }}>
            {t("this")}
          </Text>
          <Text face="mono" size={10.5} tone="faint">
            {ago(post.created_at, now)}
          </Text>
        </View>
        <View
          style={{
            flexDirection: "row",
            marginTop: 10,
            borderRadius: theme.radii.tile,
            borderWidth: 1,
            borderColor: theme.colors.line2,
            backgroundColor: theme.colors.input,
            overflow: "hidden",
          }}
        >
          {(
            [
              ["replies", post.counts.comments],
              ["people", people],
              ["useful", post.counts.upvotes],
            ] as const
          ).map(([k, n], i) => (
            <View
              key={k}
              style={{
                flex: 1,
                paddingVertical: 9,
                paddingHorizontal: 11,
                borderStartWidth: i ? 1 : 0,
                borderStartColor: theme.colors.line2,
              }}
            >
              <Text face="display" weight={700} size={20}>
                {format.number(n, { notation: n >= 1000 ? "compact" : "standard" })}
              </Text>
              <Text size={11} tone="muted">
                {t(`stats.${k}`)}
              </Text>
            </View>
          ))}
        </View>
        {signedIn ? (
          <Button
            testID="post-follow"
            block
            icon="bell"
            variant={following ? "subtle" : "outline"}
            label={following ? t("following") : t("follow")}
            style={{ marginTop: 10 }}
            onPress={() => void toggle()}
          />
        ) : null}
        <Text size={11.5} tone="faint" style={{ marginTop: 8 }}>
          {post.viewer.is_author
            ? t("yoursNote")
            : !signedIn
              ? t("followNote")
              : following
                ? t("followingNote")
                : t("offNote")}
        </Text>
      </Card>

      <View style={{ gap: 4 }}>
        <SectionLabel tone="faint">
          {post.kind === "question" ? t("good.k") : t("counts.k")}
        </SectionLabel>
        {lines.map(({ key, ok, b, text }) => (
          <View key={key} style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
            <View
              style={{
                width: 18,
                height: 18,
                marginTop: 1,
                borderRadius: 9,
                borderWidth: 1,
                borderColor: ok ? theme.colors.okLine : theme.colors.lineHi,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name={ok ? "check" : "close"} size={11} tone={ok ? "green" : "muted"} />
            </View>
            <Text size={12.5} style={{ flex: 1 }}>
              <Text size={12.5} weight={700}>
                {b}
              </Text>{" "}
              <Text size={12.5} tone="muted">
                {text}
              </Text>
            </Text>
          </View>
        ))}
        {post.shared_dispute ? (
          <Button
            variant="outline"
            icon="plus"
            label={t("file")}
            style={{ marginTop: 12, borderColor: theme.colors.redLine }}
            onPress={() => router.push(ROUTES.newClaim as Href)}
          />
        ) : null}
      </View>

      {community ? (
        <View style={{ gap: 6 }}>
          <SectionLabel tone="faint">{`#${community.name}`}</SectionLabel>
          {community.description ? (
            <Text size={13} tone="textSoft">
              {community.description}
            </Text>
          ) : null}
          <Text size={12} tone="muted">
            {t("members", {
              n: format.number(community.member_count, {
                notation: community.member_count >= 1000 ? "compact" : "standard",
              }),
            })}
            {(community.animateurs ?? []).length > 0
              ? ` · ${t("animatedBy", { names: (community.animateurs ?? []).map((a) => `@${a.nickname.replace(/^@/, "")}`).join(", ") })}`
              : ""}
          </Text>
          <Pressable
            accessibilityRole="button"
            aria-expanded={rules}
            onPress={() => setRules(!rules)}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              minHeight: 44,
              paddingHorizontal: 8,
              marginHorizontal: -8,
              borderRadius: theme.radii.tile,
              backgroundColor: pressed ? theme.colors.panel2 : "transparent",
            })}
          >
            <Text weight={700} size={13.5} style={{ flex: 1 }}>
              {t("rules.title")}
            </Text>
            <View style={{ transform: [{ rotate: rules ? "180deg" : "0deg" }] }}>
              <Icon name="chevronDown" size={15} />
            </View>
          </Pressable>
          {rules ? (
            <View
              style={{ paddingStart: 12, borderStartWidth: 1, borderStartColor: theme.colors.line }}
            >
              {RULES.map((r, i) => (
                <View key={r} style={{ flexDirection: "row", gap: 10, paddingVertical: 5 }}>
                  <Text face="mono" size={10.5} weight={600} tone="faint" style={{ marginTop: 2 }}>
                    {i + 1}
                  </Text>
                  <Text size={12.5} tone="textSoft" style={{ flex: 1 }}>
                    {t(`rules.${r}`)}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {related.length > 0 ? (
        <View style={{ gap: 4 }}>
          <SectionLabel tone="faint">{t("related")}</SectionLabel>
          {related.map((r) => (
            <Pressable
              key={r.id}
              accessibilityRole="link"
              onPress={() => router.push(postHref(r.id) as Href)}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "flex-start",
                gap: 10,
                padding: 8,
                marginHorizontal: -8,
                borderRadius: theme.radii.tile,
                backgroundColor: pressed ? theme.colors.panel2 : "transparent",
              })}
            >
              <View
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: theme.radii.pill,
                  borderWidth: 1,
                  borderColor: theme.colors.line2,
                  backgroundColor: theme.colors.input,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  face="mono"
                  weight={600}
                  size={13}
                  tone={r.counts.comments ? "text" : "faint"}
                >
                  {r.counts.comments}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text weight={600} size={13} numberOfLines={2}>
                  {r.title || r.body_preview}
                </Text>
                <Text size={11.5} tone="muted">
                  {r.shared_dispute
                    ? t("relatedMeta.comments", { n: r.counts.comments })
                    : t("relatedMeta.answers", { n: r.counts.comments })}
                  {r.has_accepted_answer ? ` · ${t("relatedMeta.accepted")}` : ""}
                  {r.shared_dispute ? ` · ${t("relatedMeta.shared")}` : ""}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}
