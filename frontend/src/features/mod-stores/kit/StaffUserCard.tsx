"use client";

import { useFormatter } from "next-intl";

import { Avatar, Icon, Skeleton } from "@/components/ui";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";

import { getStaffUser } from "./api";
import { useLoad } from "./hooks";
import { CopyId } from "./parts";

export type StaffUserWord =
  | "noName"
  | "open"
  | "since"
  | "stores"
  | "filed"
  | "against"
  | "strikes"
  | "sanctions"
  | "credibility"
  | "copy"
  | "copied"
  | "unavailable";

/**
 * An account in one card (the requester of a verification, the author of an appeal): its public
 * name, how old it is, its record as staff see it, a link to the account page. No phone number.
 */
export function StaffUserCard({
  userId,
  title,
  words,
  role,
  testId,
}: {
  userId: string;
  title: string;
  words: (key: StaffUserWord, values?: Record<string, string | number>) => string;
  /** A word about this account in this case ("auteur de la réclamation"). */
  role?: string;
  testId?: string;
}) {
  const format = useFormatter();
  const user = useLoad(userId, (signal) => getStaffUser(userId, signal));
  const u = user.data;
  const filed = u ? Object.values(u.claims_filed).reduce((a, b) => a + b, 0) : 0;
  return (
    <section
      className="@container flex flex-col gap-3 rounded-tile border border-line bg-panel2 p-3.5"
      data-testid={testId}
    >
      <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">{title}</p>
      <div className="flex items-center gap-2.5">
        <Avatar size="sm" tone="plain">
          {(u?.display_name ?? "·").slice(0, 2).toUpperCase()}
        </Avatar>
        <div className="min-w-0 flex-1">
          {user.loading && !u ? (
            <Skeleton className="h-4 w-32" />
          ) : (
            <p className="m-0 truncate text-[14px] font-bold">
              {u?.display_name ?? words(u ? "noName" : "unavailable")}
            </p>
          )}
          <p className="m-0 text-[12px] text-muted">
            {role ? `${role} · ` : ""}
            {u
              ? words("since", {
                  date: format.dateTime(new Date(u.created_at), { dateStyle: "medium" }),
                })
              : ""}
          </p>
        </div>
        <CopyId id={userId} copyLabel={words("copy")} copiedLabel={words("copied")} />
      </div>
      {u ? (
        <dl className="m-0 grid grid-cols-2 gap-px overflow-clip rounded-md border border-line2 bg-line2 text-center @[330px]:grid-cols-3 @[620px]:grid-cols-6">
          {(
            [
              ["filed", filed],
              ["against", u.claims_against],
              ["stores", u.stores.length],
              ["strikes", u.strikes],
              ["sanctions", u.active_sanctions.length],
              ["credibility", u.credibility.toFixed(2)],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="bg-panel px-2 py-1.5">
              <dt className="font-mono text-[9.5px] leading-tight tracking-[0.04em] hyphens-auto text-faint uppercase">
                {words(k)}
              </dt>
              <dd className="m-0 font-display text-[16px] font-bold">{v}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <Link
        href={moderationHref("users", userId)}
        className="inline-flex w-fit items-center gap-1 text-[12.5px] font-bold text-text"
        data-testid="open-account"
      >
        {words("open")}
        <Icon name="arrowRight" size={13} className="rtl:-scale-x-100" />
      </Link>
    </section>
  );
}
