"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Dialog, DialogContent, DialogTitle, Icon } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import styles from "../dispute.module.css";
import type { Proof, Side } from "../types";

export interface ViewerProof {
  proof: Proof;
  side: Side;
  at: string;
}

export function ProofViewer({
  proofs,
  index,
  onIndex,
  onClose,
  party,
  asPublic,
  onAsPublic,
}: {
  proofs: ViewerProof[];
  index: number | null;
  onIndex: (index: number) => void;
  onClose: () => void;
  party: boolean;
  asPublic: boolean;
  onAsPublic: (asPublic: boolean) => void;
}) {
  const t = useTranslations("dispute.viewer");
  const [compare, setCompare] = useState<number | null>(null);
  const open = index !== null && proofs[index] !== undefined;
  const current = open ? proofs[index] : null;
  const other = compare !== null && compare !== index ? (proofs[compare] ?? null) : null;

  const go = (step: number) => {
    if (index === null || proofs.length === 0) return;
    setCompare(null);
    onIndex((index + step + proofs.length) % proofs.length);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setCompare(null);
          onClose();
        }
      }}
    >
      <DialogContent
        size="lg"
        hideClose
        aria-describedby={undefined}
        className={cn("relative", other ? "sm:max-w-[1040px]" : null)}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") go(1);
          else if (event.key === "ArrowLeft") go(-1);
        }}
      >
        {current ? (
          <>
            <div className="flex flex-wrap items-center gap-2.5 border-b border-line2 px-3.5 py-3">
              <DialogTitle className={cn(styles.k, "m-0")}>
                {t("k", { n: current.proof.number })}
              </DialogTitle>
              <span className="min-w-0 truncate text-[13.5px] text-text-soft">
                {current.proof.kindLabel}
              </span>
              <span className="flex-1" />
              {party ? (
                <span
                  role="group"
                  aria-label={t("version")}
                  className="inline-flex rounded-pill border border-line p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={!asPublic}
                    onClick={() => onAsPublic(false)}
                    className={styles.seg}
                  >
                    {t("original")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={asPublic}
                    onClick={() => onAsPublic(true)}
                    className={styles.seg}
                  >
                    {t("public")}
                  </button>
                </span>
              ) : null}
              <NavButton label={t("prev")} icon="arrowLeft" onClick={() => go(-1)} />
              <NavButton label={t("next")} icon="chevronRight" onClick={() => go(1)} />
              <NavButton label={t("close")} icon="close" onClick={onClose} />
            </div>
            <div
              className={cn(
                "grid gap-3.5 overflow-y-auto p-3.5",
                other ? "grid-cols-2 max-[760px]:grid-cols-1" : "grid-cols-1",
              )}
            >
              <Pane item={current} />
              {other ? <Pane item={other} /> : null}
            </div>
            {proofs.length > 1 ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-line2 px-3.5 pt-2.5 pb-3">
                <span className={styles.k}>{t("compare")}</span>
                {proofs.map((p, i) =>
                  i === index ? null : (
                    <button
                      key={p.proof.number}
                      type="button"
                      aria-pressed={i === compare}
                      title={p.proof.kindLabel}
                      onClick={() => setCompare(compare === i ? null : i)}
                      className={cn(styles.seg, "h-7 border border-line font-mono text-[12px]")}
                    >
                      P{p.proof.number}
                    </button>
                  ),
                )}
                <span className="flex-1" />
                <span className="text-[12px] text-faint">
                  {party && !asPublic ? t("noteOriginal") : t("notePublic")}
                </span>
              </div>
            ) : null}
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function NavButton({
  label,
  icon,
  onClick,
}: {
  label: string;
  icon: "arrowLeft" | "chevronRight" | "close";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        styles.ghost,
        "inline-flex size-[34px] items-center justify-center rounded-pill border border-line text-muted rtl:[&_svg]:-scale-x-100",
      )}
    >
      <Icon name={icon} size={15} strokeWidth={2.6} />
    </button>
  );
}

function Pane({ item }: { item: ViewerProof }) {
  const t = useTranslations("dispute");
  const format = useFormatter();
  const { proof: given } = item;
  const [page, setPage] = useState(0);
  const pages = given.pages ?? [];
  const proof = pages.length ? { ...given, src: pages[page] ?? given.src } : given;

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="relative flex h-[340px] items-center justify-center overflow-hidden rounded-strip bg-panel2 max-[640px]:h-[260px]">
        {proof.src && proof.file === "video" ? (
          <video src={proof.src} controls preload="metadata" className="size-full bg-screen" />
        ) : proof.src && proof.file === "document" ? (
          <a
            href={proof.src}
            target="_blank"
            rel="noreferrer"
            className="flex flex-col items-center gap-2 text-[13px] font-bold text-text no-underline hover:underline"
            data-testid="proof-open-file"
          >
            <Icon name="clipboard" size={32} strokeWidth={1.8} />
            {t("viewer.openFile")}
          </a>
        ) : proof.src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={proof.src}
            alt={t("viewer.alt", { n: proof.number, label: proof.kindLabel })}
            className="size-full object-contain"
          />
        ) : (
          <span className="flex flex-col items-center gap-2 text-[13px] text-muted">
            <Icon name="eyeOff" size={28} strokeWidth={1.8} />
            {proof.awaitingMask
              ? t("proofs.awaitingMask")
              : proof.afterReview
                ? t("proofs.afterReview")
                : t("viewer.unavailable")}
          </span>
        )}
        <span className="absolute start-2.5 top-2.5 flex h-[22px] items-center rounded-xs bg-screen/75 px-2 font-mono text-[12px] font-semibold text-screen-text">
          P{proof.number}
        </span>
        {proof.masked && proof.src ? (
          <span className="absolute end-2.5 bottom-2.5 flex h-[22px] items-center gap-[5px] rounded-xs bg-screen/75 px-2 text-[11.5px] font-bold text-screen-text">
            <Icon name="eyeOff" size={12} strokeWidth={2.6} />
            {t("viewer.maskedBadge")}
          </span>
        ) : null}
      </div>
      <span className="text-[12.5px] text-muted">
        <strong className="text-text">{proof.kindLabel}</strong> ·{" "}
        {t("viewer.by", {
          side: item.side,
          date: format.dateTime(new Date(item.at), { day: "2-digit", month: "2-digit" }),
        })}
      </span>
      {proof.afterReview && proof.src ? (
        <span className="text-[12px] text-muted">{t("proofs.afterReview")}</span>
      ) : null}
      {pages.length ? (
        <span className="flex flex-wrap items-center gap-1.5" data-testid="proof-pages">
          {pages.length > 1
            ? pages.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={i === page}
                  onClick={() => setPage(i)}
                  className={cn(styles.seg, "h-7 border border-line font-mono text-[12px]")}
                >
                  {t("viewer.page", { n: i + 1 })}
                </button>
              ))
            : null}
          <span className="text-[12px] text-muted">{t("viewer.pdfPages")}</span>
        </span>
      ) : null}
    </div>
  );
}
