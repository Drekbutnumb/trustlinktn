"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Button, Icon } from "@/components/ui";
import { useTicketWindow } from "@/features/shell";
import { Link } from "@/i18n";
import { ApiError } from "@/lib/api";
import { formatDinars } from "@/lib/money";
import { dashboardHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  checkDraft,
  getConversation,
  markRead,
  sendMessage,
  translate,
  uploadPhoto,
  type ConversationStream,
  type StreamItem,
} from "../api";
import { EVENT_ICON, MAX_CHARS, RAIL } from "../data";
import {
  fillReply,
  hasPhone,
  looksPayFirst,
  railOf,
  stepState,
  withDays,
  otherName,
} from "../rules";
import { ContextColumn } from "./ContextColumn";
import { kindColor, ThumbIcon } from "./ConversationList";
import { partySeed, VerifiedTag } from "./marks";
import styles from "./Messages.module.css";

/** How often an open conversation looks for new messages (paused while the tab is hidden). */
const POLL_MS = 10_000;

type Message = Extract<StreamItem, { type: "message" }>;
type Event = Extract<StreamItem, { type: "event" }>;

/** The middle column and the context column of one conversation (two cells of the page's grid). */
export function ConversationView({
  id,
  isStore,
  empty,
  onBack,
  onChanged,
}: {
  id: string | null;
  isStore: boolean;
  empty: boolean;
  onBack: () => void;
  onChanged: () => void;
}) {
  const t = useTranslations("messages");
  const [data, setData] = useState<ConversationStream | null>(null);
  const [older, setOlder] = useState<StreamItem[]>([]);
  const [olderCursor, setOlderCursor] = useState<string | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const flow = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  const load = useCallback(
    (signal?: AbortSignal) =>
      id
        ? getConversation(id, null, signal).then(
            (d) => {
              setData(d);
              setOlderCursor((c) => (c === undefined ? (d.next_before ?? null) : c));
              setFailed(false);
            },
            () => {
              if (!signal?.aborted) setFailed(true);
            },
          )
        : Promise.resolve(),
    [id],
  );

  useEffect(() => {
    if (!id) return;
    const c = new AbortController();
    void load(c.signal).then(() => markRead(id).then(onChanged, () => undefined));
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    return () => {
      c.abort();
      window.clearInterval(timer);
    };
  }, [id, load, onChanged]);

  const items = [...older, ...(data?.items ?? [])];
  // the newest message stays in view when the conversation opens or a message is sent
  useLayoutEffect(() => {
    const el = flow.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [items.length]);

  if (!id)
    return (
      <>
        <section className={styles.conv} aria-label={t("convAria")}>
          {empty ? <NoConversation isStore={isStore} /> : null}
        </section>
        <ContextColumn conversation={null} isStore={isStore} />
      </>
    );
  if (failed && !data)
    return (
      <>
        <section className={styles.conv} aria-label={t("convAria")}>
          <p className="m-auto p-6 text-[14px] text-muted">{t("loadFailed")}</p>
        </section>
        <ContextColumn conversation={null} isStore={isStore} />
      </>
    );
  const conv = data?.conversation ?? null;

  const loadOlder = async () => {
    if (!olderCursor) return;
    const page = await getConversation(id, olderCursor).catch(() => null);
    if (!page) return;
    stick.current = false;
    setOlder((o) => [...page.items, ...o]);
    setOlderCursor(page.next_before ?? null);
  };

  return (
    <>
      <section
        className={styles.conv}
        aria-label={t("convAria")}
        style={conv ? kindColor(conv.kind) : undefined}
        data-testid="conversation"
      >
        {conv ? <Head conv={conv} onBack={onBack} /> : <div className={styles.head} />}
        <div
          ref={flow}
          className={styles.flow}
          onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
          aria-live="polite"
          data-testid="conversation-flow"
        >
          {olderCursor ? (
            <button
              type="button"
              onClick={() => void loadOlder()}
              className="mx-auto mb-2 border-0 bg-transparent text-[12.5px] font-bold text-muted underline"
            >
              {t("older")}
            </button>
          ) : null}
          {withDays(items).map((x) =>
            x.kind === "day" ? (
              <DayChip key={`d-${x.day}`} at={x.at} />
            ) : x.item.type === "event" ? (
              <EventLine key={`e-${x.item.at}-${(x.item as Event).status}`} e={x.item as Event} />
            ) : (
              <Bubble
                key={(x.item as Message).id}
                m={x.item as Message}
                mySide={conv?.side ?? "buyer"}
                orderRef={conv?.order?.reference ?? null}
              />
            ),
          )}
        </div>
        {conv ? (
          conv.closed || !conv.can_write ? (
            <Closed conv={conv} />
          ) : (
            <Composer
              conv={conv}
              onSent={(m) => {
                stick.current = true;
                setData((d) => (d ? { ...d, items: [...d.items, m] } : d));
                onChanged();
              }}
            />
          )
        ) : null}
      </section>
      <ContextColumn conversation={conv} isStore={isStore} />
    </>
  );
}

function Head({ conv, onBack }: { conv: ConversationStream["conversation"]; onBack: () => void }) {
  const t = useTranslations("messages");
  const locale = useLocale();
  const order = conv.order;
  const product = conv.product;
  const step = order ? railOf(order.status, false) : -1;
  const title = order?.lines?.[0]?.name ?? product?.name ?? "";
  const photo = product?.photo?.thumb_url ?? null;
  const verified = conv.other.verification_kind;
  return (
    <div className={styles.head}>
      <div className="flex items-center gap-3.5">
        <button
          type="button"
          onClick={onBack}
          aria-label={t("back")}
          className="hidden size-9 shrink-0 place-items-center rounded-full border border-line bg-transparent text-text max-[860px]:grid"
        >
          <Icon name="arrowLeft" size={16} />
        </button>
        <span className="relative size-[42px] shrink-0 overflow-hidden rounded-tile">
          <ProductPhoto
            url={photo}
            seed={conv.other.kind === "store" ? partySeed(conv.other, conv.id) : conv.id}
            className="size-full"
          />
          {photo ? null : <ThumbIcon order={!!order} />}
        </span>
        <div className="min-w-0 flex-1">
          <span className="block truncate font-mono text-[11px] font-semibold tracking-[0.08em] text-(--kc) uppercase">
            {order ? t("kind.orderHead", { ref: order.reference }) : t("kind.questionHead")}
          </span>
          <div className="truncate font-display text-[19px] font-bold tracking-[-0.01em]">
            {title}
          </div>
          <div className="mt-[3px] flex items-center gap-2 text-[13px] text-muted">
            <span>{t("with", { name: otherName(conv.other) ?? t("buyerAnon") })}</span>
            {conv.other.kind === "store" && verified ? (
              <VerifiedTag kind={verified} className="h-[22px] text-[11px]" />
            ) : null}
          </div>
        </div>
        {!order && product ? (
          <PriceTag amount={formatDinars(product.price, locale)} unit={t("dt")} size="sm" />
        ) : null}
      </div>
      {order ? (
        <ol
          className="m-0 grid list-none grid-cols-5 p-0"
          aria-label={step >= 0 ? t("railAria", { step: t(`rail.${RAIL[step]}`) }) : undefined}
        >
          {RAIL.map((s, i) => {
            const st = stepState(step, i);
            return (
              <li key={s} className="relative flex flex-col items-center gap-1.5">
                {i > 0 ? (
                  <span
                    aria-hidden
                    className="absolute top-[5px] right-1/2 w-full border-t-2"
                    style={{ borderColor: st ? "var(--step-blue)" : "var(--line-hi)" }}
                  />
                ) : null}
                <i
                  aria-hidden
                  className="relative z-10 size-3 rounded-full"
                  style={nodeStyle(st)}
                />
                <span
                  className={cn(
                    "font-mono text-[10px] tracking-[0.04em]",
                    st === 1 ? "font-bold text-text" : "text-faint",
                  )}
                >
                  {t(`rail.${s}`)}
                </span>
              </li>
            );
          })}
        </ol>
      ) : null}
    </div>
  );
}

/** A rail node: done (filled), current (ringed), to come (grey). */
export function nodeStyle(st: 0 | 1 | 2): React.CSSProperties {
  return {
    background: st === 2 ? "var(--step-blue)" : st === 1 ? "var(--bg)" : "var(--line-hi)",
    border: st === 1 ? "3px solid var(--step-blue)" : "0",
    boxShadow:
      st === 1 ? "0 0 0 3px color-mix(in srgb, var(--step-blue) 22%, transparent)" : "none",
  };
}

function DayChip({ at }: { at: string }) {
  const format = useFormatter();
  return (
    <div className={styles.sys}>
      <span className="rounded-full border border-line bg-bg px-2.5 py-[3px] font-mono text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
        {format.dateTime(new Date(at), { weekday: "long", day: "numeric", month: "long" })}
      </span>
    </div>
  );
}

function EventLine({ e }: { e: Event }) {
  const t = useTranslations("messages");
  const locale = useLocale();
  const format = useFormatter();
  const words = t.has(`events.${e.status}` as never)
    ? t(`events.${e.status}` as never)
    : ((e.status_name as Record<string, string> | null)?.[locale] ?? e.status);
  return (
    <div className={styles.sys} data-testid="conversation-event">
      <span className="inline-flex items-center gap-[7px] font-mono text-[11px] tracking-[0.04em] text-muted">
        <Icon name={EVENT_ICON[e.status] ?? "check"} size={12} className="text-(--kc)" />
        {words}
        <span className="text-faint">
          {format.dateTime(new Date(e.at), { hour: "2-digit", minute: "2-digit" })}
        </span>
      </span>
    </div>
  );
}

function Bubble({ m, mySide, orderRef }: { m: Message; mySide: string; orderRef: string | null }) {
  const t = useTranslations("messages");
  const locale = useLocale();
  const format = useFormatter();
  const { openTicket } = useTicketWindow();
  const mine = m.mine;
  const [tr, setTr] = useState<{ open: boolean; text: string | null; simple: boolean } | null>(
    null,
  );
  const flipTranslation = async () => {
    if (tr) return setTr({ ...tr, open: !tr.open });
    const out = await translate(m.body ?? "", locale).catch(() => null);
    setTr({ open: true, text: out?.text ?? null, simple: out?.simple ?? false });
  };
  return (
    <div
      className={cn(
        "flex max-w-[74%] flex-col gap-1",
        mine ? "items-end self-end" : "items-start self-start",
      )}
      data-testid="message"
    >
      <div
        className={cn(
          "flex flex-col gap-[7px] rounded-xl px-3.5 py-2.5 text-[14.5px] leading-normal [overflow-wrap:anywhere]",
          mine ? styles.me : styles.them,
        )}
      >
        {m.photo ? (
          <a href={m.photo.url} target="_blank" rel="noreferrer" className="block">
            {/* eslint-disable-next-line @next/next/no-img-element -- a signed storage URL or a local preview */}
            <img
              src={m.photo.thumb_url ?? m.photo.url}
              alt={t("photoAlt")}
              className="h-[132px] w-[220px] max-w-full rounded-tile object-cover"
            />
          </a>
        ) : null}
        {m.removed ? (
          <span className="italic opacity-70">{t("removed")}</span>
        ) : m.body ? (
          <span className="whitespace-pre-wrap">{m.body}</span>
        ) : null}
        {tr?.open ? (
          <span className="flex flex-col gap-0.5 border-t border-dashed border-line-hi pt-[7px] text-[13.5px] text-muted">
            <span className="font-mono text-[9.5px] tracking-[0.12em] uppercase">
              {t("translation")}
            </span>
            {tr.text ?? t("noTranslation")}
            {tr.text && tr.simple ? (
              <span className="ms-1.5 text-[11px] text-faint">({t("simpleReading")})</span>
            ) : null}
          </span>
        ) : null}
      </div>
      <div className="flex items-center gap-2.5 font-mono text-[10.5px] text-faint">
        <span>
          {format.dateTime(new Date(m.at), { hour: "2-digit", minute: "2-digit" })}
          {mine && m.seen ? ` · ${t("seen")}` : ""}
          {m.masked ? ` · ${t("maskedNote")}` : ""}
        </span>
        {!mine && m.body && !m.removed ? (
          <button
            type="button"
            onClick={() => void flipTranslation()}
            className="border-0 bg-transparent p-0 font-sans text-[12px] font-bold text-muted hover:text-text hover:underline"
          >
            {tr?.open ? t("hideTranslation") : t("translate")}
          </button>
        ) : null}
        {!mine && !m.removed ? (
          <button
            type="button"
            onClick={() =>
              openTicket({
                subject: "message",
                targetType: "message",
                targetId: m.id,
                targetLabel: orderRef ? t("reportLabel", { ref: orderRef }) : t("reportLabelAsk"),
              })
            }
            className="border-0 bg-transparent p-0 font-sans text-[12px] font-bold text-muted hover:text-text hover:underline"
            data-testid="message-report"
          >
            {t("report")}
          </button>
        ) : null}
      </div>
      {!mine && m.pay_first && mySide === "buyer" ? (
        <div
          role="note"
          className="mt-[3px] flex gap-2.5 rounded-strip border-[1.5px] border-dashed border-warn-text bg-bg px-[13px] py-[11px] text-[13px] leading-normal"
          data-testid="pay-first-warning"
        >
          <Icon name="shield" size={16} className="mt-0.5 shrink-0 text-warn-text" />
          <span>
            <strong>{t("warn.title")}</strong>
            <br />
            <span className="text-muted">{t("warn.text")}</span>
          </span>
        </div>
      ) : null}
    </div>
  );
}

function Composer({
  conv,
  onSent,
}: {
  conv: ConversationStream["conversation"];
  onSent: (m: StreamItem) => void;
}) {
  const t = useTranslations("messages");
  const errors = useTranslations("errors.codes");
  const format = useFormatter();
  const store = conv.side === "store";
  const [draft, setDraft] = useState("");
  const [file, setFile] = useState<{ file: File; url: string } | null>(null);
  const [labels, setLabels] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  // label words: the community's check, a little after typing stops (a hint; the server decides)
  useEffect(() => {
    const text = draft.trim();
    const c = new AbortController();
    const timer = window.setTimeout(() => {
      if (!text) return setLabels(false);
      checkDraft(text, c.signal).then(
        (r) => setLabels((r.label_words ?? []).length > 0),
        () => undefined,
      );
    }, 400);
    return () => {
      window.clearTimeout(timer);
      c.abort();
    };
  }, [draft]);

  const guards = [
    labels ? { key: "guardLabel", tone: "text-red-text" } : null,
    hasPhone(draft)
      ? { key: store ? "guardNumberStore" : "guardNumberBuyer", tone: "text-warn-text" }
      : null,
    store && looksPayFirst(draft) ? { key: "guardPayFirst", tone: "text-warn-text" } : null,
  ].filter(Boolean) as { key: string; tone: string }[];
  const canSend = (draft.trim().length > 0 || !!file) && !labels && !sending;

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    setError(null);
    // What is typed while the message travels stays in the box.
    const text = draft;
    const photo = file;
    try {
      const media = photo ? await uploadPhoto(photo.file) : null;
      const m = await sendMessage(conv.id, {
        body: text.trim() || undefined,
        media_id: media?.id,
      });
      setDraft((d) => (d === text ? "" : d));
      setFile((p) => (p === photo ? null : p));
      onSent(m as StreamItem);
    } catch (e) {
      if (e instanceof ApiError && e.code === "content_blocked") setLabels(true);
      else
        setError(
          e instanceof ApiError && errors.has(e.code as never)
            ? errors(e.code as never)
            : t("composer.failed"),
        );
    } finally {
      setSending(false);
    }
  };

  const vars = {
    pseudo: conv.other.name,
    commande: conv.order?.reference ?? null,
    jour: conv.order?.expected_on
      ? format.dateTime(new Date(`${conv.order.expected_on}T12:00:00`), {
          weekday: "long",
          day: "numeric",
          month: "long",
        })
      : null,
  };
  // every ready reply of the store (they scroll when there are many), and "Gérer" to change them
  const ready = store ? (conv.ready_replies ?? []) : [];

  return (
    <div className="border-t border-line2 bg-panel px-4 py-3" data-testid="composer">
      {ready.length ? (
        <div
          className="mb-2.5 flex max-h-[76px] flex-wrap items-center gap-[7px] overflow-y-auto"
          data-testid="ready-replies"
        >
          <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("composer.ready")}
          </span>
          {ready.map((r) => (
            <button
              key={r.id ?? r.title}
              type="button"
              onClick={() => {
                const text = fillReply(r.body, vars);
                setDraft((d) => (d ? `${d} ${text}` : text));
                area.current?.focus();
              }}
              className="h-7 rounded-full border border-line bg-transparent px-3 text-[12.5px] text-text hover:border-line-hi"
            >
              {r.title}
            </button>
          ))}
          <Link
            href={`${dashboardHref("settings")}?sub=replies`}
            className="text-[12px] font-bold text-text underline-offset-2 hover:underline"
            data-testid="ready-replies-manage"
          >
            {t("composer.manage")}
          </Link>
        </div>
      ) : null}
      {guards.map((g) => (
        <div
          key={g.key}
          role="status"
          className={cn(
            "mb-2 flex items-center gap-2 text-[12.5px] leading-snug font-semibold",
            g.tone,
          )}
        >
          <Icon name="flag" size={13} />
          {t(`composer.${g.key}` as never)}
        </div>
      ))}
      {file ? (
        <div className="mb-[9px] flex items-center gap-2.5 rounded-tile border border-green bg-green-bg px-[9px] py-[7px] text-[13px]">
          {/* eslint-disable-next-line @next/next/no-img-element -- a signed storage URL or a local preview */}
          <img
            src={file.url}
            alt=""
            className="size-10 shrink-0 rounded-sm border border-line-hi object-cover"
          />
          <span className="min-w-0 flex-1 truncate">{file.file.name}</span>
          <Button variant="secondary" size="sm" onClick={() => setFile(null)}>
            {t("composer.remove")}
          </Button>
        </div>
      ) : null}
      <div className="grid grid-cols-[44px_minmax(0,1fr)_auto] items-end gap-[9px]">
        <label
          className="grid size-11 cursor-pointer place-items-center rounded-tile border border-line-hi text-muted hover:border-text hover:text-text"
          title={t("composer.photo")}
        >
          <Icon name="image" size={18} />
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            aria-label={t("composer.photo")}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setFile({ file: f, url: URL.createObjectURL(f) });
              e.target.value = "";
            }}
          />
        </label>
        <textarea
          ref={area}
          rows={1}
          value={draft}
          maxLength={MAX_CHARS}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void send();
            }
          }}
          placeholder={t(
            conv.kind === "order"
              ? "composer.phOrder"
              : store
                ? "composer.phAskStore"
                : "composer.phAskBuyer",
          )}
          aria-label={t("composer.aria")}
          className={cn(
            styles.textarea,
            "w-full rounded-tile border border-line-hi bg-input px-3 py-2.5 text-[14px] text-text outline-none focus:border-text",
          )}
          data-testid="composer-input"
        />
        <Button
          onClick={() => void send()}
          disabled={!canSend}
          className="h-11 rounded-tile px-5 font-display text-[14.5px] data-[disabled]:bg-panel2 data-[disabled]:text-muted data-[disabled]:opacity-100 data-[disabled]:ring-1 data-[disabled]:ring-line data-[disabled]:ring-inset"
          data-testid="composer-send"
        >
          {t("composer.send")}
        </Button>
      </div>
      <div className="mt-2 flex gap-2.5 text-[11.5px] text-faint">
        <span className="flex-1">
          {error ? (
            <span className="text-red-text" role="alert">
              {error}
            </span>
          ) : (
            t(store ? "composer.noteStore" : "composer.noteBuyer")
          )}
        </span>
        <span className="font-mono">{t("composer.ctrl")}</span>
      </div>
    </div>
  );
}

