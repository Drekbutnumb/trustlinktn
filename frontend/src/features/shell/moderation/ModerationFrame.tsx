"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { FramePart, STILL_PARTS, TAB_INK_NAME } from "@/components/motion";
import { Icon } from "@/components/ui";
import { Link, useRouter } from "@/i18n";
import { api, ApiError, unwrap, useMe } from "@/lib/api";
import { RequireAuth } from "@/lib/auth/guard";
import { moderationHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { type ModCounts, useModCounts } from "./counts";
import {
  isCounted,
  isStaff,
  MOD_SECTIONS,
  MOD_TINT_VAR,
  modSectionHref,
  pillText,
  readLookup,
  type ModSection,
} from "./sections";
import { HelpButton, type ModHelp, type ModRefresh, RefreshButton } from "./toolbar";
import { AppPage } from "../components/AppPage";

export { publishModCounts, refreshModCounts, type ModCounts } from "./counts";
export {
  isStaff,
  MOD_SECTIONS,
  MOD_TINT_VAR,
  modSectionHref,
  type ModSection,
  type ModTint,
} from "./sections";
export type { ModHelp, ModKey, ModRefresh } from "./toolbar";

/** One sub-tab of a section (its words come from the section's own feature). */
export interface ModSub {
  id: string;
  label: string;
  count?: number;
}

interface FrameProps {
  section: ModSection;
  children: React.ReactNode;
  titleExtra?: React.ReactNode;
  /** The section's own parts: the row of sub-tabs under the job line (start side). */
  subs?: readonly ModSub[];
  sub?: string | null;
  onSub?: (id: string) => void;
  /** The page's filter segment, first in the toolbar (40 px). */
  filter?: React.ReactNode;
  /** "Actualiser" and its R key. */
  refresh?: ModRefresh;
  /** The "?" popover: the page's keys and notes. */
  help?: ModHelp;
  /** Other buttons of the toolbar (pages that draw their own; prefer filter / refresh / help). */
  actions?: React.ReactNode;
  /** After the job line (e.g. "Lecture seule"). */
  intro?: React.ReactNode;
  /** The page's own numbers for the tabs (the same meaning; nothing is asked twice). */
  counts?: ModCounts;
}

/**
 * The frame of every moderator page (no drawing yet: built like "Ma boutique" so it belongs): one
 * toolbar (the account lookup, the page's filter, "Actualiser" R, "?"), the sections as tabs in
 * four colour groups with what waits, the section's job line, its sub-tabs. Only staff get inside.
 * The content starts at the same height on every page.
 */
export function ModerationFrame(props: FrameProps) {
  const t = useTranslations("shell.moderation");
  return (
    <RequireAuth fallback={<AppPage title={t("title")} narrow />}>
      <Gate>
        <AppPage title={t("title")} titleExtra={props.titleExtra}>
          <Inside {...props} />
        </AppPage>
      </Gate>
    </RequireAuth>
  );
}

function Inside({
  section,
  children,
  subs,
  sub,
  onSub,
  filter,
  refresh,
  help,
  actions,
  intro,
  counts: given,
}: FrameProps) {
  const t = useTranslations("shell.moderation");
  const current = MOD_SECTIONS.find((s) => s.id === section);
  const tint = MOD_TINT_VAR[current?.tint ?? "red"];
  const { me } = useMe();
  const counts = useModCounts(given, me?.id ?? null, me?.role ?? null);
  return (
    <div
      className="flex flex-col gap-4"
      style={{ "--tint": tint } as React.CSSProperties}
      data-testid="moderation"
    >
      <div
        role="group"
        aria-label={t("toolbar.aria")}
        className="flex flex-wrap items-center gap-2"
      >
        <AccountLookup />
        <span className="flex-1 max-sm:hidden" />
        {filter}
        {actions}
        {refresh ? <RefreshButton refresh={refresh} /> : null}
        {help ? <HelpButton help={help} refresh={!!refresh} /> : null}
      </div>
      <Tabs section={section} counts={counts} />
      <div className="flex flex-col gap-3">
        <div className="flex min-h-[22px] flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-muted">
          <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-(--tint)" />
          <span className="min-w-0">
            <strong className="text-text">{t(`jobs.${section}.title`)}</strong>{" "}
            {t(`jobs.${section}.text`)}
          </span>
          {intro}
        </div>
        <SubTabs subs={subs} sub={sub} onSub={onSub} />
      </div>
      {children}
    </div>
  );
}

/** The sub-tabs on the start side; an empty row of the same height when the section has none. */
function SubTabs({
  subs,
  sub,
  onSub,
}: {
  subs?: readonly ModSub[];
  sub?: string | null;
  onSub?: (id: string) => void;
}) {
  const t = useTranslations("shell.moderation");
  if (!subs?.length) return <div aria-hidden className="h-9" />;
  return (
    <div className="flex h-9 min-w-0">
      <div
        role="group"
        aria-label={t("subsAria")}
        className="inline-flex max-w-full [scrollbar-width:none] gap-0.5 overflow-x-auto rounded-lg border border-line bg-input p-[2px]"
      >
        {subs.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={s.id === sub}
            onClick={() => onSub?.(s.id)}
            className={cn(
              "inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-md border-0 px-3 text-[12.5px] font-bold whitespace-nowrap",
              s.id === sub
                ? "bg-panel text-text shadow-[inset_0_-2px_0_var(--tint)]"
                : "bg-transparent text-muted hover:text-text",
            )}
            data-testid={`mod-sub-${s.id}`}
          >
            {s.label}
            {s.count ? <span className="font-mono text-[10.5px] text-muted">{s.count}</span> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Which ends of a scrolling row hide something (physical sides, so RTL works). */
function useEdges(ref: React.RefObject<HTMLElement | null>) {
  const [edges, setEdges] = useState({ left: false, right: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 1) return setEdges((e) => (e.left || e.right ? { left: false, right: false } : e));
      const rtl = getComputedStyle(el).direction === "rtl";
      const pos = Math.abs(el.scrollLeft);
      const fromStart = pos > 1;
      const toEnd = pos < max - 1;
      const next = rtl ? { left: toEnd, right: fromStart } : { left: fromStart, right: toEnd };
      setEdges((e) => (e.left === next.left && e.right === next.right ? e : next));
    };
    read();
    el.addEventListener("scroll", read, { passive: true });
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", read);
      ro.disconnect();
    };
  }, [ref]);
  return edges;
}

const FADE = "28px";

/**
 * The sections as tabs (fit a 1440 px screen; narrower, the row scrolls and its hidden ends fade),
 * a red count where something waits for a moderator.
 */
function Tabs({ section, counts }: { section: ModSection; counts: ModCounts }) {
  const t = useTranslations("shell.moderation");
  const nav = useRef<HTMLElement>(null);
  const edges = useEdges(nav);
  useEffect(() => {
    const el = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!el || !nav.current || nav.current.scrollWidth <= nav.current.clientWidth) return;
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [section]);
  const mask =
    edges.left || edges.right
      ? `linear-gradient(to right, ${edges.left ? "transparent" : "black"} 0, black ${FADE}, black calc(100% - ${FADE}), ${edges.right ? "transparent" : "black"} 100%)`
      : undefined;
  return (
    <FramePart name={STILL_PARTS.subNav}>
      <nav
        ref={nav}
        aria-label={t("sectionsAria")}
        className="flex [scrollbar-width:none] items-stretch overflow-x-auto border-b border-line2 [&::-webkit-scrollbar]:hidden"
        style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
        data-testid="moderation-tabs"
        data-fade={mask ? `${edges.left ? "l" : ""}${edges.right ? "r" : ""}` : undefined}
      >
        {MOD_SECTIONS.map((s, i) => {
          const on = s.id === section;
          const name = t(`sections.${s.id}`);
          const pill = isCounted(s.id) ? pillText(counts[s.id]) : null;
          return (
            <span key={s.id} className="flex shrink-0 items-stretch">
              {i > 0 && MOD_SECTIONS[i - 1]!.tint !== s.tint ? (
                <span aria-hidden className="mx-1 h-[18px] w-px self-center bg-line" />
              ) : null}
              <Link
                href={modSectionHref(s.id)}
                aria-current={on ? "page" : undefined}
                title={s.iconOnly ? name : undefined}
                className={cn(
                  "relative inline-flex h-[42px] items-center gap-1 px-[5px] text-[12px] whitespace-nowrap no-underline",
                  on ? "font-bold text-text" : "font-semibold text-muted hover:text-text",
                )}
                style={{ "--tc": MOD_TINT_VAR[s.tint] } as React.CSSProperties}
                data-testid={`mod-tab-${s.id}`}
              >
                <Icon name={s.icon} size={14} className={on ? "text-(--tc)" : undefined} />
                {s.iconOnly ? <span className="sr-only">{name}</span> : t(`tabs.${s.id}`)}
                {pill ? (
                  <span
                    className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red px-[5px] font-mono text-[10.5px] font-bold text-on-red"
                    data-testid={`mod-count-${s.id}`}
                  >
                    {pill}
                  </span>
                ) : null}
                {on ? (
                  <FramePart name={TAB_INK_NAME}>
                    <span
                      aria-hidden
                      className="absolute inset-x-[3px] -bottom-px h-0.5 rounded-full bg-(--tc)"
                    />
                  </FramePart>
                ) : null}
              </Link>
            </span>
          );
        })}
      </nav>
    </FramePart>
  );
}

type LookupState = "idle" | "busy" | "none" | "invalid" | "adminOnly" | "failed";

/**
 * Open an account from the toolbar: by its id (everyone on staff), or by its phone number
 * (administrators; the number goes in the body, never in the address; the API logs the search).
 */
function AccountLookup() {
  const t = useTranslations("shell.moderation");
  const router = useRouter();
  const { me } = useMe();
  const admin = me?.role === "admin";
  const [value, setValue] = useState("");
  const [state, setState] = useState<LookupState>("idle");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const input = readLookup(value);
    if (!input) return setState("invalid");
    if (input.kind === "id") {
      setState("idle");
      return router.push(moderationHref("users", input.id));
    }
    if (!admin) return setState("adminOnly");
    setState("busy");
    try {
      const user = await unwrap(
        api.POST("/api/v1/admin/users/find", { body: { phone: input.phone } }),
      );
      setState("idle");
      router.push(moderationHref("users", user.id));
    } catch (err) {
      setState(
        err instanceof ApiError && err.status === 403
          ? "adminOnly"
          : err instanceof ApiError && err.status === 404
            ? "none"
            : "failed",
      );
    }
  };
  const note =
    state === "none"
      ? t("search.none")
      : state === "invalid" || state === "adminOnly" || state === "failed"
        ? t(`lookup.${state}`)
        : null;
  return (
    <form
      role="search"
      onSubmit={submit}
      className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-input ps-3 pe-1.5 focus-within:border-line-hi sm:max-w-[460px]"
      data-testid="mod-search"
    >
      <Icon name="search" size={15} className="shrink-0 text-muted" />
      <input
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setState("idle");
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.stopPropagation();
            setValue("");
            setState("idle");
          }
        }}
        autoComplete="off"
        spellCheck={false}
        placeholder={admin ? t("search.placeholder") : t("lookup.placeholderId")}
        aria-label={admin ? t("search.label") : t("lookup.labelId")}
        title={admin ? t("lookup.hintAdmin") : undefined}
        aria-describedby={note ? "mod-search-note" : undefined}
        className="min-w-0 flex-1 border-0 bg-transparent text-[13.5px] text-text outline-none placeholder:text-muted"
        data-testid="mod-search-input"
      />
      {note ? (
        <span
          id="mod-search-note"
          role="status"
          title={note}
          className={cn(
            "max-w-[58%] truncate text-[12px]",
            state === "none" ? "text-muted" : "font-semibold text-text",
          )}
          data-testid="mod-search-status"
          data-state={state}
        >
          {note}
        </span>
      ) : null}
      <button
        type="submit"
        disabled={state === "busy" || !value.trim()}
        className="h-7 shrink-0 rounded-md border-0 bg-panel2 px-2.5 text-[12px] font-bold text-text disabled:opacity-40"
      >
        {t("search.open")}
      </button>
    </form>
  );
}

function Gate({ children }: { children: React.ReactNode }) {
  const t = useTranslations("shell.moderation");
  const { me } = useMe();
  if (!me) return null;
  if (!isStaff(me.role))
    return (
      <AppPage title={t("title")} narrow>
        <p className="text-muted" data-testid="moderation-denied">
          {t("denied")}{" "}
          <Link href={ROUTES.home} className="font-bold text-text">
            {t("home")}
          </Link>
        </p>
      </AppPage>
    );
  return <>{children}</>;
}
