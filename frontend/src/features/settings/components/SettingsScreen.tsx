"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";

import { Icon } from "@/components/ui";
import { GuideSettingsRow } from "@/features/guide";
import { AppPage } from "@/features/shell";
import { Link, useFormatter } from "@/i18n";
import { useMe } from "@/lib/api";
import { RequireAuth } from "@/lib/auth/guard";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { getSettings, mySanctions, myTickets, type Settings } from "../api";
import { SEARCH_LINES, sectionsFor, type SectionKey } from "../data";
import { neighbours, protectionCount, search } from "../rules";
import { AccountSection } from "./AccountSection";
import { DeliverySection } from "./DeliverySection";
import { NotificationsSection } from "./NotificationsSection";
import { HelpSection, PrivacySection } from "./OtherSections";
import { RestrictionsSection } from "./RestrictionsSection";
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

  // "1 en cours" next to "Mes tickets"
  const [openTickets, setOpenTickets] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    myTickets(c.signal).then(
      (r) => setOpenTickets(r.items.filter((x) => x.status !== "handled").length),
      () => undefined,
    );
    return () => c.abort();
  }, []);

  // "1 en cours" next to "Restrictions et recours" while a restriction is in force
  const th = useTranslations("settings.hints2");
  const [limited, setLimited] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    mySanctions(c.signal).then(
      (r) => setLimited(r.filter((x) => x.active).length),
      () => undefined,
    );
    return () => c.abort();
  }, []);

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
  // the small words on the right of the list: what is left to do, the lock, the open tickets
  const protection = ((settings as { protection?: Record<string, unknown> } | null)?.protection ??
    null) as Record<string, unknown> | null;
  const todo = protection
    ? (["phone", "password", "email"] as const).filter((k) => protection[k] !== true).length
    : 0;
  const hints: Partial<Record<SectionKey, { text: string; warn?: boolean }>> = {
    ...(todo ? { account: { text: t("hints.todo", { n: todo }), warn: true } } : {}),
    ...(protection
      ? { security: { text: t("card.score", { n: protectionCount(protection) }) } }
      : {}),
    ...(openTickets ? { tickets: { text: t("hints.tickets", { n: openTickets }) } } : {}),
    ...(limited ? { restrictions: { text: th("restrictions", { n: limited }), warn: true } } : {}),
  };
  const { prev, next } = neighbours(section, audience);
  const reload = () => setTick((n) => n + 1);
  const meta = SECTIONS.find((s) => s.key === section)!;
  const n = SECTIONS.findIndex((s) => s.key === section) + 1;

  return (
    <AppPage
      title={t("title")}
      titleExtra={
        <span className="flex flex-wrap items-center gap-3">
          <span className="inline-flex h-[26px] items-center rounded-xs border border-line px-2 text-[11.5px] font-bold whitespace-nowrap text-text max-[700px]:hidden">
            {t(isStore ? "kindStore" : "kindBuyer")}
          </span>
          <span className="relative max-[700px]:hidden">
            <label className="flex h-10 w-[280px] items-center gap-[9px] rounded-tile border border-line bg-input px-3 focus-within:border-line-hi">
              <Icon name="search" size={14} className="text-muted" />
              <input
                ref={input}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t("searchPh")}
                aria-label={t("searchPh")}
                className="h-full min-w-0 flex-1 border-0 bg-transparent text-[14px] text-text outline-none"
                data-testid="settings-search"
              />
              <kbd className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-tag border border-line-hi px-1 font-mono text-[10.5px] text-faint">
                /
              </kbd>
            </label>
            {q.trim() ? (
              <ul
                className="absolute start-0 top-11 z-30 m-0 w-80 tl-popover list-none rounded-lg border border-line-hi bg-bg p-1.5 shadow-lg tl-origin-top-start"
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
      <div className="flex flex-col gap-[18px]" data-testid="settings">
        <IdentityCard s={settings} isStore={isStore} />
        <div className="grid grid-cols-[250px_minmax(0,1fr)] items-start gap-[26px] max-[900px]:grid-cols-1">
          <nav aria-label={t("navAria")} className="flex flex-col gap-[3px]">
            {SECTIONS.map((s, i) => {
              const hint = hints[s.key];
              return (
                <Link
                  key={s.key}
                  href={settingsHref(s.key)}
                  aria-current={s.key === section ? "page" : undefined}
                  className={styles.navItem}
                  style={{ "--sc": s.color } as React.CSSProperties}
                  data-testid={`settings-nav-${s.key}`}
                >
                  <span className={styles.navNum}>{String(i + 1).padStart(2, "0")}</span>
                  <Icon name={s.icon} size={16} />
                  <span className="flex-1">{t(`sections.${s.key}.title` as never)}</span>
                  {hint ? (
                    <span
                      className={cn(
                        "text-[11.5px] font-semibold",
                        hint.warn ? "text-warn-text" : "text-faint",
                      )}
                    >
                      {hint.text}
                    </span>
                  ) : null}
                </Link>
              );
            })}
            <p className="mx-1 mt-3 mb-0 border-t border-dashed border-line-hi pt-3 text-[12px] leading-normal text-faint">
              {t("autosave")}
            </p>
          </nav>
          <div className="min-w-0">
            <section
              className={styles.panel}
              style={{ "--spine": meta.color } as React.CSSProperties}
              aria-labelledby="settings-title"
              data-testid={`settings-${section}`}
              data-guide={section === "privacy" ? "privacy" : undefined}
            >
              <header className="flex items-center gap-4 border-b-[1.5px] border-dashed border-line-hi ps-[26px] pe-6 pt-5 pb-4">
                <span className={styles.num} aria-hidden>
                  {String(n).padStart(2, "0")}
                </span>
                <span className={styles.ico}>
                  <Icon name={meta.icon} size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <h2
                    id="settings-title"
                    className="m-0 font-display text-[22px] font-bold tracking-[-0.01em]"
                  >
                    {t(`sections.${section}.title` as never)}
                  </h2>
                  <span className="text-[13px] text-muted">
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
              ) : section === "restrictions" ? (
                <RestrictionsSection />
              ) : section === "tickets" ? (
                <TicketsSection />
              ) : (
                <div data-guide="help">
                  <GuideSettingsRow />
                  <HelpSection />
                </div>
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
  const format = useFormatter();
  const p = ((s as { protection?: Record<string, unknown> } | null)?.protection ?? null) as Record<
    string,
    unknown
  > | null;
  const count = protectionCount(p);
  const nick = (s as { nickname?: string } | null)?.nickname ?? "";
  const created = (s as { created_at?: string } | null)?.created_at ?? "";
  const since = created.slice(0, 4);
  const tail = ((s as { phone?: string } | null)?.phone ?? "").replace(/\D/g, "").slice(-3);
  // each fact opens the section where it is set
  const checks: { key: "phone" | "password" | "alert" | "email"; go: SectionKey }[] = [
    { key: "phone", go: "account" },
    { key: "password", go: "account" },
    { key: "alert", go: "security" },
    { key: "email", go: "account" },
  ];
  const missing = checks.filter((c) => p && p[c.key] !== true);
  const code =
    `TLTN<${isStore ? "BOUTIQUE" : "ACHETEUR"}<<${nick.toUpperCase()}<<${tail ? `216XXXXX${tail}<<` : ""}${since}<<${p?.email ? "EMAIL<OK" : "EMAIL<A<CONFIRMER"}<<`
      .padEnd(110, "<")
      .slice(0, 110);
  // the lock closes step by step: one quarter of the ring per fact
  const quarter = (i: number) => (count > i ? "var(--green)" : "var(--line-hi)");
  return (
    <section className={styles.card} aria-label={t("k")} data-testid="identity-card">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-5 px-[22px] pt-[18px] max-[700px]:grid-cols-[auto_minmax(0,1fr)]">
        <span className="grid size-[84px] place-items-center rounded-full bg-[linear-gradient(135deg,var(--red),color-mix(in_srgb,var(--red)_53%,black))] font-display text-[30px] font-bold text-on-red ring-1 ring-line-hi ring-offset-4 ring-offset-panel">
          {nick.slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase">
            {t("k")}
          </p>
          <div className="mt-[3px] flex flex-wrap items-center gap-[9px]">
            <strong className="font-display text-[26px] leading-tight tracking-[-0.02em]" dir="ltr">
              @{nick}
            </strong>
            <span className="inline-flex h-6 items-center rounded-xs border border-line px-2 text-[11.5px] font-bold">
              {t(isStore ? "store" : "buyer")}
            </span>
          </div>
          {created ? (
            <p className="m-0 mt-[3px] text-[13px] text-muted">
              {t("since", {
                date: format.dateTime(new Date(created), { month: "long", year: "numeric" }),
              })}
            </p>
          ) : null}
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {checks.map((c) => {
              const ok = p?.[c.key] === true;
              return (
                <Link
                  key={c.key}
                  href={settingsHref(c.go)}
                  className={cn(
                    "inline-flex h-[26px] items-center gap-[5px] rounded-xs border border-line px-2 text-[11.5px] font-bold whitespace-nowrap no-underline hover:border-line-hi hover:bg-panel2",
                    ok ? "text-green" : "text-warn-text",
                  )}
                >
                  <Icon name={ok ? "check" : "close"} size={11} strokeWidth={3} />
                  {/* the fact's name; when it is not done yet, a screen reader hears so */}
                  <span aria-hidden={!ok}>{t(`checks.${c.key}.on`)}</span>
                  {ok ? null : <span className="sr-only">{t(`checks.${c.key}.off`)}</span>}
                </Link>
              );
            })}
          </div>
        </div>
        <div className="flex items-center gap-3.5 max-[700px]:col-span-2">
          <svg viewBox="0 0 84 84" width="84" height="84" aria-hidden>
            <g fill="none" strokeWidth="6" strokeLinecap="round">
              {[-84, 6, 96, 186].map((r, i) => (
                <circle
                  key={r}
                  cx="42"
                  cy="42"
                  r="34"
                  stroke={quarter(i)}
                  strokeDasharray="44 170"
                  transform={`rotate(${r} 42 42)`}
                />
              ))}
            </g>
            <g
              fill="none"
              stroke="var(--text)"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="31" y="40" width="22" height="17" rx="4" fill="var(--panel)" />
              <path
                d={count === 4 ? "M35 40v-5a7 7 0 0 1 14 0v5" : "M35 40v-6a7 7 0 0 1 13.2-3.3"}
              />
              <path d="M42 46.5v4" />
            </g>
          </svg>
          <span>
            <strong className="block font-display text-[22px]">{t("score", { n: count })}</strong>
            <span className="text-[12px] text-muted">
              {missing.length
                ? t("missing", { what: t(`checks.${missing[0]!.key}.short`) })
                : t("allDone")}
            </span>
          </span>
        </div>
      </div>
      <p className={styles.mrz} aria-hidden dir="ltr">
        {code}
      </p>
    </section>
  );
}
