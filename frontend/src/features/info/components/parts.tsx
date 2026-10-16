"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Icon, type IconName } from "@/components/ui";
import { AppPage } from "@/features/shell";
import { Link } from "@/i18n";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { FactLinks } from "./FactLinks";

/** The drawing's small label (".dp-k"): mono, spaced capitals. */
export const KICKER =
  "m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase";

type InfoPageId = "rules" | "privacy" | "help";

/** The other fact pages, as the right column lists them. */
const PAGES: readonly InfoPageId[] = ["rules", "privacy", "help"];

/**
 * One fact page in the app frame (no drawing of its own: the home's columns and cards): the title,
 * the lead, the line saying it is a demo, the sections; on the right "Sur cette page", the other
 * pages and the drawings' footer line.
 */
export function InfoPage({
  page,
  title,
  lead,
  sections,
  children,
}: {
  page: InfoPageId;
  title: string;
  lead: string;
  /** The page's anchors (`id` + label), for "Sur cette page". */
  sections?: readonly { id: string; label: string }[];
  children: ReactNode;
}) {
  const t = useTranslations("info");
  return (
    <AppPage title={title} aside={<InfoSide page={page} sections={sections ?? []} />}>
      <div className="flex max-w-[760px] flex-col gap-4" data-testid={`info-${page}`}>
        <p className="m-0 mt-4 text-[15px] leading-[1.6] text-text-soft">{lead}</p>
        <p
          role="note"
          className="m-0 flex items-start gap-2 rounded-strip border border-dashed border-line-hi px-3.5 py-2.5 text-[12.5px] leading-[1.5] text-muted"
          data-testid="info-demo"
        >
          <Icon name="info" size={14} className="mt-0.5 shrink-0" />
          {t("demo")}
        </p>
        {children}
      </div>
    </AppPage>
  );
}

function InfoSide({
  page,
  sections,
}: {
  page: InfoPageId;
  sections: readonly { id: string; label: string }[];
}) {
  const t = useTranslations("info.side");
  const links = useTranslations("info.links");
  return (
    <>
      {sections.length ? (
        <nav aria-labelledby="info-on-page" className="px-1">
          <h2 id="info-on-page" className={KICKER}>
            {t("onPage")}
          </h2>
          <ol className="m-0 mt-2 flex list-none flex-col gap-0.5 p-0">
            {sections.map((s, i) => (
              <li key={s.id}>
                {/* a section of this page: the browser's own jump moves the keyboard there too */}
                <a
                  href={`#${s.id}`}
                  className="flex items-center gap-2.5 rounded-tile px-2 py-1.5 text-[13.5px] text-text no-underline hover:bg-panel2"
                >
                  <span className="font-mono text-[10.5px] font-semibold text-faint">{i + 1}</span>
                  {s.label}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      ) : null}
      <section aria-labelledby="info-more" className="px-1">
        <h2 id="info-more" className={KICKER}>
          {t("more")}
        </h2>
        <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0">
          {PAGES.filter((p) => p !== page).map((p) => (
            <li key={p}>
              <Link
                href={ROUTES[p]}
                className="text-[13.5px] font-bold text-text no-underline hover:underline"
              >
                {links(p)} ›
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <FactLinks withHow withCopy as="p" className="mx-1 text-[12px] leading-[1.8] text-faint" />
    </>
  );
}

/** A section card: its kicker, its title, then its facts. */
export function InfoSection({
  id,
  kicker,
  title,
  children,
  className,
}: {
  id: string;
  kicker: string;
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={cn("scroll-mt-6 rounded-xl border border-line bg-panel px-5 py-4", className)}
    >
      <p className={KICKER}>{kicker}</p>
      <h2
        id={`${id}-title`}
        className="m-0 mt-1 font-display text-[19px] font-bold tracking-[-0.01em]"
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Facts, one per line, each with its small mark. */
export function FactList({
  items,
  icon = "check",
}: {
  items: readonly { key: string; text: ReactNode }[];
  icon?: IconName;
}) {
  return (
    <ul className="m-0 mt-3 flex list-none flex-col gap-2.5 p-0">
      {items.map((it) => (
        <li key={it.key} className="flex gap-2.5 text-[14px] leading-[1.55]">
          <Icon name={icon} size={14} strokeWidth={2.4} className="mt-[4px] shrink-0 text-muted" />
          <span className="text-text-soft">{it.text}</span>
        </li>
      ))}
    </ul>
  );
}
