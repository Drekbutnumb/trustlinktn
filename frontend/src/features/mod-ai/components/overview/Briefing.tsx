"use client";

import { useTranslations } from "next-intl";

import { Chip, Icon, Skeleton } from "@/components/ui";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";

import type { Briefing as BriefingT } from "../../api";
import { briefLinesOf, type AiPart, type BriefLine } from "../../data";
import { CopyId, Kicker, Panel } from "../bits";
import { useKindTitle } from "../names";

type Go = (part: AiPart, extra?: Record<string, string | null>) => void;

/**
 * "Le point": the briefing's facts in the reader's language (the codes the API counted, else its
 * numbers), the text the AI provider wrote in that language when it answered (marked as written by
 * the AI), and the alerts to look at first.
 */
export function Briefing({
  briefing,
  loading,
  go,
}: {
  briefing: BriefingT | null;
  loading: boolean;
  go: Go;
}) {
  const t = useTranslations("modAi.overview.brief");
  const kindName = useKindTitle();
  if (!briefing) return loading ? <Skeleton className="h-44 w-full rounded-xl" /> : null;
  const lines = briefLinesOf(briefing.items, briefing.stats as Record<string, unknown>);
  return (
    <section aria-labelledby="ai-brief-title" data-testid="ai-briefing">
      <Kicker
        id="ai-brief-title"
        trailing={
          <Chip variant={briefing.engine === "external" ? "accent" : "neutral"}>
            {briefing.engine === "external" ? t("engineExternal") : t("engineRules")}
          </Chip>
        }
      >
        {t("title")}
      </Kicker>
      <Panel className="mt-3 p-0">
        <ul className="m-0 list-none divide-y divide-line2 p-0">
          {lines.map((l) => (
            <BriefRow key={l.key} line={l} kindName={kindName} go={go} />
          ))}
        </ul>
        {briefing.engine === "external" && briefing.text ? (
          <div className="border-t border-line2 px-4 py-3" data-testid="ai-briefing-text">
            <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-red-text uppercase">
              {t("aiText")}
            </p>
            <p className="m-0 mt-1 text-[13.5px] leading-normal whitespace-pre-line text-text">
              {briefing.text}
            </p>
          </div>
        ) : null}
        {briefing.first_alert_ids.length ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-line2 px-4 py-3">
            <span className="text-[12.5px] font-bold">{t("first")}</span>
            {briefing.first_alert_ids.map((id) => (
              <span key={id} className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => go("watcher", { id, status: "all" })}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-line bg-transparent px-2 text-[12px] font-bold text-text hover:border-line-hi"
                  data-testid="ai-first-alert"
                >
                  <Icon name="alert" size={12} className="text-red-text" />
                  {t("openAlert")}
                </button>
                <CopyId id={id} />
              </span>
            ))}
          </div>
        ) : null}
      </Panel>
    </section>
  );
}

function BriefRow({
  line,
  kindName,
  go,
}: {
  line: BriefLine;
  kindName: (k: string) => string;
  go: Go;
}) {
  const t = useTranslations("modAi.overview.brief");
  const text =
    line.key === "alerts"
      ? t("alerts", { n: line.n, kinds: (line.kinds ?? []).map(kindName).join(", ") })
      : line.key === "waitingOld"
        ? t("waitingOld", { n: line.n, h: line.extra ?? 0 })
        : line.key === "reports"
          ? t("reports", { n: line.n, ai: line.extra ?? 0 })
          : t(line.key, { n: line.n });
  const action =
    line.section === "watcher" ? (
      <button
        type="button"
        onClick={() => go("watcher")}
        className="border-0 bg-transparent p-0 text-[12.5px] font-bold text-text underline-offset-2 hover:underline"
      >
        {t("see")}
      </button>
    ) : line.section ? (
      <Link
        href={moderationHref(line.section)}
        className="text-[12.5px] font-bold text-text no-underline hover:underline"
      >
        {t("see")}
      </Link>
    ) : null;
  return (
    <li className="flex items-center gap-3 px-4 py-3" data-testid={`ai-brief-${line.key}`}>
      <span
        aria-hidden
        className={
          line.key === "calm"
            ? "size-2 shrink-0 rounded-full bg-green"
            : line.key === "alerts"
              ? "size-2 shrink-0 rounded-full bg-red"
              : "size-2 shrink-0 rounded-full bg-warn-text"
        }
      />
      <p className="m-0 min-w-0 flex-1 text-[14px] leading-snug">{text}</p>
      {action}
    </li>
  );
}
