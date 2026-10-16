"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Chip, EmptyState, Icon, toast } from "@/components/ui";
import {
  AgeTag,
  CaseSkeleton,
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
  useNow,
  useQueueKeys,
  useUrlParams,
  type Loaded,
} from "@/features/mod-stores";
import { refreshModCounts } from "@/features/shell";

import { decideEdge, type Suggestion, type Suggestions } from "../api";
import {
  AGE,
  memberTitle,
  READY_REASONS,
  REASON_LIMITS,
  reasonCounts,
  SUGGESTION_DECISIONS,
  type SuggestionDecision,
} from "../data";
import { memberIcon } from "../data";
import { SuggestionCase } from "./SuggestionCase";
import { useCodeWords, useErrorText } from "./words";

/**
 * The suggested links to decide: the list (newest first, a chip per reason with its count, a
 * search in what the list holds), the opened suggestion beside it with both ends and where it was
 * read, the decision with a written reason (C confirm, X refuse: R stays "Actualiser"); then the
 * next one opens.
 */
export function SuggestionsPart({ queue }: { queue: Loaded<Suggestions> }) {
  const t = useTranslations("modIdentity");
  const words = useCodeWords();
  const errorText = useErrorText();
  const url = useUrlParams();
  const now = useNow();
  const [reason, setReason] = useState<string>("all");
  const [q, setQ] = useState("");
  const [dialog, setDialog] = useState<{ kind: SuggestionDecision; n: number; open: boolean }>({
    kind: "confirm",
    n: 0,
    open: false,
  });

  const items = queue.data?.items ?? [];
  const reasons = reasonCounts(items);
  const shown = items.filter(
    (s) =>
      (reason === "all" || s.edge.reason === reason) &&
      matchesQuery(q, memberTitle(s.a), memberTitle(s.b), s.a.display, s.b.display),
  );
  const ids = shown.map((s) => s.edge.id);
  const idParam = url.get("id");
  const openId = idParam ?? ids[0] ?? null;
  const open = items.find((s) => s.edge.id === openId) ?? null;
  const go = (id: string | null) => url.set({ id });
  const start = (kind: SuggestionDecision) => {
    if (!open) return;
    setDialog((d) => ({ kind, n: d.n + 1, open: true }));
  };

  useQueueKeys({
    ids,
    current: openId,
    onOpen: go,
    onBack: () => go(null),
    actions: SUGGESTION_DECISIONS.map((d) => ({
      key: d.key,
      run: () => start(d.id),
      disabled: !open,
    })),
  });

  const v = open ? { a: memberTitle(open.a), b: memberTitle(open.b) } : { a: "", b: "" };
  const decide = async (text: string) => {
    if (!open) return;
    const kind = dialog.kind;
    await decideEdge(open.edge.id, kind, text);
    const next = nextAfter(ids, open.edge.id);
    toast.success(t(`done.${kind}`, v), {
      description: next ? t("done.next") : t("done.empty"),
    });
    refreshModCounts();
    queue.setData((d) =>
      d ? { ...d, items: d.items.filter((x) => x.edge.id !== open.edge.id) } : d,
    );
    queue.reload();
    go(next);
  };

  const list = (
    <>
      <ListHead>
        <FilterChips
          items={[
            { id: "all", label: t("filters.all"), count: queue.data ? items.length : undefined },
            ...reasons.map((r) => ({ id: r.reason, label: words.reason(r.reason), count: r.n })),
          ]}
          value={reason}
          onChange={setReason}
          label={t("filters.aria")}
        />
        <SearchField
          value={q}
          onChange={setQ}
          placeholder={t("suggestions.search")}
          label={t("suggestions.searchAria")}
        />
        <p className="m-0 font-mono text-[10.5px] tracking-[0.08em] text-faint uppercase">
          {queue.data ? t("suggestions.count", { n: queue.data.total }) : " "}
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
          {items.length ? t("suggestions.noMatch") : t("suggestions.empty.title")}
        </p>
      ) : null}
      <ListBody label={t("suggestions.listAria")}>
        {shown.map((s) => (
          <Row key={s.edge.id} s={s} open={s.edge.id === openId} onOpen={go} now={now} />
        ))}
      </ListBody>
    </>
  );

  let detail: React.ReactNode;
  if (queue.loading && !queue.data) detail = <CaseSkeleton />;
  else if (queue.error && !queue.data) detail = null;
  else if (open)
    detail = (
      <SuggestionCase key={open.edge.id} s={open} onDecide={start} onBack={() => go(null)} />
    );
  else if (idParam)
    detail = (
      <EmptyState
        icon={<Icon name="info" size={20} />}
        title={t("suggestions.gone")}
        data-testid="case-gone"
      />
    );
  else
    detail = (
      <EmptyState
        size="lg"
        icon={<Icon name="chain" size={20} />}
        title={t("suggestions.empty.title")}
        text={t("suggestions.empty.text")}
        data-testid="suggestions-empty"
      />
    );

  return (
    <>
      <SplitView list={list} detail={detail} open={!!idParam} testId="identity-suggestions" />
      {open ? (
        <DecisionDialog
          key={dialog.n}
          open={dialog.open}
          onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))}
          title={t(`dialog.${dialog.kind}.title`, v)}
          effect={t(`dialog.${dialog.kind}.effect`, v)}
          confirmLabel={t(`decisions.${dialog.kind}`)}
          tone={SUGGESTION_DECISIONS.find((d) => d.id === dialog.kind)!.tone}
          reason={{
            ready: READY_REASONS[dialog.kind].map((id) => ({
              id,
              text: t(`reasons.${dialog.kind}.${id}` as "reasons.confirm.sameNumber", v),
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
          testId="identity-dialog"
        />
      ) : null}
    </>
  );
}

/** One suggestion in the list: both ends, the reason, how long it waits. */
function Row({
  s,
  open,
  onOpen,
  now,
}: {
  s: Suggestion;
  open: boolean;
  onOpen: (id: string) => void;
  now: number;
}) {
  const t = useTranslations("modIdentity");
  const words = useCodeWords();
  return (
    <QueueRow
      id={s.edge.id}
      open={open}
      onOpen={onOpen}
      edge={s.same_group ? "var(--line-hi)" : "var(--tint)"}
      muted={s.same_group}
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-tile border border-line bg-panel2 text-muted">
        <Icon name={memberIcon(s.a.type)} size={15} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <strong className="truncate text-[13.5px]">{memberTitle(s.a)}</strong>
          <span className="flex-1" />
          <AgeTag at={s.edge.created_at} now={now} thresholds={AGE} />
        </span>
        <span className="mt-px flex min-w-0 items-center gap-1 text-[12.5px] text-text-soft">
          <Icon name="chain" size={12} className="shrink-0 text-muted" />
          <span className="truncate">{memberTitle(s.b)}</span>
        </span>
        <span className="mt-1.5 flex flex-wrap gap-1">
          <Chip>{words.reason(s.edge.reason)}</Chip>
          {s.edge.claim_id ? <Chip>{t("row.fromClaim")}</Chip> : null}
          {s.same_group ? <Chip variant="neutral">{t("row.sameGroup")}</Chip> : null}
        </span>
      </span>
    </QueueRow>
  );
}
