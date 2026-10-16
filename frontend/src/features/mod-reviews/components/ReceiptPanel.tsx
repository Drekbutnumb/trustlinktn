"use client";

import { useTranslations } from "next-intl";

import { Button, Chip, Icon, KeyValue, KeyValueList, Mono, Spinner } from "@/components/ui";
import { Link, useFormatter } from "@/i18n";
import { shortId } from "@/lib/ids";
import { useLookupWords } from "@/lib/lookups";
import { moderationHref } from "@/lib/routes";

import type { EvidenceReview } from "../api";
import { READING_GROUPS, RECEIPT_KINDS } from "../data";
import { KeyCap, useErrorWords } from "./bits";
import { ZonedPhoto } from "./ZonedPhoto";

/** The receipt of one rating, opened on demand (the API logs the access to the original). */
export interface ReceiptState {
  status: "loading" | "ready" | "error";
  data?: EvidenceReview;
  error?: unknown;
}

/**
 * "Le reçu": closed until the moderator opens it (button or key V): the photo, what was read in
 * it (amounts, dates, numbers, accounts, links), the file's facts, and near-identical files
 * elsewhere, each one a link to the evidence page.
 */
export function ReceiptPanel({
  evidenceId,
  state,
  onOpen,
  onLarge,
}: {
  evidenceId: string | null;
  state: ReceiptState | undefined;
  onOpen: () => void;
  onLarge: () => void;
}) {
  const t = useTranslations("modReviews");
  const words = useErrorWords();
  if (!evidenceId) return <p className="m-0 text-[13px] text-muted">{t("receipt.none")}</p>;
  if (!state || state.status === "error")
    return (
      <div className="flex flex-col items-start gap-2.5" data-testid="receipt-closed">
        <p className="m-0 flex items-start gap-2 text-[13px] text-muted">
          <Icon name="padlock" size={15} className="mt-0.5 shrink-0" />
          {t("receipt.closed")}
        </p>
        {state?.status === "error" ? (
          <p role="alert" className="m-0 text-[13px] text-red-text" data-testid="receipt-error">
            {words(state.error)}
          </p>
        ) : null}
        <Button variant="secondary" size="sm" onClick={onOpen} data-testid="receipt-open">
          <Icon name="eye" size={14} /> {t("receipt.open")}
          <KeyCap action="receipt" part="ratings" />
        </Button>
      </div>
    );
  if (state.status === "loading" || !state.data)
    return (
      <p className="m-0 inline-flex items-center gap-2 text-[13px] text-muted">
        <Spinner className="size-4" /> {t("receipt.loading")}
      </p>
    );
  return <Receipt data={state.data} onLarge={onLarge} />;
}

function Receipt({ data, onLarge }: { data: EvidenceReview; onLarge: () => void }) {
  const t = useTranslations("modReviews");
  const lookups = useLookupWords();
  const format = useFormatter();
  const ev = data.evidence;
  const reading = data.reading;
  // the database's name in the page's locale; the section's own words while it loads
  const kind =
    lookups.fromApi("evidenceKinds", ev.kind) ??
    ((RECEIPT_KINDS as readonly string[]).includes(ev.kind)
      ? t(`receiptKinds.${ev.kind}` as "receiptKinds.purchase_receipt")
      : ev.kind);
  const groups = reading
    ? READING_GROUPS.map((g) => ({
        id: g,
        items:
          g === "amounts"
            ? reading.amounts.map((a) => `${a.value}${a.currency ? ` ${a.currency}` : ""}`)
            : reading[g],
      })).filter((g) => g.items.length > 0)
    : [];
  return (
    <div className="flex flex-col gap-3.5" data-testid="receipt">
      <div className="grid grid-cols-[minmax(0,260px)_minmax(0,1fr)] gap-4 max-[1200px]:grid-cols-1">
        <ZonedPhoto src={data.preview_url} zones={false} size="sm" onOpen={onLarge} />
        <KeyValueList density="compact">
          <KeyValue label={t("receipt.kind")} value={kind} />
          <KeyValue
            label={t("receipt.uploaded")}
            value={
              ev.uploaded_at
                ? format.dateTime(new Date(ev.uploaded_at), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })
                : null
            }
            mono
          />
          <KeyValue
            label={t("receipt.file")}
            value={`${ev.mime} · ${t("receipt.kb", { n: Math.max(1, Math.round(ev.size_bytes / 1024)) })}${
              data.width && data.height ? ` · ${data.width} × ${data.height}` : ""
            }`}
            mono
          />
          <KeyValue
            label={t("receipt.reused")}
            value={
              <Chip variant={ev.reused_elsewhere ? "warn" : "green"}>
                {ev.reused_elsewhere ? t("receipt.reusedYes") : t("receipt.reusedNo")}
              </Chip>
            }
          />
          <KeyValue
            label={t("receipt.evidence")}
            value={
              <Link
                href={moderationHref("evidence", ev.id)}
                className="font-mono text-[12px] font-bold text-text"
                data-testid="receipt-evidence-link"
              >
                {shortId(ev.id)} ›
              </Link>
            }
          />
        </KeyValueList>
      </div>

      {groups.length ? (
        <div className="flex flex-col gap-2" data-testid="receipt-reading">
          <p className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase">
            {t("receipt.read")}
          </p>
          {groups.map((g) => (
            <p key={g.id} className="m-0 flex flex-wrap items-center gap-1.5 text-[12.5px]">
              <span className="me-1 text-muted">{t(`reading.${g.id}` as "reading.amounts")}</span>
              {g.items.map((x) => (
                <Chip key={x} variant="strong">
                  <Mono>{x}</Mono>
                </Chip>
              ))}
            </p>
          ))}
        </div>
      ) : null}

      {reading?.text ? (
        <details className="rounded-tile border border-line bg-panel2">
          <summary className="cursor-pointer px-3 py-2 text-[12.5px] font-bold">
            {t("receipt.text")}
          </summary>
          <pre
            dir="auto"
            data-lenis-prevent=""
            className="m-0 max-h-[220px] overflow-auto border-t border-line2 px-3 py-2.5 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-text"
          >
            {reading.text}
          </pre>
        </details>
      ) : null}

      <div className="flex flex-col gap-1.5" data-testid="receipt-similar">
        <p className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase">
          {t("receipt.similar", { n: data.similar.length })}
        </p>
        {data.similar.length ? (
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {data.similar.map((s) => (
              <li key={s.evidence_id}>
                <Link
                  href={moderationHref("evidence", s.evidence_id)}
                  className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-line bg-panel2 px-2 text-[12px] font-bold text-text no-underline hover:border-line-hi"
                >
                  <Icon name="image" size={12} className="text-muted" />
                  <Mono>{shortId(s.evidence_id)}</Mono>
                  <span className="font-normal text-muted">
                    {t("receipt.distance", { d: s.distance })}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-[12.5px] text-muted">{t("receipt.noSimilar")}</p>
        )}
        <p className="m-0 text-[11.5px] text-muted">{t("receipt.similarNote")}</p>
      </div>
    </div>
  );
}
