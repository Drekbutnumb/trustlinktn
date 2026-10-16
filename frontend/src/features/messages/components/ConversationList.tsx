"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import { useState } from "react";

import { ProductPhoto } from "@/components/brand";
import { Button, Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { ConversationPage, ConversationRow } from "../api";
import { FILTERS, RAIL, type Filter } from "../data";
import { initials, otherName, railOf } from "../rules";
import { partySeed, partyTint } from "./marks";
import styles from "./Messages.module.css";

/** The kind's colour: an order in blue, a question in amber (text-safe in both themes). */
export function kindColor(kind: string): CSSProperties {
  return { "--kc": kind === "order" ? "var(--step-blue)" : "var(--step-amber)" } as CSSProperties;
}

/** The list (drawing: search, filters with counts, one row per conversation). */
export function ConversationList({
  page,
  items,
  more,
  filter,
  onFilter,
  q,
  onQ,
  isStore,
  current,
  onOpen,
}: {
  page: ConversationPage | null;
  /** The rows shown: the first page, then the older ones read with "Voir plus". */
  items: ConversationRow[];
  more: { hasMore: boolean; loading: boolean; load: () => Promise<void> };
  filter: Filter;
  onFilter: (f: Filter) => void;
  q: string;
  onQ: (q: string) => void;
  isStore: boolean;
  current: string | null;
  onOpen: (id: string) => void;
}) {
  const t = useTranslations("messages");
  const counts = (page?.counts ?? {}) as Record<string, number>;
  return (
    <section
      className={styles.list}
      aria-label={t("listAria")}
      data-testid="conversation-list"
      data-guide="messages"
    >
      <div className="px-3.5 pt-3.5 pb-3">
        <label className="relative block">
          <Icon
            name="search"
            size={15}
            className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            type="search"
            value={q}
            onChange={(e) => onQ(e.target.value)}
            placeholder={t(isStore ? "search.store" : "search.buyer")}
            aria-label={t("searchAria")}
            className="h-[43px] w-full rounded-tile border border-line-hi bg-input ps-9 pe-3 text-[14px] text-text outline-none focus:border-text"
          />
        </label>
        <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label={t("filtersAria")}>
          {FILTERS.filter((f) => f !== "todo" || isStore).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => onFilter(f)}
              className={cn(
                "inline-flex h-[30px] items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-bold",
                filter === f
                  ? "border-text bg-text text-bg"
                  : "border-line bg-transparent text-muted hover:border-line-hi hover:text-text",
              )}
            >
              {t(`filters.${f}`)}
              <span className="font-mono text-[10.5px] opacity-70">{counts[f] ?? 0}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {items.map((c) => (
          <Row key={c.id} c={c} current={c.id === current} onOpen={() => onOpen(c.id)} />
        ))}
        {page && items.length === 0 ? (
          <p className="m-0 px-[18px] py-[26px] text-[13.5px] leading-normal text-muted">
            {t(q || filter !== "all" ? "noRows" : "noRowsYet")}
          </p>
        ) : null}
        {more.hasMore && items.length ? (
          <div className="px-3.5 py-3">
            <Button
              variant="outline"
              className="w-full"
              loading={more.loading}
              onClick={() => void more.load()}
              data-testid="conversations-more"
            >
              {t("more")}
            </Button>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function Row({ c, current, onOpen }: { c: ConversationRow; current: boolean; onOpen: () => void }) {
  const t = useTranslations("messages");
  const format = useFormatter();
  const [now] = useState(() => Date.now());
  const order = c.about.order;
  const product = c.about.product;
  const name = otherName(c.other) ?? t("buyerAnon");
  const store = c.other.kind === "store";
  const what = order?.lines_summary?.first_name ?? product?.name ?? "";
  const photo = product?.photo?.thumb_url ?? order?.lines_summary?.photo?.thumb_url ?? null;
  const step = order ? railOf(order.status, false) : -1;
  const last = c.last;
  const mine = !!last && last.side === c.side;
  const lastText = last ? `${mine ? t("you") : ""}${last.text || t("photo")}` : "";
  return (
    <button
      type="button"
      className={styles.row}
      aria-current={current ? "true" : undefined}
      onClick={onOpen}
      style={kindColor(c.kind)}
      data-testid="conversation-row"
    >
      <span className="relative size-[42px]">
        <span className="relative block size-full overflow-hidden rounded-tile">
          <ProductPhoto
            url={photo}
            seed={store ? partySeed(c.other, c.id) : c.id}
            className="size-full"
          />
          {photo ? null : <ThumbIcon order={!!order} />}
        </span>
        <i
          aria-hidden
          className={cn(
            store ? styles.logo : "bg-avatar",
            "absolute -end-[5px] -bottom-[5px] grid size-[22px] place-items-center rounded-full border-2 border-bg font-display text-[9px] font-bold text-avatar-text not-italic",
          )}
          style={store ? partyTint(c.other, c.id) : undefined}
        >
          {initials(name)}
        </i>
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[14.5px] font-bold">{name}</span>
        <span className="block truncate font-mono text-[10.5px] font-semibold tracking-[0.08em] text-(--kc) uppercase">
          {order
            ? t("kind.order", { ref: order.reference, name: what })
            : t("kind.question", { name: what })}
        </span>
        <span
          className={cn(
            "block truncate text-[13px]",
            c.unread ? "font-bold text-text" : "font-normal text-muted",
          )}
        >
          {lastText}
        </span>
        {order || c.to_answer ? (
          <span className="mt-1.5 flex items-center gap-2">
            {order ? (
              <span className="flex gap-[3px]" aria-hidden>
                {RAIL.map((s, i) => (
                  <i
                    key={s}
                    className="h-[3px] w-[15px] rounded-xs"
                    style={{ background: i <= step ? "var(--step-blue)" : "var(--line-hi)" }}
                  />
                ))}
              </span>
            ) : null}
            {c.to_answer ? (
              <span className="shrink-0 rounded-xs border border-current px-1.5 font-mono text-[9.5px] font-bold tracking-[0.08em] text-warn-text uppercase">
                {t("todoChip")}
              </span>
            ) : null}
          </span>
        ) : null}
      </span>
      <span className="flex flex-col items-end gap-[7px]">
        <span className="font-mono text-[11px] text-faint">
          {last ? when(last.at, now, format, t("yesterday")) : ""}
        </span>
        {c.unread ? (
          <span
            className="grid h-5 min-w-5 place-items-center rounded-full bg-red px-1.5 font-mono text-[11px] font-bold text-on-red"
            aria-label={t("unreadAria", { n: c.unread })}
          >
            {c.unread}
          </span>
        ) : null}
      </span>
    </button>
  );
}

/** A thumb without a photo (drawing `.ms-thumb`): a box for an order, a tag for a question. */
export function ThumbIcon({ order }: { order: boolean }) {
  return (
    <Icon
      name={order ? "box" : "tag"}
      size={20}
      strokeWidth={1.5}
      aria-hidden
      className="absolute inset-0 m-auto text-on-photo"
    />
  );
}

/** "09:41" today, "hier", a weekday this week, else "21/09". */
function when(
  iso: string,
  now: number,
  format: ReturnType<typeof useFormatter>,
  yesterday: string,
): string {
  const at = new Date(iso);
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis" }).format(d);
  const today = new Date(now);
  if (day(at) === day(today)) return format.dateTime(at, { hour: "2-digit", minute: "2-digit" });
  if (day(at) === day(new Date(now - 86_400_000))) return yesterday;
  if (now - at.getTime() < 6 * 86_400_000) return format.dateTime(at, { weekday: "short" });
  return format.dateTime(at, { day: "2-digit", month: "2-digit" });
}
