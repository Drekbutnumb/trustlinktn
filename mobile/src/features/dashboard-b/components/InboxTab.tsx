import { Image } from "expo-image";
import { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { Button, Card, Input, Sheet, Text, useToast } from "@/components/ui";
import { refreshDashboardCounts } from "@/features/dashboard";
import { ApiError } from "@/lib/api";
import { apiOrigin } from "@/lib/config";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { orderHref, productHref, ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  answerInbox,
  draftInbox,
  getGlance,
  getInbox,
  getInboxThread,
  type Inbox,
  type InboxItem,
  type InboxThread,
} from "../dashboard/api";
import { INBOX_FILTERS, type InboxFilter } from "../dashboard/data";
import { absoluteUrl, appendPage } from "../logic";
import { go, LinkText, ListCard, LoadState, Quiet, useLoad } from "./parts";

/**
 * "Ma boutique › Messages" (drawing dashboard-desktop, tab inbox; website InboxScreen): one inbox
 * for what waits for the store: order messages (private), questions and comments on its products
 * and its reviews (public answers). On the phone: the filters, the list in one column; a thread
 * opens in a sheet with its context on top and the answer box fixed under it (a proposed answer is
 * never sent by itself). The Messages page stays the place of every conversation.
 */
export function InboxTab() {
  const t = useTranslations("dashboard.inbox");
  const tm = useTranslations("dashboard.paging");
  const [filter, onFilter] = useState<InboxFilter>("all");
  const inbox = useLoad((signal) => getInbox({ filter }, signal), filter);
  const [open, setOpen] = useState<string | null>(null);
  const glance = useLoad((signal) => getGlance(signal));
  const reply = (glance.data as { reply_hours?: number | null } | null)?.reply_hours ?? null;
  // "Voir plus": the next pages of the same filter, under the first one (read again: the first only)
  const [more, setMore] = useState<{
    first: Inbox;
    items: InboxItem[];
    cursor: string | null;
  } | null>(null);
  const extra = more && inbox.data && more.first === inbox.data ? more : null;
  const firstItems = inbox.data?.items ?? [];
  const items = extra ? appendPage(firstItems, extra.items, (x) => x.key) : firstItems;
  const cursor = extra ? extra.cursor : (inbox.data?.next_cursor ?? null);
  const openWho = items.find((i) => i.key === open)?.who ?? null;
  const loadMore = async () => {
    const first = inbox.data;
    if (!cursor || !first) return;
    const next = await getInbox({ filter, cursor }).catch(() => null);
    if (next)
      setMore({
        first,
        items: [...(extra?.items ?? []), ...next.items],
        cursor: next.next_cursor ?? null,
      });
  };

  return (
    <View style={{ gap: 12 }} testID="store-inbox">
      <InboxFilters filter={filter} onFilter={onFilter} counts={inbox.data?.counts} />
      <View style={{ gap: 2 }}>
        <LinkText label={t("allMessages")} onPress={() => go(ROUTES.messages)} />
        {reply != null ? (
          <Text size={13} tone="muted">
            {t.rich("replyTime", {
              h: Math.max(1, Math.round(reply)),
              strong: (c) => (
                <Text size={13} weight={700}>
                  {c}
                </Text>
              ),
            })}
          </Text>
        ) : null}
      </View>
      {inbox.data === null ? (
        <LoadState failed={inbox.failed} onRetry={() => void inbox.reload()} />
      ) : items.length === 0 ? (
        <Card>
          <Quiet>{t("empty")}</Quiet>
        </Card>
      ) : (
        <ListCard testID="inbox-list">
          {items.map((it) => (
            <InboxRow key={it.key} it={it} onPress={() => setOpen(it.key)} />
          ))}
        </ListCard>
      )}
      {cursor && items.length ? (
        <Button
          label={tm("more")}
          variant="secondary"
          block
          testID="inbox-more"
          onPress={() => void loadMore()}
        />
      ) : null}
      <Sheet
        open={open !== null}
        onClose={() => setOpen(null)}
        title={openWho ? `@${openWho}` : t("someone")}
        testID="inbox-thread-sheet"
      >
        {open ? (
          <Thread
            key={open}
            itemKey={open}
            onAnswered={() => {
              void inbox.reload();
              void refreshDashboardCounts();
            }}
            onLeave={() => setOpen(null)}
          />
        ) : null}
      </Sheet>
    </View>
  );
}

function InboxFilters({
  filter,
  onFilter,
  counts,
}: {
  filter: InboxFilter;
  onFilter: (f: InboxFilter) => void;
  counts?: Inbox["counts"];
}) {
  const t = useTranslations("dashboard.inbox");
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {INBOX_FILTERS.map((f) => {
        const on = f === filter;
        return (
          <Pressable
            key={f}
            accessibilityRole="button"
            aria-selected={on}
            onPress={() => onFilter(f)}
            testID={`inbox-filter-${f}`}
            // 38 px high like the website's pills; the touch reaches 44 px
            hitSlop={{ top: 3, bottom: 3 }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              minHeight: 38,
              paddingHorizontal: 13,
              borderRadius: 19,
              borderWidth: 1,
              borderColor: on ? theme.colors.text : theme.colors.line,
              backgroundColor: on ? theme.colors.text : "transparent",
            }}
          >
            <Text size={13} weight={700} tone={on ? "bg" : "text"}>
              {t(`filters.${f}`)}
            </Text>
            {counts?.[f] != null ? (
              <Text face="mono" size={11} tone={on ? "bg" : "muted"}>
                {counts[f]}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

function InboxRow({ it, onPress }: { it: InboxItem; onPress: () => void }) {
  const t = useTranslations("dashboard.inbox");
  const tApp = useTranslations("app.dashboardB");
  const theme = useTheme();
  const format = useFormatter();
  const [now] = useState(() => Date.now());
  const who = it.who ? `@${it.who}` : t("someone");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={tApp("openThread")}
      onPress={onPress}
      testID="inbox-item"
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 11,
        paddingHorizontal: 14,
        paddingVertical: 12,
        backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        opacity: it.waiting ? 1 : 0.62,
      })}
    >
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 17,
          borderWidth: 1,
          borderColor: theme.colors.line,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text face="mono" weight={700} size={12}>
          {(it.who ?? "·").replace(/^@/, "").slice(0, 1).toUpperCase()}
        </Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text weight={700} size={14} numberOfLines={1} style={{ flexShrink: 1 }}>
            {who}
          </Text>
          {it.waiting ? (
            <View
              accessibilityLabel={t("unread")}
              style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: theme.colors.red }}
            />
          ) : null}
          <View style={{ flex: 1 }} />
          <Text face="mono" size={10.5} tone="faint">
            {format.relativeTime(new Date(it.at), now)}
          </Text>
        </View>
        <Text caps size={10} tone="faint" numberOfLines={1}>
          {t(`kinds.${it.kind}`)}
          {it.refs.order_reference ? ` · ${it.refs.order_reference}` : ""}
          {it.refs.product_name ? ` · ${it.refs.product_name}` : ""}
        </Text>
        <Text size={13.5} tone="muted" numberOfLines={2}>
          {it.excerpt}
        </Text>
        <Text size={11.5} weight={600} tone={it.waiting ? "warnText" : "faint"}>
          {it.waiting ? t("waiting") : t("answered")}
        </Text>
      </View>
    </Pressable>
  );
}

/** The open thread: its context, the messages, the answer box and a proposed answer. */
function Thread({
  itemKey,
  onAnswered,
  onLeave,
}: {
  itemKey: string;
  onAnswered: () => void;
  onLeave: () => void;
}) {
  const t = useTranslations("dashboard.inbox");
  const tApp = useTranslations("app.dashboardB");
  const errors = useTranslations("errors.codes");
  const locale = useLocale();
  const format = useFormatter();
  const theme = useTheme();
  const toast = useToast();
  const [thread, setThread] = useState<InboxThread | null>(null);
  const [failed, setFailed] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(
    (signal?: AbortSignal) =>
      getInboxThread(itemKey, signal).then(
        (th) => {
          setThread(th);
          setFailed(false);
        },
        () => setFailed(true),
      ),
    [itemKey],
  );
  useEffect(() => {
    const c = new AbortController();
    void load(c.signal);
    return () => c.abort();
  }, [load]);

  if (!thread) return <LoadState failed={failed} onRetry={() => void load()} blocks={2} />;

  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    setNote(null);
    try {
      setThread(await answerInbox(itemKey, text.trim()));
      setText("");
      toast.show(tApp("sent"), "success");
      onAnswered();
    } catch (e) {
      setNote(
        e instanceof ApiError && errors.has(e.code as never)
          ? errors(e.code as never)
          : t("failed"),
      );
    } finally {
      setBusy(false);
    }
  };
  const propose = async () => {
    setNote(null);
    const d = await draftInbox(itemKey).catch(() => null);
    if (d?.text) setText(d.text);
    else setNote(t("noDraft"));
  };
  const photo = absoluteUrl(thread.product?.photo_url, apiOrigin());
  const status =
    thread.order == null
      ? ""
      : typeof thread.order.status_name === "string"
        ? thread.order.status_name
        : (thread.order.status_name?.[locale] ?? thread.order.status);

  return (
    <View style={{ gap: 14 }} testID="inbox-thread">
      <View style={{ gap: 2 }}>
        <Text weight={700} size={15.5}>
          {thread.title ?? t(`kinds.${thread.kind}`)}
        </Text>
        <Text size={13} tone="muted">
          {thread.public ? t("publicSub") : t("privateSub")}
        </Text>
      </View>

      {thread.product || thread.order ? (
        <Card accessibilityLabel={t("contextAria")}>
          <View style={{ gap: 10 }}>
            {thread.product ? (
              <Pressable
                accessibilityRole="link"
                onPress={() => {
                  onLeave();
                  go(productHref(thread.product!.id));
                }}
                style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
              >
                <View
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: theme.radii.md,
                    borderWidth: 1,
                    borderColor: theme.colors.line,
                    backgroundColor: theme.colors.panel2,
                    overflow: "hidden",
                  }}
                >
                  {photo ? (
                    <Image
                      source={{ uri: photo }}
                      style={{ width: "100%", height: "100%" }}
                      contentFit="cover"
                    />
                  ) : null}
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text caps size={10.5} tone="muted">
                    {t("productK")}
                  </Text>
                  <Text weight={700} size={14} numberOfLines={2}>
                    {thread.product.name}
                  </Text>
                  {thread.product.price ? (
                    <Text face="mono" weight={700} size={13.5}>
                      {formatDinars(thread.product.price, locale)} DT
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            ) : null}
            {thread.order ? (
              <View style={{ gap: 2 }}>
                <Text caps size={10.5} tone="muted">
                  {t("orderK")}
                </Text>
                <Pressable
                  accessibilityRole="link"
                  hitSlop={8}
                  onPress={() => {
                    onLeave();
                    go(`${orderHref(thread.order!.id)}?as=store`);
                  }}
                  style={{ minHeight: 32, justifyContent: "center", alignSelf: "flex-start" }}
                >
                  <Text
                    face="mono"
                    weight={700}
                    size={14}
                    style={{ textDecorationLine: "underline" }}
                  >
                    {thread.order.reference}
                  </Text>
                </Pressable>
                <Text size={13} tone="muted">
                  {status} · {formatDinars(thread.order.total, locale)} DT
                </Text>
              </View>
            ) : null}
          </View>
        </Card>
      ) : null}

      <View style={{ gap: 8 }}>
        {thread.messages.map((m, i) => (
          <View
            key={i}
            style={{
              maxWidth: "86%",
              alignSelf: m.mine ? "flex-end" : "flex-start",
              borderRadius: theme.radii.md,
              paddingHorizontal: 12,
              paddingVertical: 8,
              backgroundColor: m.mine ? theme.colors.panel2 : theme.colors.input,
              borderWidth: m.mine ? 0 : 1,
              borderColor: theme.colors.line,
              gap: 2,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
              <Text size={12} weight={700} tone={m.mine ? "text" : "redText"}>
                {m.mine ? t("you") : m.who ? `@${m.who}` : t("someone")}
              </Text>
              <Text face="mono" size={10} tone="faint">
                {format.dateTime(new Date(m.at), {
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </Text>
            </View>
            <Text size={14.5}>{m.text}</Text>
          </View>
        ))}
      </View>

      <View
        style={{ gap: 8, borderTopWidth: 1, borderTopColor: theme.colors.line2, paddingTop: 12 }}
      >
        {!thread.canAnswer ? (
          <Text size={13} tone="muted" testID="inbox-closed">
            {t("closed")}
          </Text>
        ) : null}
        <Input
          multiline
          editable={thread.canAnswer}
          value={text}
          onChangeText={setText}
          placeholder={thread.public ? t("publicPh") : t("privatePh")}
          accessibilityLabel={t("answerAria")}
          testID="inbox-answer"
        />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <Button
            label={thread.public ? t("sendPublic") : t("send")}
            icon="arrowRight"
            disabled={busy || !text.trim() || !thread.canAnswer}
            loading={busy}
            onPress={() => void send()}
            testID="inbox-send"
          />
          <Button
            label={t("draft")}
            variant="secondary"
            disabled={busy || !thread.canAnswer}
            onPress={() => void propose()}
            testID="inbox-draft"
          />
        </View>
        <Text size={12} tone="faint">
          {t("draftNote")}
        </Text>
        {note ? (
          <Text size={13} tone="redText" accessibilityRole="alert">
            {note}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
