"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";

import { Icon } from "@/components/ui";
import { AppPage } from "@/features/shell";
import { Link } from "@/i18n";
import { useMe } from "@/lib/api";
import { RequireAuth } from "@/lib/auth/guard";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { getSettings, type Settings } from "../api";
import { SEARCH_LINES, sectionsFor, type SectionKey } from "../data";
import { neighbours, protectionCount, search } from "../rules";
import { AccountSection } from "./AccountSection";
import { DeliverySection } from "./DeliverySection";
import { NotificationsSection } from "./NotificationsSection";
import { HelpSection, PrivacySection } from "./OtherSections";
import { SecuritySection } from "./SecuritySection";
import styles from "./Settings.module.css";
import { SellingSection, ShopSection } from "./StoreSections";
import { TicketsSection } from "./TicketsSection";

/** `/settings/<section>` (and `/settings`, the first one). */
export function settingsHref(key: SectionKey): string {
  return `${ROUTES.settings}/${key}`;
}

/**
 * "Paramètres" (docs/design/settings-desktop.dc.html; build map ACC-3…6, TKT-2): the account as an
 * identity card ("compte protégé n sur 4": her own account's facts), one section at a time with a
 * numbered list on the left, a search that looks in every section ("/"). Everything saves by itself.
 */
export function SettingsScreen({ section }: { section: SectionKey }) {
  const t = useTranslations("settings");
  return (
    <RequireAuth fallback={<AppPage title={t("title")} />}>
      <SettingsPage section={section} />
    </RequireAuth>
  );
}

