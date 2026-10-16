"use client";

import { useTranslations } from "next-intl";

import { Chip, Icon, Mono } from "@/components/ui";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import type { Member } from "../api";
import { EDGE_DOT, EDGE_STATUSES, known, memberIcon, memberTitle, memberValue } from "../data";
import { useCodeWords } from "./words";

/** A status as a neutral outline with its text and a 6 px dot (as on the other staff pages). */
export const OUTLINE_CHIP = "border-line-hi bg-transparent text-text";

/** How a link stands: live, waiting for a moderator, removed. */
export function EdgeStatusChip({ status }: { status: string }) {
  const t = useTranslations("modIdentity.statuses");
  const k = known(EDGE_STATUSES, status);
  return (
    <Chip
      variant="neutral"
      dot
      dotClassName={EDGE_DOT[status] ?? "bg-muted"}
      className={OUTLINE_CHIP}
      data-testid="edge-status"
    >
      {k ? t(k) : status}
    </Chip>
  );
}

/** The reason of a link (the database's words). */
export function ReasonChip({ reason }: { reason: string }) {
  const words = useCodeWords();
  return (
    <Chip variant="neutral" className={OUTLINE_CHIP} data-testid="edge-reason">
      {words.reason(reason)}
    </Chip>
  );
}

/** One identifier on one line: its icon, what names it, its value under it. */
export function MemberLine({
  m,
  full = false,
  className,
}: {
  m: Member;
  /** The clear value (a group's view, staff only), else the masked hint. */
  full?: boolean;
  className?: string;
}) {
  const words = useCodeWords();
  const title = memberTitle(m);
  const value = full ? memberValue(m) : m.display;
  return (
    <span className={cn("flex min-w-0 items-start gap-2.5", className)}>
      <span className="grid size-8 shrink-0 place-items-center rounded-tile border border-line bg-panel2 text-muted">
        <Icon name={memberIcon(m.type)} size={15} />
      </span>
      <span className="min-w-0">
        <strong className="block truncate text-[13.5px] text-text">{title}</strong>
        <span className="mt-px block truncate font-mono text-[10.5px] tracking-[0.06em] text-faint">
          {words.type(m.type)}
          {m.page ? ` · ${words.platform(m.page.platform)}` : null}
          {value !== title ? (
            <>
              {" · "}
              <Mono className="text-[10.5px] text-muted">{value}</Mono>
            </>
          ) : null}
        </span>
      </span>
    </span>
  );
}

/** One identifier with what staff need around it: its value in full, its page, store, account. */
export function MemberCard({
  m,
  full = false,
  groupHref,
  current = false,
}: {
  m: Member;
  full?: boolean;
  /** The link to its group (none when it is the group shown). */
  groupHref?: string | null;
  current?: boolean;
}) {
  const t = useTranslations("modIdentity.member");
  const words = useCodeWords();
  return (
    <div
      className="flex min-w-0 flex-col gap-2.5 rounded-tile border border-line bg-input px-3.5 py-3"
      data-testid="member-card"
    >
      <MemberLine m={m} full={full} />
      <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[12.5px]">
        {full && m.value ? (
          <>
            <dt className="text-muted">{t("value")}</dt>
            <dd className="m-0 min-w-0 truncate">
              <Mono className="text-[12.5px] text-text" data-testid="member-value">
                {m.value}
              </Mono>
            </dd>
          </>
        ) : null}
        {m.page ? (
          <>
            <dt className="text-muted">{t("page")}</dt>
            <dd className="m-0 min-w-0 truncate">
              <a
                href={m.page.url}
                target="_blank"
                rel="noreferrer noopener"
                className="text-text underline-offset-2 hover:underline"
              >
                {m.page.url}
              </a>
            </dd>
          </>
        ) : null}
        {m.store?.verification_kind ? (
          <>
            <dt className="text-muted">{t("store")}</dt>
            <dd className="m-0 flex flex-wrap items-center gap-1.5">
              <Chip variant="green">
                {m.store.verification_kind === "native" ? t("verifiedHere") : t("verified")}
              </Chip>
              {m.store.owner ? (
                <Link
                  href={moderationHref("users", m.store.owner.id)}
                  className="text-text underline-offset-2 hover:underline"
                >
                  {m.store.owner.nickname ?? t("noNickname")}
                </Link>
              ) : null}
            </dd>
          </>
        ) : null}
        {m.account ? (
          <>
            <dt className="text-muted">{t("account")}</dt>
            <dd className="m-0">
              <Link
                href={moderationHref("users", m.account.id)}
                className="text-text underline-offset-2 hover:underline"
                data-testid="member-account"
              >
                {m.account.nickname ?? t("noNickname")}
              </Link>
            </dd>
          </>
        ) : null}
        <dt className="text-muted">{t("source")}</dt>
        <dd className="m-0 text-text-soft">{words.source(m.first_source)}</dd>
      </dl>
      <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted">
        <Icon name="users" size={13} />
        <span>{t("groupSize", { n: m.cluster_size })}</span>
        <span className="flex-1" />
        {groupHref && !current ? (
          <Link
            href={groupHref}
            className="font-bold text-text underline-offset-2 hover:underline"
            data-testid="open-group"
          >
            {t("openGroup")}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
