"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Chip, EmptyState, Icon, Mono, toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";
import { useFormatter } from "@/i18n";

import { decideOwnership, type OwnershipItem } from "../api";
import {
  AGE,
  CHECK_RESULTS,
  EXPIRING_MS,
  known,
  OWNERSHIP_DECISIONS,
  OWNERSHIP_FILTERS,
  OWNERSHIP_REASON_LIMITS,
  OWNERSHIP_REASONS,
  type OwnershipDecision,
  type OwnershipFilter,
} from "../data";
import { OwnershipCase } from "./OwnershipCase";
import { useErrorText, useKitWords } from "./words";
import { DecisionDialog } from "../kit/DecisionDialog";
import { isForbidden } from "../kit/errors";
import { useNow, useQueueKeys, useUrlParams, type Loaded } from "../kit/hooks";
import { ListBody, ListHead, ListSkeleton, QueueRow, SplitView, CaseSkeleton } from "../kit/layout";
import { countBy, matchesQuery, nextAfter } from "../kit/logic";
import { AgeTag, ErrorLine, FilterChips, SearchField } from "../kit/parts";

/**
 * The store ownership proofs to decide: the list (oldest first, filters with counts, a search),
 * the opened case beside it, the decision with a written reason; then the next case opens.
 */
export function OwnershipPart({ queue }: { queue: Loaded<OwnershipItem[]> }) {
  const t = useTranslations("modStores");
  const errorText = useErrorText();
  const words = useKitWords();
  const url = useUrlParams();
  const now = useNow();
  const [filter, setFilter] = useState<OwnershipFilter>("all");
  const [q, setQ] = useState("");
  const [dialog, setDialog] = useState<{ kind: OwnershipDecision; n: number; open: boolean }>({
    kind: "approve",
    n: 0,
    open: false,
  });

  const items = queue.data ?? [];
  const counts = countBy(items, OWNERSHIP_FILTERS, now);
  const test: (i: OwnershipItem, now: number) => boolean = OWNERSHIP_FILTERS.find(
    (f) => f.id === filter,
  )!.test;
  const shown = items.filter(
    (i) => test(i, now) && matchesQuery(q, i.store.handle, i.store.platform, i.code, i.store.url),
  );
  const ids = shown.map((i) => i.id);
  const idParam = url.get("id");
  const openId = idParam ?? ids[0] ?? null;
  const open = items.find((i) => i.id === openId) ?? null;
  const approveBlocked = !!open && open.store_currently_verified;
  // the values of the dialog's and the ready reasons' words
  const v = open
    ? {
        code: open.code,
        handle: open.store.handle ?? open.store.url,
        platform: words.platform(open.store.platform),
      }
    : { code: "", handle: "", platform: "" };

  const go = (id: string | null) => url.set({ id });
  const start = (kind: OwnershipDecision) => {
    if (!open || (kind === "approve" && approveBlocked)) return;
    setDialog((d) => ({ kind, n: d.n + 1, open: true }));
  };

  useQueueKeys({
    ids,
    current: openId,
    onOpen: go,
    onBack: () => go(null),
    actions: OWNERSHIP_DECISIONS.map((d) => ({
      key: d.key,
      run: () => start(d.id),
      disabled: !open || (d.id === "approve" && approveBlocked),
    })),
  });

  const decide = async (reason: string) => {
    if (!open) return;
    const kind = dialog.kind;
    await decideOwnership(open.id, kind, reason);
    const next = nextAfter(ids, open.id);
    const handle = open.store.handle ?? open.store.url;
    toast.success(t(`ownership.done.${kind}`, { handle }), {
      description: next ? t("ownership.done.next") : t("ownership.done.empty"),
    });
    refreshModCounts();
    queue.setData((d) => d?.filter((x) => x.id !== open.id));
    queue.reload();
    go(next);
  };

  const list = (
    <>
      <ListHead>
        <FilterChips
          items={OWNERSHIP_FILTERS.map((f) => ({
            id: f.id,
            label: t(`ownership.filters.${f.id}`),
            count: queue.data ? counts[f.id] : undefined,
          }))}
          value={filter}
          onChange={setFilter}
          label={t("ownership.filtersAria")}
        />
        <SearchField
          value={q}
          onChange={setQ}
          placeholder={t("ownership.search")}
          label={t("ownership.searchAria")}
        />
        <p className="m-0 font-mono text-[10.5px] tracking-[0.08em] text-faint uppercase">
          {queue.data ? t("ownership.count", { n: items.length }) : " "}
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
          {items.length ? t("ownership.noMatch") : t("ownership.empty.title")}
        </p>
      ) : null}
      <ListBody label={t("ownership.listAria")}>
        {shown.map((i) => (
          <Row key={i.id} item={i} open={i.id === openId} onOpen={go} now={now} />
        ))}
      </ListBody>
    </>
  );

  let detail: React.ReactNode;
  if (queue.loading && !queue.data) detail = <CaseSkeleton />;
  else if (queue.error && !queue.data) detail = null;
  else if (open)
    detail = (
      <OwnershipCase key={open.id} item={open} now={now} onDecide={start} onBack={() => go(null)} />
    );
  else if (idParam)
    detail = (
      <EmptyState
        icon={<Icon name="info" size={20} />}
        title={t("ownership.gone")}
        data-testid="case-gone"
      />
    );
  else
    detail = (
      <EmptyState
        size="lg"
        icon={<Icon name="storefront" size={20} />}
        title={t("ownership.empty.title")}
        text={t("ownership.empty.text")}
        data-testid="ownership-empty"
      />
    );

  return (
    <>
      <SplitView list={list} detail={detail} open={!!idParam} testId="ownership" />
      {open ? (
        <DecisionDialog
          key={dialog.n}
          open={dialog.open}
          onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))}
          title={t(`ownership.dialog.${dialog.kind}.title`, v)}
          effect={t(`ownership.dialog.${dialog.kind}.effect`, v)}
          check={dialog.kind === "approve" ? t("ownership.dialog.approve.check", v) : undefined}
          confirmLabel={t(`ownership.decisions.${dialog.kind}`)}
          tone={OWNERSHIP_DECISIONS.find((d) => d.id === dialog.kind)!.tone}
          reason={{
            ready: OWNERSHIP_REASONS[dialog.kind].map((id) => ({
              id,
              text: t(`reasons.${dialog.kind}.${id}` as "reasons.approve.codeVisible", v),
            })),
            limits: OWNERSHIP_REASON_LIMITS,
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
          testId="ownership-dialog"
        />
      ) : null}
    </>
  );
}

