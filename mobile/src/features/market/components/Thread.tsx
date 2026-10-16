/**
 * A product's thread (the website's Thread.tsx, decision "Marché v3"): comments, questions and
 * buyers' words in one list, filters Tous / Questions / Acheteurs, "les plus utiles / les plus
 * récents". The store answers in its colour. A message asking to pay first stays, with a warning
 * under it; comments never change a store's level. On the phone, writing opens a sheet.
 */
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { Button, Icon, Input, Pill, SectionLabel, Sheet, Text, tick } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { addComment, getComments, reactComment, type Comment } from "../api";
import {
  COMMENT_KINDS,
  COMMENT_MAX,
  THREAD_FILTERS,
  THREAD_SORTS,
  type CommentKind,
  type ThreadFilter,
  type ThreadSort,
} from "../data";
import { withAlpha } from "../logic";

export function Thread({
  productId,
  signedIn,
  isOwner,
  publicQuestions = true,
}: {
  productId: string;
  signedIn: boolean;
  isOwner: boolean;
  /** The store takes questions privately: only the store writes here. */
  publicQuestions?: boolean;
}) {
  const t = useTranslations("market.thread");
  const errors = useTranslations("errors.codes");
  const theme = useTheme();
  const [filter, setFilter] = useState<ThreadFilter>("all");
  const [sort, setSort] = useState<ThreadSort>("best");
  const [items, setItems] = useState<Comment[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loaded, setLoaded] = useState("");
  const [composing, setComposing] = useState(false);
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<CommentKind>("question");
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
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
      setComposing(false);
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
    if (!cursor || moreBusy) return;
    setMoreBusy(true);
    const page = await getComments(productId, filter, sort, cursor).catch(() => null);
    setMoreBusy(false);
    if (!page) return;
    setItems((prev) => [...prev, ...page.items]);
    setCursor(page.next_cursor ?? null);
  };

  const placeholder = isOwner ? t("placeholderStore") : t("placeholder");

  return (
    <View style={{ gap: 12 }} testID="product-thread">
      <SectionLabel>{t("title")}</SectionLabel>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        {THREAD_FILTERS.map((f) => (
          <Pill key={f} label={t(`filters.${f}`)} on={filter === f} onPress={() => setFilter(f)} />
        ))}
        <View style={{ width: 1, marginHorizontal: 4, backgroundColor: theme.colors.line }} />
        {THREAD_SORTS.map((s) => (
          <Pill key={s} label={t(`sorts.${s}`)} on={sort === s} onPress={() => setSort(s)} />
        ))}
      </ScrollView>

      {signedIn && !publicQuestions && !isOwner ? (
        <Text size={13} tone="muted" testID="questions-private">
          {t("private")}
        </Text>
      ) : signedIn ? (
        <Pressable
          testID="thread-input"
          accessibilityRole="button"
          accessibilityLabel={placeholder}
          onPress={() => {
            setReplyTo(null);
            setError(null);
            setComposing(true);
          }}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            minHeight: 48,
            paddingHorizontal: 12,
            borderWidth: 1,
            borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
            borderRadius: theme.radii.md,
            backgroundColor: theme.colors.input,
          })}
        >
          <Icon name="message" size={16} tone="muted" />
          <Text size={14} tone="faint" numberOfLines={1} style={{ flex: 1 }}>
            {body.trim() ? body : placeholder}
          </Text>
        </Pressable>
      ) : (
        <Pressable
          accessibilityRole="link"
          hitSlop={{ top: 12, bottom: 12 }}
          onPress={() => router.push(ROUTES.signIn as Href)}
        >
          <Text size={13} tone="muted" style={{ textDecorationLine: "underline" }}>
            {t("signIn")}
          </Text>
        </Pressable>
      )}

      {loaded !== key ? null : items.length === 0 ? (
        <Text size={13} tone="muted">
          {t("empty")}
        </Text>
      ) : (
        <View style={{ gap: 8 }}>
          {items.map((c) => (
            <Message
              key={c.id}
              comment={c}
              signedIn={signedIn}
              onReply={(target) => {
                setReplyTo(target);
                setError(null);
                setComposing(true);
              }}
            />
          ))}
        </View>
      )}
      {cursor ? (
        <Button
          label={t("more")}
          variant="secondary"
          size="sm"
          loading={moreBusy}
          onPress={() => void more()}
        />
      ) : null}

      <Sheet
        open={composing}
        onClose={() => setComposing(false)}
        title={replyTo ? t("replyingTo", { name: replyTo.author?.display_name ?? "" }) : t("title")}
        footer={
          <Button
            testID="thread-send"
            label={t("send")}
            block
            size="lg"
            loading={busy}
            disabled={!body.trim()}
            onPress={() => void send()}
          />
        }
      >
        {replyTo ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={12}
            onPress={() => setReplyTo(null)}
            style={{ alignSelf: "flex-start" }}
          >
            <Text size={13} weight={700} style={{ textDecorationLine: "underline" }}>
              {t("cancel")}
            </Text>
          </Pressable>
        ) : !isOwner ? (
          <View accessibilityLabel={t("kindAria")} style={{ flexDirection: "row", gap: 6 }}>
            {COMMENT_KINDS.map((k) => (
              <Pill key={k} label={t(`kinds.${k}`)} on={kind === k} onPress={() => setKind(k)} />
            ))}
          </View>
        ) : null}
        <Input
          value={body}
          onChangeText={(s) => setBody(s.slice(0, COMMENT_MAX))}
          placeholder={placeholder}
          accessibilityLabel={placeholder}
          multiline
          autoFocus
          maxLength={COMMENT_MAX}
          error={error}
          hint={`${body.length} / ${COMMENT_MAX}`}
        />
      </Sheet>
    </View>
  );
}