function Closed({ conv }: { conv: ConversationStream["conversation"] }) {
  const t = useTranslations("messages");
  const format = useFormatter();
  const at = conv.closes_at ? new Date(conv.closes_at) : null;
  return (
    <div
      className="flex items-center gap-3 border-t-[1.5px] border-dashed border-line-hi bg-input px-[18px] py-3.5 text-[13px] leading-normal text-muted"
      data-testid="conversation-closed"
    >
      <Icon name="padlock" size={16} />
      <span className="flex-1">
        <strong className="text-text">
          {t("composer.closedK", {
            date: at ? format.dateTime(at, { day: "2-digit", month: "2-digit" }) : "—",
          })}
        </strong>
        <br />
        {t("composer.closedV")}
      </span>
      <Link
        href={`${ROUTES.newClaim}?${conv.order ? `order=${encodeURIComponent(conv.order.id)}&` : ""}about=${conv.side === "store" ? "buyer" : "store"}`}
        className="inline-flex h-[34px] items-center rounded-sm border border-line px-3 text-[13px] font-bold text-text no-underline"
      >
        {t("composer.openDispute")}
      </Link>
    </div>
  );
}

function NoConversation({ isStore }: { isStore: boolean }) {
  const t = useTranslations("messages");
  return (
    <div
      className="flex flex-1 flex-col items-center justify-center gap-2.5 p-[30px] text-center"
      data-testid="messages-empty"
    >
      <Icon name="chat" size={46} strokeWidth={1.2} className="text-faint" />
      <div className="font-display text-[22px] font-bold">{t("none.k")}</div>
      <p className="m-0 max-w-[420px] text-[14.5px] leading-relaxed text-muted">
        {t(isStore ? "none.vStore" : "none.vBuyer")}
      </p>
      <Link
        href={isStore ? dashboardHref("products") : ROUTES.market}
        className="mt-1.5 inline-flex h-11 items-center rounded-md bg-red px-5 font-display text-[14.5px] font-bold text-on-red no-underline"
      >
        {t(isStore ? "none.goStore" : "none.goBuyer")}
      </Link>
    </div>
  );
}
