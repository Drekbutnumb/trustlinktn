"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Chip, Icon, toast } from "@/components/ui";
import {
  AgeTag,
  CaseSkeleton,
  countBy,
  DecisionDialog,
  ErrorLine,
  FilterChips,
  isForbidden,
  ListBody,
  ListHead,
  ListSkeleton,
  matchesQuery,
  nextAfter,
  QueueRow,
  SearchField,
  SplitView,
  useLoad,
  useNow,
  useQueueKeys,
  useUrlParams,
  type Loaded,
} from "@/features/mod-stores";
import { ModerationFrame, refreshModCounts } from "@/features/shell";

import { decideAppeal, listAppeals, type Appeal } from "../api";
import {
  AGE,
  APPEAL_FILTERS,
  canOverturn,
  DECISIONS,
  readContext,
  readyReasons,
  REASON_LIMITS,
  searchable,
  SHORTCUTS,
  TARGET_LOOK,
  targetOf,
  type AppealFilter,
  type Decision,
} from "../data";
import { AppealCase } from "./AppealCase";
import { EmptyCase, OUTLINE_CHIP } from "./parts";
import { useErrorText } from "./words";

/**
 * "Modération › Recours" (no drawing: built like the other moderator queues): the open appeals
 * this moderator may decide (never against their own decision), oldest first; the opened appeal
 * shows the decision and the appeal side by side; keep or change it with a written reason. The
 * opened appeal lives in the URL (`?id=`).
 */
export function ModAppealsScreen() {
  const t = useTranslations("modAppeals");
  const queue = useLoad("appeals", (signal) => listAppeals(signal));
  return (
    <ModerationFrame
      section="appeals"
      counts={queue.data ? { appeals: queue.data.length } : undefined}
      refresh={{ onRefresh: queue.reload, busy: queue.loading, testId: "mod-refresh" }}
      help={{
        testId: "appeals-help",
        groups: [
          {
            keys: SHORTCUTS.map((s) => ({
              keys: s.keys,
              label: t(`keys.${s.id}` as "keys.move"),
            })),
          },
        ],
      }}
    >
      <Appeals queue={queue} />
    </ModerationFrame>
  );
}

