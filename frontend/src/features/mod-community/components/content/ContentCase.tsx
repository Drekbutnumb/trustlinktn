"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Chip, Icon, Skeleton, toast } from "@/components/ui";
import { useCommunityReference } from "@/lib/api";
import { cn } from "@/lib/utils";

import { checkText, decideContent, getContent } from "../../api";
import {
  CONTENT_READY,
  checkedText,
  decisionsFor,
  mainReasonCode,
  openReports,
  parseItemKey,
  shownState,
  type ContentDecision,
  type ModItem,
  type TextCheck,
} from "../../data";
import { useShortcuts } from "../../hooks";
import { DecisionDialog } from "../DecisionDialog";
import { ActionBar, BackToList, CopyId, ErrorLine, useErrorText } from "../kit";
import { AiBlock, AuthorBlock, CheckBlock, HistoryBlock, ReportsBlock } from "./CaseFacts";
import { ContentShown } from "./ContentShown";
import { useCodeWords } from "./words";

/**
 * One reported post or comment: read fresh from the API (every report, any status), the text run
 * through the publishing rules, then the decision bar (sticky) with one key per decision. Each
 * decision is confirmed in a dialog with its written reason.
 */
export function ContentCase({
  caseKey,
  initial,
  now,
  onDecided,
  onBack,
}: {
  caseKey: string;
  initial: ModItem | null;
  now: number;
  onDecided: () => void;
  onBack: () => void;
}) {
  const t = useTranslations("modCommunity.case");
  const ref = parseItemKey(caseKey)!;
  const [item, setItem] = useState<ModItem | null>(initial);
  const [error, setError] = useState<unknown>(null);
  const [round, setRound] = useState(0);
  const [check, setCheck] = useState<TextCheck | null | "failed">(null);

  useEffect(() => {
    const c = new AbortController();
    getContent(ref.type, ref.id, c.signal).then(
      (it) => {
        setItem(it);
        setError(null);
      },
      (e) => {
        if (!c.signal.aborted) setError(e);
      },
    );
    return () => c.abort();
  }, [ref.type, ref.id, round]);

  const text = item ? checkedText(item).text : null;
  useEffect(() => {
    if (text === null) return;
    const c = new AbortController();
    checkText(text, c.signal).then(setCheck, () => {
      if (!c.signal.aborted) setCheck("failed");
    });
    return () => c.abort();
  }, [text]);

  if (!item)
    return error ? (
      <div>
        <BackToList onBack={onBack} label={t("back")} />
        <ErrorLine error={error} onRetry={() => setRound((n) => n + 1)} />
      </div>
    ) : (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-10 rounded-md" />
        <Skeleton className="h-56 rounded-xl" />
        <Skeleton className="h-32 rounded-xl" />
      </div>
    );

  return (
    <div className="flex flex-col gap-5" data-testid="modc-case">
      <div>
        <BackToList onBack={onBack} label={t("back")} />
        <CaseHead item={item} />
      </div>
      <ContentShown item={item} check={check === "failed" ? null : check} now={now} />
      <CheckBlock check={check} />
      <AiBlock item={item} />
      <ReportsBlock item={item} />
      <div className="grid grid-cols-2 gap-5 max-[1500px]:grid-cols-1">
        <AuthorBlock item={item} />
        <HistoryBlock item={item} />
      </div>
      <DecisionBar
        item={item}
        onDone={() => {
          setRound((n) => n + 1);
          onDecided();
        }}
      />
    </div>
  );
}

function CaseHead({ item }: { item: ModItem }) {
  const t = useTranslations("modCommunity.case");
  const words = useCodeWords();
  const waiting = openReports(item);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="m-0 font-display text-[22px] font-bold">
        {item.target_type === "comment" ? t("titleComment") : t("titlePost")}
      </h2>
      <Chip variant={item.status === "visible" ? "neutral" : "warn"} dot>
        {words.state(shownState(item))}
        {item.hidden_by ? ` · ${words.hiddenBy(item.hidden_by)}` : ""}
      </Chip>
      {waiting ? <Chip variant="accent">{t("openReports", { n: waiting })}</Chip> : null}
      {item.ai_flagged ? (
        <Chip variant="strong">
          <Icon name="sparkles" size={10} />
          {t("aiFlagged")}
        </Chip>
      ) : null}
      <span className="flex-1" />
      <CopyId id={item.target_id} labelled />
    </div>
  );
}

