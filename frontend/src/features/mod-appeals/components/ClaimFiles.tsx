"use client";

import { useTranslations } from "next-intl";

import { Chip, Icon, Mono, Skeleton } from "@/components/ui";
import { ErrorLine, SectionHead, shortId, useLoad } from "@/features/mod-stores";
import { Link, useFormatter } from "@/i18n";
import { useLookupWords } from "@/lib/lookups";
import { disputeHref, moderationHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { getClaimCase, type StaffCase } from "../api";
import { ENTRY_ROLES, known } from "../data";
import { OUTLINE_CHIP } from "./parts";
import { useErrorText } from "./words";

type Entry = StaffCase["entries"][number];

/**
 * The appealed claim's case as staff see it (the API's staff view): who wrote what, in order, and
 * every file, each a link to its evidence page. The decision is read against these.
 */
export function ClaimFiles({ claimId }: { claimId: string }) {
  const t = useTranslations("modAppeals");
  const errorText = useErrorText();
  const found = useLoad(claimId, (signal) => getClaimCase(claimId, signal));
  const c = found.data;
  const files = c ? c.entries.reduce((n, e) => n + e.evidence.length, 0) : 0;
  return (
    <section className="flex flex-col gap-3" data-testid="appeal-files">
      <SectionHead
        end={
          <Link
            href={moderationHref("claims", claimId)}
            className="inline-flex items-center gap-1 text-[12px] font-bold whitespace-nowrap text-text"
          >
            {t("files.more")}
            <Icon name="arrowRight" size={12} className="rtl:-scale-x-100" />
          </Link>
        }
      >
        {t("files.title")}
      </SectionHead>
      {found.loading && !c ? <Skeleton className="h-40 rounded-xl" /> : null}
      {found.error && !c ? (
        <ErrorLine>
          {t("files.unavailable")} {errorText(found.error)}
        </ErrorLine>
      ) : null}
      {c ? (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px] text-muted">
            <span>
              <span className="font-mono text-[10.5px] tracking-[0.12em] uppercase">
                {t("files.target")}
              </span>{" "}
              <strong className="text-text">{c.target.display}</strong>
            </span>
            <span aria-hidden>·</span>
            <span>
              {t("files.entries", { n: c.entries.length })}, {t("files.evidence", { n: files })}
            </span>
            {c.claim.case_number ? (
              <>
                <span aria-hidden>·</span>
                <Link
                  href={disputeHref(c.claim.case_number)}
                  className="inline-flex items-center gap-1 font-bold text-text"
                >
                  {t("files.publicDispute")} <Mono>{c.claim.case_number}</Mono>
                </Link>
              </>
            ) : null}
          </div>
          <ol className="m-0 flex list-none flex-col gap-2 p-0">
            {c.entries.map((e) => (
              <EntryRow key={e.id} e={e} />
            ))}
          </ol>
          {c.linked_claims.length ? (
            <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
              <span className="font-mono text-[10.5px] tracking-[0.12em] uppercase">
                {t("files.linked")}
              </span>
              {c.linked_claims.map((l) => (
                <Link
                  key={l.id}
                  href={moderationHref("claims", l.id)}
                  className="inline-flex h-6 items-center rounded-xs border border-line px-2 text-[11.5px] font-semibold text-text no-underline hover:border-line-hi"
                >
                  {l.title}
                </Link>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

function EntryRow({ e }: { e: Entry }) {
  const t = useTranslations("modAppeals");
  const lookups = useLookupWords();
  const format = useFormatter();
  const role = known(ENTRY_ROLES, e.role);
  const hidden = e.status !== "visible";
  return (
    <li
      className={cn(
        "flex flex-col gap-1.5 rounded-md border border-line bg-panel px-3.5 py-2.5",
        hidden && "opacity-70",
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Chip variant={e.role === "claimant" ? "strong" : "neutral"}>
          {role ? t(`entryRoles.${role}`) : e.role}
        </Chip>
        {hidden ? (
          <Chip variant="neutral" dot dotClassName="bg-muted" className={OUTLINE_CHIP}>
            {t("files.hidden")}
          </Chip>
        ) : null}
        <span className="flex-1" />
        <Mono className="text-[10.5px] text-faint">
          {format.dateTime(new Date(e.created_at), { dateStyle: "medium", timeStyle: "short" })}
        </Mono>
      </div>
      <p className="m-0 line-clamp-4 text-[13px] leading-snug [overflow-wrap:anywhere] whitespace-pre-line text-text-soft">
        {e.text}
      </p>
      {e.evidence.length ? (
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {e.evidence.map((ev) => (
            <li key={ev.id}>
              <Link
                href={moderationHref("evidence", ev.id)}
                className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-line bg-input px-2 text-[12px] font-semibold text-text no-underline hover:border-line-hi"
                data-testid="appeal-evidence"
              >
                <Icon name={ev.mime.startsWith("video") ? "picture" : "image"} size={13} />
                {lookups.kind(ev.kind) ?? ev.kind}
                <Mono className="text-[10.5px] text-faint">{shortId(ev.id)}</Mono>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}
