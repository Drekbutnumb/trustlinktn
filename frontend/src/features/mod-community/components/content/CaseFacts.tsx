"use client";

import { useFormatter, useTranslations } from "next-intl";

import { Chip, Icon, KeyValue, KeyValueList, Skeleton } from "@/components/ui";
import { Link } from "@/i18n";
import { shortId } from "@/lib/ids";
import { moderationHref, scanReportHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  aiFlags,
  aiNoteOf,
  isKnown,
  PHOTO_FACTS,
  shownState,
  spanMark,
  takenOver,
  type AiNoteWords,
  type ModItem,
  type TextCheck,
} from "../../data";
import { CopyId, SectionLabel, useWhen } from "../kit";
import { useCodeWords } from "./words";

/** What the publishing rules find in the text today: phone numbers, label words, store names. */
export function CheckBlock({ check }: { check: TextCheck | null | "failed" }) {
  const t = useTranslations("modCommunity.case.check");
  return (
    <section className="flex flex-col gap-2.5" data-testid="modc-check">
      <SectionLabel>{t("title")}</SectionLabel>
      {check === null ? <Skeleton className="h-12 rounded-md" /> : null}
      {check === "failed" ? <p className="m-0 text-[13px] text-muted">{t("failed")}</p> : null}
      {check && check !== "failed" ? <CheckResult check={check} /> : null}
    </section>
  );
}

function CheckResult({ check }: { check: TextCheck }) {
  const t = useTranslations("modCommunity.case.check");
  const phones = spanMark(check) === "phone" ? check.spans.length : 0;
  const clean = check.allowed && check.label_words.length === 0;
  return (
    <div className="flex flex-col gap-2">
      <dl className="m-0 grid grid-cols-3 overflow-hidden rounded-md border border-line2 bg-input text-[12.5px] max-[560px]:grid-cols-1">
        {(
          [
            ["phones", phones, phones ? "text-warn-text" : "text-text"],
            [
              "words",
              check.label_words.length,
              check.label_words.length ? "text-red-text" : "text-text",
            ],
            ["mentions", check.mentions.length, "text-text"],
          ] as const
        ).map(([k, n, tone]) => (
          <div key={k} className="border-e border-line2 px-3 py-2 last:border-e-0">
            <dt className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">{t(k)}</dt>
            <dd className={cn("m-0 mt-0.5 font-display text-[20px] font-bold", tone)}>{n}</dd>
          </div>
        ))}
      </dl>
      {check.label_words.length ? (
        <p className="m-0 flex flex-wrap items-center gap-1.5 text-[12.5px]">
          <span className="text-muted">{t("wordsFound")}</span>
          {check.label_words.map((w) => (
            <Chip key={w} variant="accent">
              {w}
            </Chip>
          ))}
        </p>
      ) : null}
      {check.mentions.length ? (
        <p className="m-0 flex flex-wrap items-center gap-1.5 text-[12.5px]">
          <span className="text-muted">{t("storesNamed")}</span>
          {check.mentions.map((m) => (
            <Link
              key={m.url}
              href={scanReportHref(m.url)}
              className="inline-flex items-center gap-1 rounded-xs border border-line px-1.5 py-0.5 text-[11.5px] font-bold text-text no-underline hover:border-line-hi"
            >
              {m.platform} {m.handle ? `@${m.handle}` : ""}
              {m.verified ? <Icon name="shieldCheck" size={11} className="text-green" /> : null}
            </Link>
          ))}
        </p>
      ) : null}
      <p className={cn("m-0 text-[12.5px]", clean ? "text-green" : "text-muted")}>
        {clean
          ? t("clean")
          : check.allowed
            ? t("allowedWithWords")
            : t(spanMark(check) === "phone" ? "blockedPhone" : "blockedWords")}
      </p>
    </div>
  );
}

