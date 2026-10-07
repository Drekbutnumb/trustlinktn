"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Chip, EmptyState, Icon, Mono, toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";
import { asTier, isTier } from "@/lib/api";
import { TIER_LOOK } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import { claimScore, confirmTier, staffCase, type Score } from "../api";
import {
  AGE,
  breakdownOf,
  canConfirm,
  CONFIRM_KEY,
  isSide,
  looksLikeUuid,
  scoreKey,
  TIER_FILTERS,
  type TierFilter,
} from "../data";
import { TierCase } from "./TierCase";
import { useErrorText } from "./words";
import { DecisionDialog } from "../kit/DecisionDialog";
import { isForbidden } from "../kit/errors";
import { useLoad, useNow, useQueueKeys, useUrlParams, type Loaded } from "../kit/hooks";
import { CaseSkeleton, ListBody, ListHead, ListSkeleton, QueueRow, SplitView } from "../kit/layout";
import { countBy, nextAfter, shortId } from "../kit/logic";
import { AgeTag, ErrorLine, FilterChips } from "../kit/parts";

/**
 * Top tiers to confirm: targets whose reviewed evidence reached "Corroborés" wait for a moderator
 * (the public sees the tier below until then). Highest score first. A claim id also opens the
 * score of its target (`?claim=`), confirmable when it waits.
 */
export function TiersPart({ queue }: { queue: Loaded<Score[]> }) {
  const t = useTranslations("modStores");
  const tiers = useTranslations("tiers");
  const errorText = useErrorText();
  const url = useUrlParams();
  const now = useNow();
  const [filter, setFilter] = useState<TierFilter>("all");
  const [dialog, setDialog] = useState({ n: 0, open: false });

  const claimId = url.get("claim");
  const lookup = useLoad(claimId && looksLikeUuid(claimId) ? claimId : null, (signal) =>
    claimScore(claimId!, signal),
  );

  const items = queue.data ?? [];
  const counts = countBy(items, TIER_FILTERS, now);
  const test: (s: Score, now: number) => boolean = TIER_FILTERS.find((f) => f.id === filter)!.test;
  const shown = items.filter((s) => test(s, now));
  const ids = shown.map(scoreKey);
  const idParam = url.get("id");
  const openId = claimId ? null : (idParam ?? ids[0] ?? null);
  const fromQueue = items.find((s) => scoreKey(s) === openId) ?? null;
  const open = claimId ? (lookup.data ?? null) : fromQueue;

  const go = (id: string | null) => url.set({ id, claim: null });
  const start = () => {
    if (open && canConfirm(open)) setDialog((d) => ({ n: d.n + 1, open: true }));
  };

  useQueueKeys({
    ids,
    current: openId,
    onOpen: go,
    onBack: () => go(null),
    actions: [{ key: CONFIRM_KEY, run: start, disabled: !open || !canConfirm(open) }],
  });

  const tierWord = (code: string | null) =>
    code && isTier(code) ? tiers(`${asTier(code)}.label`) : (code ?? "");
  const sideWord = (side: string) => (isSide(side) ? t(`sides.${side}`) : side);

  const confirm = async () => {
    if (!open || !isSide(open.side)) return;
    const side = open.side;
    const done = await confirmTier(open.cluster_id, side);
    toast.success(t("tiers.done", { tier: tierWord(done.tier), side: sideWord(side) }));
    refreshModCounts();
    if (claimId) {
      lookup.reload();
      queue.reload();
      return;
    }
    const next = nextAfter(ids, scoreKey(open));
    queue.setData((d) => d?.filter((s) => scoreKey(s) !== scoreKey(open)));
    queue.reload();
    go(next);
  };

  const list = (
    <>
      <ListHead>
        <FilterChips
          items={TIER_FILTERS.map((f) => ({
            id: f.id,
            label: t(`tiers.filters.${f.id}`),
            count: queue.data ? counts[f.id] : undefined,
          }))}
          value={filter}
          onChange={setFilter}
          label={t("tiers.filtersAria")}
        />
        <p className="m-0 font-mono text-[10.5px] tracking-[0.08em] text-faint uppercase">
          {queue.data ? t("tiers.count", { n: items.length }) : " "}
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
          {items.length ? t("tiers.noMatch") : t("tiers.empty.title")}
        </p>
      ) : null}
      <ListBody label={t("tiers.listAria")}>
        {shown.map((s) => (
          <QueueRow
            key={scoreKey(s)}
            id={scoreKey(s)}
            open={scoreKey(s) === openId}
            onOpen={go}
            edge="var(--tier-corroborated)"
          >
            <span className="grid h-8 min-w-11 shrink-0 place-items-center rounded-tile border border-line bg-panel2 px-1.5 font-display text-[14px] font-bold">
              {Math.round(s.score)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5">
                <RowTarget score={s} fallback={sideWord(s.side)} />
                <span className="flex-1" />
                <AgeTag at={s.computed_at} now={now} thresholds={AGE.tiers} />
              </span>
              <span className="mt-px block truncate font-mono text-[10px] tracking-[0.08em] text-faint uppercase">
                {sideWord(s.side)} · {t("tiers.row.group")} <Mono>{shortId(s.cluster_id)}</Mono>
              </span>
              <span className="mt-1.5 flex flex-wrap items-center gap-1">
                <TierChip code={s.tier} label={tierWord(s.tier)} />
                <Icon name="arrowRight" size={12} className="text-muted rtl:-scale-x-100" />
                {s.proposed_tier ? (
                  <TierChip code={s.proposed_tier} label={tierWord(s.proposed_tier)} />
                ) : null}
              </span>
            </span>
          </QueueRow>
        ))}
      </ListBody>
      <Lookup value={claimId} onOpen={(id) => url.set({ claim: id, id: null })} />
    </>
  );

  let detail: React.ReactNode;
  if ((queue.loading && !queue.data && !claimId) || (claimId && lookup.loading))
    detail = <CaseSkeleton />;
  else if (!claimId && queue.error && !queue.data) detail = null;
  else if (claimId && lookup.error)
    detail = (
      <div className="rounded-xl border border-line bg-panel p-5">
        <ErrorLine>{errorText(lookup.error)}</ErrorLine>
      </div>
    );
  else if (open)
    detail = (
      <TierCase
        key={scoreKey(open)}
        score={open}
        now={now}
        onConfirm={start}
        onBack={() => go(null)}
      />
    );
  else if (idParam)
    detail = <EmptyState icon={<Icon name="info" size={20} />} title={t("tiers.gone")} />;
  else
    detail = (
      <EmptyState
        size="lg"
        icon={<Icon name="scale" size={20} />}
        title={t("tiers.empty.title")}
        text={t("tiers.empty.text")}
        data-testid="tiers-empty"
      />
    );

  return (
    <>
      <SplitView list={list} detail={detail} open={!!idParam || !!claimId} testId="tiers" />
      {open ? (
        <DecisionDialog
          key={dialog.n}
          open={dialog.open}
          onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))}
          title={t("tiers.dialog.title", { tier: tierWord(open.proposed_tier) })}
          effect={t("tiers.dialog.effect", {
            tier: tierWord(open.proposed_tier),
            side: sideWord(open.side),
          })}
          confirmLabel={t("tiers.confirm")}
          cancelLabel={t("cancel")}
          closeLabel={t("close")}
          onConfirm={confirm}
          errorText={errorText}
          testId="tier-dialog"
        />
      ) : null}
    </>
  );
}

