import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { PriceTag } from "@/components/brand";
import {
  BackButton,
  Button,
  DashedLine,
  EmptyState,
  IconButton,
  Skeleton,
  Text,
} from "@/components/ui";
import { TicketSheet } from "@/features/settings";
import { useCounters, useMe } from "@/lib/api";
import { useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { useTheme } from "@/theme";

import {
  getConversation,
  markRead,
  translate,
  type ConversationStream,
  type StreamItem,
} from "../api";
import { CONVERSATION_POLL_MS, REPORT_SUBJECT } from "../data";
import { kindTone, mergeStream, partySeed, streamRows, type StreamRow } from "../logic";
import { otherName, railOf } from "../web/rules";
import { Closed, Composer } from "./Composer";
import { ContextSheet } from "./ContextSheet";
import { MessageActionsSheet, PhotoViewer } from "./MessageSheets";
import { DotsBackground, Rail, SignedOut, Thumb, VerifiedTag } from "./parts";

import { Bubble, DayChip, EventLine, type Message, type Translation } from "./Stream";

type Conv = ConversationStream["conversation"];

/**
 * One conversation on the phone (drawing messages-desktop, the middle column; website
 * `ConversationView`): its head is the ticket of the order (with the order's five steps) or of the
 * product; the flow mixes the order's events with the messages, day by day; the composer sits above
 * the keyboard. The context column (the slip, the other side's facts, who sees what) opens as a
 * sheet from the head. Pull down at the top for older messages; a new look every 10 s while on
 * screen; opening it marks it read.
 */
export function ConversationScreen({ id }: { id: string }) {
  const { isSignedIn, loading } = useMe();
  if (!isSignedIn) return loading ? <Loading /> : <SignedOut />;
  return <Conversation key={id} id={id} />;
}

function Loading() {
  const t = useTheme();
  return (
    <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1, backgroundColor: t.colors.bg }}>
      <View style={{ flexDirection: "row", gap: 12, padding: 14, backgroundColor: t.colors.input }}>
        <Skeleton height={40} width={40} radius={20} />
        <Skeleton height={42} width={42} radius={12} />
        <View style={{ flex: 1, gap: 6 }}>
          <Skeleton height={10} width="40%" />
          <Skeleton height={16} width="75%" />
          <Skeleton height={11} width="50%" />
        </View>
      </View>
      <View style={{ flex: 1, justifyContent: "flex-end", padding: 16, gap: 12 }}>
        <Skeleton height={54} width="62%" radius={18} />
        <View style={{ alignItems: "flex-end" }}>
          <Skeleton height={40} width="55%" radius={18} />
        </View>
        <Skeleton height={64} width="70%" radius={18} />
      </View>
    </SafeAreaView>
  );
}

