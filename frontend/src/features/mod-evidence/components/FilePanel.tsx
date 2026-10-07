"use client";

import { ExternalLink, RefreshCw } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Chip, KeyValue, KeyValueList, toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";
import { ApiError } from "@/lib/api";

import { reprocessEvidence, type Review } from "../api";
import { flattenMeta, META_KEYS, PROCESSING_CHIP } from "../data";
import { useErrorText } from "../hooks";
import { CopyId, Eyebrow, Refused, useSize } from "./bits";
import { ConfirmDialog } from "./ConfirmDialog";

/**
 * The file itself: its facts as the API gives them, its metadata (device, editing software,
 * dates, GPS presence: staff only), the original and the published copy, and for an admin
 * "process again" (metadata, fingerprint, suggestions) after a failure.
 */
export function FilePanel({
  review,
  isAdmin,
  onReprocessed,
}: {
  review: Review;
  isAdmin: boolean;
  onReprocessed: (status: string) => void;
}) {
  const t = useTranslations("modEvidence.file");
  const words = useTranslations("modEvidence");
  const kinds = useTranslations("evidenceKinds");
  const format = useFormatter();
  const errorText = useErrorText();
  const [ask, setAsk] = useState(false);
  const [refused, setRefused] = useState(false);
  const ev = review.evidence;
  const meta = flattenMeta(review.metadata);
  const size = useSize();
  return (
    <div
      className="grid grid-cols-2 items-start gap-5 max-[1100px]:grid-cols-1"
      data-testid="evidence-file"
    >
      <section className="flex flex-col gap-2">
        <Eyebrow>{t("facts")}</Eyebrow>
        <KeyValueList density="compact">
          <KeyValue label={t("id")} value={<CopyId id={ev.id} />} />
          <KeyValue
            label={t("kind")}
            value={kinds.has(ev.kind as "other") ? kinds(ev.kind as "other") : ev.kind}
          />
          <KeyValue label={t("mime")} value={ev.mime} mono />
          <KeyValue label={t("size")} value={size(ev.size_bytes)} mono />
          <KeyValue
            label={t("dimensions")}
            value={review.width && review.height ? `${review.width}×${review.height}` : null}
            mono
          />
          <KeyValue
            label={t("uploaded")}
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
            label={t("processing")}
            value={
              <Chip variant={PROCESSING_CHIP[review.processing_status] ?? "neutral"}>
                {words(`processing.${review.processing_status}` as "processing.pending")}
              </Chip>
            }
          />
          <KeyValue label={t("strength")} value={String(ev.strength_level)} mono />
          <KeyValue label={t("reused")} value={ev.reused_elsewhere ? t("yes") : t("no")} />
          <KeyValue label={t("shared")} value={ev.shared_with_other_party ? t("yes") : t("no")} />
          <KeyValue label={t("published")} value={review.published ? t("yes") : t("no")} />
          <KeyValue
            label={t("role")}
            value={
              review.entry_role ? words(`roles.${review.entry_role}` as "roles.claimant") : null
            }
          />
        </KeyValueList>
        <div className="mt-1 flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <a
              href={review.preview_url}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="open-original"
            >
              <ExternalLink size={13} aria-hidden />
              {t("original")}
            </a>
          </Button>
          {review.published_url ? (
            <Button asChild size="sm" variant="outline">
              <a href={review.published_url} target="_blank" rel="noopener noreferrer">
                <ExternalLink size={13} aria-hidden />
                {t("copy")}
              </a>
            </Button>
          ) : null}
        </div>
        <p className="m-0 text-[12px] text-faint">{t("logged")}</p>
      </section>
      <div className="flex flex-col gap-5">
        <section className="flex flex-col gap-2">
          <Eyebrow>{t("meta", { n: meta.length })}</Eyebrow>
          {meta.length ? (
            <KeyValueList density="compact">
              {meta.map(([k, v]) => {
                const known = META_KEYS[k];
                return (
                  <KeyValue
                    key={k}
                    label={
                      known ? (
                        t(`metaKeys.${known}` as "metaKeys.width")
                      ) : (
                        <span dir="ltr">{k}</span>
                      )
                    }
                    value={v === "true" ? t("yes") : v === "false" ? t("no") : v}
                    mono
                  />
                );
              })}
            </KeyValueList>
          ) : (
            <p className="m-0 text-[13px] text-muted">{t("noMeta")}</p>
          )}
        </section>
        <section className="flex flex-col gap-2" data-testid="evidence-reprocess">
          <Eyebrow>{t("reprocess.title")}</Eyebrow>
          {isAdmin && !refused ? (
            <>
              <p className="m-0 text-[12.5px] leading-normal text-muted">{t("reprocess.text")}</p>
              <Button
                size="sm"
                variant="secondary"
                className="self-start"
                onClick={() => setAsk(true)}
              >
                <RefreshCw size={13} aria-hidden />
                {t("reprocess.action")}
              </Button>
            </>
          ) : (
            <Refused text={t("reprocess.adminOnly")} />
          )}
        </section>
      </div>
      <ConfirmDialog
        open={ask}
        onOpenChange={setAsk}
        title={t("reprocess.confirmTitle")}
        text={t("reprocess.confirmText")}
        confirm={t("reprocess.action")}
        errorText={errorText}
        onConfirm={async () => {
          try {
            const res = await reprocessEvidence(ev.id);
            toast.success(t("reprocess.done"), {
              description: words(`processing.${res.processing_status}` as "processing.pending"),
            });
            refreshModCounts();
            onReprocessed(res.processing_status);
          } catch (e) {
            if (e instanceof ApiError && (e.code === "forbidden" || e.code === "admin_only")) {
              setRefused(true);
              return;
            }
            throw e;
          }
        }}
        testId="reprocess-dialog"
      />
    </div>
  );
}
