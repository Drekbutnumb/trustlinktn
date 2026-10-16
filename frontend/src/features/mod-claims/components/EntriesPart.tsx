"use client";

import { useTranslations } from "next-intl";

import { Chip, Icon, Mono } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { CaseEntry, ClaimCase } from "../api";
import { canHide, evidenceOrder, splitEntries } from "../data";
import { Code, CopyId, DateText, Highlight, Section, StatusChip, When } from "./bits";
import { EvidenceTile } from "./EvidenceTile";

/** The colour of who wrote an entry (tokens; the section's tint stays on its dot). */
const ROLE_TONE: Record<string, string> = {
  claimant: "var(--buyer)",
  respondent: "var(--seller)",
  moderator: "var(--step-review)",
};

/**
 * The entries in order (opening, answers, corrections...), each with its evidence; the response
 * deadline, when there is one, beside the title.
 */
export function EntriesPart({ c, onHide }: { c: ClaimCase; onHide: (e: CaseEntry) => void }) {
  const t = useTranslations("modClaims");
  const { thread } = splitEntries(c);
  const order = evidenceOrder(c);
  const files = thread.reduce((n, e) => n + e.evidence.length, 0);
  return (
    <Section
      id="entries"
      icon="list"
      title={t("parts.entries")}
      aside={
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-muted">
          {c.response_deadline ? (
            <span className="inline-flex items-center gap-1" data-testid="mod-claim-deadline">
              {t("entries.deadline")}{" "}
              <When at={c.response_deadline} className="text-[11px] text-text" />
            </span>
          ) : null}
          <span>{t("entries.count", { n: thread.length, files })}</span>
        </span>
      }
    >
      <ol className="m-0 flex list-none flex-col gap-3 p-0" data-testid="mod-claim-entries">
        {thread.map((e) => (
          <EntryCard
            key={e.id}
            e={e}
            words={c.label_words_found}
            order={order}
            onHide={canHide(e) ? () => onHide(e) : null}
          />
        ))}
      </ol>
    </Section>
  );
}

function EntryCard({
  e,
  words,
  order,
  onHide,
}: {
  e: CaseEntry;
  words: readonly string[];
  order: string[];
  onHide: (() => void) | null;
}) {
  const t = useTranslations("modClaims.entries");
  const hidden = e.status !== "visible";
  return (
    <li
      id={`entry-${e.id}`}
      className={cn(
        "scroll-mt-24 rounded-xl border border-line bg-panel px-4 py-3.5",
        hidden && "border-dashed opacity-80",
      )}
      style={{ boxShadow: `inset 3px 0 0 ${ROLE_TONE[e.role] ?? "var(--line-hi)"}` }}
      data-testid="mod-claim-entry"
      data-entry-type={e.entry_type}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <strong className="text-[13px]" style={{ color: ROLE_TONE[e.role] }}>
          <Code list="roles" code={e.role} />
        </strong>
        <span className="font-mono text-[10.5px] tracking-[0.08em] text-muted uppercase">
          <Code list="entryTypes" code={e.entry_type} />
        </span>
        <Mono className="text-[10.5px] text-faint">
          {t("round", { n: e.round })}
          {e.turn != null ? ` · ${t("turn", { n: e.turn })}` : ""}
        </Mono>
        {e.slot ? (
          <Chip variant="neutral">
            <Code list="slots" code={e.slot} />
          </Chip>
        ) : null}
        {hidden ? (
          <StatusChip icon="eyeOff" data-testid="mod-claim-entry-hidden">
            {t("hidden")}
          </StatusChip>
        ) : null}
        <span className="flex-1" />
        <When at={e.created_at} className="text-muted" />
      </div>
      <p className="m-0 mt-2 text-[13.5px] leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">
        <Highlight text={e.text} words={words} />
      </p>
      {e.evidence.length ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {e.evidence.map((ev) => (
            <EvidenceTile key={ev.id} ev={ev} number={order.indexOf(ev.id) + 1} />
          ))}
        </div>
      ) : (
        <p className="m-0 mt-2 text-[12px] text-faint">{t("noEvidence")}</p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line2 pt-2.5 text-[11.5px] text-muted">
        <span>{t("entryId")}</span>
        <CopyId id={e.id} />
        <DateText at={e.created_at} />
        <span className="flex-1" />
        {onHide ? (
          <button
            type="button"
            onClick={onHide}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-line bg-transparent px-2.5 text-[12px] font-bold text-text hover:bg-panel2"
            data-testid="mod-claim-hide-entry"
          >
            <Icon name="eyeOff" size={12} />
            {t("hide")}
          </button>
        ) : null}
      </div>
    </li>
  );
}
