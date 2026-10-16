"use client";

import { Video } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

import { Link } from "@/i18n";
import { ROUTES } from "@/lib/routes";

import { orderProofs, type Purchase, type Side } from "../api";
import { KeepDialog } from "./KeepDialog";
import { FileThumb, Kicker } from "./parts";
import { useProofsReference } from "../hooks/useProofsReference";
import { packingAllowed } from "../rules";
import { RecorderDialog } from "./Recorder";

const LINK =
  "h-8 border-0 bg-transparent p-0 text-[13px] font-bold text-text hover:underline disabled:opacity-50";

/**
 * "Mes preuves" on one order (the order page's right column): what is kept for it, "Garder une
 * preuve" (files kept with the order), "Filmer le déballage" (the buyer) or "Filmer l'emballage"
 * (the store, while the order is packed). Private to the account: the other side never sees it.
 */
export function OrderProofs({
  orderId,
  side,
  status,
}: {
  orderId: string;
  side: Side;
  /** The order's status (a store films its packing in `packing_order_states` only). */
  status: string;
}) {
  const t = useTranslations("proofs.order");
  const ref = useProofsReference();
  const [purchase, setPurchase] = useState<Purchase | null>(null);
  const [round, setRound] = useState(0);
  const [keeping, setKeeping] = useState(false);
  const [filming, setFilming] = useState(false);
  const reload = useCallback(() => setRound((n) => n + 1), []);

  useEffect(() => {
    const c = new AbortController();
    orderProofs(orderId, side, c.signal).then(
      (out) => setPurchase(out.purchase ?? null),
      () => undefined,
    );
    return () => c.abort();
  }, [orderId, side, round]);

  const purpose = side === "store" ? "packing" : "unboxing";
  const states = ref?.packing_order_states ?? [];
  const canFilm = side === "buyer" || packingAllowed(status, states);
  const files = purchase?.files ?? [];

  return (
    <section className="px-1" data-testid="order-proofs">
      <Kicker>{t("k")}</Kicker>
      <p className="m-0 mt-[9px] text-[12.5px] leading-normal text-muted">
        {files.length
          ? t("kept", { n: files.length })
          : t(side === "store" ? "leadStore" : "leadBuyer")}
      </p>
      {files.length ? (
        <ul className="m-0 mt-2 flex list-none gap-1.5 p-0">
          {files.slice(0, 4).map((f) => (
            <li key={f.id}>
              <FileThumb file={f} className="size-12 rounded-sm" />
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
        <button
          type="button"
          onClick={() => setKeeping(true)}
          className={LINK}
          data-testid="order-keep-proof"
        >
          {t("keep")}
        </button>
        {canFilm ? (
          <button
            type="button"
            onClick={() => setFilming(true)}
            className={`${LINK} inline-flex items-center gap-1.5`}
            data-testid="order-film"
          >
            <Video size={14} strokeWidth={2.2} aria-hidden="true" />
            {t(side === "store" ? "filmPacking" : "filmUnboxing")}
          </button>
        ) : null}
        <Link href={ROUTES.proofs} className="text-[13px] font-bold text-text hover:underline">
          {t("see")} ›
        </Link>
      </div>
      <KeepDialog
        open={keeping}
        onOpenChange={setKeeping}
        target={{ orderId, side }}
        onKept={(p) => setPurchase(p)}
      />
      <RecorderDialog
        open={filming}
        onOpenChange={setFilming}
        target={{ purpose, orderId }}
        onDone={reload}
      />
    </section>
  );
}
