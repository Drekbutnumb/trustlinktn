"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Icon, type IconName } from "@/components/ui";
import { Link, useRouter } from "@/i18n";
import { api, ApiError, unwrap, useMe } from "@/lib/api";
import { RequireAuth } from "@/lib/auth/guard";
import { moderationHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { AppPage } from "../components/AppPage";

export type ModSection =
  | "overview"
  | "claims"
  | "evidence"
  | "appeals"
  | "tickets"
  | "users"
  | "community"
  | "market"
  | "reviews"
  | "stores"
  | "ai"
  | "system";

/** The colour groups of the tabs, as in "Ma boutique": decide, people, commerce, the platform. */
export type ModTint = "red" | "amber" | "blue" | "mint";

/** The moderator's sections, in order, in their colour groups (adding one = one entry). */
export const MOD_SECTIONS: readonly { id: ModSection; icon: IconName; tint: ModTint }[] = [
  { id: "overview", icon: "home", tint: "red" },
  { id: "claims", icon: "claims", tint: "red" },
  { id: "evidence", icon: "image", tint: "red" },
  { id: "appeals", icon: "scale", tint: "red" },
  { id: "tickets", icon: "flag", tint: "amber" },
  { id: "users", icon: "users", tint: "amber" },
  { id: "community", icon: "bubbles", tint: "amber" },
  { id: "market", icon: "tag", tint: "blue" },
  { id: "reviews", icon: "star", tint: "blue" },
  { id: "stores", icon: "storefront", tint: "blue" },
  { id: "ai", icon: "sparkles", tint: "mint" },
  { id: "system", icon: "sliders", tint: "mint" },
];

export const MOD_TINT_VAR: Record<ModTint, string> = {
  red: "var(--red-text)",
  amber: "var(--warn-text)",
  blue: "var(--step-blue)",
  mint: "var(--green)",
};

/** A moderator or an admin (the API refuses everyone else; the pages say so instead of failing). */
export function isStaff(role: string | null | undefined): boolean {
  return role === "moderator" || role === "admin";
}

export function modSectionHref(id: ModSection): string {
  return id === "overview" ? ROUTES.moderation : moderationHref(id);
}

/** One segmented button of a section's job line (its words come from the section's own feature). */
export interface ModSub {
  id: string;
  label: string;
  count?: number;
}

/**
 * The frame of every moderator page (no drawing yet: built like "Ma boutique" so it belongs): a
 * search by phone number that opens the account, the sections as tabs in four colour groups with
 * what waits, the section's job line with its own sections. Only staff get inside.
 */
export function ModerationFrame({
  section,
  children,
  titleExtra,
  subs,
  sub,
  onSub,
  actions,
}: {
  section: ModSection;
  children: React.ReactNode;
  titleExtra?: React.ReactNode;
  /** The section's own parts, shown as segmented buttons on the job line. */
  subs?: readonly ModSub[];
  sub?: string | null;
  onSub?: (id: string) => void;
  /** Buttons on the right of the search bar (e.g. "Actualiser"). */
  actions?: React.ReactNode;
}) {
  const t = useTranslations("shell.moderation");
  return (
    <RequireAuth fallback={<AppPage title={t("title")} narrow />}>
      <Gate>
        <AppPage title={t("title")} titleExtra={titleExtra}>
          <Inside section={section} subs={subs} sub={sub} onSub={onSub} actions={actions}>
            {children}
          </Inside>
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
  actions,
}: {
  section: ModSection;
  children: React.ReactNode;
  subs?: readonly ModSub[];
  sub?: string | null;
  onSub?: (id: string) => void;
  actions?: React.ReactNode;
}) {
  const t = useTranslations("shell.moderation");
  const current = MOD_SECTIONS.find((s) => s.id === section);
  const tint = MOD_TINT_VAR[current?.tint ?? "red"];
  const counts = useCounts();
  return (
    <div
      className="flex flex-col gap-4"
      style={{ "--tint": tint } as React.CSSProperties}
      data-testid="moderation"
    >
      <div className="flex flex-wrap items-center gap-2">
        <PhoneSearch />
        {actions}
      </div>
      <nav
        aria-label={t("sectionsAria")}
        className="flex [scrollbar-width:none] items-stretch gap-px overflow-x-auto border-b border-line2"
        data-testid="moderation-tabs"
      >
        {MOD_SECTIONS.map((s, i) => (
          <span key={s.id} className="flex items-stretch">
            {i > 0 && MOD_SECTIONS[i - 1]!.tint !== s.tint ? (
              <span aria-hidden className="mx-1 h-[18px] w-px self-center bg-line" />
            ) : null}
            <Link
              href={modSectionHref(s.id)}
              aria-current={s.id === section ? "page" : undefined}
              className={cn(
                "relative inline-flex h-[42px] items-center gap-1.5 px-2 text-[13px] whitespace-nowrap no-underline",
                s.id === section
                  ? "font-bold text-text"
                  : "font-semibold text-muted hover:text-text",
              )}
              style={{ "--tc": MOD_TINT_VAR[s.tint] } as React.CSSProperties}
              data-testid={`mod-tab-${s.id}`}
            >
              <Icon
                name={s.icon}
                size={14}
                className={s.id === section ? "text-(--tc)" : undefined}
              />
              {t(`sections.${s.id}`)}
              {counts[s.id] ? (
                <span
                  className={cn(
                    "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 font-mono text-[10.5px] font-bold",
                    HOT.has(s.id) ? "bg-red text-on-red" : "bg-panel2 text-text",
                  )}
                  data-testid={`mod-count-${s.id}`}
                >
                  {counts[s.id]}
                </span>
              ) : null}
              {s.id === section ? (
                <span
                  aria-hidden
                  className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-(--tc)"
                />
              ) : null}
            </Link>
          </span>
        ))}
      </nav>
      <div className="flex min-h-[38px] flex-wrap items-center gap-3">
        <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-(--tint)" />
        <span className="text-[14px] text-muted">
          <strong className="text-text">{t(`jobs.${section}.title`)}</strong>{" "}
          {t(`jobs.${section}.text`)}
        </span>
        <span className="flex-1" />
        {subs?.length ? (
          <div
            role="group"
            aria-label={t("subsAria")}
            className="inline-flex flex-wrap gap-0.5 rounded-lg border border-line bg-input p-[3px]"
          >
            {subs.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={s.id === sub}
                onClick={() => onSub?.(s.id)}
                className={cn(
                  "inline-flex h-[30px] items-center gap-1.5 rounded-md border-0 px-3 text-[12.5px] font-bold whitespace-nowrap",
                  s.id === sub
                    ? "bg-panel text-text shadow-[inset_0_-2px_0_var(--tint)]"
                    : "bg-transparent text-muted hover:text-text",
                )}
                data-testid={`mod-sub-${s.id}`}
              >
                {s.label}
                {s.count ? (
                  <span className="font-mono text-[10.5px] text-muted">{s.count}</span>
                ) : null}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {children}
    </div>
  );
}

/** The tabs whose number asks for action now (red). */
const HOT = new Set<ModSection>(["claims", "system"]);

type Counts = Partial<Record<ModSection, number>>;

// One call for every tab number of a page; the pages ask again after a decision.
let asked: { at: number; counts: Promise<Counts> } | null = null;
const FRESH_MS = 15_000;

function loadCounts(): Promise<Counts> {
  if (!asked || Date.now() - asked.at > FRESH_MS) {
    asked = {
      at: Date.now(),
      counts: unwrap(api.GET("/api/v1/admin/stats"))
        .then((s) => ({
          claims: s.queues.claims_to_review,
          stores: s.queues.stores_to_review,
          system: s.queues.jobs_failing + s.queues.evidence_failed,
        }))
        .catch(() => ({})),
    };
  }
  return asked.counts;
}

/** Forget the tab numbers (call it after a decision so the next page shows the new ones). */
export function refreshModCounts(): void {
  asked = null;
}

function useCounts(): Counts {
  const [counts, setCounts] = useState<Counts>({});
  useEffect(() => {
    let live = true;
    void loadCounts().then((c) => {
      if (live) setCounts(c);
    });
    return () => {
      live = false;
    };
  }, []);
  return counts;
}

/** Open an account by its phone number (the API logs the search). */
function PhoneSearch() {
  const t = useTranslations("shell.moderation.search");
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "none">("idle");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phone.trim().length < 6) return;
    setState("busy");
    try {
      const user = await unwrap(
        api.POST("/api/v1/admin/users/find", { body: { phone: phone.trim() } }),
      );
      setState("idle");
      router.push(moderationHref("users", user.id));
    } catch (err) {
      setState(err instanceof ApiError ? "none" : "idle");
    }
  };
  return (
    <form
      role="search"
      onSubmit={submit}
      className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-input px-3 focus-within:border-line-hi sm:max-w-[420px]"
      data-testid="mod-search"
    >
      <Icon name="search" size={15} className="shrink-0 text-muted" />
      <input
        value={phone}
        onChange={(e) => {
          setPhone(e.target.value);
          setState("idle");
        }}
        inputMode="tel"
        placeholder={t("placeholder")}
        aria-label={t("label")}
        className="min-w-0 flex-1 border-0 bg-transparent text-[13.5px] text-text outline-none placeholder:text-muted"
        data-testid="mod-search-input"
      />
      {state === "none" ? (
        <span className="text-[12px] text-muted" role="status" data-testid="mod-search-none">
          {t("none")}
        </span>
      ) : null}
      <button
        type="submit"
        disabled={state === "busy" || phone.trim().length < 6}
        className="h-7 rounded-md border-0 bg-panel2 px-2.5 text-[12px] font-bold text-text disabled:opacity-40"
      >
        {t("open")}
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
