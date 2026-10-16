"use client";

import { Video } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { usePresence } from "@/components/motion";
import { Icon, WindowBackdrop } from "@/components/ui";

import { RecorderPanel } from "./Recorder";

/**
 * "Filmer l'emballage" in "Ma boutique › Commandes", pack mode (beside "Photo avant l'envoi"). The
 * pack mode covers the page, so the recorder opens in a layer above it (not a window under it).
 * The video stays private with the order, ready for a dispute.
 */
export function PackRecorder({ orderId, reference }: { orderId: string; reference: string }) {
  const t = useTranslations("proofs.pack");
  const [open, setOpen] = useState(false);
  const layer = usePresence(open);
  const [kept, setKept] = useState(false);
  const busy = useRef(false);
  const close = () => {
    if (!busy.current) setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy.current) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md border border-line-hi bg-transparent px-3 text-[13.5px] font-bold text-text"
        data-testid="pack-film"
      >
        <Video size={15} strokeWidth={2.2} aria-hidden="true" />
        {kept ? t("kept") : t("film")}
      </button>
      {layer.mounted ? (
        <div
          {...layer.props}
          className="fixed inset-0 z-80 grid place-items-center overflow-y-auto p-4"
        >
          <WindowBackdrop className="fixed bg-bg/80" />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("aria", { ref: reference })}
            className="relative w-full max-w-[560px] rounded-xl border border-line-hi bg-panel p-5 shadow-lg tl-win"
            data-testid="pack-recorder"
          >
            <div className="mb-3 flex items-center gap-3">
              <p className="m-0 flex-1 font-display text-[20px] font-bold">
                {t("title", { ref: reference })}
              </p>
              <button
                type="button"
                onClick={close}
                aria-label={t("close")}
                title={t("close")}
                className="grid size-9 place-items-center rounded-sm text-muted hover:bg-panel2 hover:text-text"
              >
                <Icon name="close" size={14} strokeWidth={2.6} />
              </button>
            </div>
            <RecorderPanel
              target={{ purpose: "packing", orderId }}
              onDone={() => setKept(true)}
              onClose={close}
              onBusy={(b) => {
                busy.current = b;
              }}
            />
          </div>
        </div>
      ) : null}
    </>
  );
}
