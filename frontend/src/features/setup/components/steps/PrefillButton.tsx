"use client";

/**
 * "Remplir depuis ma page Instagram (phrase, catégorie, hashtags)" (drawing start-desktop,
 * `fillFromPage`, the dashed `tk-proof` button at the top of "L'enseigne"; build map STO-8).
 * Pressed, it reads what the store's page says and fills the line, the categories, the hashtags
 * (and the logo while there is none): "Rempli depuis votre page Instagram ✓ : vérifiez et
 * corrigez". Nothing is saved until "Enregistrer"; "Annuler" puts the form back. Under it, the
 * facts of the proposal: the reading's date, what was taken out of the line, the hashtags left out.
 * Never shown to a store born here (no page elsewhere).
 */
import { useFormatter, useTranslations } from "next-intl";

import { Icon, Spinner } from "@/components/ui";
import { cn } from "@/lib/utils";

import { noteClass } from "./parts";
import { removedOf, unreadReason } from "../../prefill";
import type { PrefillProps, StoreSetup } from "../../types";
import { usePlatformName } from "../window/bits";

const actionClass = cn(
  "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-tile px-3.5 font-sans text-[13px] font-bold",
  "transition-colors duration-200 ease-[ease] disabled:cursor-default disabled:opacity-70",
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red",
);

export function PrefillButton({ store, prefill }: { store: StoreSetup; prefill: PrefillProps }) {
  const t = useTranslations("setup.steps.prefill");
  const platform = usePlatformName(store.profile?.platform);
  const { state } = prefill;
  const filled = state.status === "proposed" || state.status === "kept";
  const busy = state.status === "loading" || (state.status === "proposed" && state.keeping);

  const label =
    state.status === "loading"
      ? t("loading", { platform })
      : state.status === "proposed"
        ? t("filled", { platform })
        : state.status === "kept"
          ? t("kept", { platform })
          : t("fill", { platform });

  return (
    <div data-slot="prefill" data-state={state.status}>
      <button
        type="button"
        onClick={prefill.onFill}
        disabled={busy}
        aria-pressed={filled}
        aria-busy={busy || undefined}
        data-testid="prefill-button"
        className={cn(
          // the drawing's `tk-proof` at 48 px; a long label (Arabic, a phone) wraps instead of overflowing
          "flex min-h-12 w-full cursor-pointer items-center justify-center gap-1.5 rounded-strip border-[1.5px] border-dashed border-line-hi bg-transparent px-3 py-2 text-center font-sans text-[12px] font-bold text-muted",
          "transition-[border-color,background-color,color] duration-200 ease-[ease] disabled:cursor-default",
          "aria-pressed:border-solid aria-pressed:border-green aria-pressed:bg-[color-mix(in_srgb,var(--green)_10%,transparent)] aria-pressed:text-text",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red",
        )}
      >
        {state.status === "loading" ? (
          <Spinner size={14} />
        ) : (
          <Icon name="sparkles" size={16} strokeWidth={2.1} />
        )}
        <span>{label}</span>
      </button>
      <div role="status" aria-live="polite" data-testid="prefill-note">
        <PrefillNote prefill={prefill} platform={platform} />
      </div>
    </div>
  );
}

function PrefillNote({ prefill, platform }: { prefill: PrefillProps; platform: string }) {
  const t = useTranslations("setup.steps.prefill");
  const format = useFormatter();
  const { state } = prefill;

  if (state.status === "reading") {
    return <p className={cn(noteClass, "m-0 mt-1.5")}>{t("reading", { platform })}</p>;
  }
  if (state.status === "unavailable") {
    const why = unreadReason(state.lastResult);
    return (
      <p className="m-0 mt-1.5 text-[12.5px] leading-[1.45] text-warn-text">
        {t("unavailable", { platform })} {why ? t(`why.${why}`) : null}
      </p>
    );
  }
  if (state.status === "empty") {
    return <p className={cn(noteClass, "m-0 mt-1.5")}>{t("empty", { platform })}</p>;
  }
  if (state.status === "error") {
    return (
      <p role="alert" className="m-0 mt-1.5 text-[12.5px] font-semibold text-red-text">
        {state.code === "not_saved" ? t("notSaved") : t("error")}
      </p>
    );
  }
  if (state.status !== "proposed") return null;

  const { proposal, keeping } = state;
  const removed = removedOf(proposal);
  const leftOut = proposal.hashtags?.left_out ?? 0;
  const date = proposal.snapshot_at
    ? format.dateTime(new Date(proposal.snapshot_at), { dateStyle: "medium" })
    : null;

  return (
    <div data-slot="prefill-proposal" className="mt-2">
      <p className={cn(noteClass, "m-0")}>
        {date ? t("readOn", { date }) : null} {t("notSavedYet")}
        {proposal.refreshing ? ` ${t("refreshing")}` : null}
      </p>
      {removed.length > 0 ? (
        <p className={cn(noteClass, "m-0")} data-slot="prefill-removed">
          {t("removedLine", {
            list: format.list(removed.map((code) => t(`removed.${code}`))),
          })}
        </p>
      ) : null}
      {leftOut > 0 ? (
        <p className={cn(noteClass, "m-0")}>{t("tagsLeftOut", { count: leftOut })}</p>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={prefill.onKeep}
          disabled={keeping}
          aria-busy={keeping || undefined}
          data-testid="prefill-keep"
          className={cn(actionClass, "border-0 bg-red text-white")}
        >
          {keeping ? <Spinner size={12} /> : <Icon name="check" size={13} strokeWidth={2.6} />}
          {t("keep")}
        </button>
        <button
          type="button"
          onClick={prefill.onUndo}
          disabled={keeping}
          data-testid="prefill-undo"
          className={cn(
            actionClass,
            "border border-line-hi bg-transparent text-text hover:bg-panel2",
          )}
        >
          {t("undo")}
        </button>
      </div>
    </div>
  );
}
