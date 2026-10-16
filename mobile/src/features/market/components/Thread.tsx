/**
 * A product's thread (the website's Thread.tsx, decision "Marché v3"): comments, questions and
 * buyers' words in one list, filters Tous / Questions / Acheteurs, "les plus utiles / les plus
 * récents". The store answers in its colour; a buyer who received the product says so ("a
 * commandé · reçue le …"). A message asking to pay first stays, with a warning under it; comments
 * never change a store's level. The author edits or deletes their own message; others report it.
 * On the phone, writing and editing open a sheet.
 */
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { Button, Icon, Input, Pill, SectionLabel, Sheet, Text, tick } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { profileHref, ROUTES, storeHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  addComment,
  deleteComment,
  editComment,
  getComments,
  reactComment,
  type Comment,
} from "../api";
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
import { ReportSheet } from "./Report";

/** What the composer sheet does: a new message, a reply, or an edit of my own. */
type Compose = { mode: "new" } | { mode: "reply"; to: Comment } | { mode: "edit"; of: Comment };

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
  const [compose, setCompose] = useState<Compose | null>(null);
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<CommentKind>("question");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [reporting, setReporting] = useState<Comment | null>(null);
  // reported from here (the API says so for the earlier ones: `viewer.reported`)
  const [reported, setReported] = useState<string[]>([]);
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

  const failText = (e: unknown) =>
    e instanceof ApiError && errors.has(e.code as never) ? errors(e.code as never) : t("failed");

  /** A comment changed (edited, deleted): in place, a reply inside its comment. */
  const replace = (next: Comment) =>
    setItems((prev) =>
      prev.map((x) =>
        x.id === next.id
          ? { ...next, replies: next.replies?.length ? next.replies : x.replies }
          : { ...x, replies: (x.replies ?? []).map((r) => (r.id === next.id ? next : r)) },
      ),
    );

  const open = (next: Compose) => {
    setError(null);
    setBody(next.mode === "edit" ? next.of.body : next.mode === "new" ? body : "");
    setCompose(next);
  };

  /** Closing keeps a new message's draft; a reply or an edit starts again next time. */
  const close = () => {
    if (compose && compose.mode !== "new") setBody("");
    setCompose(null);
  };

  const send = async () => {
    if (!compose || !body.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (compose.mode === "edit") {
        const next = await editComment(compose.of.id, body.trim());
        replace({ ...next, replies: compose.of.replies });
      } else {
        const c = await addComment(productId, {
          body: body.trim(),
          kind: compose.mode === "reply" ? "comment" : kind,
          parent_id: compose.mode === "reply" ? compose.to.id : null,
        });
        if (compose.mode === "reply") {
          const to = compose.to.id;
          setItems((prev) =>
            prev.map((x) => (x.id === to ? { ...x, replies: [...(x.replies ?? []), c] } : x)),
          );
        } else setItems((prev) => [c, ...prev]);
      }
      setBody("");
      setCompose(null);
    } catch (e) {
      setError(failText(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (c: Comment): Promise<string | null> => {
    try {
      await deleteComment(c.id);
      replace({ ...c, status: "removed", body: "", author: null });
      return null;
    } catch (e) {
      return failText(e);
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
  const sheetTitle =
    compose?.mode === "reply"
      ? t("replyingTo", { name: compose.to.author?.display_name ?? "" })
      : compose?.mode === "edit"
        ? t("editAria")
        : t("title");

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
          onPress={() => open({ mode: "new" })}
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
            {compose === null && body.trim() ? body : placeholder}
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
              reported={reported}
              onReply={(to) => open({ mode: "reply", to })}
              onEdit={(of) => open({ mode: "edit", of })}
              onDelete={remove}
              onReport={setReporting}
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
        open={compose !== null}
        onClose={close}
        title={sheetTitle}
        footer={
          <Button
            testID="thread-send"
            label={compose?.mode === "edit" ? t("save") : t("send")}
            block
            size="lg"
            loading={busy}
            disabled={!body.trim()}
            onPress={() => void send()}
          />
        }
      >
        {compose?.mode === "reply" || compose?.mode === "edit" ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={12}
            onPress={close}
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
          testID={compose?.mode === "edit" ? "thread-edit-input" : undefined}
          value={body}
          onChangeText={(s) => setBody(s.slice(0, COMMENT_MAX))}
          placeholder={placeholder}
          accessibilityLabel={compose?.mode === "edit" ? t("editAria") : placeholder}
          multiline
          autoFocus
          maxLength={COMMENT_MAX}
          error={error}
          hint={`${body.length} / ${COMMENT_MAX}`}
        />
      </Sheet>
      <ReportSheet
        open={reporting !== null}
        title={t("report")}
        targetType="pcomment"
        targetId={reporting?.id ?? ""}
        onClose={() => setReporting(null)}
        onDone={() => {
          const id = reporting?.id;
          if (id) setReported((prev) => [...prev, id]);
        }}
      />
    </View>
  );
}

/** A small action under a message ("Utile · 3", "Répondre", "Modifier"…). */
function Act({
  label,
  onPress,
  tone = "textSoft",
  disabled = false,
  on,
  testID,
}: {
  label: string;
  onPress: () => void;
  tone?: "textSoft" | "muted" | "green" | "redText";
  disabled?: boolean;
  on?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      aria-selected={on}
      aria-disabled={disabled}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={{
        minHeight: 36,
        justifyContent: "center",
        paddingHorizontal: 6,
        opacity: disabled ? 0.6 : 1,
      }}
    >
      <Text size={12.5} weight={700} tone={tone}>
        {label}
      </Text>
    </Pressable>
  );
}

function Message({
  comment,
  signedIn,
  reported,
  onReply,
  onEdit,
  onDelete,
  onReport,
  nested = false,
}: {
  comment: Comment;
  signedIn: boolean;
  reported: string[];
  onReply: (target: Comment) => void;
  onEdit: (target: Comment) => void;
  /** Deletes it; the error's words when it failed. */
  onDelete: (target: Comment) => Promise<string | null>;
  onReport: (target: Comment) => void;
  nested?: boolean;
}) {
  const t = useTranslations("market.thread");
  const format = useFormatter();
  const theme = useTheme();
  const [upvoted, setUpvoted] = useState(comment.viewer.upvoted);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const store = comment.author?.kind === "store";
  const author = comment.author?.display_name ?? "";
  const mine = comment.viewer.is_author;
  const isReported = comment.viewer.reported || reported.includes(comment.id);
  const justReported = reported.includes(comment.id) && !comment.viewer.reported;
  const n = comment.counts.upvotes + (upvoted ? 1 : 0) - (comment.viewer.upvoted ? 1 : 0);

  const replies = (comment.replies ?? []).length ? (
    <View
      style={{
        gap: 8,
        borderStartWidth: 2,
        borderStartColor: theme.colors.line2,
        paddingStart: 10,
      }}
    >
      {(comment.replies ?? []).map((r) => (
        <Message
          key={r.id}
          comment={r}
          signedIn={signedIn}
          reported={reported}
          onReply={onReply}
          onEdit={onEdit}
          onDelete={onDelete}
          onReport={onReport}
          nested
        />
      ))}
    </View>
  ) : null;

  if (comment.status !== "visible")
    return (
      <View style={{ gap: 8 }}>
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
            {comment.status === "removed" ? t("removed") : t("hidden")}
          </Text>
        </View>
        {replies}
      </View>
    );

  const name = store ? author : `@${author.replace(/^@/, "")}`;
  const nickname = comment.author?.nickname;
  const slug = comment.author?.store_slug;
  const href = store && slug ? storeHref(slug) : !store && nickname ? profileHref(nickname) : null;
  const canVote = signedIn && !mine;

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
        {href ? (
          <Pressable
            accessibilityRole="link"
            hitSlop={{ top: 10, bottom: 10 }}
            onPress={() => router.push(href as Href)}
          >
            <Text size={13} weight={700} tone={store ? "seller" : "text"}>
              {name}
            </Text>
          </Pressable>
        ) : (
          <Text size={13} weight={700} tone={store ? "seller" : "text"}>
            {name}
          </Text>
        )}
        {comment.ordered ? (
          <View
            testID="ordered-fact"
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              height: 22,
              paddingHorizontal: 8,
              borderWidth: 1,
              borderColor: theme.colors.okLine,
              borderRadius: theme.radii.pill,
            }}
          >
            <Icon name="check" size={10} tone="green" />
            <Text size={11} weight={700} tone="green">
              {comment.ordered.received_at
                ? t("ordered", {
                    date: format.dateTime(new Date(`${comment.ordered.received_at}T12:00:00`), {
                      day: "2-digit",
                      month: "2-digit",
                    }),
                  })
                : t("orderedPlain")}
            </Text>
          </View>
        ) : null}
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
          {comment.edited_at ? ` · ${t("edited")}` : ""}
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
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 2 }}>
        <Act
          label={t("useful", { n })}
          tone={upvoted ? "green" : "textSoft"}
          on={upvoted}
          disabled={!canVote}
          onPress={async () => {
            tick();
            setUpvoted(!upvoted);
            await reactComment(comment.id, !upvoted).catch(() => setUpvoted(upvoted));
          }}
        />
        {signedIn && !comment.parent_id && !nested ? (
          <Act label={t("reply")} onPress={() => onReply(comment)} />
        ) : null}
        {mine ? (
          <>
            <Act testID="thread-edit" label={t("edit")} onPress={() => onEdit(comment)} />
            {confirmDelete ? null : (
              <Act
                testID="thread-delete"
                label={t("delete")}
                onPress={() => setConfirmDelete(true)}
              />
            )}
          </>
        ) : null}
        {signedIn && !mine ? (
          <Act
            testID="thread-report"
            label={isReported ? t("reported") : t("report")}
            tone="muted"
            disabled={isReported}
            onPress={() => onReport(comment)}
          />
        ) : null}
      </View>
      {confirmDelete ? (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 4,
            borderRadius: theme.radii.sm,
            backgroundColor: theme.colors.panel2,
            paddingHorizontal: 8,
            paddingVertical: 4,
          }}
        >
          <Text size={12.5} tone="muted" style={{ flexBasis: "100%" }}>
            {t("confirmDelete")}
          </Text>
          <Act
            testID="thread-delete-confirm"
            label={t("delete")}
            tone="redText"
            disabled={busy}
            onPress={async () => {
              setBusy(true);
              setError(null);
              const failed = await onDelete(comment);
              setBusy(false);
              setConfirmDelete(false);
              if (failed) setError(failed);
            }}
          />
          <Act label={t("cancel")} onPress={() => setConfirmDelete(false)} />
        </View>
      ) : null}
      {justReported ? (
        <Text size={12} tone="muted" accessibilityRole="alert">
          {t("reportedNote")}
        </Text>
      ) : null}
      {error ? (
        <Text size={12.5} tone="redText" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {replies}
    </View>
  );
}
