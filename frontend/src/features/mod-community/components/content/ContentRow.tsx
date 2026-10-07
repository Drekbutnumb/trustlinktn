"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";

import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import { AGE_THRESHOLDS, openReports, shownState, type ModItem } from "../../data";
import { Age } from "../kit";
import { useCodeWords } from "./words";

/** One reported post or comment in the queue: what it is, where, why, since when. */
export function ContentRow({
  item,
  now,
  open,
  focused,
  onOpen,
}: {
  item: ModItem;
  now: number;
  open: boolean;
  focused: boolean;
  onOpen: () => void;
}) {
  const t = useTranslations("modCommunity.content");
  const words = useCodeWords();
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: "nearest" });
  }, [focused]);
  const waiting = openReports(item);
  const comment = item.target_type === "comment";
  const since = item.status === "visible" || waiting ? item.first_reported_at : item.decided_at;
  return (
    <li>
      <button
        ref={ref}
        type="button"
        aria-current={open ? "true" : undefined}
        onClick={onOpen}
        className={cn(
          "relative flex w-full items-start gap-2.5 border-0 border-b border-line2 bg-transparent px-3.5 py-3 text-start text-text",
          open ? "bg-panel2" : "hover:bg-panel2/60",
          focused && !open && "outline outline-1 -outline-offset-1 outline-line-hi",
        )}
        data-testid="modc-row"
        data-key={`${item.target_type}:${item.target_id}`}
      >
        {open ? (
          <span aria-hidden className="absolute inset-y-0 start-0 w-[3px] bg-(--tint)" />
        ) : null}
        <span className="grid size-8 shrink-0 place-items-center rounded-tile border border-line bg-input text-muted">
          <Icon name={comment ? "chat" : "bubbles"} size={15} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-mono text-[10px] font-semibold tracking-[0.08em] text-faint uppercase">
              {words.kind(item.content.kind)} · {item.community.name}
            </span>
            <span className="flex-1" />
            <Age since={since} now={now} limits={waiting ? AGE_THRESHOLDS.content : undefined} />
          </span>
          <strong className="mt-0.5 block truncate text-[13.5px]">
            {comment ? item.content.body : item.content.title}
          </strong>
          {comment ? (
            <span className="block truncate text-[12px] text-muted">
              {t("under", { title: item.content.title })}
            </span>
          ) : null}
          <span className="mt-1.5 flex flex-wrap items-center gap-1">
            {item.reasons.slice(0, 2).map((r) => (
              <span
                key={r.code}
                className="inline-flex h-5 items-center rounded-xs border border-line px-1.5 text-[10.5px] font-bold text-text"
              >
                {words.reason(r.code, r.label)}
                {r.count > 1 ? <span className="ms-1 font-mono text-faint">×{r.count}</span> : null}
              </span>
            ))}
            {item.ai_flagged ? (
              <span className="inline-flex h-5 items-center gap-1 rounded-xs bg-panel2 px-1.5 text-[10.5px] font-bold text-step-blue">
                <Icon name="sparkles" size={10} />
                {t("aiFlag")}
              </span>
            ) : null}
            {item.status !== "visible" ? (
              <span className="inline-flex h-5 items-center rounded-xs bg-warn-bg px-1.5 text-[10.5px] font-bold text-warn-text">
                {words.state(shownState(item))}
              </span>
            ) : null}
            <span className="flex-1" />
            <span className="font-mono text-[10.5px] text-muted">
              {t("reportsN", { n: item.report_count })}
            </span>
          </span>
        </span>
      </button>
    </li>
  );
}
