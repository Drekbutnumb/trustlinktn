"use client";

import { useTranslations } from "next-intl";

import { useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import type { EvidenceCite } from "../api";
import { CITE_COLOR } from "../data";

const CHECKS = ["target_in_evidence", "amount_in_evidence", "dates_consistent"] as const;

export function CitedLines({
  cited,
  linked,
  shown,
  onToggle,
}: {
  cited: readonly EvidenceCite[];
  linked: readonly string[];
  shown: ReadonlySet<string>;
  onToggle: (words: readonly string[], on: boolean) => void;
}) {
  const t = useTranslations("modEvidence.cites");
  const format = useFormatter();
  const extra = linked.filter((w) => !cited.some((c) => c.words.includes(w)));
  if (!cited.length && !extra.length) return null;
  const read = (c: EvidenceCite) => {
    if (c.kind === "phone") return t("phone");
    if (c.kind === "date" && c.quote) {
      const d = new Date(c.quote);
      if (!Number.isNaN(d.getTime())) return format.dateTime(d, { dateStyle: "medium" });
    }
    return c.quote ?? t("lines", { n: c.words.length });
  };
  const rows = [
    ...cited.map((c) => ({
      key: c.check,
      label: (CHECKS as readonly string[]).includes(c.check)
        ? t(`checks.${c.check as (typeof CHECKS)[number]}`)
        : c.check,
      read: read(c),
      words: c.words,
    })),
    ...(extra.length
      ? [{ key: "linked", label: t("linked"), read: t("lines", { n: extra.length }), words: extra }]
      : []),
  ];
  return (
    <div
      className="flex flex-col gap-1.5 rounded-lg border border-line2 bg-panel2 px-2.5 py-2"
      data-testid="cited-lines"
    >
      <p className="m-0 flex items-center gap-2 text-[12px] text-muted">
        <span
          aria-hidden
          className="inline-block size-2.5 shrink-0 rounded-[2px] border-2"
          style={{ borderColor: CITE_COLOR }}
        />
        {t("legend")}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {rows.map((r) => {
          const on = r.words.every((w) => shown.has(w));
          return (
            <button
              key={r.key}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(r.words, !on)}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-bold",
                on
                  ? "border-text bg-text text-bg"
                  : "border-line bg-transparent text-muted hover:text-text",
              )}
              data-testid="cited-toggle"
              data-check={r.key}
            >
              {r.label}
              <span className="font-normal">· {r.read}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
