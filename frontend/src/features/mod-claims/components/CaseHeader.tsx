"use client";

import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

import { Icon, Mono } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { ClaimCase, QueueItem } from "../api";
import { casePartsOf, CASE_PART_ICON, isClosedStatus, isKnown } from "../data";
import { Code, CopyId, DateText, Highlight, Panel, StatusChip, useLabels, When } from "./bits";
import { EvidenceStrip } from "./EvidenceStrip";

function onHash(change: () => void) {
  window.addEventListener("hashchange", change);
  return () => window.removeEventListener("hashchange", change);
}

/** The anchor of the part the reader jumped to last (`#case-<part>`), for the tab row. */
function useHash(): string {
  return useSyncExternalStore(
    onHash,
    () => window.location.hash,
    () => "",
  );
}

/**
 * The top of a case: number and id, the states as outline chips, the title, the facts of the
 * filing in one mono line (amount · platform · who reports whom · filed · date of the facts), the
 * files with what the automatic check read in each, then the parts of the case as a row of tabs.
 * Empty facts are not shown here: the type lives with the checks, the deadline with the entries,
 * the outcome with the story.
 */
export function CaseHeader({
  c,
  item,
  onBack,
}: {
  c: ClaimCase;
  item: QueueItem | null;
  onBack: () => void;
}) {
  const t = useTranslations("modClaims");
  const labels = useLabels();
  const hash = useHash();
  const k = c.claim;
  const where = labels.platform(k.platform) ?? labels.carrier(k.carrier_code);
  // "Revue finale" already says the claim waits for its final review
  const fastChip = (k.final_review_pending || k.fast_tracked) && k.public_state !== "final_review";
  type Fact = { id: string; node: React.ReactNode };
  const meta = (
    [
      k.amount
        ? {
            id: "amount",
            node: (
              <span className="font-bold text-text">
                {k.amount} {k.currency}
              </span>
            ),
          }
        : null,
      where ? { id: "platform", node: <span className="text-text">{where}</span> } : null,
      { id: "direction", node: <Code list="directions" code={k.direction} /> },
      {
        id: "filed",
        node: (
          <span className="inline-flex items-center gap-1">
            {t("case.meta.filed")} <When at={k.created_at} className="text-[11.5px] text-text" />
          </span>
        ),
      },
      {
        id: "incident",
        node: (
          <span className="inline-flex items-center gap-1">
            {t("case.meta.incident")}{" "}
            <span className="text-text">
              <DateText at={k.incident_date} withTime={false} />
            </span>
          </span>
        ),
      },
    ] as (Fact | null)[]
  ).filter((x): x is Fact => x !== null);

  return (
    <Panel className="overflow-hidden" data-testid="mod-claim-header">
      <div className="p-5 max-sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-line bg-transparent px-2 text-[12px] font-bold text-text lg:hidden rtl:[&_svg]:-scale-x-100"
            data-testid="mod-claim-back"
          >
            <Icon name="arrowLeft" size={13} />
            {t("case.backToList")}
          </button>
          {k.case_number ? (
            <Mono className="text-[12px] font-bold text-text">{k.case_number}</Mono>
          ) : (
            <span className="font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">
              {t("case.noCaseNumber")}
            </span>
          )}
          <CopyId id={k.id} />
          <span className="flex-1" />
          <span className="flex flex-wrap items-center gap-1">
            <StatusChip
              tone={isClosedStatus(k.status) ? "done" : "idle"}
              data-testid="mod-claim-status"
            >
              <Code list="statuses" code={k.status} />
            </StatusChip>
            {k.public_state && isKnown("publicStates", k.public_state) ? (
              <StatusChip tone={k.public_state === "verified" ? "done" : "idle"}>
                <Code list="publicStates" code={k.public_state} />
              </StatusChip>
            ) : null}
            <StatusChip icon={k.visibility === "private" ? "lock" : "eye"}>
              <Code list="visibility" code={k.visibility} />
            </StatusChip>
            {fastChip ? (
              <StatusChip icon="sparkles">
                {k.final_review_pending ? t("case.finalReviewPending") : t("case.fastTracked")}
              </StatusChip>
            ) : null}
            {k.content_hidden ? (
              <StatusChip tone="todo">{t("case.contentHidden")}</StatusChip>
            ) : null}
            {item?.assigned_to_me ? (
              <StatusChip icon="userCheck">{t("badges.assigned_me")}</StatusChip>
            ) : null}
          </span>
        </div>

        <h2
          id="case-title"
          className="m-0 mt-3 font-display text-[24px] leading-tight font-bold max-sm:text-[20px]"
        >
          <Highlight text={k.title} words={c.label_words_found} />
        </h2>

        <p
          className="m-0 mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11.5px] leading-snug text-muted"
          data-testid="mod-claim-meta"
        >
          {meta.map((m, i) => (
            <span key={m.id} className="inline-flex items-center gap-2">
              {i > 0 ? (
                <span aria-hidden className="text-faint">
                  ·
                </span>
              ) : null}
              {m.node}
            </span>
          ))}
        </p>

        <EvidenceStrip c={c} />
      </div>

      <nav
        aria-label={t("case.partsAria")}
        className="flex h-9 [scrollbar-width:none] items-stretch overflow-x-auto border-t border-line2 px-2"
        data-testid="mod-claim-parts"
      >
        {casePartsOf(c).map((p) => {
          const on = hash === `#case-${p}`;
          return (
            <a
              key={p}
              href={`#case-${p}`}
              aria-current={on ? "location" : undefined}
              className={cn(
                "relative inline-flex shrink-0 items-center gap-1.5 px-2.5 text-[12px] font-semibold no-underline",
                "after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full",
                on
                  ? "text-text after:bg-text"
                  : "text-muted after:bg-transparent hover:text-text hover:after:bg-line-hi",
              )}
            >
              <Icon name={CASE_PART_ICON[p]} size={12} />
              {t(`parts.${p}` as "parts.story")}
            </a>
          );
        })}
      </nav>
    </Panel>
  );
}
