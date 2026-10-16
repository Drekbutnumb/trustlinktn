"use client";

import { Keyboard, RefreshCw } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";

import { Button, EmptyState, Icon, Kbd, useMediaQuery } from "@/components/ui";
import { isStaff, ModerationFrame } from "@/features/shell";
import { usePathname } from "@/i18n";
import { useMe } from "@/lib/api";
import { useLookupWords } from "@/lib/lookups";
import { cn } from "@/lib/utils";

import {
  applyFilter,
  caseIdOf,
  casePath,
  countFilters,
  nextAfter,
  PARTS,
  partCounts,
  partOf,
  POLL,
  QUEUE_LIMITS,
  sameClaim,
  visibleFilters,
  type FilterId,
  type Part,
} from "../data";
import { useErrorText, useKeys, useQueue, useReview } from "../hooks";
import { CaseView } from "./CaseView";
import { QueueList } from "./QueueList";
import { ShortcutsDialog } from "./ShortcutsDialog";

/** Wide screens show the queue and the opened file side by side. */
const WIDE = "(min-width: 901px)";

/**
 * Modération › Preuves à masquer (no drawing: built like "Ma boutique › Messages" and the
 * Messages page). The queue on the left (oldest first), the opened file on the right with its
 * masking tool; on a phone the queue, then the file. The opened file is in the address
 * (`/moderation/evidence/<id>`, written with the History API so the queue stays as it is) and the
 * chosen part in `?part=`, so a link opens the same file at the same place.
 */
