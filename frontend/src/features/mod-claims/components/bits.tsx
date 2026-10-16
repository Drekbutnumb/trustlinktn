"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";

import { Icon, Mono, toast, Tooltip, type IconName } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { useReference } from "@/lib/api";
import { useLookupWords } from "@/lib/lookups";
import { cn } from "@/lib/utils";

import { isKnown, shortId, type KnownList } from "../data";
import { useNow } from "../hooks";

/** A part of the case: a tinted dot, the small mono title, a hairline, optional buttons. */
export function Section({
  id,
  icon,
  title,
  aside,
  children,
  className,
}: {
  id: string;
  icon?: IconName;
  title: React.ReactNode;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      id={`case-${id}`}
      aria-labelledby={`case-${id}-title`}
      className={cn("scroll-mt-24", className)}
      data-testid={`case-part-${id}`}
    >
      <div className="flex min-h-8 flex-wrap items-center gap-2.5">
        <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-(--tint)" />
        {icon ? <Icon name={icon} size={13} className="text-muted" /> : null}
        <h3
          id={`case-${id}-title`}
          className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase"
        >
          {title}
        </h3>
        <span aria-hidden className="h-px min-w-6 flex-1 bg-line2" />
        {aside}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** The dot of a state: waiting (faint), needs a look (amber), over (green, the only green). */
const DOT = {
  idle: "bg-faint",
  todo: "bg-warn-text",
  done: "bg-green",
} as const;
export type DotTone = keyof typeof DOT;

/**
 * A state as a chip: a neutral outline, the words in the text colour, a 6 px dot (or an icon for
 * a fact like "private"). Never filled: green and amber stay on the dot.
 */
export function StatusChip({
  tone = "idle",
  icon,
  children,
  className,
  ...props
}: React.ComponentProps<"span"> & { tone?: DotTone; icon?: IconName }) {
  return (
    <span
      className={cn(
        "inline-flex h-[22px] shrink-0 items-center gap-1.5 rounded-xs border border-line-hi bg-transparent px-2 text-[11px] leading-none font-bold whitespace-nowrap text-text",
        className,
      )}
      {...props}
    >
      {icon ? (
        <Icon name={icon} size={11} className="shrink-0 text-muted" />
      ) : (
        <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", DOT[tone])} />
      )}
      {children}
    </span>
  );
}

/** The word "en retard" (the one age the page marks, in red). */
export function LateWord({ className }: { className?: string }) {
  const t = useTranslations("modClaims.list");
  return (
    <span
      className={cn(
        "font-mono text-[10px] font-bold tracking-[0.06em] whitespace-nowrap text-red-text uppercase",
        className,
      )}
      data-testid="mod-claims-late"
    >
      {t("late")}
    </span>
  );
}

/** The panel every part sits in (the app's card). */
export function Panel({ children, className, ...props }: React.ComponentProps<"div">) {
  return (
    <div className={cn("rounded-xl border border-line bg-panel", className)} {...props}>
      {children}
    </div>
  );
}

/** A small mono label above a value (the dashboard's tiles). */
export function Label({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "block font-mono text-[10px] tracking-[0.12em] text-muted uppercase",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** An id: the first 8 characters in mono, the whole id copied by the button. */
export function CopyId({
  id,
  label,
  className,
}: {
  id: string;
  label?: string;
  className?: string;
}) {
  const t = useTranslations("modClaims.common");
  const copy = useCallback(() => {
    void navigator.clipboard
      ?.writeText(id)
      .then(() => toast.success(t("copied"), { description: id }))
      .catch(() => toast.error(t("copyFailed")));
  }, [id, t]);
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      <Mono className="text-[11.5px] text-muted" title={id}>
        {label ?? shortId(id)}
      </Mono>
      <button
        type="button"
        onClick={copy}
        aria-label={t("copyId", { id })}
        className="grid size-6 place-items-center rounded-xs border-0 bg-transparent text-faint hover:bg-panel2 hover:text-text"
        data-testid="copy-id"
      >
        <Icon name="copy" size={12} />
      </button>
    </span>
  );
}

/** "il y a 3 h" with the full date on hover. */
export function When({ at, className }: { at: string | null | undefined; className?: string }) {
  const format = useFormatter();
  const now = useNow();
  if (!at) return <span className={className}>—</span>;
  const d = new Date(at);
  const full = format.dateTime(d, { dateStyle: "medium", timeStyle: "short" });
  return (
    <Tooltip content={full}>
      <time dateTime={at} className={cn("font-mono text-[11px] whitespace-nowrap", className)}>
        {format.relativeTime(d, now)}
      </time>
    </Tooltip>
  );
}

/** A date as the API gives it, written out (mono). */
export function DateText({
  at,
  withTime = true,
}: {
  at: string | null | undefined;
  withTime?: boolean;
}) {
  const format = useFormatter();
  if (!at) return <>—</>;
  return (
    <Mono className="text-[12px]">
      {format.dateTime(
        new Date(at),
        withTime ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" },
      )}
    </Mono>
  );
}

/** A code of the API in words when the page knows it, else the code itself in mono. */
export function Code({ list, code }: { list: KnownList; code: string | null | undefined }) {
  const t = useTranslations("modClaims.codes");
  if (!code) return <>—</>;
  if (isKnown(list, code)) return <>{t(`${list}.${code}` as "statuses.submitted")}</>;
  return <Mono className="text-[12px]">{code}</Mono>;
}

/**
 * The words for reference codes (claim types, outcomes, evidence kinds, platforms, carriers):
 * the database's words in the page's locale (`GET /reference`, src/lib/lookups), else the app's
 * own words, then the code.
 */
export function useLabels() {
  const words = useLookupWords();
  const { data: ref } = useReference();
  return {
    ref,
    type: (code: string | null | undefined): string | null => {
      if (!code) return null;
      return words.type(code) ?? code;
    },
    outcome: (code: string | null | undefined): string | null => {
      if (!code) return null;
      return words.outcome(code) ?? code;
    },
    kind: (code: string): string => words.kind(code) ?? code,
    /** A claim type's description in the page's locale (active types), else null. */
    typeDescription: (code: string | null | undefined): string | null =>
      words.description("claimTypes", code),
    platform: (code: string | null | undefined): string | null => {
      if (!code) return null;
      return words.named("platforms", code, ref?.platforms.find((x) => x.code === code)?.name);
    },
    carrier: (code: string | null | undefined): string | null => {
      if (!code) return null;
      return ref?.carriers.find((x) => x.code === code)?.name ?? code;
    },
  };
}

/**
 * What an automatic fact cites, as small links to its place on this page: a file (P<n>, the
 * numbering of the evidence tiles) or an entry (E<n>, the thread's order). The full id is in the
 * title.
 */
export function Cites({
  cites,
  files,
  entries,
  label,
}: {
  cites: readonly { kind: "entry" | "evidence"; id: string }[];
  /** Evidence ids in the order of the tiles (data.ts `evidenceOrder`). */
  files: readonly string[];
  /** Entry ids in the thread's order. */
  entries: readonly string[];
  label?: string;
}) {
  const t = useTranslations("modClaims.brief");
  if (!cites.length) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1 align-middle text-[11px] text-muted">
      {label ? <span>{label}</span> : null}
      {cites.map(({ kind, id }) => {
        const n = (kind === "evidence" ? files : entries).indexOf(id) + 1;
        const short = n > 0 ? `${kind === "evidence" ? "P" : "E"}${n}` : shortId(id);
        return (
          <a
            key={`${kind}:${id}`}
            href={kind === "evidence" ? `#ev-${id}` : `#entry-${id}`}
            title={`${kind === "evidence" ? t("fileCite", { n: short }) : t("entryCite", { n: short })} · ${id}`}
            className="rounded-xs border border-line px-1.5 py-px font-mono text-[10.5px] font-bold text-text no-underline hover:bg-panel2"
            data-testid="mod-claim-cite"
          >
            {short}
          </a>
        );
      })}
    </span>
  );
}

/** One line of an error, with a retry when given. */
export function ErrorLine({
  text,
  onRetry,
  className,
}: {
  text: string;
  onRetry?: () => void;
  className?: string;
}) {
  const t = useTranslations("modClaims.common");
  return (
    <p
      role="alert"
      className={cn("m-0 flex flex-wrap items-center gap-2 text-[13px] text-red-text", className)}
      data-testid="mod-claims-error"
    >
      <Icon name="alert" size={14} />
      {text}
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="h-7 rounded-md border border-line bg-transparent px-2.5 text-[12px] font-bold text-text hover:bg-panel2"
        >
          {t("retry")}
        </button>
      ) : null}
    </p>
  );
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The label words the API found, marked in the text where they appear (the text is unchanged). */
export function Highlight({ text, words }: { text: string; words: readonly string[] }) {
  const t = useTranslations("modClaims.entries");
  if (!words.length) return <>{text}</>;
  const re = new RegExp(`(${words.map(escape).join("|")})`, "giu");
  const parts = text.split(re);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <mark
            key={i}
            title={t("labelWord")}
            className="rounded-xs bg-warn-bg px-0.5 text-warn-text"
          >
            {p}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}
