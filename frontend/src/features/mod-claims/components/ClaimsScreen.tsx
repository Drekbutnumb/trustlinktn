"use client";

import { useParams, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button, Icon, Kbd, SegmentedSwitch } from "@/components/ui";
import { ModerationFrame, refreshModCounts } from "@/features/shell";
import { usePathname, useRouter } from "@/i18n";
import { moderationHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import type { QueueStage } from "../api";
import { ClaimsNavContext, type ClaimsNav } from "../context";
import {
  asStage,
  DEFAULT_STAGE,
  filterCounts,
  isShortcutTarget,
  moveCursor,
  nextAfter,
  QUEUE_POLL_MS,
  STAGES,
  visibleItems,
  type SortId,
} from "../data";
import { useQueues } from "../hooks";
import { HelpDialog } from "./HelpDialog";
import { QueueList } from "./QueueList";

/** A window of the page is open: its own keys win. */
function layerOpen(): boolean {
  return !!document.querySelector('[role="dialog"], [role="alertdialog"]');
}

/**
 * Moderation › Réclamations (no drawing: built like "Ma boutique › Messages" and "Messages"). The
 * queues of `GET /moderation/claims` as the section's parts (`?part=`), the list on the left with
 * its search, chips and order, the open case on the right (`/moderation/claims/<id>`, the `[id]`
 * page rendered as `children`). On a phone: the list, then the case. The keyboard: J / K, Enter,
 * /, R, Esc, ? (the decisions' keys belong to the case).
 */
export function ClaimsScreen({ children }: { children: React.ReactNode }) {
  const t = useTranslations("modClaims");
  const params = useParams<{ id?: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const openId = params?.id ? decodeURIComponent(params.id) : null;
  const stage = asStage(search.get("part"));
  const mine = search.get("mine") === "1";
  const { queues, loading, refreshing, error, refresh } = useQueues(mine);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState<SortId>("oldest");
  const [cursor, setCursor] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const items = useMemo(() => queues[stage] ?? [], [queues, stage]);
  const counts = useMemo(() => filterCounts(items), [items]);
  const visible = useMemo(
    () => visibleItems(items, { query, filter, sort, stage }),
    [items, query, filter, sort, stage],
  );
  const ids = useMemo(() => visible.map((q) => q.claim.id), [visible]);
  const current =
    cursor && ids.includes(cursor)
      ? cursor
      : openId && ids.includes(openId)
        ? openId
        : (ids[0] ?? null);

  const queryString = useCallback(
    (s: QueueStage = stage, m: boolean = mine) => {
      const p = new URLSearchParams();
      if (s !== DEFAULT_STAGE) p.set("part", s);
      if (m) p.set("mine", "1");
      const str = p.toString();
      return str ? `?${str}` : "";
    },
    [stage, mine],
  );
  const hrefOf = useCallback(
    (id: string | null) =>
      `${id ? moderationHref("claims", id) : moderationHref("claims")}${queryString()}`,
    [queryString],
  );
  const open = useCallback(
    (id: string | null) => {
      if (id) setCursor(id);
      router.push(hrefOf(id), { scroll: false });
    },
    [hrefOf, router],
  );
  const setStage = useCallback(
    (s: string) => {
      setCursor(null);
      setFilter("all");
      router.replace(`${pathname}${queryString(asStage(s), mine)}`, { scroll: false });
    },
    [mine, pathname, queryString, router],
  );
  const setMine = useCallback(
    (m: boolean) => {
      setCursor(null);
      router.replace(`${pathname}${queryString(stage, m)}`, { scroll: false });
    },
    [pathname, queryString, router, stage],
  );

  // New claims arrive while the page is open: look again now and then (not while hidden).
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, QUEUE_POLL_MS);
    return () => window.clearInterval(id);
  }, [refresh]);

  const stageOfOpen = useMemo(
    () =>
      openId ? (STAGES.find((s) => queues[s]?.some((q) => q.claim.id === openId)) ?? null) : null,
    [openId, queues],
  );

  const nav = useMemo<ClaimsNav>(
    () => ({
      stage,
      openId,
      open,
      refreshQueues: refresh,
      firstId: ids[0] ?? null,
      shown: ids.length,
      showHelp: () => setHelp(true),
      itemOf: (id) => {
        for (const s of STAGES) {
          const hit = queues[s]?.find((q) => q.claim.id === id);
          if (hit) return hit;
        }
        return null;
      },
      afterDecision: (claimId, leftQueue) => {
        refreshModCounts();
        refresh();
        if (leftQueue) open(nextAfter(ids, claimId));
      },
    }),
    [ids, open, openId, queues, refresh, stage],
  );

  // The list's keys (J / K / Enter / / / R / Esc / ?); the case listens to its own.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isShortcutTarget(e) || layerOpen()) return;
      const key = e.key;
      if (key === "j" || key === "J" || key === "k" || key === "K") {
        e.preventDefault();
        const next = moveCursor(ids, current, key.toLowerCase() === "j" ? 1 : -1);
        if (next) {
          setCursor(next);
          document.querySelector(`[data-row-id="${next}"]`)?.scrollIntoView({ block: "nearest" });
        }
      } else if (key === "Enter" && current && current !== openId) {
        e.preventDefault();
        open(current);
      } else if (key === "/") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (key === "r" || key === "R") {
        e.preventDefault();
        refresh();
      } else if (key === "?") {
        e.preventDefault();
        setHelp(true);
      } else if (key === "Escape" && openId) {
        open(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, ids, open, openId, refresh]);

  const subs = STAGES.map((s) => ({
    id: s,
    label: t(`stages.${s}.label` as "stages.submitted.label"),
    count: queues[s]?.length,
  }));

  return (
    <ModerationFrame
      section="claims"
      subs={subs}
      sub={stage}
      onSub={setStage}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedSwitch
            size="sm"
            aria-label={t("list.whoseAria")}
            options={[
              { value: "all", label: t("list.whose.all") },
              { value: "mine", label: t("list.whose.mine") },
            ]}
            value={mine ? "mine" : "all"}
            onValueChange={(v) => setMine(v === "mine")}
            data-testid="mod-claims-mine"
          />
          <Button
            size="sm"
            variant="subtle"
            onClick={refresh}
            loading={refreshing}
            data-testid="mod-claims-refresh"
          >
            {refreshing ? null : <Icon name="refresh" size={14} />}
            {t("list.refresh")}
            <Kbd className="max-md:hidden">R</Kbd>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setHelp(true)}
            aria-label={t("help.open")}
            className="max-md:hidden"
            data-testid="mod-claims-help"
          >
            <Icon name="info" size={14} />
            <Kbd>?</Kbd>
          </Button>
        </div>
      }
    >
      <ClaimsNavContext.Provider value={nav}>
        <div
          className="grid items-start gap-4 lg:grid-cols-[minmax(300px,370px)_minmax(0,1fr)]"
          data-testid="mod-claims"
          data-stage={stage}
        >
          <QueueList
            className={cn(openId && "max-lg:hidden")}
            stage={stage}
            items={visible}
            total={items.length}
            counts={counts}
            loading={loading}
            error={error}
            onRetry={refresh}
            query={query}
            onQuery={setQuery}
            filter={filter}
            onFilter={setFilter}
            sort={sort}
            onSort={setSort}
            cursor={current}
            openId={openId}
            hrefOf={hrefOf}
            onPick={setCursor}
            searchRef={searchRef}
            elsewhere={stageOfOpen && stageOfOpen !== stage ? stageOfOpen : null}
            onStage={setStage}
          />
          <div className={cn("min-w-0", !openId && "max-lg:hidden")}>{children}</div>
        </div>
        <HelpDialog open={help} onOpenChange={setHelp} />
      </ClaimsNavContext.Provider>
    </ModerationFrame>
  );
}