export function EvidenceScreen() {
  const t = useTranslations("modEvidence");
  const lookups = useLookupWords();
  const errorText = useErrorText();
  const params = useSearchParams();
  const pathname = usePathname();
  const { me } = useMe();
  const staff = isStaff(me?.role);
  const wide = useMediaQuery(WIDE);
  const part = partOf(params.get("part"));
  const selected = caseIdOf(pathname);

  const [limit, setLimit] = useState<number>(QUEUE_LIMITS[0]);
  const queue = useQueue(staff, limit);
  const [filter, setFilter] = useState<FilterId>("all");
  const [q, setQ] = useState("");
  const [cursorId, setCursorId] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const [polls, setPolls] = useState(0);

  const items = queue.items;
  const counts = useMemo(() => countFilters(items ?? []), [items]);
  const kindWords = useCallback((k: string) => lookups.kind(k) ?? k, [lookups]);
  const shown = useMemo(
    () => applyFilter(items ?? [], filter, q, kindWords),
    [items, filter, q, kindWords],
  );
  const ids = useMemo(() => shown.map((i) => i.evidence.id), [shown]);
  const current = selected ?? (wide ? (ids[0] ?? null) : null);
  // the opened file's row; a file opened by its link but not in this list (reviewed, filtered
  // out) leaves every row unmarked until J / K, never the first row as if it were the one open
  const cursor =
    cursorId && ids.includes(cursorId)
      ? cursorId
      : current && ids.includes(current)
        ? current
        : current
          ? null
          : (ids[0] ?? null);
  const item = items?.find((i) => i.evidence.id === current);
  const pending = item?.evidence.processing_status === "pending";
  const rv = useReview(current, staff, pending ? "pending" : "settled");
  const claimId = rv.review?.claim_id ?? item?.claim_id ?? null;
  const siblings = useMemo(
    () => sameClaim(items ?? [], claimId, current ?? ""),
    [items, claimId, current],
  );
  const at = current ? ids.indexOf(current) : -1;
  const nextId = (at >= 0 ? ids[at + 1] : ids.find((id) => id !== current)) ?? null;

  // While the opened file is still processing, the queue is asked again now and then.
  const reloadQueue = queue.reload;
  useEffect(() => {
    if (!pending || polls >= POLL.times) return;
    const timer = window.setTimeout(() => {
      setPolls((n) => n + 1);
      if (document.visibilityState === "visible") reloadQueue();
    }, POLL.everyMs);
    return () => window.clearTimeout(timer);
  }, [pending, polls, reloadQueue]);

  const go = useCallback((id: string | null) => {
    window.history.pushState(
      null,
      "",
      `${casePath(window.location.pathname, id)}${window.location.search}`,
    );
  }, []);
  const open = useCallback(
    (id: string) => {
      setCursorId(id);
      go(id);
    },
    [go],
  );
  const setPart = useCallback((p: Part) => {
    const url = new URL(window.location.href);
    url.searchParams.set("part", p);
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }, []);
  const move = (step: 1 | -1) => {
    const from = ids.indexOf(cursor ?? "");
    const to = ids[Math.min(ids.length - 1, Math.max(0, from + step))];
    if (to) setCursorId(to);
  };

  useKeys(
    {
      down: () => move(1),
      up: () => move(-1),
      open: () => (cursor ? open(cursor) : undefined),
      help: () => setHelp(true),
    },
    { enabled: staff },
  );

  const onLeft = () => {
    const next = current ? nextAfter(ids, current) : null;
    reloadQueue();
    if (next && next !== current) open(next);
    else rv.reload();
  };

  const partCount = partCounts(rv.review);
  const subs = PARTS.map((p) => ({
    id: p,
    label: t(`parts.${p}` as "parts.mask"),
    count: partCount[p] || undefined,
  }));

  return (
    <ModerationFrame
      section="evidence"
      subs={subs}
      sub={part}
      onSub={(s) => setPart(partOf(s))}
      actions={
        <span className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              reloadQueue();
              if (current) rv.reload();
            }}
            data-testid="evidence-refresh"
          >
            <RefreshCw size={13} aria-hidden />
            {t("actions.refresh")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setHelp(true)}
            aria-label={t("keys.title")}
            title={t("keys.title")}
            data-testid="evidence-keys-open"
          >
            <Keyboard size={15} aria-hidden />
            <Kbd className="px-1 py-0 text-[10px]">?</Kbd>
          </Button>
        </span>
      }
    >
      <div
        className="grid grid-cols-[minmax(290px,340px)_minmax(0,1fr)] items-start gap-4 max-[900px]:grid-cols-1"
        data-testid="evidence-screen"
        data-has-selection={selected ? "true" : "false"}
      >
        <QueueList
          className={selected ? "max-[900px]:hidden" : undefined}
          items={items}
          shown={shown}
          error={queue.error}
          errorText={errorText}
          filters={visibleFilters(counts, filter)}
          counts={counts}
          filter={filter}
          onFilter={setFilter}
          q={q}
          onQ={setQ}
          current={current}
          cursor={cursor}
          onOpen={open}
          limit={limit}
          onMore={() => setLimit(QUEUE_LIMITS.at(-1)!)}
          onRetry={reloadQueue}
        />
        <div className={cn("min-w-0", !selected && "max-[900px]:hidden")}>
          {current ? (
            <CaseView
              key={current}
              review={rv.review}
              error={rv.error}
              loading={rv.loading}
              update={rv.update}
              reload={rv.reload}
              item={item}
              siblings={siblings}
              part={part}
              onPart={setPart}
              isAdmin={me?.role === "admin"}
              nextId={nextId}
              onOpen={open}
              onBack={() => go(null)}
              onChanged={reloadQueue}
              onLeft={onLeft}
            />
          ) : (
            <EmptyState
              size="lg"
              icon={<Icon name="image" />}
              title={items && items.length === 0 ? t("queue.empty.title") : t("case.pick")}
              text={items && items.length === 0 ? t("queue.empty.text") : t("case.pickText")}
              className="rounded-xl"
              data-testid="evidence-pick"
            />
          )}
        </div>
      </div>
      <ShortcutsDialog open={help} onOpenChange={setHelp} />
    </ModerationFrame>
  );
}