/** One verification in the list: the page, the code, how long it waits, what is special. */
function Row({
  item: i,
  open,
  onOpen,
  now,
}: {
  item: OwnershipItem;
  open: boolean;
  onOpen: (id: string) => void;
  now: number;
}) {
  const t = useTranslations("modStores");
  const format = useFormatter();
  const words = useKitWords();
  const check = known(CHECK_RESULTS, i.last_check_result);
  const expiring = Date.parse(i.expires_at) - now < EXPIRING_MS;
  const ownedElsewhere = i.store_currently_verified && !i.verified_by_requester;
  return (
    <QueueRow
      id={i.id}
      open={open}
      onOpen={onOpen}
      edge={ownedElsewhere ? "var(--warn-text)" : "var(--tint)"}
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-tile border border-line bg-panel2 text-muted">
        <Icon name="storefront" size={15} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <strong className="truncate text-[13.5px]">@{i.store.handle ?? i.store.url}</strong>
          <span className="flex-1" />
          <AgeTag at={i.requested_at} now={now} thresholds={AGE.ownership} />
        </span>
        <span className="mt-px block truncate font-mono text-[10px] tracking-[0.08em] text-faint uppercase">
          {words.platform(i.store.platform)} · <Mono>{i.code}</Mono>
        </span>
        <span className="mt-1.5 flex flex-wrap gap-1">
          {ownedElsewhere ? <Chip variant="warn">{t("ownership.row.ownedElsewhere")}</Chip> : null}
          {check ? (
            <Chip
              variant={
                check === "code_found"
                  ? "green"
                  : check === "code_in_page_body"
                    ? "warn"
                    : "neutral"
              }
            >
              {t(`checks.${check}`)}
            </Chip>
          ) : i.snapshot_id ? (
            <Chip>{t("ownership.row.checked")}</Chip>
          ) : null}
          <span
            className={expiring ? "text-[11px] font-bold text-warn-text" : "text-[11px] text-faint"}
          >
            {t("ownership.row.expires", {
              when: format.relativeTime(new Date(i.expires_at), now),
            })}
          </span>
        </span>
      </span>
    </QueueRow>
  );
}
