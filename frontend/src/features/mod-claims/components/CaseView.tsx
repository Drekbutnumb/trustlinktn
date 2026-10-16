"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button, EmptyState, Icon, Skeleton, toast } from "@/components/ui";
import { ApiError } from "@/lib/api";

import { rerunAiChecks } from "../api";
import { useClaimsNav } from "../context";
import { decisionByKey, isShortcutTarget, type DecisionId } from "../data";
import { useCase, useErrorText } from "../hooks";
import { AiPart } from "./AiPart";
import { ErrorLine, Panel } from "./bits";
import { BriefPart } from "./BriefPart";
import { CaseHeader } from "./CaseHeader";
import { DecisionBar } from "./DecisionBar";
import { DecisionDialog, type DialogKind, type DialogRequest } from "./DecisionDialog";
import { EntriesPart } from "./EntriesPart";
import { NotesPart } from "./NotesPart";
import { ScorePart } from "./ScorePart";
import { StoryPart } from "./StoryPart";
import { TargetPart } from "./TargetPart";
import { ThumbsProvider } from "./thumbs";

function layerOpen(): boolean {
  return !!document.querySelector('[role="dialog"], [role="alertdialog"]');
}

/**
 * One claim case (`/moderation/claims/<id>`): the header (facts in one line, the files with what
 * the automatic check read, the parts as tabs), the story, the entries in order with their
 * evidence, the target and the reporter, the AI checks (facts that cite evidence ids), the
 * target's internal score, the staff notes, and the decisions in a sticky bar (one key each).
 * Approving needs the moderator's confirmation that the target appears in the evidence: one
 * state for the bar's box and the window's (pre-ticked when the automatic check read it). After
 * a decision that takes the claim out of its queue, the next one opens.
 */
