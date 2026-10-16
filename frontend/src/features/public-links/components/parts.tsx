"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Button, Icon, Spinner, type IconName } from "@/components/ui";
import { Link } from "@/i18n";
import { asTier } from "@/lib/api";
import { useLookupWords } from "@/lib/lookups";
import { ROUTES } from "@/lib/routes";
import { TIER_LOOK } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import styles from "../public-links.module.css";
import { initialsOf, retryMinutes, storeName, type LinkFailure } from "../rules";

/**
 * A public page reached from a link (site chrome around it): the mono eyebrow, the title and a
 * short lead, then the page. No drawing exists (docs/HANDOFF.md 3c): the look of the drawn
 * public pages (landing, the store's facts record).
 */
export function LinkShell({
  eyebrow,
  icon = "shieldCheck",
  title,
  lead,
  children,
  testId,
}: {
  eyebrow: string;
  icon?: IconName;
  title: ReactNode;
  lead?: ReactNode;
  children?: ReactNode;
  testId?: string;
}) {
  return (
    <main
      id="main"
      className="relative mx-auto flex w-full max-w-[880px] flex-1 flex-col px-4 pt-10 pb-24 sm:px-6 sm:pt-14"
      data-testid={testId}
    >
      <header className="mb-7">
        <p className="m-0 flex items-center gap-2 font-mono text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
          <Icon name={icon} size={14} strokeWidth={2.2} className="text-red-text" />
          {eyebrow}
        </p>
        <h1 className="mt-2.5 mb-0 font-display text-[28px] leading-[1.15] font-bold tracking-[-0.02em] break-words sm:text-[34px]">
          {title}
        </h1>
        {lead ? (
          <p className="mt-2.5 mb-0 max-w-[64ch] text-[15px] leading-[1.6] text-muted">{lead}</p>
        ) : null}
      </header>
      <div className={cn("flex flex-col gap-5", styles.fadeIn)}>{children}</div>
    </main>
  );
}

/**
 * A record kept by TrustLinkTN (the store page's facts record): notched on both sides, a dashed
 * head strip with a mono label, the facts, an optional foot line.
 */
export function Ticket({
  label,
  meta,
  children,
  foot,
  testId,
}: {
  label: string;
  meta?: ReactNode;
  children: ReactNode;
  foot?: ReactNode;
  testId?: string;
}) {
  return (
    <section
      aria-label={label}
      className={cn(
        styles.ticket,
        "relative overflow-hidden rounded-xl border border-line-hi bg-panel",
      )}
      data-testid={testId}
    >
      <span aria-hidden className={cn(styles.notch, styles.notchStart)} />
      <span aria-hidden className={cn(styles.notch, styles.notchEnd)} />
      <div className="flex min-h-[42px] flex-wrap items-center gap-x-2.5 gap-y-1 border-b-[1.5px] border-dashed border-line-hi bg-input px-[18px] py-2">
        <p className={styles.k}>{label}</p>
        <span aria-hidden className="h-px min-w-6 flex-1 bg-linear-to-r from-line to-transparent" />
        {meta ? <span className="font-mono text-[11px] text-muted">{meta}</span> : null}
      </div>
      <div className="px-[18px] py-4">{children}</div>
      {foot ? (
        <div className="border-t border-line2 bg-input px-[18px] py-[9px] text-[12.5px] text-muted">
          {foot}
        </div>
      ) : null}
    </section>
  );
}

/** One block of facts under a mono heading (the verify report's `Block`). */
export function Block({
  k,
  children,
  testId,
}: {
  k: string;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <section className="rounded-lg border border-line bg-panel px-[18px] py-4" data-testid={testId}>
      <h2 className={cn(styles.k, "mb-3")}>{k}</h2>
      {children}
    </section>
  );
}

/** A number and what it counts. */
export function Tile({ v, l, testId }: { v: ReactNode; l: string; testId?: string }) {
  return (
    <div className="rounded-md border border-line bg-panel2 px-3 py-2.5" data-testid={testId}>
      <b className="block font-display text-[20px] leading-[1.2]">{v}</b>
      <span className="text-[12px] leading-[1.35] text-muted">{l}</span>
    </div>
  );
}

/** Label / value rows of a ticket. */
export function Rows({ rows }: { rows: { k: string; v: ReactNode; testId?: string }[] }) {
  return (
    <dl className="m-0 grid grid-cols-[minmax(0,190px)_1fr] gap-x-4 gap-y-2.5 text-[14px] max-[520px]:grid-cols-1 max-[520px]:gap-y-0.5">
      {rows.map((row) => (
        <div key={row.k} className="contents" data-testid={row.testId}>
          <dt className="text-muted max-[520px]:mt-2">{row.k}</dt>
          <dd className="m-0 min-w-0 break-words">{row.v}</dd>
        </div>
      ))}
    </dl>
  );
}