function Conversation({ id }: { id: string }) {
  const t = useTranslations("messages");
  const tCommon = useTranslations("common.actions");
  const theme = useTheme();
  const locale = useLocale();
  const { reload: reloadCounters } = useCounters();
  const [data, setData] = useState<ConversationStream | null>(null);
  const [older, setOlder] = useState<StreamItem[]>([]);
  const [olderCursor, setOlderCursor] = useState<string | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [ctxOpen, setCtxOpen] = useState(false);
  // the message she reports: the ticket window opens on it (the website's `openTicket`)
  const [report, setReport] = useState<{ id: string; label: string } | null>(null);
  const [actions, setActions] = useState<Message | null>(null);
  const [viewer, setViewer] = useState<string | null>(null);
  const [translations, setTranslations] = useState<Record<string, Translation>>({});
  const list = useRef<FlatList<StreamRow>>(null);
  // the newest message stays in view (open, sent, a new one) unless the reader scrolled up
  const stick = useRef(true);
  const lastMarked = useRef<string | null>(null);

  const load = useCallback(
    (signal?: AbortSignal) =>
      getConversation(id, null, signal).then(
        (d) => {
          setData(d);
          setOlderCursor((c) => (c === undefined ? (d.next_before ?? null) : c));
          setFailed(false);
          return d;
        },
        () => {
          if (!signal?.aborted) setFailed(true);
          return null;
        },
      ),
    [id],
  );

  // read: when it opens, and again when something new arrived while it is open
  const markSeen = useCallback(
    (d: ConversationStream | null) => {
      if (!d) return;
      const newest = d.items[d.items.length - 1];
      const key = newest
        ? newest.type === "message"
          ? newest.id
          : `${newest.status}-${newest.at}`
        : "none";
      if (key === lastMarked.current) return;
      lastMarked.current = key;
      markRead(id).then(
        () => void reloadCounters().catch(() => undefined),
        () => undefined,
      );
    },
    [id, reloadCounters],
  );

  useEffect(() => {
    const c = new AbortController();
    void load(c.signal).then(markSeen);
    return () => c.abort();
  }, [load, markSeen]);

  useFocusEffect(
    useCallback(() => {
      const timer = setInterval(() => {
        if (AppState.currentState === "active") void load().then(markSeen);
      }, CONVERSATION_POLL_MS);
      return () => clearInterval(timer);
    }, [load, markSeen]),
  );

  const conv = data?.conversation ?? null;
  const rows = streamRows(mergeStream(older, data?.items ?? []));
  const kc = kindTone(conv?.kind ?? "question");

  const loadOlder = async () => {
    if (!olderCursor || pulling) return;
    setPulling(true);
    stick.current = false;
    try {
      const page = await getConversation(id, olderCursor);
      setOlder((o) => [...page.items, ...o]);
      setOlderCursor(page.next_before ?? null);
    } catch {
      // the older messages stay where they are; pulling again retries
    } finally {
      setPulling(false);
    }
  };

  const refreshLatest = async () => {
    setPulling(true);
    await load().then(markSeen);
    setPulling(false);
  };

  const flipTranslation = async (m: Message) => {
    const cur = translations[m.id];
    if (cur?.busy) return;
    if (cur) {
      setTranslations((x) => ({ ...x, [m.id]: { ...cur, open: !cur.open } }));
      return;
    }
    setTranslations((x) => ({
      ...x,
      [m.id]: { open: false, text: null, simple: false, busy: true },
    }));
    const out = await translate(m.body ?? "", locale).catch(() => null);
    setTranslations((x) => ({
      ...x,
      [m.id]: { open: true, text: out?.text ?? null, simple: out?.simple ?? false },
    }));
  };

  const openReport = (m: Message) =>
    setReport({
      id: m.id,
      label: conv?.order ? t("reportLabel", { ref: conv.order.reference }) : t("reportLabelAsk"),
    });

  const toEnd = () => {
    if (stick.current) list.current?.scrollToEnd({ animated: false });
  };

  if (!data) {
    if (!failed) return <Loading />;
    return (
      <SafeAreaView
        edges={["top", "bottom"]}
        style={{ flex: 1, backgroundColor: theme.colors.bg, padding: 16 }}
      >
        <View style={{ flexDirection: "row" }}>
          <BackButton round label={t("back")} fallback="/messages" />
        </View>
        <EmptyState
          icon="alert"
          title={t("loadFailed")}
          action={
            <Button
              label={tCommon("retry")}
              variant="outline"
              onPress={() => void load().then(markSeen)}
            />
          }
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      style={{ flex: 1, backgroundColor: theme.colors.bg }}
      testID="conversation"
    >
      <KeyboardAvoidingView
        // padding on Android too: the app is edge-to-edge (SDK 54+), so the window no longer
        // shrinks for the keyboard by itself; where it still does, the overlap is 0 and no
        // padding is added. The browser build has no keyboard to avoid.
        behavior={Platform.OS === "web" ? undefined : "padding"}
        style={{ flex: 1 }}
      >
        {conv ? <Head conv={conv} onContext={() => setCtxOpen(true)} /> : null}
        <View style={{ flex: 1 }}>
          <DotsBackground />
          <FlatList
            ref={list}
            data={rows}
            keyExtractor={(r) => r.key}
            renderItem={({ item: r }) =>
              r.kind === "day" ? (
                <DayChip at={r.at} />
              ) : r.kind === "event" ? (
                <EventLine e={r.item} kc={kc} />
              ) : (
                <Bubble
                  m={r.item}
                  buyerSide={(conv?.side ?? "buyer") === "buyer"}
                  kc={kc}
                  translation={translations[r.item.id]}
                  onTranslate={() => void flipTranslation(r.item)}
                  onReport={() => openReport(r.item)}
                  onActions={() => setActions(r.item)}
                  onPhoto={setViewer}
                />
              )
            }
            ListHeaderComponent={
              olderCursor ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void loadOlder()}
                  style={{
                    alignSelf: "center",
                    minHeight: 44,
                    justifyContent: "center",
                    paddingHorizontal: 12,
                  }}
                >
                  <Text
                    size={12.5}
                    weight={700}
                    tone="muted"
                    style={{ textDecorationLine: "underline" }}
                  >
                    {t("older")}
                  </Text>
                </Pressable>
              ) : null
            }
            contentContainerStyle={{
              flexGrow: 1,
              justifyContent: "flex-end",
              paddingHorizontal: 14,
              paddingTop: 16,
              paddingBottom: 12,
              gap: 9,
            }}
            refreshControl={
              <RefreshControl
                refreshing={pulling}
                onRefresh={() => void (olderCursor ? loadOlder() : refreshLatest())}
                tintColor={theme.colors.red}
                colors={[theme.colors.red]}
                progressBackgroundColor={theme.colors.panel2}
              />
            }
            maintainVisibleContentPosition={
              Platform.OS === "web" ? undefined : { minIndexForVisible: 0 }
            }
            onContentSizeChange={toEnd}
            onLayout={toEnd}
            onScroll={(e) => {
              const { contentSize, contentOffset, layoutMeasurement } = e.nativeEvent;
              stick.current = contentSize.height - contentOffset.y - layoutMeasurement.height < 80;
            }}
            scrollEventThrottle={100}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            accessibilityLabel={t("convAria")}
            testID="conversation-flow"
          />
        </View>
        {conv ? (
          conv.closed || !conv.can_write ? (
            <Closed conv={conv} />
          ) : (
            <Composer
              conv={conv}
              onSent={(m) => {
                stick.current = true;
                setData((d) => (d ? { ...d, items: [...d.items, m] } : d));
                void reloadCounters().catch(() => undefined);
              }}
            />
          )
        ) : null}
      </KeyboardAvoidingView>
      {conv ? <ContextSheet conv={conv} open={ctxOpen} onClose={() => setCtxOpen(false)} /> : null}
      <MessageActionsSheet
        message={actions}
        translation={actions ? translations[actions.id] : undefined}
        onClose={() => setActions(null)}
        onTranslate={(m) => void flipTranslation(m)}
        onReport={openReport}
      />
      <TicketSheet
        open={report !== null}
        preset={
          report
            ? {
                subject: REPORT_SUBJECT,
                targetType: "message",
                targetId: report.id,
                targetLabel: report.label,
              }
            : undefined
        }
        onClose={() => setReport(null)}
      />
      <PhotoViewer url={viewer} onClose={() => setViewer(null)} />
    </SafeAreaView>
  );
}

