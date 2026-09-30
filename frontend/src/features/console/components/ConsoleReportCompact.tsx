"use client";

import { useTranslations } from "next-intl";

import { Button, Chip, Icon, Mono } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

import { CONSOLE_ROUTES, tierDef } from "../data";
import { usePlatformLabel } from "../hooks/usePlatformLabel";
import { useReportLinks } from "../hooks/useReportLinks";
import { compactFacts } from "../labels";
import type { DetectedPlatform, ReportView } from "../types";

export interface ConsoleReportCompactProps {
  view: ReportView;
  input: string;
  platform: DetectedPlatform | null;
}

/**
 * The phone result (docs/design/landing-mobile.dc.html, "Dernier scan"): an eyebrow, a
 * 14 px card with a 3 px red top bar, the handle in 13 px mono, "Plateforme · ancien nom",
 * the level chip with one line of facts (`compactFacts` in `labels.ts`), and two 44 px actions
 * ("Rapport complet" on panel2, the green WhatsApp "Partager"). Same `ReportView`, same links
 * and share text as the desktop report; no tabs, tiles or tree (the full report page has them).
 */
export function ConsoleReportCompact({ view, input, platform }: ConsoleReportCompactProps) {
  const t = useTranslations("console");
  const tCommon = useTranslations("common");
  const platformLabel = usePlatformLabel();
  const { shareUrl } = useReportLinks(view, input);
  const def = tierDef(view.tier);
  const separator = ` ${tCommon("separator")} `;
  // "Instagram · ancien nom bestdeals.demo": the platform, then the former name with the same
  // rule as the desktop report (the old name the visitor typed, else the last known one).
  let formerName: string | null = null;
  if (view.typedFormerHandle) {
    formerName = t("report.meta.typedFormerName", { handle: view.typedFormerHandle });
  } else if (view.previousHandles.length) {
    formerName = t("report.meta.formerName", { handle: view.previousHandles[0] });
  }
  const meta = [platform ? platformLabel(platform) : null, formerName].filter(
    (part): part is string => part !== null,
  );

  return (
    <div data-slot="last-scan" className="flex flex-col gap-2">
      <span className="text-[11px] font-semibold tracking-[0.08em] text-faint uppercase">
        {t("compact.eyebrow")}
      </span>
      <div className="flex tl-up flex-col overflow-hidden rounded-strip border border-line bg-panel">
        <span className="h-[3px] shrink-0 bg-red" aria-hidden="true" />
        <div className="flex flex-col gap-2.5 px-4 py-3.5">
          <div className="flex flex-col gap-0.5">
            {/* Plain text on purpose: aria-label is prohibited on a generic span and would replace the handle. */}
            <Mono data-slot="handle" className="text-[13px] [word-break:break-all]">
              {view.headline}
            </Mono>
            {meta.length ? (
              <span className="text-xs text-faint" data-slot="report-meta">
                {meta.join(separator)}
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <Chip
              variant="neutral"
              size="md"
              data-tier={view.tier}
              className={cn(
                "tl-pop rounded-sm border-transparent px-2.5 py-1 text-xs",
                def.chipClassName,
              )}
            >
              {t(`tiers.${view.tier}.label`)}
            </Chip>
            <span className="text-xs text-muted">{compactFacts(t, view, separator)}</span>
          </div>
          <div className="flex gap-2">
            <Button
              asChild
              variant="secondary"
              size="lg"
              className="h-11 grow border-transparent px-3 text-[13px] font-semibold"
            >
              <Link href={CONSOLE_ROUTES.fullReport(input)}>{t("report.fullReport")}</Link>
            </Button>
            <Button
              asChild
              variant="whatsapp"
              size="lg"
              className="h-11 grow gap-1.5 px-3 text-[13px] font-semibold"
            >
              <a
                href={shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("report.shareLabel")}
                title={t("report.shareLabel")}
              >
                <Icon name="whatsapp" size={15} strokeWidth={2.2} />
                {t("report.share")}
              </a>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
