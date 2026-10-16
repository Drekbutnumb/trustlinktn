"use client";

import { useTranslations } from "next-intl";
import { useId, useMemo, useRef, useState, type DragEvent } from "react";

import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Icon,
} from "@/components/ui";
import { FromLocker, type PickableFile } from "@/features/proofs";
import { Link, useFormatter } from "@/i18n";
import { ApiError, api, unwrap, useReference, type components } from "@/lib/api";
import { checkEvidenceFile, uploadEvidence, type Evidence } from "@/lib/api/uploads";
import { useLookupWords } from "@/lib/lookups";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  MARKS,
  RECEIPT_ACCEPT,
  RECEIPT_COMMENT_MAX,
  RECEIPT_CRITERIA,
  RECEIPT_ERRORS,
  RECEIPT_KINDS_FALLBACK,
  type ReceiptCriterion,
} from "../data";
import styles from "../verify.module.css";

type Rating = components["schemas"]["RatingOut"];
type Marks = Record<ReceiptCriterion, number | null>;

const NO_MARKS: Marks = {
  matches_photos: null,
  delivery_time: null,
  communication: null,
  packaging: null,
};

/** The kinds a proof of purchase may be: the reference's list (the backend's setting), active ones only. */
export function receiptKinds(
  reference: { rating_proof_kinds?: string[]; evidence_kinds: { code: string }[] } | null,
): string[] {
  if (!reference) return [...RECEIPT_KINDS_FALLBACK];
  const active = new Set(reference.evidence_kinds.map((k) => k.code));
  const listed = reference.rating_proof_kinds ?? [...RECEIPT_KINDS_FALLBACK];
  return listed.filter((code) => active.has(code));
}

/**
 * "Ajouter une preuve d'achat" (drawing verify-desktop, the report's sticky bar; no window is drawn,
 * built in the look of the other windows): a store bought from outside the Marché. The reader sends
 * a photo of the receipt, the delivery slip or the parcel label, with the four marks of how it went
 * (`POST /ratings` with the receipt's `evidence_id`). It waits for a moderator, who checks that the
 * store, the amount and the date match; the photo stays private. One file backs one rating only.
 */
