"use client";

import { useTranslations } from "next-intl";
import {
  useId,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
} from "react";

import { Icon, Kbd } from "@/components/ui";
import { FromLocker, type PickableFile } from "@/features/proofs";
import { useLookupWords } from "@/lib/lookups";
import { cn } from "@/lib/utils";

import styles from "../dispute.module.css";
import type { Segment, Side } from "../types";
import { Segments } from "./Thread";

/** What the reader writes now (drawing `compKind`). */
export type ComposerKind = "reply" | "add" | "proof";

/** The server's public version of a text (the author's preview). */
export interface PublicPreview {
  segments: Segment[];
  /** Label words found: publication stops until they are gone. */
  labels: string[];
  /** Something was masked (a moderator checks the masking first). */
  masked: boolean;
}

export interface ComposerProps {
  kind: ComposerKind;
  side: Side;
  /** The writer answers the claim (the reported party), else the reporter replies. */
  responding: boolean;
  /** The store's initials (a store writes under its mark). */
  initials: string;
  /** The answer comes after the deadline (it reopens the dispute). */
  late: boolean;
  onPreview: (text: string) => Promise<PublicPreview>;
  /** `kept`: evidence ids of files from "Mes preuves" (the same files, no re-upload). */
  onPublish: (text: string, files: File[], kept?: string[]) => Promise<void>;
  /** "Aidez-moi à rédiger" (null when the AI module is off). */
  onDraft: (() => Promise<string>) | null;
  /** "Proposer un accord" (a reply turn only). */
  onPropose: ((outcome: string) => Promise<void>) | null;
}

/**
 * The reply box's hint: a store answering a buyer's claim (`seller`), a buyer replying to its answer
 * (`buyer`), and the other way round when a store filed about a buyer (`buyerAnswer`, `sellerReply`).
 */
function replyHint(side: Side, responding: boolean) {
  if (responding) return side === "seller" ? "seller" : "buyerAnswer";
  return side === "buyer" ? "buyer" : "sellerReply";
}

/** The settlement choices the drawing offers, with their outcome codes (lookup `claim_outcomes`). */
const SETTLE_OPTIONS = [
  { key: "full", outcome: "refunded" },
  { key: "exchange", outcome: "replaced" },
  { key: "partial", outcome: "partially_compensated" },
] as const;

/** The files the proof picker takes (the same list for the picker, a paste and a drop). */
const PROOF_TYPES = ["image/png", "image/jpeg", "image/webp", "application/pdf"] as const;

/** The proof files among pasted or dropped ones (a screenshot pasted with Ctrl V is a PNG). */
export function proofFiles(files: Iterable<File>): File[] {
  return [...files].filter((file) => (PROOF_TYPES as readonly string[]).includes(file.type));
}

/** A quick hint only (the server masks for real): a Tunisian phone number in the text. */
const PHONE_HINT = /(?:\+?216[\s.-]?)?\d{2}[\s.-]?\d{3}[\s.-]?\d{3}/g;

const MIN_TEXT = 10;

/**
 * The reader's own block, the last of the thread (drawing "the composer"): text and at least one
 * proof, numbers shown as "sera masqué", the public preview before publishing (label words stop it),
 * "Aidez-moi à rédiger", and the settlement proposal.
 */