const NOTICE_TONE = {
  ok: { box: "border-ok-line bg-green-bg", icon: "check" as IconName, ink: "text-green" },
  warn: { box: "border-line-hi bg-warn-bg", icon: "info" as IconName, ink: "text-warn-text" },
  bad: { box: "border-red-line bg-red-bg", icon: "alert" as IconName, ink: "text-red-text" },
  info: { box: "border-line bg-panel2", icon: "info" as IconName, ink: "text-muted" },
} as const;

/** A short state line (done, refused, waiting), its tone shown by the border and the icon. */
export function Notice({
  tone,
  title,
  children,
  testId,
}: {
  tone: keyof typeof NOTICE_TONE;
  title?: string;
  children?: ReactNode;
  testId?: string;
}) {
  const look = NOTICE_TONE[tone];
  return (
    <div
      role={tone === "bad" ? "alert" : "status"}
      className={cn("flex gap-3 rounded-md border px-3.5 py-3", look.box)}
      data-testid={testId}
    >
      <Icon
        name={look.icon}
        size={17}
        strokeWidth={2.4}
        className={cn("mt-0.5 shrink-0", look.ink)}
      />
      <div className="min-w-0 text-[14px] leading-[1.5] text-text">
        {title ? <strong className="block font-display text-[15px]">{title}</strong> : null}
        {children}
      </div>
    </div>
  );
}

/** "Chargement…" while a link is read. */
export function Loading() {
  const t = useTranslations("publicLinks.common");
  return (
    <p
      className="m-0 flex items-center gap-2.5 text-[14px] text-muted"
      role="status"
      data-testid="link-loading"
    >
      <Spinner size={16} />
      {t("loading")}
    </p>
  );
}

/**
 * A link that could not be read: `gone` says what the page names it (`goneTitle` / `goneText`)
 * and offers "Vérifier une boutique"; the others offer "Réessayer".
 */
export function Failure({
  failure,
  error,
  gone,
  onRetry,
}: {
  failure: LinkFailure;
  error: unknown;
  gone: { title: string; text: string; action?: ReactNode };
  onRetry: () => void;
}) {
  const t = useTranslations("publicLinks.common");
  if (failure === "gone")
    return (
      <div className="flex flex-col items-start gap-4" data-testid="link-gone">
        <Notice tone="warn" title={gone.title}>
          {gone.text}
        </Notice>
        {gone.action ?? (
          <Button asChild variant="outline">
            <Link href={ROUTES.check}>{t("checkStore")}</Link>
          </Button>
        )}
      </div>
    );
  const minutes = failure === "rate_limited" ? retryMinutes(error) : null;
  return (
    <div className="flex flex-col items-start gap-4" data-testid={`link-${failure}`}>
      <Notice tone="bad">{minutes ? t("rateLimitedIn", { minutes }) : t(failure)}</Notice>
      <Button variant="outline" onClick={onRetry}>
        {t("retry")}
      </Button>
    </div>
  );
}

/** "Vérifiée" (a code on its page elsewhere) or "Vérifiée sur TrustLinkTN" (born here). */
export function VerifiedTag({ kind }: { kind: "social" | "native" | null | undefined }) {
  const t = useTranslations("publicLinks.common");
  if (!kind) return null;
  return (
    <span
      className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-ok-line px-2.5 text-[12.5px] font-bold text-green"
      data-testid="verified-tag"
    >
      <Icon name="verify" size={13} strokeWidth={2.4} />
      {kind === "native" ? t("verifiedNative") : t("verified")}
    </span>
  );
}

/** The store as a link shows it: its mark, `@handle` (or link), the platform, the tag. */
export function StoreHead({
  store,
  kind,
  extra,
}: {
  store: { platform: string | null; handle: string | null; url: string };
  kind?: "social" | "native" | null;
  extra?: ReactNode;
}) {
  const lookups = useLookupWords();
  const name = storeName(store);
  return (
    <div className="flex flex-wrap items-center gap-3.5" data-testid="link-store">
      <span aria-hidden="true" className={styles.mark}>
        {initialsOf(name)}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="font-display text-[20px] leading-[1.2] break-all">{name}</strong>
          <VerifiedTag kind={kind} />
        </div>
        {store.platform ? (
          <span className="font-mono text-[12.5px] text-muted">
            {lookups.named("platforms", store.platform)}
          </span>
        ) : null}
      </div>
      {extra}
    </div>
  );
}

/** The evidence state: the tier chip (lib/tiers) and one sentence of facts. */
export function TierLine({ tier: raw }: { tier: string }) {
  const tiers = useTranslations("tiers");
  const t = useTranslations("publicLinks.tierText");
  const tier = asTier(raw);
  return (
    <div className="flex flex-wrap items-center gap-2.5" data-testid="link-tier">
      <span
        className={cn(
          "inline-flex h-8 items-center rounded-sm px-3 text-[13px] font-bold",
          TIER_LOOK[tier].chipClassName,
        )}
      >
        {tiers(`${tier}.label`)}
      </span>
      <span className="text-[14px] text-text-soft">{t(tier)}</span>
    </div>
  );
}
