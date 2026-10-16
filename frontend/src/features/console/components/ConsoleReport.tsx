"use client";

/**
 * The report of a store scan (docs/design/landing-desktop.dc.html): header (avatar, handle,
 * platform + facts line), the tabs of `REPORT_TABS` (panels in `./report/`), the two actions
 * and the permalink line. Words come from `../labels`, links from `useReportLinks`.
 */
import { useTranslations } from "next-intl";
import { Fragment, type ReactNode } from "react";

import { Avatar, Button, Icon, Mono, Tab, TabList, TabPanel, Tabs } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { Link } from "@/i18n/navigation";
import type { Reference } from "@/lib/api";

import { CONSOLE_ROUTES, REPORT_TABS, type ReportTabId } from "../data";
import { usePlatformLabel } from "../hooks/usePlatformLabel";
import { useReportLinks } from "../hooks/useReportLinks";
import type { DetectedPlatform, ReportView } from "../types";
import { displayPermalink } from "../view";
import { HandleLine, PlatformTag } from "./parts";
import { FactsTab } from "./report/FactsTab";
import { HistoryTab } from "./report/HistoryTab";
import { RepliesTab } from "./report/RepliesTab";

export interface ConsoleReportProps {
  view: ReportView;
  input: string;
  platform: DetectedPlatform | null;
  scanId: string | null;
  clock: string | null;
  reference: Reference | null;
}

export function ConsoleReport({
  view,
  input,
  platform,
  scanId,
  clock,
  reference,
}: ConsoleReportProps) {
  const t = useTranslations("console");
  const tCommon = useTranslations("common");
  const platformLabel = usePlatformLabel();
  const format = useFormatter();
  const { permalink, shareUrl } = useReportLinks(view, input);

  // Meta line of the drawing: "<platform> · ancien nom bestdeals.demo · vue depuis mai 2026",
  // the facts joined with the common separator. When the visitor typed a former handle, the
  // headline shows the current one and this line says which old name was pasted.
  const meta: { id: string; text: string; className?: string }[] = [];
  if (view.typedFormerHandle) {
    meta.push({
      id: "typed",
      text: t("report.meta.typedFormerName", { handle: view.typedFormerHandle }),
    });
  } else if (view.previousHandles.length) {
    meta.push({
      id: "former",
      text: t("report.meta.formerName", { handle: view.previousHandles[0] }),
    });
  }
  if (view.firstSeen) {
    meta.push({
      id: "seen",
      text: t("report.meta.seenSince", {
        date: format.dateTime(new Date(view.firstSeen), { month: "long", year: "numeric" }),
      }),
    });
  }
  if (view.ownerVerified) {
    meta.push({
      id: "verified",
      text: t("report.meta.ownerVerified"),
      className: "font-semibold text-green",
    });
  }
  const separator = ` ${tCommon("separator")} `;

  // One panel per tab of `REPORT_TABS`: a new tab id without its panel does not compile.
  const panels: Record<ReportTabId, { className?: string; content: ReactNode }> = {
    facts: {
      className: "flex flex-col gap-3",
      content: <FactsTab view={view} reference={reference} />,
    },
    replies: { content: <RepliesTab view={view} reference={reference} /> },
    history: { content: <HistoryTab view={view} /> },
  };

  return (
    <div className="flex flex-col gap-3 px-6 pt-3.5 pb-5">
      <div className="flex tl-up items-center gap-3">
        <Avatar>{view.initial}</Avatar>
        <div className="flex min-w-0 grow flex-col gap-[3px]">
          {/* The button copies the scanned link: the headline is a display string, not an input. */}
          <HandleLine handle={view.headline} copyText={input} />
          <span className="flex flex-wrap items-center gap-2 text-xs text-muted">
            {platform ? <PlatformTag>{platformLabel(platform)}</PlatformTag> : null}
            {meta.length ? (
              <span className="min-w-0" data-slot="report-meta">
                {meta.map((item, i) => (
                  <Fragment key={item.id}>
                    {i > 0 ? separator : null}
                    <span className={item.className}>{item.text}</span>
                  </Fragment>
                ))}
              </span>
            ) : null}
          </span>
        </div>
      </div>

      <Tabs defaultValue={REPORT_TABS[0]} className="gap-3">
        <TabList aria-label={t("report.tabs.label")} className="tl-up">
          {REPORT_TABS.map((id) => (
            <Tab key={id} value={id}>
              {t(`report.tabs.${id}`)}
            </Tab>
          ))}
        </TabList>
        {REPORT_TABS.map((id) => (
          <TabPanel key={id} value={id} className={panels[id].className}>
            {panels[id].content}
          </TabPanel>
        ))}
      </Tabs>

      <div className="flex tl-up4 items-center gap-2">
        <Button asChild variant="primary" size="lg" className="grow tl-cta">
          <Link href={CONSOLE_ROUTES.fullReport(input)}>
            {t("report.fullReport")}
            <span
              className="ms-2 tl-arrow transition-transform group-hover/button:translate-x-1.5"
              aria-hidden="true"
            >
              →
            </span>
          </Link>
        </Button>
        <Button asChild variant="whatsapp" size="lg" className="px-4">
          <a
            href={shareUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t("report.shareLabel")}
            title={t("report.shareLabel")}
          >
            <Icon name="whatsapp" size={17} strokeWidth={2.2} />
            {t("report.share")}
          </a>
        </Button>
      </div>
      {/* Drawing: "<permalink> · faits seulement" on the left, "scan #… · time" on the right.
          Only the URL may be cut short: "faits seulement" and the scan line always show. */}
      <span className="flex tl-up4 justify-between gap-3 font-mono text-[11px] text-faint">
        <span className="flex min-w-0">
          <Mono className="min-w-0 truncate" title={permalink} data-slot="permalink">
            {displayPermalink(permalink)}
          </Mono>
          <span className="shrink-0 whitespace-pre" data-slot="facts-only">
            {separator}
            {t("report.factsOnly")}
          </span>
        </span>
        {scanId ? (
          <Mono className="shrink-0" suppressHydrationWarning>
            {t("status.scanLine", { id: scanId, time: clock ?? "--:--:--" })}
          </Mono>
        ) : null}
      </span>
    </div>
  );
}