/** The decisions that apply now, sticky under the case, each with its key; then the dialog. */
function DecisionBar({ item, onDone }: { item: ModItem; onDone: () => void }) {
  const t = useTranslations("modCommunity");
  const words = useCodeWords();
  const errorText = useErrorText();
  const reference = useCommunityReference();
  const [pending, setPending] = useState<ContentDecision | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const decisions = decisionsFor(item);
  const def = decisions.find((d) => d.id === pending) ?? null;
  const reasonCode = code ?? mainReasonCode(item);
  const reasons = reference.data?.report_reasons ?? [];
  const ask = (id: ContentDecision) => {
    setErr(null);
    setPending(id);
  };
  useShortcuts(
    Object.fromEntries(decisions.map((d) => [d.key, () => ask(d.id)])),
    !busy && pending === null,
  );

  const submit = async (reason: string) => {
    if (!def) return;
    setBusy(true);
    setErr(null);
    try {
      const out = await decideContent(item.target_type as "post" | "comment", item.target_id, {
        action: def.id,
        reason: reason || null,
        reason_code: def.needsReason ? reasonCode : null,
      });
      toast.success(t(`content.decisions.${def.id}.done`), {
        description: t("content.doneFacts", {
          // an author's own delete reads as such, not as a moderator's removal
          before: words.state(
            out.previous_status === item.status ? shownState(item) : out.previous_status,
          ),
          after: words.state(out.status),
          n: out.reports_closed,
        }),
      });
      setPending(null);
      onDone();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (!item.can_decide)
    return (
      <p
        className="m-0 rounded-lg border border-line bg-panel px-4 py-3 text-[13px] text-muted"
        data-testid="modc-cannot"
      >
        {t("content.cannot")}
        {item.cannot_decide_reason ? ` (${item.cannot_decide_reason})` : ""}
      </p>
    );

  return (
    <>
      <ActionBar
        label={t("content.decide")}
        defs={decisions}
        onPick={ask}
        labelOf={(id) => t(`content.decisions.${id}.label`)}
        empty={t("content.nothingToDecide")}
        testId="modc-decide"
      />
      <DecisionDialog
        open={def !== null}
        onOpenChange={(o) => {
          if (!o && !busy) setPending(null);
        }}
        title={def ? t(`content.decisions.${def.id}.title`) : ""}
        effect={def ? t(`content.decisions.${def.id}.effect`, { n: openReports(item) }) : ""}
        ready={
          def
            ? CONTENT_READY[def.id].map((c) => ({
                code: c,
                text: t(`content.ready.${def.id}.${c}` as "content.ready.hide.phone"),
              }))
            : []
        }
        needsReason={def?.needsReason ?? false}
        heavy={def?.heavy ?? false}
        confirmLabel={def ? t(`content.decisions.${def.id}.confirm`) : ""}
        busy={busy}
        error={err}
        onConfirm={(reason) => void submit(reason)}
        testId="modc-dialog"
        extra={
          def?.needsReason && reasons.length ? (
            <div className="flex flex-col gap-1.5">
              <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                {t("content.reasonCode")}
              </span>
              <div
                className="flex flex-wrap gap-1.5"
                role="radiogroup"
                aria-label={t("content.reasonCode")}
              >
                {reasons.map((r) => (
                  <button
                    key={r.code}
                    type="button"
                    role="radio"
                    aria-checked={reasonCode === r.code}
                    onClick={() => setCode(r.code)}
                    className={cn(
                      "h-7 rounded-full border px-2.5 text-[12px] font-bold",
                      reasonCode === r.code
                        ? "border-text bg-text text-bg"
                        : "border-line bg-transparent text-muted hover:text-text",
                    )}
                  >
                    {words.reason(r.code, r.label)}
                  </button>
                ))}
              </div>
              <span className="text-[11.5px] text-faint">{t("content.reasonCodeHint")}</span>
            </div>
          ) : null
        }
      />
    </>
  );
}
