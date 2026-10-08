"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { LoadMore, Skeleton, useCursorPagination } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";
import { cn } from "@/lib/utils";

import { listContent } from "../../api";
import {
  CONTENT_DECISIONS,
  CONTENT_SOURCES,
  CONTENT_STATUSES,
  itemKey,
  matches,
  moveKey,
  NAV_SHORTCUTS,
  nextAfter,
  parseItemKey,
  SOURCE_COUNT,
  TARGET_TYPES,
  type ContentSource,
  type ContentStatus,
  type ModItem,
  type ModStats,
  type TargetFilter,
} from "../../data";
import { useNow, useShortcuts } from "../../hooks";
import {
  ErrorLine,
  FilterChips,
  ListSearch,
  PickOne,
  SectionLabel,
  ShortcutLegend,
  SplitView,
} from "../kit";
import { ContentCase } from "./ContentCase";
import { ContentRow } from "./ContentRow";
import { useCodeWords } from "./words";

/**
 * Reported posts and comments: the queue (oldest report first) with its filters and counts, the
 * open case on the side. J / K move, Enter opens, one key per decision; after a decision the list
 * is read again and the next case opens.
 */
export function ContentPart({
  openKey,
  onOpen,
  stats,
  onChanged,
  reloadKey,
}: {
  openKey: string | null;
  onOpen: (key: string | null) => void;
  stats: ModStats | null;
  onChanged: () => void;
  reloadKey: number;
}) {
  const t = useTranslations("modCommunity.content");
  const words = useCodeWords();
  const now = useNow();
  const [status, setStatus] = useState<ContentStatus>("open");
  const [source, setSource] = useState<ContentSource>("all");
  const [type, setType] = useState<TargetFilter>("all");
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState<string | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useCursorPagination<ModItem>(
    (c, signal) => listContent({ status, source, type }, c, signal),
    { key: `${status}|${source}|${type}|${reloadKey}`, getKey: itemKey },
  );
  const rows = list.items.filter((it) =>
    matches(
      q,
      it.content.title,
      it.content.body,
      it.author?.display_name,
      it.community.name,
      // the reason as the row shows it (the page's locale) and the API's English label
      ...it.reasons.flatMap((r) => [words.reason(r.code, r.label), r.label]),
    ),
  );
  const keys = rows.map(itemKey);
  const open = parseItemKey(openKey) ? openKey : null;
  const focused = cursor && keys.includes(cursor) ? cursor : open;
  const initial = list.items.find((it) => itemKey(it) === open) ?? null;

  useShortcuts({
    j: () => setCursor(moveKey(keys, focused, 1)),
    k: () => setCursor(moveKey(keys, focused, -1)),
    Enter: focused ? () => onOpen(focused) : undefined,
    "/": () => search.current?.focus(),
    Escape: open ? () => onOpen(null) : undefined,
  });

  const decided = () => {
    const next = nextAfter(keys, open);
    void list.reload();
    onChanged();
    refreshModCounts();
    setCursor(null);
    onOpen(status === "open" ? next : open);
  };

  const count = (s: ContentSource) => {
    const field = SOURCE_COUNT[s];
    return status === "open" && stats && field ? stats[field] : null;
  };

  return (
    <div className="flex flex-col gap-3" data-testid="modc-content">
      <div
        className={cn("flex flex-wrap items-center gap-x-4 gap-y-2", open && "max-[900px]:hidden")}
      >
        <FilterChips
          items={CONTENT_STATUSES}
          value={status}
          onChange={(v) => {
            setStatus(v);
            setCursor(null);
          }}
          label={(v) => t(`status.${v}`)}
          count={(v) => (v === "open" ? (stats?.open_items ?? null) : null)}
          aria={t("statusAria")}
          testId="modc-status"
        />
        <span aria-hidden className="h-5 w-px bg-line max-[640px]:hidden" />
        <FilterChips
          items={CONTENT_SOURCES}
          value={source}
          onChange={setSource}
          label={(v) => t(`source.${v}`)}
          count={count}
          aria={t("sourceAria")}
          testId="modc-source"
        />
        <span aria-hidden className="h-5 w-px bg-line max-[640px]:hidden" />
        <FilterChips
          items={TARGET_TYPES}
          value={type}
          onChange={setType}
          label={(v) => t(`type.${v}`)}
          aria={t("typeAria")}
          testId="modc-type"
        />
        <span className="flex-1" />
        {stats ? (
          <span className="text-[12.5px] text-muted" data-testid="modc-autohidden">
            {t("autoHidden", { n: stats.auto_hidden })}
          </span>
        ) : null}
      </div>

      <SplitView
        testId="modc-split"
        open={!!open}
        list={
          <>
            <div className="flex flex-col gap-2 border-b border-line2 p-3">
              <ListSearch ref={search} value={q} onChange={setQ} placeholder={t("search")} />
              <SectionLabel
                trailing={
                  <span className="font-mono text-[10.5px] text-faint">
                    {status === "open" ? t("oldestFirst") : t("latestFirst")}
                  </span>
                }
              >
                {t("listTitle", { n: rows.length })}
              </SectionLabel>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto" data-testid="modc-list">
              {list.status === "loading" && list.items.length === 0 ? (
                <div className="flex flex-col gap-2 p-3">
                  {[0, 1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-[84px] rounded-md" />
                  ))}
                </div>
              ) : null}
              {list.error && list.items.length === 0 ? (
                <div className="p-3">
                  <ErrorLine error={list.error} onRetry={() => void list.reload()} />
                </div>
              ) : null}
              {list.status === "ready" && rows.length === 0 ? (
                <p
                  className="m-0 px-4 py-8 text-center text-[13px] text-muted"
                  data-testid="modc-empty"
                >
                  {q ? t("noMatch") : t(`empty.${status}`)}
                </p>
              ) : null}
              <ul className="m-0 list-none p-0">
                {rows.map((it) => {
                  const k = itemKey(it);
                  return (
                    <ContentRow
                      key={k}
                      item={it}
                      now={now}
                      open={k === open}
                      focused={k === focused}
                      onOpen={() => {
                        setCursor(k);
                        onOpen(k);
                      }}
                    />
                  );
                })}
              </ul>
              {list.items.length ? (
                <div className="p-3">
                  <LoadMore
                    pagination={list}
                    label={t("more")}
                    loadingLabel={t("loading")}
                    errorLabel={t("moreFailed")}
                    retryLabel={t("retry")}
                  />
                </div>
              ) : null}
            </div>
            <ShortcutLegend
              items={[
                ...NAV_SHORTCUTS.map((s) => ({ keys: s.keys, label: t(`keys.${s.id}`) })),
                ...CONTENT_DECISIONS.map((d) => ({
                  keys: [d.key.toUpperCase()],
                  label: t(`decisions.${d.id}.short`),
                })),
              ]}
            />
          </>
        }
        detail={
          open ? (
            <ContentCase
              key={open}
              caseKey={open}
              initial={initial}
              now={now}
              onDecided={decided}
              onBack={() => onOpen(null)}
            />
          ) : (
            <PickOne title={t("pick.title")} text={t("pick.text")} />
          )
        }
      />
    </div>
  );
}
