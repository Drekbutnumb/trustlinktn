"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Button, Icon, Spinner, type IconName } from "@/components/ui";
import { Link } from "@/i18n";
import { asTier, type Tier } from "@/lib/api";
import { useLookupWords } from "@/lib/lookups";
import { ROUTES } from "@/lib/routes";
import { tierLook } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import styles from "../public-links.module.css";
import { initialsOf, retryMinutes, storeName, type LinkFailure } from "../rules";

const KICKER = "m-0 font-mono text-[11px] tracking-[0.12em] text-muted uppercase";

function RedDot() {
  return <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-red" />;
}

export function LinkShell({
  eyebrow,
  title,
  titleExtra,
  lead,
  children,
  testId,
}: {
  eyebrow: string;
  title: ReactNode;
  titleExtra?: ReactNode;
  lead?: ReactNode;
  children?: ReactNode;
  testId?: string;
}) {
  return (
    <main
      id="main"
      className="relative mx-auto flex w-full max-w-[920px] flex-1 flex-col px-4 pt-10 pb-24 sm:px-6 sm:pt-14"
      data-testid={testId}
    >
      <header className="mb-6">
        <p className={cn(KICKER, "flex items-center gap-2.5")}>
          <RedDot />
          {eyebrow}
        </p>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h1 className="m-0 min-w-0 font-display text-[28px] leading-[1.15] font-bold tracking-[-0.02em] break-words sm:text-[34px]">
            {title}
          </h1>
          {titleExtra}
        </div>
        {lead ? (
          <p className="mt-2 mb-0 max-w-[64ch] text-[15px] leading-[1.55] text-muted">{lead}</p>
        ) : null}
      </header>
      <div className={cn("flex flex-col gap-6", styles.fadeIn)}>{children}</div>
    </main>
  );
}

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
        <p className={KICKER}>{label}</p>
        <span aria-hidden className="h-px min-w-6 flex-1 bg-linear-to-r from-line to-transparent" />
        {meta ? <span className="font-mono text-[11.5px] text-muted">{meta}</span> : null}
      </div>
      <div className="px-[18px] py-4">{children}</div>
      {foot ? (
        <div className="border-t border-line2 bg-input px-[18px] py-[9px] text-[13px] text-muted">
          {foot}
        </div>
      ) : null}
    </section>
  );
}

export function Eyebrow({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5">
      <RedDot />
      <h2 id={id} className={KICKER}>
        {children}
      </h2>
      <span aria-hidden className="h-px min-w-6 flex-1 bg-line2" />
    </div>
  );
}

export function Part({ k, children, testId }: { k: string; children: ReactNode; testId?: string }) {
  return (
    <section className="flex flex-col gap-3" data-testid={testId}>
      <Eyebrow>{k}</Eyebrow>
      {children}
    </section>
  );
}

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
      <h2 className={cn(KICKER, "mb-3 flex items-center gap-2.5")}>
        <RedDot />
        {k}
      </h2>
      {children}
    </section>
  );
}

const KPI_COLS = {
  3: "grid-cols-3 max-[560px]:grid-cols-1",
  4: "grid-cols-4 max-[760px]:grid-cols-2",
} as const;

export function KpiStrip({
  cols,
  children,
  label,
  testId,
}: {
  cols: keyof typeof KPI_COLS;
  children: ReactNode;
  label?: string;
  testId?: string;
}) {
  return (
    <dl
      aria-label={label}
      data-testid={testId}
      className={cn(
        "m-0 grid gap-px overflow-hidden rounded-xl border border-line2 bg-line2",
        KPI_COLS[cols],
      )}
    >
      {children}
    </dl>
  );
}

export function Kpi({
  label,
  value,
  sub,
  dot,
  testId,
  tier,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  dot?: string | null;
  testId?: string;
  tier?: string;
}) {
  return (
    <div
      className="row-span-3 grid min-w-0 grid-rows-subgrid gap-y-1 bg-input px-4 py-3.5"
      data-testid={testId}
      data-tier={tier}
    >
      <dt className={cn(KICKER, "flex items-start gap-2")}>
        {dot ? (
          <span
            aria-hidden
            className="mt-[0.3em] size-1.5 shrink-0 rounded-full"
            style={{ background: dot }}
          />
        ) : null}
        <span className="min-w-0">{label}</span>
      </dt>
      <dd className="m-0 self-end font-display text-[28px] leading-[1.1] font-bold break-words text-text">
        {value}
      </dd>
      {sub ? <dd className="m-0 text-[13px] leading-[1.4] text-muted">{sub}</dd> : null}
    </div>
  );
}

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

export function StatusRow({
  icon,
  title,
  children,
  extra,
  testId,
}: {
  icon: IconName;
  title: ReactNode;
  children?: ReactNode;
  extra?: ReactNode;
  testId?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-3" data-testid={testId}>
      <span
        aria-hidden
        className="grid size-10 shrink-0 place-items-center rounded-full border border-line-hi bg-panel2 text-red-text"
      >
        <Icon name={icon} size={18} strokeWidth={2.2} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="m-0 font-display text-[16px] leading-[1.35] font-bold text-text">{title}</p>
        {children ? (
          <p className="m-0 mt-0.5 text-[14px] leading-[1.5] text-muted">{children}</p>
        ) : null}
      </div>
      {extra}
    </div>
  );
}

const NOTICE_TONE = {
  ok: { box: "border-ok-line bg-green-bg", icon: "check" as IconName, ink: "text-green" },
  warn: { box: "border-line-hi bg-warn-bg", icon: "info" as IconName, ink: "text-warn-text" },
  bad: { box: "border-red-line bg-red-bg", icon: "alert" as IconName, ink: "text-red-text" },
  info: { box: "border-line bg-panel2", icon: "info" as IconName, ink: "text-muted" },
} as const;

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

export function VerifiedTag({
  kind,
  title,
}: {
  kind: "social" | "native" | null | undefined;
  title?: string;
}) {
  const t = useTranslations("publicLinks.common");
  if (!kind) return null;
  return (
    <span
      className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-text"
      data-testid="verified-tag"
      title={title}
    >
      <Icon name="verify" size={15} strokeWidth={2.2} className="shrink-0 text-red-text" />
      {kind === "native" ? t("verifiedNative") : t("verified")}
    </span>
  );
}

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
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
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

export function tierDot(tier: Tier): string | null {
  if (tier === "no_reports") return null;
  if (tier === "resolved") return "var(--green)";
  if (tier === "under_review" || tier === "under_final_review") return "var(--faint)";
  return `var(${tierLook(tier).color})`;
}

export function Pill({ dot, children }: { dot?: string | null; children: ReactNode }) {
  return (
    <span className="inline-flex min-h-7 max-w-full items-center gap-2 rounded-full border border-line bg-panel px-3 py-1 text-[13px] leading-[1.35] text-muted">
      {dot ? (
        <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: dot }} />
      ) : null}
      <span className="min-w-0">{children}</span>
    </span>
  );
}

export function TierLine({ tier: raw }: { tier: string }) {
  const tiers = useTranslations("tiers");
  const t = useTranslations("publicLinks.tierText");
  const tier = asTier(raw);
  return (
    <div className="flex flex-wrap items-center gap-2.5" data-testid="link-tier" data-tier={tier}>
      <Pill dot={tierDot(tier)}>
        <span className="text-text">{tiers(`${tier}.label`)}</span>
      </Pill>
      <span className="text-[14px] text-text-soft">{t(tier)}</span>
    </div>
  );
}
