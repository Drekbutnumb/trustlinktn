"use client";

/**
 * "Mise en route" (drawing start-desktop, the set-up part): the card that prepares a verified
 * store before it opens. The header ("MISE EN ROUTE", "n sur 4 : …", the line), the four steps
 * as an accordion (one open at a time: `openStep` / `onOpenStep`), each with its form, then the
 * "PEUT ATTENDRE" links.
 *
 * Controlled: the page owns the drafts and saves them; every change goes up through
 * `onDetailsChange(patch)` / `onDeliveryChange(next)`, and the page hands back `saving` and the
 * server's `errors` (field -> code). A step's "fait" comes from the server (`steps`), never from
 * the form: what the card says is what the store's page will show.
 */
import { useLocale, useTranslations } from "next-intl";
import { useId, type ReactNode } from "react";

import { Icon, Spinner } from "@/components/ui";
import { cn } from "@/lib/utils";

import { SETUP_STEPS } from "./data";
import { DeliveryStep } from "./DeliveryStep";
import { IdentityStep } from "./IdentityStep";
import { LaterLinks } from "./LaterLinks";
import { FieldError, kickerClass } from "./parts";
import { ProductStep } from "./ProductStep";
import { ReturnsStep } from "./ReturnsStep";
import { progressStage, stepStateOf } from "./rules";
import { StepItem } from "./StepItem";
import { useStepSummaries } from "./summaries";
import type { SetupCardProps, StepKey } from "./types";

/** The fields a step shows its own error for; any other refused field is said in the header. */
const SHOWN_FIELDS = new Set([
  "name",
  "tagline",
  "store_type",
  "categories",
  "hashtags",
  "has_shop",
  "shop_address",
  "shop_governorate",
  "shop_hours",
  "maps_url",
  "tint",
  "logo_media_id",
  "ships_from",
  "modes",
  "fee_plan",
  "flat_fee",
  "south_fee",
  "zones",
  "return_policy",
  "return_policy_text",
]);

export function SetupCard(props: SetupCardProps) {
  const { store, steps, openStep, onOpenStep, saving, errors } = props;
  const t = useTranslations("setup.steps");
  const locale = useLocale();
  const summaries = useStepSummaries(props, locale);
  const titleId = useId();

  const total = SETUP_STEPS.length;
  const done = SETUP_STEPS.filter((def) => stepStateOf(steps, def.key) !== "todo").length;
  const stage = progressStage(done, total);
  const otherError = Object.entries(errors).find(
    ([field, code]) => code && !SHOWN_FIELDS.has(field),
  );

  const bodies: Record<StepKey, ReactNode> = {
    identity: <IdentityStep {...props} />,
    delivery: <DeliveryStep {...props} />,
    returns: <ReturnsStep {...props} />,
    first_product: <ProductStep {...props} />,
  };

  return (
    <section
      aria-labelledby={titleId}
      data-slot="setup-card"
      className="overflow-hidden rounded-xl border border-line-hi bg-panel text-text [--sc:var(--step-amber)]"
    >
      <header className="relative px-[22px] py-[18px]">
        <div className="min-w-0 flex-1">
          <div
            className={cn(
              kickerClass,
              // the store's tint as text; on light, a touch darker so every tint reads (>= 4.5:1)
              "text-(--stx) light:text-[color-mix(in_srgb,var(--stx)_85%,var(--text))]",
            )}
          >
            {t("header.kicker")}
          </div>
          <h2
            id={titleId}
            data-slot="setup-title"
            data-done={done}
            className="m-0 mt-[3px] font-display text-[23px] font-bold tracking-[-0.02em]"
          >
            {stage === "ready" ? t("header.ready") : t("header.progress", { done, total, stage })}
          </h2>
          <p className="m-0 text-[13px] text-muted">{t("header.line")}</p>
          {/* a refused field no step shows (or no field: the network) */}
          <FieldError code={otherError?.[1]} />
        </div>
        <SaveStatus saving={saving} />
      </header>

      {SETUP_STEPS.map((def) => (
        <StepItem
          key={def.key}
          def={def}
          state={stepStateOf(steps, def.key)}
          summary={summaries[def.key]}
          open={openStep === def.key}
          onToggle={() => onOpenStep(openStep === def.key ? null : def.key)}
        >
          {bodies[def.key]}
        </StepItem>
      ))}

      <LaterLinks native={store.kind === "here"} />
    </section>
  );
}

/** The quiet saving line of the header ("Enregistrement…", "Enregistré", "Non enregistré"). */
function SaveStatus({ saving }: { saving: SetupCardProps["saving"] }) {
  const t = useTranslations("setup.steps.saving");
  return (
    <div
      role="status"
      aria-live="polite"
      data-slot="save-status"
      data-saving={saving}
      className="absolute end-[22px] top-4 text-[12px]"
    >
      {saving === "saving" ? (
        <span className="inline-flex items-center gap-1.5 text-faint">
          <Spinner size={12} />
          {t("saving")}
        </span>
      ) : null}
      {saving === "saved" ? (
        <span className="inline-flex items-center gap-1 text-faint">
          <Icon name="check" size={12} strokeWidth={2.6} />
          {t("saved")}
        </span>
      ) : null}
      {saving === "error" ? (
        <span className="font-semibold text-warn-text">{t("error")}</span>
      ) : null}
    </div>
  );
}