function SettingsPage({ section: asked }: { section: SectionKey }) {
  const t = useTranslations("settings");
  const { me } = useMe();
  const isStore = !!me?.verified_store;
  const audience = isStore ? "store" : "buyer";
  const SECTIONS = useMemo(() => sectionsFor(audience), [audience]);
  // a section of the other audience falls back to its neighbour here (a store's "Livraison" is
  // "Vente et livraison"; a buyer has no "Boutique")
  const section: SectionKey = SECTIONS.some((s) => s.key === asked)
    ? asked
    : asked === "delivery"
      ? "selling"
      : asked === "selling"
        ? "delivery"
        : "account";
  const [settings, setSettings] = useState<Settings | null>(null);
  const [tick, setTick] = useState(0);
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const c = new AbortController();
    getSettings(c.signal).then(setSettings, () => undefined);
    return () => c.abort();
  }, [tick]);

  // "/" jumps to the search (unless typing somewhere)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key === "/" && !(el && /input|textarea|select/i.test(el.tagName))) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const lines = useMemo(
    () =>
      SECTIONS.flatMap((s) =>
        (SEARCH_LINES[audience][s.key] ?? []).map((k) => ({
          section: s.key,
          key: k,
          text: `${t(`lines.${s.key}.${k}` as never)} ${t(`sections.${s.key}.title` as never)}`,
        })),
      ),
    [t, SECTIONS, audience],
  );
  const found = search(q, lines).slice(0, 8);
  const { prev, next } = neighbours(section, audience);
  const reload = () => setTick((n) => n + 1);
  const meta = SECTIONS.find((s) => s.key === section)!;
  const n = SECTIONS.findIndex((s) => s.key === section) + 1;

  return (
    <AppPage
      title={t("title")}
      titleExtra={
        <span className="flex flex-wrap items-center gap-3">
          <span className="rounded-full border border-line px-2.5 py-0.5 text-[12px] font-bold max-[700px]:hidden">
            {t(isStore ? "kindStore" : "kindBuyer")}
          </span>
          <span className="relative max-[700px]:hidden">
            <label className="flex h-9 w-64 items-center gap-2 rounded-md border border-line bg-panel px-3">
              <Icon name="search" size={14} className="text-muted" />
              <input
                ref={input}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t("searchPh")}
                aria-label={t("searchPh")}
                className="h-full flex-1 border-0 bg-transparent text-[13px] text-text outline-none"
                data-testid="settings-search"
              />
              <kbd className="rounded-tag border border-line px-1.5 font-mono text-[10px] text-muted">
                /
              </kbd>
            </label>
            {q.trim() ? (
              <ul
                className="absolute start-0 top-11 z-30 m-0 w-80 list-none rounded-lg border border-line-hi bg-bg p-1.5 shadow-lg"
                role="listbox"
              >
                {found.length === 0 ? (
                  <li className="px-2 py-2 text-[12.5px] text-muted">{t("searchNone")}</li>
                ) : (
                  found.map((f) => (
                    <li key={`${f.section}-${f.key}`}>
                      <Link
                        href={settingsHref(f.section)}
                        onClick={() => setQ("")}
                        className="block rounded-md px-2 py-1.5 text-[13px] text-text no-underline hover:bg-panel2"
                      >
                        <strong className="block">
                          {t(`lines.${f.section}.${f.key}` as never)}
                        </strong>
                        <span className="text-[11.5px] text-muted">
                          {t(`sections.${f.section}.title` as never)}
                        </span>
                      </Link>
                    </li>
                  ))
                )}
              </ul>
            ) : null}
          </span>
        </span>
      }
    >
      <div className="flex flex-col gap-5" data-testid="settings">
        <IdentityCard s={settings} isStore={isStore} />
        <div className="grid grid-cols-[240px_minmax(0,1fr)] gap-5 max-[900px]:grid-cols-1">
          <nav aria-label={t("navAria")} className="flex flex-col gap-1">
            {SECTIONS.map((s, i) => (
              <Link
                key={s.key}
                href={settingsHref(s.key)}
                aria-current={s.key === section ? "page" : undefined}
                className={cn(
                  "flex h-10 items-center gap-2.5 rounded-tile border px-2.5 text-[13.5px] font-bold no-underline",
                  s.key === section
                    ? "border-line-hi bg-panel text-text"
                    : "border-transparent text-muted hover:text-text",
                )}
                data-testid={`settings-nav-${s.key}`}
              >
                <span
                  className={cn(
                    "font-mono text-[10.5px]",
                    s.key === section ? "text-red-text" : "text-faint",
                  )}
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
                <Icon name={s.icon} size={14} />
                <span className="flex-1">{t(`sections.${s.key}.title` as never)}</span>
              </Link>
            ))}
            <p className="m-0 mt-3 border-t border-line pt-3 text-[11.5px] leading-normal text-muted">
              {t("autosave")}
            </p>
          </nav>
          <div className="min-w-0">
            <section
              className={styles.panel}
              aria-labelledby="settings-title"
              data-testid={`settings-${section}`}
            >
              <header className="flex items-center gap-3.5 border-b border-line2 px-5 py-4">
                <span className="font-mono text-[34px] leading-none font-semibold text-(--spine)">
                  {String(n).padStart(2, "0")}
                </span>
                <span className="grid size-9 place-items-center rounded-md bg-panel2">
                  <Icon name={meta.icon} size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <h2 id="settings-title" className="m-0 font-display text-[20px] font-bold">
                    {t(`sections.${section}.title` as never)}
                  </h2>
                  <span className="text-[12.5px] text-muted">
                    {t(`sections.${section}.sub` as never)}
                  </span>
                </span>
              </header>
              {section === "account" ? (
                <AccountSection s={settings} onChanged={reload} />
              ) : section === "shop" ? (
                <ShopSection />
              ) : section === "privacy" ? (
                <PrivacySection isStore={isStore} />
              ) : section === "notifications" ? (
                <NotificationsSection isStore={isStore} />
              ) : section === "delivery" ? (
                <DeliverySection />
              ) : section === "selling" ? (
                <SellingSection />
              ) : section === "security" ? (
                <SecuritySection s={settings} onChanged={reload} store={isStore} />
              ) : section === "tickets" ? (
                <TicketsSection />
              ) : (
                <HelpSection />
              )}
            </section>
            <div className="mt-3 flex justify-between">
              {prev ? (
                <Link
                  href={settingsHref(prev)}
                  className="inline-flex h-8 items-center rounded-sm border border-line px-3 text-[12.5px] font-bold text-text no-underline"
                >
                  ‹ {t(`sections.${prev}.title` as never)}
                </Link>
              ) : (
                <span />
              )}
              {next ? (
                <Link
                  href={settingsHref(next)}
                  className="inline-flex h-8 items-center rounded-sm border border-line px-3 text-[12.5px] font-bold text-text no-underline"
                >
                  {t(`sections.${next}.title` as never)} ›
                </Link>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </AppPage>
  );
}

