"use client";

/**
 * Step 4, "Un premier produit" (drawing `sp.is4`): "Créer mon premier produit" opens the product
 * window of "Ma boutique" (build map slice 6), or "Passer pour l'instant": the store may open after
 * the first three steps (user decision 2026-10-02). The step is done once a product is published
 * (or waits for a moderator); once skipped it says "passé" and the skip button goes.
 */
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Spinner } from "@/components/ui";
import { Link } from "@/i18n";
import { isApiError } from "@/lib/api";
import { dashboardHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { FieldError } from "./parts";
import { stepStateOf } from "./rules";
import type { SetupCardProps } from "./types";

export function ProductStep({ steps, onSkipProduct }: SetupCardProps) {
  const t = useTranslations("setup.steps.product");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const state = stepStateOf(steps, "first_product");

  async function skip() {
    setBusy(true);
    setError(null);
    try {
      await onSkipProduct();
    } catch (failure) {
      setError(isApiError(failure) ? failure.code : "network");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-slot="product-step">
      <p className="m-0 mb-3 text-[13.5px] leading-[1.55] text-muted">{t("text")}</p>
      {state !== "done" ? (
        <Link
          href={`${dashboardHref("products")}?product=new`}
          data-slot="create-product"
          className={cn(
            "me-2 mb-2 inline-flex h-11 items-center gap-2 rounded-tile bg-red px-4 font-sans text-[14px] font-bold text-white no-underline",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red",
          )}
        >
          {t("create")}
        </Link>
      ) : null}
      {state === "todo" ? (
        <button
          type="button"
          onClick={skip}
          disabled={busy}
          aria-busy={busy || undefined}
          data-slot="skip-product"
          className={cn(
            "inline-flex h-11 cursor-pointer items-center gap-2 rounded-tile border border-line-hi bg-transparent px-4 font-sans text-[14px] font-bold text-text",
            "transition-colors duration-200 ease-[ease] hover:bg-panel2 disabled:cursor-default disabled:opacity-70",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red",
          )}
        >
          {busy ? <Spinner size={14} /> : null}
          {t("skip")}
        </button>
      ) : null}
      <FieldError code={error} />
    </div>
  );
}
