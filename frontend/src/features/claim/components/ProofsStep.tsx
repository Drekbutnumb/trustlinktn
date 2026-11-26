"use client";

import { useTranslations } from "next-intl";
import { useRef, useState, type ReactNode } from "react";

import { Icon, Kbd, Spinner } from "@/components/ui";
import { EVIDENCE_ACCEPT } from "@/lib/api/uploads";
import { cn } from "@/lib/utils";

import { FREE_KIND } from "../data";
import type { Proof, RefusedFile } from "../hooks/useProofs";
import { kindForFile, SCREENSHOT_KIND, screenshotInPhotoSlot, type WantedRow } from "../rules";
import { Rule, Step } from "./parts";

export interface ProofsProps {
  done: boolean;
  summary: string;
  warn: boolean;
  minPhotos: number;
  typeName: string | null;
  wanted: WantedRow[];
  proofs: Proof[];
  refused: RefusedFile[];
  kinds: string[];
  kindName: (code: string) => string;
  onAdd: (files: File[], kindFor: (mime: string) => string) => void;
  onRemove: (key: string) => void;
  onKind: (key: string, kind: string) => void;
  onKeep: (key: string) => void;
  onMask: (key: string) => void;
  onDismiss: (key: string) => void;
  limitsText: string;
  fromLocker?: ReactNode;
}