/** "Carte du compte": the account in one glance, with what protects it. */
function IdentityCard({ s, isStore }: { s: Settings | null; isStore: boolean }) {
  const t = useTranslations("settings.card");
  const p = ((s as { protection?: Record<string, unknown> } | null)?.protection ?? null) as Record<
    string,
    unknown
  > | null;
  const count = protectionCount(p);
  const nick = (s as { nickname?: string } | null)?.nickname ?? "";
  const since = (s as { created_at?: string } | null)?.created_at?.slice(0, 4) ?? "";
  const checks: { key: "phone" | "password" | "alert" | "email" }[] = [
    { key: "phone" },
    { key: "password" },
    { key: "alert" },
    { key: "email" },
  ];
  const missing = checks.filter((c) => p && p[c.key] !== true);
  const code =
    `TLTN<${isStore ? "BOUTIQUE" : "ACHETEUR"}<<${nick.toUpperCase()}<<${since}<<${p?.email ? "EMAIL<OK" : "EMAIL<A<CONFIRMER"}`
      .padEnd(110, "<")
      .slice(0, 110);
  return (
    <section className={styles.card} aria-label={t("k")} data-testid="identity-card">
      <div className="flex flex-wrap items-center gap-4 px-5 pt-4 pb-3">
        <span className="grid size-[72px] place-items-center rounded-full bg-[linear-gradient(135deg,var(--red),color-mix(in_srgb,var(--red)_53%,black))] font-display text-[28px] font-bold text-on-red">
          {nick.slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="m-0 font-mono text-[10px] tracking-[0.14em] text-muted uppercase">
            {t("k")}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <strong className="font-display text-[24px]">@{nick}</strong>
            <span className="rounded-sm border border-line px-1.5 text-[11px] font-bold">
              {t(isStore ? "store" : "buyer")}
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {checks.map((c) => {
              const ok = p?.[c.key] === true;
              return (
                <span
                  key={c.key}
                  className={cn(
                    "inline-flex h-6 items-center gap-1 rounded-sm border px-1.5 text-[11px] font-bold",
                    ok ? "border-line text-green" : "border-warn-text text-warn-text",
                  )}
                >
                  <Icon name={ok ? "check" : "close"} size={10} strokeWidth={3} />
                  {t(`checks.${c.key}.${ok ? "on" : "off"}`)}
                </span>
              );
            })}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <svg viewBox="0 0 60 60" width="60" height="60" aria-hidden>
            <circle cx="30" cy="30" r="25" fill="none" stroke="var(--line-hi)" strokeWidth="5" />
            <circle
              cx="30"
              cy="30"
              r="25"
              fill="none"
              stroke="var(--green)"
              strokeWidth="5"
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={`${count * 25} 100`}
              transform="rotate(-90 30 30)"
            />
          </svg>
          <span>
            <strong className="block font-display text-[20px]">{t("score", { n: count })}</strong>
            <span className="text-[12px] text-muted">
              {missing.length
                ? t("missing", { what: t(`checks.${missing[0]!.key}.short`) })
                : t("allDone")}
            </span>
          </span>
        </div>
      </div>
      <p
        className="m-0 overflow-hidden border-t border-dashed border-line-hi px-5 py-2 font-mono text-[11px] tracking-[0.2em] whitespace-nowrap text-faint"
        aria-hidden
      >
        {code}
      </p>
    </section>
  );
}