function Message({
  comment,
  signedIn,
  onReply,
  nested = false,
}: {
  comment: Comment;
  signedIn: boolean;
  onReply: (target: Comment) => void;
  nested?: boolean;
}) {
  const t = useTranslations("market.thread");
  const format = useFormatter();
  const theme = useTheme();
  const [upvoted, setUpvoted] = useState(comment.viewer.upvoted);
  const store = comment.author?.kind === "store";
  const author = comment.author?.display_name ?? "";
  const n = comment.counts.upvotes + (upvoted ? 1 : 0) - (comment.viewer.upvoted ? 1 : 0);
  if (comment.status !== "visible")
    return (
      <View
        style={{
          borderWidth: 1,
          borderStyle: "dashed",
          borderColor: theme.colors.line,
          borderRadius: theme.radii.md,
          paddingHorizontal: 12,
          paddingVertical: 8,
        }}
      >
        <Text size={12.5} tone="muted">
          {t("hidden")}
        </Text>
      </View>
    );
  const canVote = signedIn && !comment.viewer.is_author;
  return (
    <View
      testID="thread-message"
      style={{
        borderWidth: 1,
        borderColor: store ? withAlpha(theme.colors.seller, 0.6) : theme.colors.line,
        borderRadius: theme.radii.md,
        paddingHorizontal: 12,
        paddingVertical: 9,
        gap: 4,
      }}
    >
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <Text size={13} weight={700} tone={store ? "seller" : "text"}>
          {store ? author : `@${author.replace(/^@/, "")}`}
        </Text>
        {comment.kind === "question" ? (
          <View
            style={{
              borderWidth: 1,
              borderColor: theme.colors.line,
              borderRadius: theme.radii.xs,
              paddingHorizontal: 6,
            }}
          >
            <Text size={11} weight={700} tone="muted">
              {t("kinds.question")}
            </Text>
          </View>
        ) : null}
        <Text face="mono" size={11} tone="muted">
          {format.dateTime(new Date(comment.created_at), {
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </Text>
      </View>
      <Text size={14.5}>{comment.body}</Text>
      {comment.warning === "pay_first" ? (
        <View
          testID="pay-first"
          accessibilityRole="alert"
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            gap: 6,
            borderRadius: theme.radii.xs,
            backgroundColor: theme.colors.warnBg,
            paddingHorizontal: 8,
            paddingVertical: 5,
          }}
        >
          <View style={{ paddingTop: 2 }}>
            <Icon name="alert" size={13} tone="warnText" />
          </View>
          <Text size={12.5} tone="warnText" style={{ flex: 1 }}>
            {t("payFirst")}
          </Text>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <Pressable
          accessibilityRole="button"
          aria-selected={upvoted}
          aria-disabled={!canVote}
          disabled={!canVote}
          hitSlop={6}
          onPress={async () => {
            tick();
            setUpvoted(!upvoted);
            await reactComment(comment.id, !upvoted).catch(() => setUpvoted(upvoted));
          }}
          style={{
            minHeight: 36,
            justifyContent: "center",
            paddingHorizontal: 6,
            opacity: canVote ? 1 : 0.6,
          }}
        >
          <Text size={12.5} weight={700} tone={upvoted ? "green" : "textSoft"}>
            {t("useful", { n })}
          </Text>
        </Pressable>
        {signedIn && !comment.parent_id && !nested ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={6}
            onPress={() => onReply(comment)}
            style={{ minHeight: 36, justifyContent: "center", paddingHorizontal: 6 }}
          >
            <Text size={12.5} weight={700} tone="textSoft">
              {t("reply")}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {(comment.replies ?? []).length > 0 ? (
        <View
          style={{
            gap: 8,
            borderStartWidth: 2,
            borderStartColor: theme.colors.line2,
            paddingStart: 10,
          }}
        >
          {(comment.replies ?? []).map((r) => (
            <Message key={r.id} comment={r} signedIn={signedIn} onReply={onReply} nested />
          ))}
        </View>
      ) : null}
    </View>
  );
}
