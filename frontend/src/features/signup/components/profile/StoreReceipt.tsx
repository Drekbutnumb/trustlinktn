"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { Icon, Spinner } from "@/components/ui";
import { cn, focusRing } from "@/lib/utils";

import { useStoreReceipt } from "../../hooks/useStoreReceipt";

export interface StoreReceiptProps {
  challengeId: string;
  onWithdraw: () => Promise<void>;
}

const LINK_CLASS =
  "cursor-pointer rounded-sm border-0 bg-transparent p-0 text-[13px] font-semibold text-muted underline underline-offset-2 hover:text-text";
const SMALL_BUTTON =
  "inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border px-3.5 text-[13.5px] font-bold disabled:cursor-default disabled:opacity-60";

export function StoreReceipt({ challengeId, onWithdraw }: StoreReceiptProps) {
  const t = useTranslations("signup.done.store.receipt");
  const format = useFormatter();
  const receipt = useStoreReceipt(challengeId, true);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function withdraw() {
    setBusy(true);
    setFailed(false);
    try {
      await onWithdraw();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  const picture = receipt?.bio_url ?? receipt?.screenshot_url ?? null;

  return (
    <div data-slot="store-receipt" className="flex flex-col gap-3">
      {receipt ? (
        <section
          aria-label={t("title")}
          className="rounded-md border border-line bg-panel2 p-3"
          data-testid="store-receipt"
        >
          <p className="m-0 tl-kick font-mono text-[11.5px] font-bold tracking-[0.14em] text-text uppercase">
            {t("title")}
          </p>
          {picture ? (
            <div className="mt-2.5 overflow-hidden rounded-sm border border-line bg-paper">
              {/* eslint-disable-next-line @next/next/no-img-element -- presigned storage URL, not an optimisable asset */}
              <img
                src={picture}
                alt={t("pictureAlt")}
                className="block h-auto w-full"
                data-testid="store-receipt-picture"
              />
            </div>
          ) : (
            <p className="m-0 mt-2.5 rounded-sm border border-dashed border-line px-3 py-6 text-center text-[12px] text-faint">
              {t("unavailable")}
            </p>
          )}
          {receipt.bio_url ? null : (
            <div className="mt-2.5 min-w-0">
              {receipt.title ? (
                <p className="m-0 truncate text-[14.5px] font-bold">{receipt.title}</p>
              ) : null}
              {receipt.description ? (
                <p className="m-0 mt-1 line-clamp-3 text-[13px] leading-[1.45] text-muted">
                  <span className="font-semibold text-text">{t("bio")} · </span>
                  {receipt.description}
                </p>
              ) : null}
            </div>
          )}
          <p className="m-0 mt-2 font-mono text-[11px] text-faint">
            {t("read", {
              date: format.dateTime(new Date(receipt.taken_at), {
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              }),
            })}
          </p>
        </section>
      ) : null}

      {asking ? (
        <div
          role="alertdialog"
          aria-label={t("notMine")}
          className="flex flex-col gap-2.5 rounded-md border border-line bg-panel2 p-3"
          data-testid="store-withdraw-confirm"
        >
          <p className="m-0 text-[13.5px] leading-[1.5]">{t("confirm")}</p>
          {failed ? (
            <p role="alert" className="text-warn m-0 flex items-center gap-1.5 text-[12.5px]">
              <Icon name="info" size={13} className="shrink-0" />
              {t("failed")}
            </p>
          ) : null}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void withdraw()}
              disabled={busy}
              className={cn(SMALL_BUTTON, "border-line-hi bg-text text-bg", focusRing)}
              data-testid="store-withdraw-yes"
            >
              {busy ? <Spinner size={14} /> : null}
              {t("confirmYes")}
            </button>
            <button
              type="button"
              onClick={() => setAsking(false)}
              disabled={busy}
              className={cn(SMALL_BUTTON, "border-line bg-transparent text-text", focusRing)}
            >
              {t("confirmNo")}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setAsking(true)}
          className={cn(LINK_CLASS, "self-start", focusRing)}
          data-testid="store-not-mine"
        >
          {t("notMine")}
        </button>
      )}
    </div>
  );
}