/** The name of the target in a row, read from its heaviest claim (the side until it is read). */
function RowTarget({ score, fallback }: { score: Score; fallback: string }) {
  const claimId = breakdownOf(score).claims[0]?.claim_id ?? null;
  const found = useLoad(claimId, (signal) => staffCase(claimId!, signal));
  return (
    <strong className="truncate text-[13.5px]" data-testid="tier-row-target">
      {found.data?.target.display ?? fallback}
    </strong>
  );
}

function TierChip({ code, label }: { code: string; label: string }) {
  return <Chip className={cn("border-0", TIER_LOOK[asTier(code)].chipClassName)}>{label}</Chip>;
}

/** "Le score d'une réclamation": a claim id opens the score of its target. */
function Lookup({ value, onOpen }: { value: string | null; onOpen: (id: string | null) => void }) {
  const t = useTranslations("modStores");
  const [text, setText] = useState(value ?? "");
  const valid = looksLikeUuid(text);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onOpen(text.trim());
      }}
      className="flex flex-col gap-2 border-t border-line2 px-3.5 py-3"
      data-testid="score-lookup"
    >
      <p className="m-0 text-[12.5px] font-bold">{t("tiers.lookup.title")}</p>
      <p className="m-0 text-[12px] leading-snug text-muted">{t("tiers.lookup.text")}</p>
      <div className="flex gap-1.5">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("tiers.lookup.field")}
          aria-label={t("tiers.lookup.field")}
          aria-invalid={text.length > 0 && !valid}
          className="h-9 min-w-0 flex-1 rounded-md border border-line bg-input px-2.5 font-mono text-[12px] text-text outline-none placeholder:font-sans placeholder:text-muted focus:border-text"
          data-testid="score-lookup-input"
        />
        <Button type="submit" size="sm" variant="secondary" disabled={!valid}>
          {t("tiers.lookup.go")}
        </Button>
      </div>
      {text.length > 0 && !valid ? (
        <span className="text-[11.5px] text-warn-text">{t("tiers.lookup.invalid")}</span>
      ) : null}
      {value ? (
        <button
          type="button"
          onClick={() => {
            setText("");
            onOpen(null);
          }}
          className="w-fit border-0 bg-transparent p-0 text-[12px] font-bold text-muted hover:text-text"
        >
          {t("tiers.lookup.clear")}
        </button>
      ) : null}
    </form>
  );
}