export function ProofsStep(p: ProofsProps) {
  const t = useTranslations("claim.proofs");
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef<string[] | null>(null);
  const [over, setOver] = useState(false);

  const pick = (kinds: string[] | null) => {
    pending.current = kinds;
    input.current?.click();
  };
  const kindFor = (kinds: string[] | null) => (mime: string) =>
    kinds ? kindForFile(kinds, mime) : FREE_KIND;

  return (
    <Step
      n={3}
      id="cl-proofs-step"
      title={t("title")}
      done={p.done}
      summary={p.summary}
      warn={p.warn}
    >
      <p className="m-0 text-[13px] text-muted">{t("note", { n: p.minPhotos })}</p>

      {p.wanted.length > 0 ? (
        <div className="mt-3 flex flex-col gap-2">
          <Rule>{p.typeName ? t("wantedFor", { type: p.typeName }) : t("wanted")}</Rule>
          <ul
            className="m-0 flex list-none flex-col rounded-lg border border-line2 p-0"
            data-testid="claim-wanted"
          >
            {p.wanted.map((w, i) => (
              <li
                key={w.kinds.join("|")}
                className={cn(
                  "flex min-h-11 items-center gap-2.5 py-1 ps-3 pe-2.5",
                  i > 0 && "border-t border-line2",
                )}
                data-ok={w.ok}
              >
                <Icon
                  name={w.ok ? "check" : "circleDash"}
                  size={15}
                  strokeWidth={w.ok ? 3 : 2}
                  className={w.ok ? "shrink-0 text-green" : "shrink-0 text-faint"}
                />
                <span className="min-w-0 flex-1 text-[13.5px] font-semibold">
                  {w.kinds.map(p.kindName).join(t("or"))}
                </span>
                <span
                  className={cn(
                    "inline-flex h-[21px] items-center rounded-tag border px-2 text-[11px] font-bold whitespace-nowrap",
                    w.required && !w.ok
                      ? "border-warn-text text-warn-text"
                      : "border-line text-muted",
                  )}
                >
                  {w.required ? t("required") : t("advised")}
                </span>
                {!w.ok ? (
                  <button
                    type="button"
                    onClick={() => pick(w.kinds)}
                    className="h-[30px] rounded-sm border border-dashed border-line-hi px-2.5 text-[12.5px] font-bold text-text hover:bg-panel2"
                    aria-label={t("addKindAria", { kind: w.kinds.map(p.kindName).join(t("or")) })}
                  >
                    {t("addKind")}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {p.proofs.length > 0 ? (
        <div className="mt-3 rounded-xl border border-line2 bg-input p-2.5 pb-2">
          <ul
            className="m-0 flex list-none gap-2.5 overflow-x-auto p-0 pb-0.5"
            data-testid="claim-proofs"
          >
            {p.proofs.map((proof, i) => (
              <ProofCard
                key={proof.key}
                proof={proof}
                n={i + 1}
                kinds={p.kinds}
                kindName={p.kindName}
                onRemove={() => p.onRemove(proof.key)}
                onKind={(kind) => p.onKind(proof.key, kind)}
                onKeep={() => p.onKeep(proof.key)}
                onMask={() => p.onMask(proof.key)}
              />
            ))}
          </ul>
        </div>
      ) : null}

      {p.refused.map((r) => (
        <div
          key={r.key}
          role="alert"
          className="mt-2 flex items-center gap-2.5 rounded-lg border border-line-hi py-2 ps-3 pe-2 text-[13px]"
          style={{ boxShadow: "inset 3px 0 0 var(--red)" }}
          data-testid="claim-refused"
        >
          <Icon name="alert" size={15} strokeWidth={2.4} className="shrink-0 text-red-text" />
          <span className="min-w-0 flex-1">
            <span className="font-mono font-semibold">{r.name}</span>{" "}
            {r.refusal.reason === "noProduct"
              ? t("refusedNoProduct")
              : r.refusal.reason === "duplicate"
                ? t("refusedDuplicate", { n: r.refusal.of ?? 1 })
                : r.refusal.reason === "format"
                  ? t("refusedFormat", { limits: p.limitsText })
                  : r.refusal.reason === "size"
                    ? r.refusal.maxMb
                      ? t("refusedSize", { mb: r.refusal.maxMb })
                      : t("refusedSizeAny", { limits: p.limitsText })
                    : t("refusedOther")}
          </span>
          <button
            type="button"
            onClick={() => p.onDismiss(r.key)}
            aria-label={t("dismissAria")}
            className="grid size-7 place-items-center rounded-sm text-muted hover:bg-panel2 hover:text-text"
          >
            <Icon name="close" size={12} strokeWidth={2.6} />
          </button>
        </div>
      ))}

      <label
        id="cl-proofs"
        tabIndex={-1}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const files = Array.from(e.dataTransfer.files);
          if (files.length) p.onAdd(files, kindFor(null));
        }}
        onClick={(e) => {
          if (e.target !== input.current) pending.current = null;
        }}
        className={cn(
          "relative mt-3 flex min-h-[60px] cursor-pointer flex-wrap items-center justify-center gap-2.5 rounded-xl border border-dashed px-3 text-[13.5px] font-bold text-muted hover:bg-panel2",
          over ? "border-text bg-panel2 text-text" : "border-line-hi",
        )}
        data-testid="claim-drop"
      >
        <Icon name="image" size={18} strokeWidth={2.2} />
        {t("drop")}
        <Kbd>Ctrl V</Kbd>
        <span className="font-normal text-faint">{t("paste")}</span>
        <input
          ref={input}
          type="file"
          accept={EVIDENCE_ACCEPT}
          multiple
          className="sr-only"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            const kinds = pending.current;
            pending.current = null;
            e.target.value = "";
            if (files.length) p.onAdd(files, kindFor(kinds));
          }}
        />
      </label>
      {p.fromLocker ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">{p.fromLocker}</div>
      ) : null}
    </Step>
  );
}

function ProofCard({
  proof,
  n,
  kinds,
  kindName,
  onRemove,
  onKind,
  onKeep,
  onMask,
}: {
  proof: Proof;
  n: number;
  kinds: string[];
  kindName: (code: string) => string;
  onRemove: () => void;
  onKind: (kind: string) => void;
  onKeep: () => void;
  onMask: () => void;
}) {
  const t = useTranslations("claim.proofs");
  const loading = proof.status === "uploading";
  const options = kinds.includes(proof.kind) ? kinds : [proof.kind, ...kinds];
  const proposed = proof.suggestions.length;
  const status = !proof.image
    ? null
    : loading
      ? t("sending")
      : proof.masked
        ? t("maskedN", { n: proof.boxes.length })
        : proposed > 0
          ? t("toMaskN", { n: proposed })
          : proof.processing === "pending"
            ? t("reading")
            : t("nothing");
  return (
    <li
      className="w-[176px] shrink-0 tl-pop overflow-hidden rounded-lg border border-line bg-panel"
      data-testid="claim-proof"
    >
      <div className="relative h-[92px] overflow-hidden bg-panel2">
        <Thumb proof={proof} />
        {loading ? (
          <span className="absolute inset-0 grid place-items-center bg-[color-mix(in_srgb,var(--panel2)_70%,transparent)]">
            <Spinner />
          </span>
        ) : null}
        <span className="absolute start-1.5 top-1.5 flex h-[19px] items-center rounded-xs bg-black/75 px-1.5 font-mono text-[11px] font-semibold text-on-photo">
          P{n}
        </span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={t("removeAria", { n })}
          className="absolute end-1.5 top-1.5 grid size-[22px] place-items-center rounded-xs bg-black/75 text-on-photo"
          data-testid="proof-remove"
        >
          <Icon name="close" size={11} strokeWidth={3} />
        </button>
      </div>
      <div className="px-2.5 pt-1.5 pb-2.5">
        <div className="truncate text-[12px] font-bold" title={proof.name}>
          {proof.name || kindName(proof.kind)}
        </div>
        <select
          value={proof.kind}
          disabled={loading}
          onChange={(e) => onKind(e.target.value)}
          aria-label={t("kindAria", { n })}
          className="mt-1 h-7 w-full rounded-xs border border-line bg-input px-1.5 text-[12px] text-text"
          data-testid="proof-kind"
        >
          {options.map((k) => (
            <option key={k} value={k}>
              {kindName(k)}
            </option>
          ))}
        </select>
        {status ? (
          <div
            className={cn(
              "mt-1 text-[11.5px]",
              !proof.masked && proposed > 0 && !loading ? "font-bold text-warn-text" : "text-muted",
            )}
          >
            {status}
          </div>
        ) : null}
        {proof.image && !loading && proof.id ? (
          <button
            type="button"
            onClick={onMask}
            className={cn(
              "mt-1.5 h-[30px] w-full rounded-sm border text-[12.5px] font-bold",
              proof.masked || proposed === 0
                ? "border-line text-muted hover:bg-panel2"
                : "border-warn-text text-text hover:bg-panel2",
            )}
            data-testid="proof-mask"
          >
            {proof.masked ? t("maskAgain") : t("mask")}
          </button>
        ) : null}
        {!loading && screenshotInPhotoSlot(proof) ? (
          <div
            role="status"
            className="mt-1.5 rounded-sm border border-warn-text/60 bg-panel2 p-2 text-[11.5px] leading-[1.35]"
            data-testid="proof-looks-screenshot"
          >
            <p className="m-0 font-bold text-warn-text">{t("looksScreenshot")}</p>
            <p className="m-0 mt-0.5 text-muted">{t("looksScreenshotHint")}</p>
            <div className="mt-1.5 flex flex-col gap-1">
              <button
                type="button"
                onClick={() => onKind(SCREENSHOT_KIND)}
                className="h-7 rounded-xs border border-line-hi px-1.5 text-[12px] font-bold text-text hover:bg-panel"
                data-testid="proof-move-to-chat"
              >
                {t("moveToChat")}
              </button>
              <button
                type="button"
                onClick={onKeep}
                className="h-7 rounded-xs px-1.5 text-[12px] text-muted hover:bg-panel hover:text-text"
                data-testid="proof-keep-kind"
              >
                {t("keepAsPhoto")}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </li>
  );
}

function Thumb({ proof }: { proof: Proof }) {
  const url = proof.image ? proof.preview : null;
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element -- a local object URL, never optimised
    return <img src={url} alt="" className="size-full object-cover" />;
  }
  return (
    <span className="grid size-full place-items-center text-faint">
      <Icon
        name={proof.image ? "picture" : proof.mime.startsWith("video/") ? "image" : "clipboard"}
        size={34}
        strokeWidth={1.4}
      />
    </span>
  );
}
