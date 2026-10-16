"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, EmptyState, Icon, Kbd, toast } from "@/components/ui";
import {
  ActionBar,
  AgeTag,
  CaseCard,
  CaseSkeleton,
  CopyId,
  ErrorLine,
  FilterChips,
  FullDate,
  isForbidden,
  ListBody,
  ListHead,
  ListSkeleton,
  nextAfter,
  Notice,
  QueueRow,
  SectionHead,
  ShortcutHints,
  SplitView,
  useNow,
  useQueueKeys,
  useUrlParams,
  type Loaded,
} from "@/features/mod-stores";
import { refreshModCounts } from "@/features/shell";

import {
  clearFlag,
  restoreReports,
  revokeReports,
  type Flag,
  type Flags,
  type FlagStatus,
} from "../api";
import {
  AGE,
  FLAG_DECISIONS,
  FLAG_STATUSES,
  overThreshold,
  ratioOf,
  SHORTCUTS,
  type Decision,
} from "../data";
import { DecideDialog, type DecisionValues } from "./DecideDialog";
import { FlagStatusChip, NumbersStrip, RevocationLine, useErrorText, WhoChecked } from "./parts";

/**
 * The accounts the nightly scan flagged (buyer checks of the last days far above their orders):
 * the list by state (open first), the opened flag beside it with the account, its store, the
 * numbers against the scan's rule, and the two decisions of an open flag: revoke the buyer
 * reports (red, V) or clear the flag (L), each with a written reason; then the next one opens.
 */
export function FlagsPart({
  queue,
  status,
  onStatus,
}: {
  queue: Loaded<Flags>;
  status: FlagStatus;
  onStatus: (s: FlagStatus) => void;
}) {
  const t = useTranslations("modBuyerReports");
  const errorText = useErrorText();
  const url = useUrlParams();
  const now = useNow();
  const [dialog, setDialog] = useState<{ kind: Decision; n: number; open: boolean } | null>(null);
  const items = queue.data?.items ?? [];
  const ids = items.map((f) => f.id);
  const idParam = url.get("id");
  const openId = idParam ?? ids[0] ?? null;
  const open = items.find((f) => f.id === openId) ?? null;
  const go = (id: string | null) => url.set({ id });
  const start = (kind: Decision) => {
    if (!open) return;
    if (kind !== "restore" && open.status !== "open") return;
    setDialog((d) => ({ kind, n: (d?.n ?? 0) + 1, open: true }));
  };

  useQueueKeys({
    ids,
    current: openId,
    onOpen: go,
    onBack: () => go(null),
    actions: FLAG_DECISIONS.map((d) => ({
      key: d.key,
      run: () => start(d.id),
      disabled: !open || open.status !== "open",
    })),
  });

  const values: DecisionValues = open
    ? {
        store: open.store?.name ?? open.account?.nickname ?? "",
        checks: open.numbers.checks,
        orders: open.numbers.orders,
        code: "",
      }
    : { store: "", checks: 0, orders: 0, code: "" };

  const decide = async (reason: string) => {
    if (!open || !dialog) return;
    const kind = dialog.kind;
    if (kind === "revoke" && open.account) await revokeReports(open.account.id, reason, open.id);
    else if (kind === "clear") await clearFlag(open.id, reason);
    else if (kind === "restore" && open.account) await restoreReports(open.account.id, reason);
    const next = kind === "restore" ? open.id : nextAfter(ids, open.id);
    toast.success(t(`done.${kind}`, values), {
      description: kind === "restore" ? undefined : next ? t("done.next") : t("done.empty"),
    });
    refreshModCounts();
    if (kind !== "restore")
      queue.setData((d) => (d ? { ...d, items: d.items.filter((x) => x.id !== open.id) } : d));
    queue.reload();
    go(next);
  };

  const list = (
    <>
      <ListHead>
        <FilterChips
          items={FLAG_STATUSES.map((s) => ({
            id: s,
            label: t(`statuses.${s}`),
            count: s === "open" ? queue.data?.open : s === status ? items.length : undefined,
          }))}
          value={status}
          onChange={(s) => onStatus(s)}
          label={t("flags.filtersAria")}
        />
        {queue.data ? (
          <p className="m-0 text-[12px] leading-snug text-faint" data-testid="flags-rule">
            {t("flags.rule", {
              days: queue.data.thresholds.days,
              min: queue.data.thresholds.min_checks,
              ratio: queue.data.thresholds.ratio,
            })}
          </p>
        ) : null}
      </ListHead>
      {queue.loading && !queue.data ? <ListSkeleton /> : null}
      {queue.error && !queue.data ? (
        <div className="p-4">
          <ErrorLine>{isForbidden(queue.error) ? t("denied") : errorText(queue.error)}</ErrorLine>
        </div>
      ) : null}
      {queue.data && items.length === 0 ? (
        <p className="m-0 px-4 py-6 text-[13px] text-muted" data-testid="queue-empty">
          {t(`flags.none.${status}`)}
        </p>
      ) : null}
      <ListBody label={t("flags.listAria")}>
        {items.map((f) => (
          <Row key={f.id} f={f} open={f.id === openId} onOpen={go} now={now} />
        ))}
      </ListBody>
    </>
  );

  let detail: React.ReactNode;
  if (queue.loading && !queue.data) detail = <CaseSkeleton />;
  else if (queue.error && !queue.data) detail = null;
  else if (open)
    detail = (
      <FlagCase
        key={open.id}
        f={open}
        thresholds={queue.data!.thresholds}
        onDecide={start}
        onBack={() => go(null)}
      />
    );
  else if (idParam)
    detail = (
      <EmptyState
        icon={<Icon name="info" size={20} />}
        title={t("flags.gone")}
        data-testid="case-gone"
      />
    );
  else
    detail = (
      <EmptyState
        size="lg"
        icon={<Icon name="shield" size={20} />}
        title={t("flags.empty.title")}
        text={t("flags.empty.text")}
        data-testid="flags-empty"
      />
    );

  return (
    <>
      <SplitView list={list} detail={detail} open={!!idParam} testId="flags" />
      {dialog && open ? (
        <DecideDialog
          key={dialog.n}
          kind={dialog.kind}
          open={dialog.open}
          onOpenChange={(o) => setDialog((d) => (d ? { ...d, open: o } : d))}
          values={values}
          onConfirm={decide}
        />
      ) : null}
    </>
  );
}