/** What the AI noticed, with the photos it cites: information for the moderator, never a decision. */
export function AiBlock({ item }: { item: ModItem }) {
  const t = useTranslations("modCommunity.case.ai");
  const words = useCodeWords();
  const format = useFormatter();
  const flags = aiFlags(item.content.ai_facts);
  /** A day the API sends as an ISO date: shown like every other date of the page. */
  const day = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime())
      ? iso
      : format.dateTime(d, { day: "2-digit", month: "2-digit", year: "numeric" });
  };
  if (!flags.length) return null;
  return (
    <section className="flex flex-col gap-2.5" data-testid="modc-ai">
      <SectionLabel>{t("title")}</SectionLabel>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {flags.map((f, i) => (
          <li key={`${f.code}-${i}`} className="rounded-md border border-line bg-panel px-3 py-2.5">
            <p className="m-0 flex flex-wrap items-center gap-2 text-[13px]">
              <Icon name="sparkles" size={13} className="text-step-blue" />
              <strong>{words.aiFlag(f.code)}</strong>
              {f.model ? (
                <span className="font-mono text-[10.5px] text-faint">
                  {t("model", { model: f.model })}
                </span>
              ) : null}
            </p>
            {f.matches.length ? (
              <ul className="m-0 mt-1.5 flex list-none flex-col gap-1 p-0 text-[12.5px] text-muted">
                {f.matches.map((m, j) => (
                  <li key={j} className="flex flex-wrap items-center gap-1.5">
                    {m.mediaId ? (
                      <span className="font-mono text-[11px] text-text" title={m.mediaId}>
                        {t("photo", { id: shortId(m.mediaId) })}
                      </span>
                    ) : null}
                    <span>
                      {isKnown(PHOTO_FACTS, m.fact)
                        ? t(`fact.${m.fact as (typeof PHOTO_FACTS)[number]}`)
                        : (m.fact ?? "")}
                    </span>
                    {m.url ? (
                      <a
                        href={m.url}
                        target="_blank"
                        rel="noreferrer"
                        className="font-bold text-text"
                      >
                        {m.platform} @{m.handle}
                      </a>
                    ) : null}
                    {m.firstSeen ? (
                      <span className="font-mono text-[11px]">· {day(m.firstSeen)}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="m-0 text-[11.5px] text-faint">{t("note")}</p>
    </section>
  );
}

/**
 * An AI report's note in words: what the AI read the text as (and the words that drove it), or
 * how many photos it saw elsewhere (and where). Information for the moderator, never a decision.
 */
function AiNoteLine({ note }: { note: AiNoteWords }) {
  const t = useTranslations("modCommunity.case.reports.aiNotes");
  const format = useFormatter();
  const { confidence, ...values } = note.values;
  return (
    <span className="flex flex-col gap-0.5 text-text-soft" data-testid="modc-report-ai-note">
      <span>
        {t(note.key, {
          ...values,
          confidence: confidence === null ? "—" : format.number(confidence, { style: "percent" }),
        })}
        {note.where ? (
          <span dir="ltr" className="ms-1.5 font-mono text-[11px] text-muted">
            {note.where}
          </span>
        ) : null}
      </span>
      {note.words.length ? (
        <span className="text-muted">
          {t("words", { words: format.list(note.words, { type: "unit" }) })}
        </span>
      ) : null}
    </span>
  );
}

/** The reports: each reason with its count, then every report (the reporter is never shown). */
export function ReportsBlock({ item }: { item: ModItem }) {
  const t = useTranslations("modCommunity.case.reports");
  const words = useCodeWords();
  const when = useWhen();
  const most = Math.max(1, ...item.reasons.map((r) => r.count));
  // An AI report's note comes as a code + values (worded here); one the page cannot word (an older
  // line) points to the AI's facts shown above, in words.
  const aiShown = aiFlags(item.content.ai_facts).length > 0;
  return (
    <section className="flex flex-col gap-2.5" data-testid="modc-reports">
      <SectionLabel
        trailing={
          <span className="font-mono text-[10.5px] text-faint">
            {t("count", { n: item.reports.length })}
          </span>
        }
      >
        {t("title")}
      </SectionLabel>
      {item.reasons.length ? (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {item.reasons.map((r) => (
            <li
              key={r.code}
              className="grid grid-cols-[minmax(0,180px)_minmax(0,1fr)_auto] items-center gap-3 text-[12.5px]"
            >
              <span className="truncate font-bold">{words.reason(r.code, r.label)}</span>
              <span aria-hidden className="h-1.5 overflow-hidden rounded-bar bg-panel2">
                <span
                  className="block h-full rounded-bar bg-(--tint)"
                  style={{ width: `${Math.round((r.count / most) * 100)}%` }}
                />
              </span>
              <span className="font-mono text-[11.5px] text-muted">{r.count}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <ol className="m-0 flex list-none flex-col divide-y divide-line2 overflow-hidden rounded-lg border border-line bg-panel p-0">
        {item.reports.map((r) => (
          <li
            key={r.id}
            className="flex flex-col gap-1 px-3.5 py-2.5 text-[12.5px]"
            data-testid="modc-report"
          >
            <span className="flex flex-wrap items-center gap-1.5">
              <Chip variant={r.source === "ai" ? "strong" : "neutral"}>
                {r.source === "ai" ? <Icon name="sparkles" size={10} /> : null}
                {words.source(r.source)}
              </Chip>
              <strong>{words.reason(r.reason)}</strong>
              <span className="flex-1" />
              <Chip
                variant={
                  r.status === "open" ? "warn" : r.status === "actioned" ? "green" : "neutral"
                }
              >
                {words.reportState(r.status)}
              </Chip>
              <span className="font-mono text-[10.5px] text-faint">{when(r.created_at)}</span>
            </span>
            {aiNoteOf(r) ? (
              <AiNoteLine note={aiNoteOf(r)!} />
            ) : r.source === "ai" && aiShown ? (
              <span className="text-muted">{t("aiNote")}</span>
            ) : r.note ? (
              <q className="[overflow-wrap:anywhere] text-text-soft">{r.note}</q>
            ) : null}
            {r.decided_at ? (
              <span className="text-muted">
                {t("decided", { at: when(r.decided_at) })}
                {r.decision_note ? ` · ${r.decision_note}` : ""}
              </span>
            ) : null}
          </li>
        ))}
      </ol>
      <p className="m-0 text-[11.5px] text-faint">{t("private")}</p>
    </section>
  );
}

/** The account behind the content (staff only, never a phone number) and where to look further. */
export function AuthorBlock({ item }: { item: ModItem }) {
  const t = useTranslations("modCommunity.case.author");
  const words = useCodeWords();
  const when = useWhen();
  const a = item.author;
  if (!a) return null;
  return (
    <section className="flex flex-col gap-2.5" data-testid="modc-author">
      <SectionLabel>{t("title")}</SectionLabel>
      <div className="rounded-lg border border-line bg-panel px-3.5 py-2.5">
        <KeyValueList density="compact">
          <KeyValue label={t("name")} value={a.display_name} />
          <KeyValue label={t("role")} value={words.role(a.role)} />
          <KeyValue label={t("status")} value={words.authorState(a.status)} />
          <KeyValue label={t("joined")} value={when(a.joined_at)} mono />
          <KeyValue
            label={t("removals")}
            value={a.recent_removals}
            mono
            valueClassName={a.recent_removals ? "text-warn-text" : undefined}
          />
          {a.store ? (
            <KeyValue
              label={t("store")}
              value={`${a.store.platform} @${a.store.handle ?? ""}${a.store.verified ? ` · ${t("verified")}` : ""}`}
            />
          ) : null}
          <KeyValue label={t("id")} value={<CopyId id={a.user_id} />} />
        </KeyValueList>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <Link
            href={moderationHref("users", a.user_id)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-2.5 text-[12.5px] font-bold text-text no-underline hover:border-line-hi"
            data-testid="modc-author-account"
          >
            <Icon name="user" size={13} />
            {t("account")}
          </Link>
          {a.store ? (
            <>
              <Link
                href={scanReportHref(a.store.url)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-2.5 text-[12.5px] font-bold text-text no-underline hover:border-line-hi"
              >
                <Icon name="storefront" size={13} />
                {t("storeReport")}
              </Link>
              <a
                href={a.store.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-2.5 text-[12.5px] font-bold text-text no-underline hover:border-line-hi"
              >
                <Icon name="link" size={13} />
                {t("storePage")}
              </a>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}

/** Dates and ids of the case, as the API gives them. */
export function HistoryBlock({ item }: { item: ModItem }) {
  const t = useTranslations("modCommunity.case.history");
  const words = useCodeWords();
  const when = useWhen();
  return (
    <section className="flex flex-col gap-2.5" data-testid="modc-history">
      <SectionLabel>{t("title")}</SectionLabel>
      <div className="rounded-lg border border-line bg-panel px-3.5 py-2.5">
        <KeyValueList density="compact">
          <KeyValue label={t("state")} value={words.state(shownState(item))} />
          {takenOver(item) ? <KeyValue label={t("authorDeletedFirst")} value={t("yes")} /> : null}
          {item.hidden_by ? (
            <KeyValue label={t("hiddenBy")} value={words.hiddenBy(item.hidden_by)} />
          ) : null}
          <KeyValue label={t("autoHidden")} value={item.auto_hidden ? t("yes") : t("no")} />
          <KeyValue label={t("written")} value={when(item.content.created_at)} mono />
          <KeyValue label={t("first")} value={when(item.first_reported_at)} mono />
          <KeyValue label={t("last")} value={when(item.last_reported_at)} mono />
          <KeyValue
            label={t("decided")}
            value={item.decided_at ? when(item.decided_at) : null}
            mono
          />
          <KeyValue label={t("targetId")} value={<CopyId id={item.target_id} />} />
          <KeyValue label={t("postId")} value={<CopyId id={item.post_id} />} />
          <KeyValue
            label={t("community")}
            value={`${item.community.name} · ${item.community.slug}`}
          />
        </KeyValueList>
      </div>
    </section>
  );
}