function Appeals({ queue }: { queue: Loaded<Appeal[]> }) {
  const t = useTranslations("modAppeals");
  const errorText = useErrorText();
  const url = useUrlParams();
  const now = useNow();
  const [filter, setFilter] = useState<AppealFilter>("all");
  const [q, setQ] = useState("");
  const [dialog, setDialog] = useState<{ kind: Decision; n: number; open: boolean }>({
    kind: "uphold",
    n: 0,
    open: false,
  });

  const items = queue.data ?? [];
  const counts = countBy(items, APPEAL_FILTERS, now);
  const test: (a: Appeal, now: number) => boolean = APPEAL_FILTERS.find(
    (f) => f.id === filter,
  )!.test;
  const shown = items.filter((a) => test(a, now) && matchesQuery(q, ...searchable(a)));
  const ids = shown.map((a) => a.id);
  const idParam = url.get("id");
  const openId = idParam ?? ids[0] ?? null;
  const open = items.find((a) => a.id === openId) ?? null;
  const type = open ? targetOf(open) : null;

  const go = (id: string | null) => url.set({ id });
  const keys = SHORTCUTS.slice(0, 2).map((s) => ({
    keys: s.keys,
    label: t(`keys.${s.id}` as "keys.move"),
  }));
  const start = (kind: Decision) => {
    if (!open || (kind === "overturn" && !canOverturn(open))) return;
    setDialog((d) => ({ kind, n: d.n + 1, open: true }));
  };

  useQueueKeys({
    ids,
    current: openId,
    onOpen: go,
    onBack: () => go(null),
    actions: DECISIONS.map((d) => ({
      key: d.key,
      run: () => start(d.id),
      disabled: !open || (d.id === "overturn" && !canOverturn(open)),
    })),
  });

  const decide = async (reason: string) => {
    if (!open) return;
    const kind = dialog.kind;
    await decideAppeal(open.id, kind, reason);
    const next = nextAfter(ids, open.id);
    const title = kind === "overturn" && type ? t(`done.overturn.${type}`) : t("done.uphold");
    toast.success(title, {
      description: `${t("done.notified")} ${next ? t("done.next") : t("done.empty")}`,
    });
    refreshModCounts();
    queue.setData((d) => d?.filter((a) => a.id !== open.id));
    queue.reload();
    go(next);
  };

  const list = (
    <>
      <ListHead>
        <FilterChips
          items={APPEAL_FILTERS.map((f) => ({
            id: f.id,
            label: t(`filters.${f.id}`),
            count: queue.data ? counts[f.id] : undefined,
          }))}
          value={filter}
          onChange={setFilter}
          label={t("filtersAria")}
        />
        <SearchField value={q} onChange={setQ} placeholder={t("search")} label={t("searchAria")} />
        <p className="m-0 font-mono text-[10.5px] tracking-[0.08em] text-faint uppercase">
          {queue.data ? t("count", { n: items.length }) : " "}
        </p>
      </ListHead>
      {queue.loading && !queue.data ? <ListSkeleton /> : null}
      {queue.error && !queue.data ? (
        <div className="p-4">
          <ErrorLine>{isForbidden(queue.error) ? t("denied") : errorText(queue.error)}</ErrorLine>
        </div>
      ) : null}
      {queue.data && shown.length === 0 ? (
        <p className="m-0 px-4 py-6 text-[13px] text-muted" data-testid="queue-empty">
          {items.length ? t("noMatch") : t("empty.title")}
        </p>
      ) : null}
      <ListBody label={t("listAria")}>
        {shown.map((a) => (
          <Row key={a.id} appeal={a} open={a.id === openId} onOpen={go} now={now} />
        ))}
      </ListBody>
    </>
  );

  let detail: React.ReactNode;
  if (queue.loading && !queue.data) detail = <CaseSkeleton />;
  else if (queue.error && !queue.data) detail = null;
  else if (open)
    detail = (
      <AppealCase key={open.id} appeal={open} now={now} onDecide={start} onBack={() => go(null)} />
    );
  else if (idParam)
    detail = (
      <EmptyCase
        icon="scale"
        title={t("gone")}
        action={ids[0] ? { label: t("openOldest"), onClick: () => go(ids[0]!) } : null}
        keys={keys}
        testId="case-gone"
      />
    );
  else
    detail = (
      <EmptyCase
        icon="scale"
        title={t("empty.title")}
        text={t("empty.text")}
        keys={keys}
        testId="appeals-empty"
      />
    );

  return (
    <>
      <SplitView list={list} detail={detail} open={!!idParam} testId="appeals" />
      {open ? (
        <DecisionDialog
          key={dialog.n}
          open={dialog.open}
          onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))}
          title={t(`dialog.${dialog.kind}.title`)}
          effect={
            dialog.kind === "uphold"
              ? t("dialog.uphold.effect")
              : type
                ? t(`dialog.overturn.effect.${type}`)
                : undefined
          }
          confirmLabel={t(`decisions.${dialog.kind}`)}
          tone={DECISIONS.find((d) => d.id === dialog.kind)!.tone}
          reason={{
            ready: readyReasons(dialog.kind, type, open.decision_current).map((id) => ({
              id,
              text: t(`reasons.${id}` as "reasons.factsStand"),
            })),
            limits: REASON_LIMITS,
            labels: {
              ready: t("reason.ready"),
              field: t("reason.field"),
              placeholder: t("reason.placeholder"),
              count: (n, max) => t("reason.count", { n, max }),
              tooShort: (min) => t("reason.tooShort", { min }),
              shownTo: t("reason.shownTo"),
            },
          }}
          cancelLabel={t("cancel")}
          closeLabel={t("close")}
          sendHint={t("reason.sendHint")}
          onConfirm={decide}
          errorText={errorText}
          testId="appeal-dialog"
        />
      ) : null}
    </>
  );
}

/** One appeal in the list: its kind, what it is about, an excerpt, how long it waits. */
function Row({
  appeal: a,
  open,
  onOpen,
  now,
}: {
  appeal: Appeal;
  open: boolean;
  onOpen: (id: string) => void;
  now: number;
}) {
  const t = useTranslations("modAppeals");
  const type = targetOf(a);
  const c = readContext(a);
  const look = type ? TARGET_LOOK[type] : null;
  const about =
    c?.type === "claim_outcome"
      ? c.title
      : c?.type === "ownership_rejection"
        ? `@${c.handle ?? c.url ?? ""}`
        : type
          ? t(`types.${type}`)
          : a.target_type;
  return (
    <QueueRow id={a.id} open={open} onOpen={onOpen} edge={open ? "var(--red)" : undefined}>
      <span className="grid size-8 shrink-0 place-items-center rounded-tile border border-line bg-panel2 text-muted">
        <Icon name={look?.icon ?? "scale"} size={15} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <strong className="truncate text-[13.5px]">{about}</strong>
          <span className="flex-1" />
          <AgeTag at={a.created_at} now={now} thresholds={AGE} />
        </span>
        <span className="mt-px block truncate font-mono text-[10px] tracking-[0.08em] text-faint uppercase">
          {type ? t(`types.${type}`) : a.target_type}
        </span>
        <span className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-muted">{a.text}</span>
        {!a.decision_current ? (
          <span className="mt-1.5 flex">
            <Chip variant="neutral" dot dotClassName="bg-red" className={OUTLINE_CHIP}>
              {t("row.changed")}
            </Chip>
          </span>
        ) : null}
      </span>
    </QueueRow>
  );
}
