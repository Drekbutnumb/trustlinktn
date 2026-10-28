"use client";

import { useTranslations } from "next-intl";

import { FramePart, STILL_PARTS, stillPart, TAB_INK_NAME } from "@/components/motion";
import { Icon } from "@/components/ui";
import { Link, usePathname } from "@/i18n";
import { cn, focusRing } from "@/lib/utils";

import {
  AUDIT_HREF,
  currentSection,
  NAV_HOME,
  navGroupsFor,
  type StaffAccess,
  type StaffRank,
} from "../console-data";
import { type ModCounts } from "../counts";
import {
  isCounted,
  MOD_SECTIONS,
  MOD_TINT_VAR,
  modSectionHref,
  pillText,
  type ModSection,
} from "../sections";
import { NARROW_HIDDEN, RankPlate } from "./RankPlate";

function NavItem({
  id,
  on,
  count,
  label,
}: {
  id: ModSection;
  on: boolean;
  count: number | null | undefined;
  label: string;
}) {
  const section = MOD_SECTIONS.find((s) => s.id === id);
  if (!section) return null;
  const pill = isCounted(id) ? pillText(count) : null;
  return (
    <Link
      href={modSectionHref(id)}
      aria-current={on ? "page" : undefined}
      title={label}
      style={{ "--tc": MOD_TINT_VAR[section.tint] } as React.CSSProperties}
      className={cn(
        "relative flex h-[38px] items-center gap-2.5 rounded-md ps-3 pe-2 text-[13.5px] no-underline transition-colors duration-fast max-[900px]:justify-center max-[900px]:px-0",
        on ? "bg-panel2 font-bold text-text" : "font-semibold text-muted hover:bg-panel2/70 hover:text-text",
        focusRing,
      )}
      data-testid={`mod-tab-${id}`}
    >
      {on ? (
        <FramePart name={TAB_INK_NAME}>
          <span
            aria-hidden="true"
            className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-(--tc)"
          />
        </FramePart>
      ) : null}
      <span className="relative flex shrink-0">
        <Icon
          name={section.icon}
          size={16}
          strokeWidth={on ? 2.4 : 2}
          className={on ? "text-(--tc)" : undefined}
        />
        {pill ? (
          <span
            aria-hidden="true"
            className="absolute -top-2 -end-2.5 hidden h-[17px] min-w-[17px] items-center justify-center rounded-full border-2 border-paper bg-red px-1 font-mono text-[10px] font-bold text-on-red max-[900px]:flex"
          >
            {pill}
          </span>
        ) : null}
      </span>
      <span className={cn("min-w-0 flex-1 truncate", NARROW_HIDDEN)}>{label}</span>
      {pill ? (
        <span
          className={cn(
            "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red px-[5px] font-mono text-[10.5px] font-bold text-on-red",
            NARROW_HIDDEN,
          )}
          data-testid={`mod-count-${id}`}
        >
          {pill}
        </span>
      ) : null}
    </Link>
  );
}

export function Sidebar({
  name,
  rank,
  access,
  counts,
}: {
  name: string;
  rank: StaffRank;
  access: StaffAccess | null;
  counts: ModCounts;
}) {
  const t = useTranslations("staffConsole");
  const ts = useTranslations("shell.moderation");
  const pathname = usePathname();
  const current = currentSection(pathname);
  const groups = navGroupsFor(rank);
  return (
    <nav
      aria-label={ts("sectionsAria")}
      style={stillPart(STILL_PARTS.rail)}
      className="sticky top-[54px] flex h-[calc(100svh-54px)] w-[248px] shrink-0 flex-col border-e border-line2 bg-paper max-[900px]:w-[64px]"
      data-testid="moderation-tabs"
    >
      <RankPlate name={name} rank={rank} access={access} />
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto px-2.5 pb-3 [scrollbar-width:thin] [scrollbar-color:var(--line-hi)_transparent] max-[900px]:px-2">
        <NavItem
          id={NAV_HOME}
          on={current === NAV_HOME}
          count={null}
          label={ts(`sections.${NAV_HOME}`)}
        />
        {groups.map((g) => (
          <div
            key={g.id}
            className="mt-2 flex flex-col gap-0.5"
            style={{ "--tc": MOD_TINT_VAR[g.tint] } as React.CSSProperties}
            data-testid={`console-group-${g.id}`}
          >
            <p className="m-0 mb-1 flex items-center gap-2 px-3 max-[900px]:px-0">
              <span aria-hidden="true" className="size-[7px] shrink-0 rounded-full bg-(--tc)" />
              <span
                className={cn(
                  "font-mono text-[10px] font-bold tracking-[0.14em] text-muted uppercase rtl:tracking-normal",
                  NARROW_HIDDEN,
                )}
              >
                {t(`nav.groups.${g.id}`)}
              </span>
              <span aria-hidden="true" className="hidden h-px flex-1 bg-line2 max-[900px]:block" />
            </p>
            {g.sections.map((id) => (
              <NavItem
                key={id}
                id={id}
                on={current === id}
                count={counts[id]}
                label={ts(`sections.${id}`)}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="border-t border-line2 p-2.5 max-[900px]:p-2">
        {rank === "admin" ? (
          <Link
            href={AUDIT_HREF}
            title={t("recorded.open")}
            className={cn(
              "flex items-center gap-2 rounded-md border border-dashed border-line px-2.5 py-2 text-[11.5px] leading-snug text-muted no-underline hover:border-line-hi hover:text-text max-[900px]:justify-center max-[900px]:px-0",
              focusRing,
            )}
            data-testid="console-recorded"
          >
            <Icon name="clipboard" size={13} className="shrink-0" />
            <span className={NARROW_HIDDEN}>{t("recorded.line")}</span>
          </Link>
        ) : (
          <p
            className="m-0 flex items-center gap-2 rounded-md border border-dashed border-line px-2.5 py-2 text-[11.5px] leading-snug text-muted max-[900px]:justify-center max-[900px]:px-0"
            title={t("recorded.line")}
            data-testid="console-recorded"
          >
            <Icon name="clipboard" size={13} className="shrink-0" />
            <span className={NARROW_HIDDEN}>{t("recorded.line")}</span>
          </p>
        )}
      </div>
    </nav>
  );
}
