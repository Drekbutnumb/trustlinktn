"use client";

import { Check, X } from "lucide-react";
import { useTranslations } from "next-intl";

import { Spinner } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import type { Box, BoxDecision } from "../api";
import { BOX_COLOR, boxTag } from "../data";
import { Eyebrow, KeyHint, StatusChip } from "./bits";

/** A zone's decision as a dot: to decide (amber), masked (green: done), left visible (faint). */
const STATUS_DOT = { suggested: "todo", confirmed: "done", rejected: "idle" } as const;

/**
 * The zones of the file as a strip under the tool row (the image keeps the panel's width), top to
 * bottom of the image: what each hides, who proposed it (a detector, the words of the screenshot,
 * the AI, a moderator), how sure it was, and the two decisions (masked / left visible), which can
 * be changed until the file is published. Shown only when the file has zones.
 */
export function BoxList({
  boxes,
  selected,
  onSelect,
  onDecide,
  busy,
}: {
  boxes: Box[];
  selected: string | null;
  onSelect: (id: string) => void;
  onDecide: (box: Box, status: BoxDecision) => void;
  busy: string | null;
}) {
  const t = useTranslations("modEvidence");
  const format = useFormatter();
  const waiting = boxes.filter((b) => b.status === "suggested").length;
  return (
    <section aria-labelledby="ev-boxes" className="flex flex-col gap-1.5" data-testid="box-list">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Eyebrow id="ev-boxes" className="min-w-[180px] flex-1">
          {t("boxes.title", { n: boxes.length })}
          {waiting ? ` · ${t("boxes.waiting", { n: waiting })}` : ""}
        </Eyebrow>
        <p className="m-0 flex flex-wrap items-center gap-1 text-[11.5px] text-faint">
          <KeyHint action="nextBox" /> {t("tool.keyNext")} · <KeyHint action="confirm" />{" "}
          {t("boxes.confirm")} · <KeyHint action="reject" /> {t("boxes.reject")}
        </p>
      </div>
      {boxes.length === 0 ? (
        <p className="m-0 text-[12.5px] leading-normal text-muted">{t("boxes.none")}</p>
      ) : (
        <ul className="m-0 flex list-none gap-1.5 overflow-x-auto p-0 pb-1">
          {boxes.map((b) => {
            const tag = boxTag(b);
            const on = b.id === selected;
            return (
              <li
                key={b.id}
                className={cn(
                  "flex w-[216px] shrink-0 flex-col gap-1 rounded-md border px-2 py-1.5",
                  on ? "border-line-hi bg-panel2" : "border-line2 hover:bg-panel2/60",
                )}
                data-testid="box-row"
                data-status={b.status}
              >
                <button
                  type="button"
                  onClick={() => onSelect(b.id)}
                  aria-pressed={on}
                  className="flex min-w-0 items-center gap-2 border-0 bg-transparent p-0 text-start text-text"
                >
                  <span
                    aria-hidden
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ background: BOX_COLOR[tag] }}
                  />
                  <span className="min-w-0 flex-1 truncate text-[13px] font-bold">
                    {t(`boxKinds.${tag}` as "boxKinds.other")}
                  </span>
                  <StatusChip
                    tone={STATUS_DOT[b.status as keyof typeof STATUS_DOT] ?? "idle"}
                    className="h-5 px-1.5 text-[10.5px]"
                  >
                    {t(`boxStatus.${b.status}` as "boxStatus.suggested")}
                  </StatusChip>
                </button>
                <span className="flex min-w-0 items-center gap-1.5 ps-[18px]">
                  <span
                    className="min-w-0 flex-1 truncate text-[11.5px] text-faint"
                    title={`${b.w}×${b.h} px`}
                  >
                    {t(`sources.${b.source}` as "sources.ocr")}
                    {b.confidence != null
                      ? ` · ${format.number(b.confidence, { style: "percent" })}`
                      : ""}
                  </span>
                  {busy === b.id ? (
                    <Spinner className="size-4" />
                  ) : (
                    <span className="flex shrink-0 gap-1">
                      <Decide
                        label={t("boxes.confirm")}
                        on={b.status === "confirmed"}
                        onClick={() => onDecide(b, "confirmed")}
                        hint={on ? <KeyHint action="confirm" /> : null}
                        testId="box-confirm"
                      >
                        <Check size={13} aria-hidden />
                      </Decide>
                      <Decide
                        label={t("boxes.reject")}
                        on={b.status === "rejected"}
                        onClick={() => onDecide(b, "rejected")}
                        hint={on ? <KeyHint action="reject" /> : null}
                        testId="box-reject"
                      >
                        <X size={13} aria-hidden />
                      </Decide>
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Decide({
  label,
  on,
  onClick,
  hint,
  children,
  testId,
}: {
  label: string;
  on: boolean;
  onClick: () => void;
  hint: React.ReactNode;
  children: React.ReactNode;
  testId: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={on}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex h-7 items-center gap-1 rounded-sm border px-1.5 text-[11px] font-bold",
        on
          ? "border-line-hi bg-panel2 text-text"
          : "border-line bg-transparent text-muted hover:border-line-hi hover:text-text",
      )}
      data-testid={testId}
    >
      {children}
      {hint}
    </button>
  );
}