/** One flagged account in the list: its store, checks against orders, how long it waits. */
function Row({
  f,
  open,
  onOpen,
  now,
}: {
  f: Flag;
  open: boolean;
  onOpen: (id: string) => void;
  now: number;
}) {
  const t = useTranslations("modBuyerReports");
  return (
    <QueueRow id={f.id} open={open} onOpen={onOpen} edge="var(--tint)" muted={f.status !== "open"}>
      <span className="grid size-8 shrink-0 place-items-center rounded-tile border border-line bg-panel2 text-muted">
        <Icon name="storefront" size={15} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <strong className="truncate text-[13.5px]">
            {f.store?.name ?? f.account?.nickname ?? t("noStore")}
          </strong>
          <span className="flex-1" />
          <AgeTag at={f.created_at} now={now} thresholds={f.status === "open" ? AGE : undefined} />
        </span>
        <span className="mt-px block truncate text-[12.5px] text-text-soft">
          {t("row.numbers", { checks: f.numbers.checks, orders: f.numbers.orders })}
        </span>
        <span className="mt-1.5 flex flex-wrap items-center gap-1">
          <FlagStatusChip status={f.status} />
          <span className="font-mono text-[11px] text-faint">×{ratioOf(f.numbers)}</span>
        </span>
      </span>
    </QueueRow>
  );
}

/** One flag: who, the numbers against the scan's rule, the decision (or how it was decided). */
function FlagCase({
  f,
  thresholds,
  onDecide,
  onBack,
}: {
  f: Flag;
  thresholds: Flags["thresholds"];
  onDecide: (kind: Decision) => void;
  onBack: () => void;
}) {
  const t = useTranslations("modBuyerReports");
  const over = overThreshold(f.numbers, thresholds);
  return (
    <CaseCard
      testId="flag-case"
      onBack={onBack}
      backLabel={t("back")}
      head={
        <>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="m-0 font-display text-[19px] leading-tight font-bold">
              {t("flags.title", { store: f.store?.name ?? f.account?.nickname ?? "" })}
            </h2>
            <span className="flex-1" />
            <CopyId id={f.id} copyLabel={t("copyId")} copiedLabel={t("copied")} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <FlagStatusChip status={f.status} />
            <span className="text-[12px] text-muted">
              {t("flags.scanned")} <FullDate at={f.last_scan_at} />
            </span>
          </div>
        </>
      }
      footer={
        f.status === "open" ? (
          <ActionBar
            hints={
              <ShortcutHints
                items={SHORTCUTS.map((k) => ({ keys: k.keys, label: t(`keys.${k.id}`) }))}
              />
            }
          >
            {FLAG_DECISIONS.map((d) => (
              <Button
                key={d.id}
                variant={d.tone === "primary" ? "primary" : "outline"}
                onClick={() => onDecide(d.id)}
                disabled={d.id === "revoke" && !f.account}
                data-testid={`flag-${d.id}`}
              >
                <Icon name={d.icon} size={15} />
                {t(`decisions.${d.id}`)}
                <Kbd className="max-sm:hidden">{d.key}</Kbd>
              </Button>
            ))}
          </ActionBar>
        ) : f.revocation ? (
          <ActionBar>
            <Button
              variant="outline"
              onClick={() => onDecide("restore")}
              data-testid="flag-restore"
            >
              <Icon name="refresh" size={15} />
              {t("decisions.restore")}
            </Button>
          </ActionBar>
        ) : undefined
      }
    >
      <section className="flex flex-col gap-2">
        <SectionHead>{t("flags.who")}</SectionHead>
        <WhoChecked account={f.account} store={f.store} />
      </section>
      <section className="flex flex-col gap-2">
        <SectionHead>{t("flags.numbers")}</SectionHead>
        <NumbersStrip n={f.numbers} over={over} />
        <p className="m-0 text-[12.5px] leading-snug text-muted">
          {t("flags.rule", {
            days: thresholds.days,
            min: thresholds.min_checks,
            ratio: thresholds.ratio,
          })}
        </p>
      </section>
      {f.status !== "open" ? (
        <Notice tone="info" testId="flag-decision">
          {t(`flags.decided.${f.status}`, { who: f.decided_by?.nickname ?? t("noNickname") })}{" "}
          <FullDate at={f.decided_at} />
          {f.decision_reason ? ` — ${f.decision_reason}` : null}
        </Notice>
      ) : null}
      {f.revocation ? <RevocationLine r={f.revocation} /> : null}
      <p className="m-0 text-[12.5px] text-faint">{t("flags.never")}</p>
    </CaseCard>
  );
}