export function CaseView({ id }: { id: string }) {
  const t = useTranslations("modClaims");
  const nav = useClaimsNav();
  const errorText = useErrorText();
  const state = useCase(id);
  const [dialog, setDialog] = useState<DialogRequest | null>(null);
  const [scoreRound, setScoreRound] = useState(0);
  const [aiBusy, setAiBusy] = useState(false);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const targetRef = useRef<HTMLInputElement>(null);
  // null = not touched yet: the automatic check's suggestion (the window's pre-tick, as before)
  const [targetChoice, setTargetChoice] = useState<boolean | null>(null);
  const c = state.data;
  const targetOk = targetChoice ?? c?.suggested_target_confirmed ?? false;

  const runAi = useCallback(async () => {
    setAiBusy(true);
    try {
      const checks = await rerunAiChecks(id);
      state.patch((cur) => ({ ...cur, ai_checks: checks }));
      toast.success(t("facts.ai_checks"), {
        description: t("ai.summary", {
          passed: checks.checks.filter((x) => x.passed === true).length,
          failed: checks.checks.filter((x) => x.passed === false).length,
          open: checks.checks.filter((x) => x.passed === null).length,
        }),
      });
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setAiBusy(false);
    }
  }, [errorText, id, state, t]);

  const decide = useCallback(
    (kind: DecisionId) => {
      if (kind === "note") {
        noteRef.current?.focus();
        noteRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
        return;
      }
      if (kind === "ai_checks") {
        void runAi();
        return;
      }
      if (kind === "approve" && !targetOk) {
        // the confirmation comes first (hard rule): the key leads to the box
        targetRef.current?.focus();
        targetRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
        return;
      }
      setDialog({ kind });
    },
    [runAi, targetOk],
  );

  // One key per decision (the list's keys are J / K / Enter / / / R / Esc / ?).
  useEffect(() => {
    if (!c) return;
    const onKey = (e: KeyboardEvent) => {
      // the keys still work on the target box (ticked with the space bar, then A approves)
      const onBox =
        e.target === targetRef.current && !e.ctrlKey && !e.altKey && !e.metaKey && e.key !== " ";
      if ((!isShortcutTarget(e) && !onBox) || layerOpen()) return;
      const d = decisionByKey(c.claim, e.key);
      if (!d) return;
      e.preventDefault();
      decide(d.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [c, decide]);

  const done = useCallback(
    (fact: string, description: string | undefined, leftQueue: boolean, kind: DialogKind) => {
      setDialog(null);
      if (kind === "confirm_tier") setScoreRound((n) => n + 1);
      toast.success(fact, description ? { description } : undefined);
      if (nav) nav.afterDecision(id, leftQueue);
      if (!leftQueue || !nav) state.reload();
    },
    [id, nav, state],
  );

  if (state.loading) return <CaseSkeleton />;
  if (!c) return <CaseError error={state.error} onRetry={state.reload} />;

  return (
    <ThumbsProvider>
      <article
        className="flex min-w-0 tl-loaded flex-col gap-5"
        aria-labelledby="case-title"
        data-testid="mod-claim-case"
        data-claim-id={c.claim.id}
      >
        <CaseHeader c={c} item={nav?.itemOf(c.claim.id) ?? null} onBack={() => nav?.open(null)} />
        {/* two columns only when the case itself is wide (the frame caps it near 600 px today) */}
        <div className="@container">
          <div className="grid items-start gap-5 @min-[60rem]:grid-cols-[minmax(0,1fr)_360px]">
            <div className="flex min-w-0 flex-col gap-6">
              <StoryPart c={c} />
              <BriefPart c={c} />
              <EntriesPart c={c} onHide={(entry) => setDialog({ kind: "hide", entry })} />
            </div>
            <div className="flex min-w-0 flex-col gap-6">
              <TargetPart c={c} />
              <AiPart
                c={c}
                busy={aiBusy}
                onRun={() => void runAi()}
                onUseType={(code) => setDialog({ kind: "classify", presetType: code })}
              />
              <ScorePart
                claimId={c.claim.id}
                round={scoreRound}
                onConfirmTier={(score) => setDialog({ kind: "confirm_tier", score })}
              />
              <NotesPart c={c} inputRef={noteRef} onAdded={() => state.reload()} />
            </div>
          </div>
        </div>
        <DecisionBar
          c={c}
          aiBusy={aiBusy}
          onDecide={decide}
          targetOk={targetOk}
          onTargetOk={setTargetChoice}
          targetRef={targetRef}
        />
        {dialog ? (
          <DecisionDialog
            key={`${dialog.kind}:${dialog.entry?.id ?? ""}`}
            dialog={dialog}
            c={c}
            targetOk={targetOk}
            onTargetOk={setTargetChoice}
            onClose={() => setDialog(null)}
            onDone={done}
          />
        ) : null}
      </article>
    </ThumbsProvider>
  );
}

function CaseSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" data-testid="mod-claim-loading">
      <Panel className="flex flex-col gap-3 p-5">
        <Skeleton className="h-3 w-40" />
        <Skeleton className="h-7 w-3/4" />
        <Skeleton className="h-3 w-2/3" />
        <div className="flex gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="size-24 rounded-tile" />
          ))}
        </div>
      </Panel>
      <Skeleton className="h-40 rounded-xl" />
      <Skeleton className="h-56 rounded-xl" />
    </div>
  );
}

/** The case could not open: a moderator is on it, it is the moderator's own, it does not exist... */
function CaseError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const t = useTranslations("modClaims");
  const errorText = useErrorText();
  const nav = useClaimsNav();
  const code = error instanceof ApiError ? error.code : null;
  const blocking =
    code === "assigned_to_other" || code === "conflict_of_interest" || code === "not_found";
  return (
    <Panel className="p-5" data-testid="mod-claim-error">
      {blocking ? (
        <EmptyState
          align="start"
          bordered={false}
          icon={<Icon name={code === "not_found" ? "search" : "lock"} size={18} />}
          title={errorText(error)}
          text={t(`caseErrors.${code}` as "caseErrors.not_found")}
          action={
            <Button size="sm" variant="outline" onClick={() => nav?.open(null)}>
              {t("case.backToList")}
            </Button>
          }
        />
      ) : (
        <ErrorLine text={errorText(error)} onRetry={onRetry} />
      )}
    </Panel>
  );
}
