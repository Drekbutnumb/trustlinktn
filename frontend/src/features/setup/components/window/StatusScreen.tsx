"use client";

/**
 * The states the drawing shows on the page's hero, shown in the window too with the same words
 * (start-desktop `tape`): a screenshot with a moderator (`review`), a page already verified by
 * someone else (`taken`); and the two that need a new code: a moderator's refusal with its reason
 * (`refused`), a code past its 48 h or not there yet (`renew`, `start`).
 */
import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import type { CSSVarStyle } from "@/lib/css-vars";

import { RefusalAppeal } from "../RefusalAppeal";
import { STATUS_STEPS, WINDOW_ICONS } from "./data";

export type StatusView = "review" | "taken" | "refused" | "renew" | "start";

export interface StatusScreenProps {
  view: StatusView;
  /** A moderator's reason (`refused_reason`). */
  reason?: string | null;
  /** The refused verification (`challenge_id`): "Faire appel" under the reason. */
  challengeId?: string | null;
  onPage?: boolean;
}

export function StatusScreen({
  view,
  reason,
  challengeId = null,
  onPage = false,
}: StatusScreenProps) {
  const t = useTranslations("setup.window");

  if (view === "review" || view === "taken") {
    const tone: CSSVarStyle = {
      "--tc": view === "review" ? "var(--step-blue)" : "var(--warn-text)",
    };
    const pageReview = view === "review" && onPage;
    return (
      <div data-screen={view} data-on-page={pageReview ? "" : undefined} style={tone}>
        <p className="m-0 max-w-[580px] text-[15px] leading-[1.6] text-muted">
          {pageReview ? t("review.textPage") : t(`${view}.text`)}
        </p>
        <ol className="m-0 mt-5 grid list-none grid-cols-3 gap-2.5 p-0 max-sm:grid-cols-1">
          {STATUS_STEPS[pageReview ? "reviewPage" : view].map((step) => (
            <li
              key={step.id}
              className="flex flex-col gap-[3px] rounded-strip border border-line bg-input py-3 ps-3.5 pe-3"
            >
              <span
                aria-hidden="true"
                className="font-mono text-[11px] font-bold tracking-[.14em] text-(--tc)"
              >
                {step.mark}
              </span>
              <span className="text-[14px] font-bold">
                {t(`${view}.how.${step.id}.k` as "review.how.imported.k")}
              </span>
              <span className="text-[12.5px] leading-[1.4] text-muted">
                {t(`${view}.how.${step.id}.v` as "review.how.imported.v")}
              </span>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  const icon = view === "refused" ? WINDOW_ICONS.taken : WINDOW_ICONS.review;
  return (
    <div data-screen={view}>
      <div className="flex gap-3 rounded-strip border-[1.5px] border-dashed border-warn-text px-4 py-3.5">
        <span className="mt-0.5 flex text-warn-text">
          <Icon name={icon} size={18} strokeWidth={2.1} />
        </span>
        <span className="min-w-0 text-[14px] leading-[1.55]">
          {view === "refused" ? (
            <>
              {reason ? (
                <>
                  <strong data-slot="refused-reason">{t("refused.reason", { reason })}</strong>
                  <br />
                </>
              ) : null}
              <span className="text-muted">{t("refused.text")}</span>
            </>
          ) : (
            <>
              <strong>{t(`renew.${view}.strong`)}</strong>
              <br />
              <span className="text-muted">{t(`renew.${view}.text`)}</span>
            </>
          )}
        </span>
      </div>
      {view === "refused" ? (
        <div className="flex flex-wrap items-center gap-2">
          <RefusalAppeal challengeId={challengeId} place="window" />
        </div>
      ) : null}
    </div>
  );
}
