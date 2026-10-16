"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { CornerBrackets } from "@/components/brand";
import { Button, Chip, Icon, Kbd, Mono, type IconName } from "@/components/ui";
import { useLookupWords } from "@/lib/lookups";
import { cn } from "@/lib/utils";

import { ROLE_CHIP, ROLES, shortId, STATUS_DOT, STATUSES, type Tone, TONE_TEXT } from "../data";

/** A status as a neutral outline with its text and a 6 px dot. */
export const OUTLINE_CHIP = "border-line-hi bg-transparent text-text";

/** The small mono uppercase label of a card (as on "Ma boutique"), with an optional count. */
export function SectionLabel({
  children,
  count,
  icon,
  id,
  className,
}: {
  children: React.ReactNode;
  count?: number;
  icon?: IconName;
  id?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      {icon ? <Icon name={icon} size={14} className="text-muted" /> : null}
      <h3
        id={id}
        className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-muted uppercase"
      >
        {children}
        {count !== undefined ? (
          <>
            {" "}
            <span className="ms-1 text-text">{count}</span>
          </>
        ) : null}
      </h3>
      <span aria-hidden className="h-px flex-1 bg-line2" />
    </div>
  );
}

/** An id, short in mono, with a button that copies it whole. */
export function CopyId({
  id,
  label,
  className,
}: {
  id: string;
  label?: string;
  className?: string;
}) {
  const t = useTranslations("modUsers.copy");
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard
      ?.writeText(id)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      })
      .catch(() => undefined);
  };
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      {label ? <span className="text-[12px] text-muted">{label}</span> : null}
      <Mono className="text-[11.5px] text-muted" title={id}>
        {shortId(id)}
      </Mono>
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? t("copied") : t("copy")}
        title={copied ? t("copied") : t("copy")}
        className="inline-grid size-6 place-items-center rounded-xs border-0 bg-transparent text-muted hover:bg-panel2 hover:text-text"
        data-testid="copy-id"
      >
        <Icon name={copied ? "check" : "copy"} size={13} />
      </button>
    </span>
  );
}

/** The role of an account, as a chip. */
export function RoleChip({ role }: { role: string }) {
  const t = useTranslations("modUsers.roles");
  const lookups = useLookupWords();
  const known = (ROLES as readonly string[]).includes(role);
  return (
    <Chip variant={ROLE_CHIP[role] ?? "neutral"} data-testid="account-role">
      {/* a role this page does not word yet: the database's word in the page's locale */}
      {known ? t(role as (typeof ROLES)[number]) : lookups.named("roles", role)}
    </Chip>
  );
}

/** The status of an account (active / suspended / deleted), as a chip with a dot. */
export function StatusChip({ status }: { status: string }) {
  const t = useTranslations("modUsers.statuses");
  const known = (STATUSES as readonly string[]).includes(status);
  return (
    <Chip
      variant="neutral"
      dot
      dotClassName={STATUS_DOT[status] ?? "bg-muted"}
      className={OUTLINE_CHIP}
      data-testid="account-status"
    >
      {known ? t(status as (typeof STATUSES)[number]) : status}
    </Chip>
  );
}

/** One fact tile of the strip (label, value, line under it). */
export function Tile({
  label,
  value,
  sub,
  tone = "normal",
  testId,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tone?: Tone;
  testId?: string;
}) {
  return (
    <div className="min-w-0 bg-input px-4 py-3.5" data-testid={testId}>
      <dt className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">{label}</dt>
      <dd
        className={cn("m-0 mt-1 font-display text-[24px] leading-none font-bold", TONE_TEXT[tone])}
      >
        {value}
      </dd>
      {sub ? <dd className="m-0 mt-1.5 text-[12px] leading-snug text-muted">{sub}</dd> : null}
    </div>
  );
}

/** The one line a moderator sees where an admin has a button. */
export function AdminOnlyLine({ className }: { className?: string }) {
  const t = useTranslations("modUsers");
  return (
    <p
      className={cn("m-0 inline-flex items-center gap-1.5 text-[12.5px] text-muted", className)}
      data-testid="admin-only"
    >
      <Icon name="padlock" size={13} />
      {t("adminOnly")}
    </p>
  );
}

/** A key hint next to a button label. */
export function KeyHint({ k }: { k: string }) {
  return (
    // in the button's own colour: the faint grey of a Kbd disappears on a red primary button
    <Kbd
      className="ms-1 border-current/40 px-1 py-0 text-[10px] text-current uppercase opacity-80 max-sm:hidden"
      aria-hidden
    >
      {k}
    </Kbd>
  );
}

/** A thin bar for a count among others (claims by status). */
export function Bar({ value, max, tone = "normal" }: { value: number; max: number; tone?: Tone }) {
  const pct = max > 0 ? Math.max(4, Math.round((value / max) * 100)) : 0;
  return (
    <span aria-hidden className="block h-1.5 w-full overflow-hidden rounded-bar bg-panel2">
      <span
        className={cn(
          "block h-full rounded-bar motion-safe:transition-[width] motion-safe:duration-slow",
          tone === "red" ? "bg-red" : "bg-muted",
        )}
        style={{ width: `${pct}%` }}
      />
    </span>
  );
}

/**
 * The empty state of the moderator pages (as on "Réclamations"): the viewfinder corners, a 24 px
 * title, one sentence, the red "open the oldest ↵" when there is one, the keys of the list.
 */
export function EmptyCase({
  icon,
  title,
  text,
  action,
  keys,
  testId,
  className,
}: {
  icon: IconName;
  title: string;
  text?: string;
  action?: { label: string; onClick: () => void; testId?: string } | null;
  keys?: readonly { keys: readonly string[]; label: string }[];
  testId?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative flex flex-col items-center justify-center gap-4 p-8 text-center",
        className,
      )}
      data-testid={testId}
    >
      <CornerBrackets state="locked" />
      <span className="grid size-12 place-items-center rounded-tile bg-panel2 text-muted">
        <Icon name={icon} size={22} />
      </span>
      <div>
        <p className="m-0 font-display text-[24px] font-bold tracking-[-0.01em]">{title}</p>
        {text ? (
          <p className="m-0 mt-1 max-w-[440px] text-[13.5px] leading-normal text-muted">{text}</p>
        ) : null}
      </div>
      {action ? (
        <Button onClick={action.onClick} data-testid={action.testId}>
          {action.label}
          <Kbd className="border-on-red/50 text-on-red">↵</Kbd>
        </Button>
      ) : null}
      {keys?.length ? (
        <ul className="m-0 flex list-none flex-wrap justify-center gap-x-4 gap-y-2 p-0 text-[12px] text-muted">
          {keys.map((k) => (
            <li key={k.label} className="inline-flex items-center gap-1.5">
              {k.keys.map((key) => (
                <Kbd key={key}>{key}</Kbd>
              ))}
              {k.label}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