export function ReceiptWindow({
  open,
  onOpenChange,
  input,
  storeName,
  known,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The store link of the report (`store_url`). */
  input: string;
  storeName: string;
  /** The store is on record (`store.profile_id`): a rating needs it. */
  known: boolean;
}) {
  const t = useTranslations("verify.receipt");
  const criteria = useTranslations("verify.criteria");
  const errorWords = useTranslations("errors.codes");
  const format = useFormatter();
  const reference = useReference();
  const lookups = useLookupWords();
  const fileInput = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const kinds = useMemo(() => receiptKinds(reference.data ?? null), [reference.data]);
  const [kind, setKind] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  // or a receipt already kept in "Mes preuves" (the same file, no re-upload)
  const [kept, setKept] = useState<PickableFile | null>(null);
  const [over, setOver] = useState(false);
  const [marks, setMarks] = useState<Marks>(NO_MARKS);
  const [comment, setComment] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Rating | null>(null);
  // The uploaded file, kept for a retry with the same file and kind (each file is usable once).
  const uploaded = useRef<{ file: File; kind: string; evidence: Evidence } | null>(null);

  const chosenKind = kind && kinds.includes(kind) ? kind : (kinds[0] ?? null);
  const ready =
    (!!kept || (!!file && !!chosenKind)) && RECEIPT_CRITERIA.every((c) => marks[c] !== null);
  const busy = progress !== null;

  const kindName = (code: string) =>
    lookups.kind(code) ??
    (t.has(`kinds.${code}` as never) ? t(`kinds.${code}` as never) : code.replace(/_/g, " "));

  const errorText = (code: string) =>
    (RECEIPT_ERRORS as readonly string[]).includes(code)
      ? t(`errors.${code as (typeof RECEIPT_ERRORS)[number]}`)
      : errorWords.has(code as never)
        ? errorWords(code as never)
        : t("errors.generic");

  const pick = (next: File | null | undefined) => {
    if (!next) return;
    setError(null);
    const problem = checkEvidenceFile(next, reference.data?.limits);
    if (problem) {
      setError(errorText(problem.code));
      return;
    }
    setFile(next);
    setKept(null);
  };

  const reset = () => {
    setKind(null);
    setFile(null);
    setKept(null);
    setMarks(NO_MARKS);
    setComment("");
    setProgress(null);
    setError(null);
    setDone(null);
    uploaded.current = null;
  };

  const send = async () => {
    if (!ready || busy) return;
    setError(null);
    setProgress(0);
    try {
      let evidenceId: string;
      if (kept) {
        evidenceId = kept.evidence.id;
      } else {
        if (!file || !chosenKind) return;
        const last = uploaded.current;
        const evidence =
          last && last.file === file && last.kind === chosenKind
            ? last.evidence
            : await uploadEvidence(file, {
                kind: chosenKind,
                onProgress: (p) => setProgress(p.ratio),
              });
        uploaded.current = { file, kind: chosenKind, evidence };
        evidenceId = evidence.id;
      }
      setProgress(1);
      const rating = await unwrap(
        api.POST("/api/v1/ratings", {
          body: {
            store_url: input,
            evidence_id: evidenceId,
            matches_photos: marks.matches_photos!,
            delivery_time: marks.delivery_time!,
            communication: marks.communication!,
            packaging: marks.packaging!,
            comment: comment.trim() || null,
          },
        }),
      );
      setDone(rating);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "network_error";
      // The same bytes already back a rating: this file can't be used again.
      if (code === "receipt_reused" || code === "already_rated") {
        uploaded.current = null;
        setKept(null);
      }
      setError(errorText(code));
    } finally {
      setProgress(null);
    }
  };

  const close = () => {
    reset();
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent size="md" closeLabel={t("close")} data-testid="receipt-window">
        <DialogHeader>
          <span className={styles.k}>{t("k")}</span>
          <DialogTitle id={titleId}>{t("title")}</DialogTitle>
          <DialogDescription>{t("lead", { store: storeName })}</DialogDescription>
        </DialogHeader>

        {done ? (
          <DialogBody>
            <div
              role="status"
              className="flex items-start gap-3 rounded-md border border-line px-4 py-3.5"
              data-testid="receipt-pending"
            >
              <Icon name="clock" size={18} strokeWidth={2.2} className="mt-0.5 text-muted" />
              <div>
                <strong className="text-[15px]">
                  {done.status === "pending" ? t("pending.title") : t("published")}
                </strong>
                {done.status === "pending" ? (
                  <p className="mt-1 mb-0 text-[13.5px] leading-[1.55] text-text-soft">
                    {t("pending.text")}
                  </p>
                ) : null}
                <Link
                  href={ROUTES.proofs}
                  className="mt-1.5 inline-block text-[13px] font-bold text-text hover:underline"
                  data-testid="receipt-in-locker"
                >
                  {t("fromLocker.inLocker")} ›
                </Link>
              </div>
            </div>
          </DialogBody>
        ) : !known ? (
          <DialogBody>
            <p className="m-0 rounded-md border border-dashed border-line-hi px-4 py-3 text-[13.5px] leading-[1.55] text-text-soft">
              {t("unknownStore")}
            </p>
            <Link
              href={`${ROUTES.newClaim}?about=store`}
              className={cn(styles.ghost, "mt-3 no-underline")}
            >
              {t("fileInstead")}
            </Link>
          </DialogBody>
        ) : (
          <DialogBody className="flex flex-col gap-4">
            {/* 1 · the proof */}
            <fieldset className="m-0 border-0 p-0">
              <legend className={cn(styles.k, "mb-2 p-0")}>{t("proofK")}</legend>
              <div role="radiogroup" aria-label={t("kindAria")} className="flex flex-wrap gap-1.5">
                {kinds.map((code) => (
                  <button
                    key={code}
                    type="button"
                    role="radio"
                    aria-checked={code === chosenKind}
                    className={styles.pick}
                    onClick={() => setKind(code)}
                  >
                    {kindName(code)}
                  </button>
                ))}
              </div>
              <input
                ref={fileInput}
                type="file"
                accept={RECEIPT_ACCEPT}
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                data-testid="receipt-file"
                onChange={(e) => {
                  pick(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                className={cn(styles.dropZone, "mt-2.5")}
                data-over={over}
                onClick={() => fileInput.current?.click()}
                onDragOver={(e: DragEvent) => {
                  e.preventDefault();
                  setOver(true);
                }}
                onDragLeave={() => setOver(false)}
                onDrop={(e: DragEvent) => {
                  e.preventDefault();
                  setOver(false);
                  pick(e.dataTransfer.files?.[0]);
                }}
              >
                <span className={styles.optIcon} aria-hidden="true">
                  <Icon name={file || kept ? "check" : "picture"} size={16} strokeWidth={2.2} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <strong className="truncate text-[14px]">
                    {kept ? kindName(kept.evidence.kind) : file ? file.name : t("drop.title")}
                  </strong>
                  <span className="text-[12px] text-muted">
                    {kept
                      ? t("fromLocker.kept")
                      : file
                        ? t("drop.size", {
                            size: format.number(file.size / (1024 * 1024), {
                              maximumFractionDigits: 1,
                            }),
                          })
                        : t("drop.text")}
                  </span>
                </span>
                <span className="text-[12.5px] font-bold whitespace-nowrap">
                  {file || kept ? t("drop.change") : t("drop.choose")}
                </span>
              </button>
              <FromLocker
                className="mt-2"
                kinds={kinds}
                images
                max={1}
                exclude={kept ? [kept.evidence.id] : []}
                onPick={(picked) => {
                  setKept(picked[0] ?? null);
                  setFile(null);
                  setError(null);
                }}
              />
              <p className="mt-2 mb-0 text-[12px] leading-[1.5] text-faint">{t("private")}</p>
            </fieldset>

            {/* 2 · how it went */}
            <fieldset className="m-0 border-0 p-0">
              <legend className={cn(styles.k, "mb-2 p-0")}>{t("marksK")}</legend>
              <div className="flex flex-col gap-2">
                {RECEIPT_CRITERIA.map((c) => (
                  <div key={c} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <span id={`${titleId}-${c}`} className="min-w-[170px] flex-1 text-[13.5px]">
                      {criteria(c)}
                    </span>
                    <span
                      role="radiogroup"
                      aria-labelledby={`${titleId}-${c}`}
                      className="flex gap-1"
                    >
                      {MARKS.map((m) => (
                        <button
                          key={m}
                          type="button"
                          role="radio"
                          aria-checked={marks[c] === m}
                          aria-label={t("markAria", { n: m })}
                          className={styles.markBtn}
                          onClick={() => setMarks((prev) => ({ ...prev, [c]: m }))}
                        >
                          {m}
                        </button>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
              <p className="mt-1.5 mb-0 text-[12px] text-faint">{t("marksHint")}</p>
            </fieldset>

            <label className="flex flex-col gap-1.5">
              <span className={styles.k}>{t("commentK")}</span>
              <textarea
                value={comment}
                maxLength={RECEIPT_COMMENT_MAX}
                onChange={(e) => setComment(e.target.value)}
                placeholder={t("commentPlaceholder")}
                className={styles.field}
              />
            </label>

            {progress !== null ? (
              <span
                role="progressbar"
                aria-valuenow={Math.round(progress * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={t("sending")}
                className={styles.bar}
              >
                <span
                  style={{ width: `${Math.round(progress * 100)}%`, background: "var(--text)" }}
                />
              </span>
            ) : null}
            {error ? (
              <p
                role="alert"
                className="m-0 text-[13.5px] text-red-text"
                data-testid="receipt-error"
              >
                {error}
              </p>
            ) : null}
          </DialogBody>
        )}

        <DialogFooter>
          {done || !known ? (
            <button type="button" className={styles.ghost} onClick={close}>
              {t("close")}
            </button>
          ) : (
            <button
              type="button"
              aria-disabled={!ready || busy}
              className={styles.redGo}
              onClick={() => void send()}
            >
              {busy ? t("sending") : t("send")}
            </button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
