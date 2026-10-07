"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";
import { ApiError } from "@/lib/api";

import { decideRating, openEvidence, type RatingToCheck } from "../api";
import {
  ageLevel,
  applyFilter,
  countBy,
  DECISIONS,
  moveBy,
  nextAfter,
  RATING_FILTERS,
  ratingMatches,
  storeLine,
  type DecisionId,
  type RatingFilter,
} from "../data";
import { useQueueKeys, type Queue } from "../hooks";
import { CaseSkeleton } from "./bits";
import { DecisionDialog } from "./DecisionDialog";
import { GoneCase, NoCase, OldestFact, QueueFacts, Split, type LogEntry } from "./layout";
import { PhotoViewer } from "./PhotoViewer";
import { RatingCase } from "./RatingCase";
import { RatingQueue } from "./RatingQueue";
import type { ReceiptState } from "./ReceiptPanel";

/** Errors after which the queue is out of date: it reloads by itself. */
const STALE = new Set(["not_found"]);

/**
 * "Avis avec reçu": ratings proved by a receipt photo, waiting for a check
 * (GET /moderation/ratings). The moderator opens the receipt (staff view, the access is logged),
 * then publishes or rejects with a written reason (POST /moderation/ratings/{id}/decision).
 */
export function RatingsPart({
  queue,
  selected,
  onOpen,
  onDecided,
  onHelp,
  log,
}: {
  queue: Queue<RatingToCheck>;
  selected: string | null;
  onOpen: (id: string | null) => void;
  onDecided: (e: LogEntry) => void;
  onHelp: () => void;
  log: LogEntry[];
}) {
  const t = useTranslations("modReviews");
  const [filter, setFilter] = useState<RatingFilter>("all");
  const [q, setQ] = useState("");
  const [asking, setAsking] = useState<DecisionId | null>(null);
  const [large, setLarge] = useState(false);
  // receipts opened during this visit, by rating id (opening one again is not logged again)
  const [receipts, setReceipts] = useState<Record<string, ReceiptState>>({});

  const rows = queue.rows ?? [];
  const counts = countBy(rows, RATING_FILTERS);
  const visible = applyFilter(rows, RATING_FILTERS, filter).filter((r) => ratingMatches(r, q));
  const ids = visible.map((r) => r.id);
  const openId = selected ?? ids[0] ?? null;
  const current = rows.find((r) => r.id === openId) ?? null;
  const receipt = current ? receipts[current.id] : undefined;

  const openReceipt = () => {
    if (!current?.proof_evidence_id) return;
    const id = current.id;
    const st = receipts[id];
    if (st && st.status !== "error") return;
    setReceipts((m) => ({ ...m, [id]: { status: "loading" } }));
    openEvidence(current.proof_evidence_id).then(
      (data) => setReceipts((m) => ({ ...m, [id]: { status: "ready", data } })),
      (error: unknown) => setReceipts((m) => ({ ...m, [id]: { status: "error", error } })),
    );
  };

  const focusKey = (key: string | null) => {
    if (!key) return;
    const el = document.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
    el?.focus();
    el?.scrollIntoView({ block: "nearest" });
  };
  const focusedKey = () =>
    (document.activeElement as HTMLElement | null)?.getAttribute?.("data-key") ?? openId;

  useQueueKeys("ratings", {
    next: () => focusKey(moveBy(ids, focusedKey(), 1)),
    prev: () => focusKey(moveBy(ids, focusedKey(), -1)),
    open: () => {
      const k = focusedKey();
      if (k) onOpen(k);
    },
    back: () => onOpen(null),
    receipt: openReceipt,
    large: () => receipt?.status === "ready" && setLarge(true),
    publish: () => current && setAsking("publish"),
    reject: () => current && setAsking("reject"),
    help: onHelp,
  });

  const decide = async (decision: "publish" | "reject", reason: string) => {
    if (!current) return;
    const id = current.id;
    const next = nextAfter(ids, id);
    try {
      const out = await decideRating(id, decision, reason);
      queue.drop((r) => r.id === id);
      toast.success(out.status === "published" ? t("toast.published") : t("toast.rejected"), {
        description: storeLine(current.store),
      });
      onDecided({
        key: id,
        part: "ratings",
        decision,
        label: storeLine(current.store),
        reason,
        at: new Date().toISOString(),
        href: current.store.url,
        external: true,
      });
      refreshModCounts();
      queue.reload();
      setAsking(null);
      onOpen(next);
    } catch (e) {
      if (e instanceof ApiError && STALE.has(e.code)) queue.reload();
      throw e;
    }
  };

  const def = asking ? (DECISIONS.find((d) => d.id === asking) ?? null) : null;
  const oldest = rows[0]?.created_at ?? null;
  const late = rows.filter((r) => ageLevel(r.created_at, queue.at) === "late").length;

  return (
    <div className="flex flex-col gap-3" data-testid="mod-reviews-ratings">
      {queue.rows ? (
        <QueueFacts
          facts={[
            {
              icon: "star",
              label: t("facts.waitingRatings"),
              value: rows.length,
              testId: "fact-waiting",
            },
            ...(oldest
              ? [
                  {
                    icon: "clock" as const,
                    label: t("facts.oldest"),
                    value: <OldestFact at={oldest} now={queue.at} />,
                  },
                ]
              : []),
            { icon: "alert", label: t("facts.late"), value: late, tone: late ? "red" : undefined },
            { icon: "star", label: t("facts.low"), value: counts.low },
            {
              icon: "check",
              label: t("facts.decidedHere"),
              value: log.filter((e) => e.part === "ratings").length,
              tone: "green",
            },
          ]}
        />
      ) : null}
      <Split
        hasSelection={!!selected}
        testId="ratings-split"
        list={
          <RatingQueue
            queue={queue}
            visible={visible}
            counts={counts}
            filter={filter}
            onFilter={setFilter}
            q={q}
            onQ={setQ}
            current={openId}
            onOpen={onOpen}
            log={log.filter((e) => e.part === "ratings")}
          />
        }
        view={
          current ? (
            <RatingCase
              key={current.id}
              r={current}
              now={queue.at}
              receipt={receipt}
              onReceipt={openReceipt}
              onLarge={() => setLarge(true)}
              onAsk={setAsking}
              onBack={() => onOpen(null)}
            />
          ) : !queue.rows ? (
            <CaseSkeleton />
          ) : selected ? (
            <GoneCase onFirst={ids[0] ? () => onOpen(ids[0]!) : null} onBack={() => onOpen(null)} />
          ) : (
            <NoCase text={t("ratings.nothingOpen")} />
          )
        }
      />
      {current ? (
        <>
          <PhotoViewer
            open={large && receipt?.status === "ready"}
            onOpenChange={setLarge}
            src={receipt?.data?.preview_url}
            zones={false}
            title={t("rating.receiptOf", { store: storeLine(current.store) })}
            part="ratings"
          />
          <DecisionDialog
            def={def}
            onClose={() => setAsking(null)}
            onConfirm={(reason) => decide(asking === "reject" ? "reject" : "publish", reason)}
            subject={
              <span className="flex flex-col gap-0.5">
                <strong className="font-mono">{storeLine(current.store)}</strong>
                <span className="text-muted">
                  {t("starsOf", { n: current.stars })}
                  {current.comment
                    ? ` · « ${current.comment.slice(0, 90)}${current.comment.length > 90 ? "…" : ""} »`
                    : ""}
                </span>
              </span>
            }
            facts={
              asking === "reject"
                ? [t("decide.reject.fact1"), t("decide.reject.fact2"), t("decide.final")]
                : [t("decide.publish.fact1"), t("decide.publish.fact2"), t("decide.final")]
            }
            careLabel={
              asking === "publish" && receipt?.status !== "ready" && current.proof_evidence_id
                ? t("decide.publish.care")
                : null
            }
          />
        </>
      ) : null}
    </div>
  );
}