/** The conversation's ticket (drawing `.ms-head`): what it is about, with whom, the order's steps. */
function Head({ conv, onContext }: { conv: Conv; onContext: () => void }) {
  const t = useTranslations("messages");
  const theme = useTheme();
  const locale = useLocale();
  const order = conv.order;
  const product = conv.product;
  const step = order ? railOf(order.status, false) : -1;
  const title = order?.lines?.[0]?.name ?? product?.name ?? "";
  const photo = product?.photo?.thumb_url ?? null;
  const verified = conv.other.verification_kind;
  const kc = kindTone(conv.kind);
  const seed = conv.other.kind === "store" ? partySeed(conv.other, conv.id) : conv.id;
  return (
    <View style={{ zIndex: 2 }}>
      <View
        style={{
          backgroundColor: theme.colors.input,
          paddingHorizontal: 12,
          paddingTop: 8,
          paddingBottom: 12,
          gap: 12,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <BackButton round label={t("back")} fallback="/messages" testID="conversation-back" />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("ctx.aria")}
            onPress={onContext}
            style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10, minWidth: 0 }}
          >
            <Thumb url={photo} seed={seed} order={!!order} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                face="mono"
                size={10.5}
                weight={600}
                tone={kc}
                numberOfLines={1}
                style={{ letterSpacing: 0.8, textTransform: "uppercase" }}
              >
                {order ? t("kind.orderHead", { ref: order.reference }) : t("kind.questionHead")}
              </Text>
              <Text face="display" size={17} weight={700} numberOfLines={1}>
                {title}
              </Text>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}
              >
                <Text size={12.5} tone="muted" numberOfLines={1}>
                  {t("with", { name: otherName(conv.other) ?? t("buyerAnon") })}
                </Text>
                {conv.other.kind === "store" && verified ? <VerifiedTag kind={verified} /> : null}
              </View>
            </View>
          </Pressable>
          <IconButton
            icon="info"
            variant="outline"
            shape="round"
            size={40}
            iconSize={16}
            hitSlop={4}
            label={t("ctx.aria")}
            onPress={onContext}
            testID="conversation-context-open"
          />
        </View>
        {!order && product?.price != null ? (
          <View style={{ paddingStart: 50 }}>
            <PriceTag amount={formatDinars(product.price, locale)} unit={t("dt")} size="sm" />
          </View>
        ) : null}
        {order ? <Rail step={step} /> : null}
      </View>
      <DashedLine />
    </View>
  );
}