export function Composer(props: ComposerProps) {
  const t = useTranslations("dispute.composer");
  const id = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [kept, setKept] = useState<PickableFile[]>([]);
  const kindWords = useLookupWords();
  const [drafted, setDrafted] = useState(false);
  const [preview, setPreview] = useState<PublicPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settleOpen, setSettleOpen] = useState(false);
  const [settle, setSettle] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const addFiles = (picked: File[]) => {
    if (!picked.length) return;
    setFiles((list) => [...list, ...picked]);
    setPreview(null); // the preview is of the proofs as they were
  };
  // "ou collez une capture (Ctrl V)": a screenshot pasted anywhere in the composer is a proof;
  // pasted text stays text
  const onPaste = (event: ClipboardEvent<HTMLElement>) => {
    const pasted = proofFiles(event.clipboardData?.files ?? []);
    if (!pasted.length) return;
    event.preventDefault();
    addFiles(pasted);
  };
  const onDragOver = (event: DragEvent<HTMLElement>) => {
    if (![...(event.dataTransfer?.types ?? [])].includes("Files")) return;
    event.preventDefault();
    setDragging(true);
  };
  const onDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragging(false);
    addFiles(proofFiles(event.dataTransfer?.files ?? []));
  };

  const numbers = [...text.matchAll(PHONE_HINT)].map((m) => m[0].trim());
  const labels = preview?.labels ?? [];
  const proofCount = files.length + kept.length;
  const ready = text.trim().length >= MIN_TEXT && proofCount >= 1 && labels.length === 0;
  const missing =
    labels.length > 0
      ? null
      : text.trim().length < MIN_TEXT && proofCount < 1
        ? t("missing.both")
        : text.trim().length < MIN_TEXT
          ? t("missing.text")
          : proofCount < 1
            ? t("missing.proof")
            : null;
  const kicker =
    props.kind === "add"
      ? t("k.add")
      : props.kind === "proof"
        ? t("k.proof")
        : props.late
          ? t("k.late")
          : props.responding
            ? t("k.answer")
            : t("k.reply");

  const change = (value: string) => {
    setText(value);
    setPreview(null); // the preview is of the text as it was
  };

  const run = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (!preview) {
        const next = await props.onPreview(text.trim());
        setPreview(next);
      } else {
        await props.onPublish(
          text.trim(),
          files,
          kept.map((f) => f.evidence.id),
        );
        setText("");
        setFiles([]);
        setKept([]);
        setPreview(null);
        setDrafted(false);
      }
    } catch {
      setError(t("error"));
    } finally {
      setBusy(false);
    }
  };

  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void run();
    }
  };

  const draft = async () => {
    if (!props.onDraft || busy) return;
    setBusy(true);
    try {
      change(await props.onDraft());
      setDrafted(true);
    } catch {
      setError(t("error"));
    } finally {
      setBusy(false);
    }
  };

  const propose = async () => {
    if (!settle || !props.onPropose || busy) return;
    setBusy(true);
    try {
      await props.onPropose(settle);
      setSettleOpen(false);
      setSettle(null);
    } catch {
      setError(t("error"));
    } finally {
      setBusy(false);
    }
  };

  const cta = !(preview && ready)
    ? t("cta.preview")
    : props.kind === "add"
      ? t("cta.add")
      : props.kind === "proof"
        ? t("cta.proof")
        : props.responding
          ? t("cta.answer")
          : t("cta.reply");

  return (
    <div className={cn(styles.rise, "flex gap-3")}>
      <div className="flex w-9 shrink-0 flex-col items-center">
        <span
          aria-hidden="true"
          className={cn(
            "flex size-9 items-center justify-center rounded-full font-display text-[12px] font-bold",
            props.side === "seller" ? "rounded-md bg-panel2 text-text" : "bg-red text-on-red",
          )}
        >
          {props.side === "seller" ? (
            props.initials
          ) : (
            <Icon name="user" size={17} strokeWidth={2.3} />
          )}
        </span>
      </div>
      <section
        aria-label={t(
          `aria.${props.kind === "reply" ? (props.responding ? "seller" : "buyer") : props.kind}`,
        )}
        className={cn(
          "mb-1 min-w-0 flex-1 rounded-strip border bg-input transition-colors duration-normal motion-reduce:transition-none",
          dragging ? "border-dashed border-text" : "border-line",
        )}
        onPaste={onPaste}
        onDragOver={onDragOver}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={onDrop}
        data-testid="dispute-composer"
      >
        <div className="flex flex-wrap items-center gap-2 px-3 ps-3.5 pt-2.5">
          <span className={cn(styles.k, "text-red-text")}>{kicker}</span>
          <span className={cn(styles.chip, "h-[21px] text-[11px]")}>
            {props.kind === "add"
              ? t("count.add")
              : props.kind === "proof"
                ? t("count.proof")
                : t("count.reply")}
          </span>
          <span className="flex-1" />
          <span className="inline-flex items-center gap-1.5 text-[12px] text-muted">
            <Icon name="eyeOff" size={13} strokeWidth={2.2} />
            {t("publicNote")}
          </span>
        </div>
        <div className="px-3.5 pt-1.5 pb-2.5">
          <textarea
            id="reply"
            rows={3}
            value={text}
            onChange={(event) => change(event.target.value)}
            onKeyDown={onKey}
            placeholder={t(
              `placeholder.${props.kind === "reply" ? replyHint(props.side, props.responding) : props.kind}`,
            )}
            aria-label={t("textAria")}
            className="mt-1 block field-sizing-content min-h-[78px] w-full resize-none border-0 bg-transparent p-0 text-[15px] leading-[1.6] text-text outline-none"
          />
          {drafted ? (
            <div
              className={cn(styles.rise, "mt-1 flex items-center gap-1.5 text-[12px] text-muted")}
            >
              <Icon name="sparkles" size={13} strokeWidth={2.2} />
              {t("drafted")}
            </div>
          ) : null}
          {numbers.length > 0 ? (
            <div
              className={cn(
                styles.rise,
                "mt-2 flex flex-wrap items-center gap-2 text-[12.5px] text-muted",
              )}
            >
              <span>{t("willMask")}</span>
              {numbers.map((number, i) => (
                <span
                  key={i}
                  className="rounded-xs border border-dashed border-line-hi px-1.5 font-mono text-[12px]"
                  dir="ltr"
                >
                  {number}
                </span>
              ))}
            </div>
          ) : null}
          {labels.length > 0 ? (
            <div
              role="alert"
              className={cn(
                styles.rise,
                "mt-2 flex items-start gap-2 text-[13px] leading-[1.5] text-red-text",
              )}
            >
              <Icon name="alert" size={15} strokeWidth={2.4} className="mt-0.5 shrink-0" />
              <span>
                {t.rich("labels", {
                  words: () => <span className="font-mono font-semibold">{labels.join(", ")}</span>,
                })}
              </span>
            </div>
          ) : null}
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {files.map((file, i) => (
              <span
                key={`${file.name}-${i}`}
                className="inline-flex h-10 items-center gap-2 rounded-md border border-line-hi bg-paper px-1.5 text-[12.5px] font-semibold"
              >
                <span
                  aria-hidden="true"
                  className="inline-flex size-7 items-center justify-center rounded-[7px] bg-panel2 font-mono text-[11px] text-muted"
                >
                  {i + 1}
                </span>
                <span className="max-w-[160px] truncate">{file.name}</span>
                <button
                  type="button"
                  onClick={() => {
                    setFiles((list) => list.filter((_, j) => j !== i));
                    setPreview(null);
                  }}
                  aria-label={t("removeProof", { name: file.name })}
                  className="inline-flex size-6 items-center justify-center rounded-xs bg-transparent text-muted hover:bg-panel2 hover:text-text"
                >
                  <Icon name="close" size={12} strokeWidth={2.8} />
                </button>
              </span>
            ))}
            {kept.map((f) => {
              const name = kindWords.kind(f.evidence.kind) ?? f.evidence.kind;
              return (
                <span
                  key={f.id}
                  className="inline-flex h-10 items-center gap-2 rounded-md border border-line-hi bg-paper px-1.5 text-[12.5px] font-semibold"
                  data-testid="composer-kept"
                >
                  <Icon name="bookmark" size={13} strokeWidth={2.2} className="ms-1 text-muted" />
                  <span className="max-w-[160px] truncate">{name}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setKept((list) => list.filter((x) => x.id !== f.id));
                      setPreview(null);
                    }}
                    aria-label={t("removeProof", { name })}
                    className="inline-flex size-6 items-center justify-center rounded-xs bg-transparent text-muted hover:bg-panel2 hover:text-text"
                  >
                    <Icon name="close" size={12} strokeWidth={2.8} />
                  </button>
                </span>
              );
            })}
            <input
              ref={fileInput}
              id={`${id}-file`}
              type="file"
              accept={PROOF_TYPES.join(",")}
              multiple
              className="sr-only"
              onChange={(event) => {
                const picked = [...(event.target.files ?? [])];
                event.target.value = "";
                addFiles(picked);
              }}
            />
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              className={cn(
                styles.ghost,
                "inline-flex h-10 items-center gap-[7px] rounded-md border-dashed border-line-hi px-3 text-[13px]",
              )}
            >
              <Icon name="plus" size={15} strokeWidth={2.6} />
              {t("addProof")}
            </button>
            <FromLocker
              className="h-10"
              exclude={kept.map((f) => f.evidence.id)}
              onPick={(picked) => {
                setKept((list) => [
                  ...list,
                  ...picked.filter((p) => !list.some((x) => x.id === p.id)),
                ]);
                setPreview(null);
              }}
            />
            <span className="inline-flex items-center gap-1.5 text-[12px] text-faint">
              {dragging ? t("drop") : t("paste")}
              {dragging ? null : <Kbd>Ctrl V</Kbd>}
            </span>
          </div>
          {preview && labels.length === 0 ? (
            <div
              className={cn(
                styles.rise,
                "mt-3 rounded-tile border border-line-hi bg-paper px-3.5 py-3",
              )}
            >
              <span className={styles.k}>{t("previewK")}</span>
              <p className="mt-1.5 mb-0 text-[14.5px] leading-[1.6]">
                <Segments segments={preview.segments} />
              </p>
              <p className="mt-2 mb-0 text-[12.5px] leading-[1.5] text-muted">
                {t("previewNote", { proofs: files.length, masked: preview.masked ? "yes" : "no" })}
              </p>
            </div>
          ) : null}
          {error ? (
            <p role="alert" className="mt-2 mb-0 text-[12.5px] text-red-text">
              {error}
            </p>
          ) : null}
          <div className="mt-2.5 flex flex-wrap items-center gap-1 border-t border-line2 pt-2">
            {props.onDraft ? (
              <button
                type="button"
                onClick={() => void draft()}
                className={cn(
                  styles.ghost,
                  "inline-flex h-8 items-center gap-1.5 rounded-md border-0 px-2.5 text-[12.5px]",
                )}
              >
                <Icon name="sparkles" size={15} strokeWidth={2.2} />
                {t("draft")}
              </button>
            ) : null}
            {props.onPropose && props.kind === "reply" ? (
              <button
                type="button"
                onClick={() => setSettleOpen((open) => !open)}
                aria-expanded={settleOpen}
                className={cn(
                  styles.ghost,
                  "inline-flex h-8 items-center gap-1.5 rounded-md border-0 px-2.5 text-[12.5px]",
                )}
              >
                <Icon name="deal" size={15} strokeWidth={2.4} />
                {t("propose")}
              </button>
            ) : null}
            <span className="flex-1" />
            {missing ? <span className="me-1.5 text-[12.5px] text-muted">{missing}</span> : null}
            {preview ? (
              <button
                type="button"
                onClick={() => setPreview(null)}
                className={cn(styles.ghost, "h-[34px] rounded-pill px-3 text-[13px]")}
              >
                {t("edit")}
              </button>
            ) : null}
            <Kbd className="mx-1">Ctrl ↵</Kbd>
            <button
              type="button"
              onClick={() => void run()}
              aria-disabled={!ready || busy}
              className={cn(
                styles.go,
                "inline-flex h-9 items-center rounded-pill px-3.5 text-[13.5px] whitespace-nowrap",
              )}
              data-testid="composer-publish"
            >
              {cta}
            </button>
          </div>
          {settleOpen ? (
            <div
              className={cn(
                styles.rise,
                "mt-2.5 rounded-tile border border-dashed border-line-hi px-3.5 py-3",
              )}
            >
              <span className={styles.k}>{t("settleK")}</span>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {SETTLE_OPTIONS.map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    aria-pressed={settle === option.outcome}
                    onClick={() => setSettle(settle === option.outcome ? null : option.outcome)}
                    className={cn(
                      "h-[30px] rounded-full border px-[11px] text-[12.5px] font-bold",
                      settle === option.outcome
                        ? "border-text bg-text text-bg"
                        : "border-line bg-transparent text-muted hover:text-text",
                    )}
                  >
                    {t(`settle.${option.key}`)}
                  </button>
                ))}
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void propose()}
                  aria-disabled={!settle || busy}
                  className={cn(styles.go, "h-[34px] rounded-pill px-3.5 text-[13px]")}
                >
                  {t("send")}
                </button>
                <span className="text-[12.5px] leading-[1.5] text-muted">
                  {props.side === "buyer" ? t("settleNote.buyer") : t("settleNote.seller")}
                </span>
              </div>
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
