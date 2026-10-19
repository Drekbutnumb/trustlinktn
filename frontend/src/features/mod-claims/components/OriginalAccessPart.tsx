"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { Button, Icon, toast } from "@/components/ui";
import { cn } from "@/lib/utils";

import { giveOriginalReason, type ClaimCase } from "../api";
import { ORIGINAL_NOTE_MAX, originalAccessView } from "../data";
import { useErrorText } from "../hooks";
import { Panel, When } from "./bits";

export function OriginalAccessPart({ c, onGiven }: { c: ClaimCase; onGiven: () => void }) {
  const t = useTranslations("modClaims.originals");
  const errorText = useErrorText();
  const noteId = useId();
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const view = originalAccessView(c.original_access);
  if (view.kind === "none" || view.kind === "auto") return null;
  const words = (code: string) =>
    t.has(`reasons.${code}` as "reasons.appeal") ? t(`reasons.${code}` as "reasons.appeal") : code;

  if (view.kind === "given") {
    return (
      <p
        className="m-0 flex flex-wrap items-center gap-1.5 rounded-md border border-line bg-panel2 px-3 py-2 text-[12.5px] text-muted"
        data-testid="mod-claim-originals-given"
      >
        <Icon name="eye" size={13} className="shrink-0" />
        {t("given", { reason: words(view.reason) })}
        {view.until ? (
          <>
            <span>·</span>
            {t("until")}
            <When at={view.until} />
          </>
        ) : null}
      </p>
    );
  }

  const submit = async () => {
    if (!reason) return;
    setBusy(true);
    try {
      await giveOriginalReason(c.claim.id, reason, note.trim() || null);
      toast.success(t("done"));
      onGiven();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel className="flex flex-col gap-3 p-4" data-testid="mod-claim-originals-gate">
      <div className="flex items-start gap-2.5">
        <Icon name="lock" size={16} className="mt-0.5 shrink-0 text-muted" />
        <div className="flex flex-col gap-1">
          <strong className="text-[14px]">{t("title")}</strong>
          <p className="m-0 text-[12.5px] leading-snug text-muted">{t("text")}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("reasonLabel")}>
        {view.reasons.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={reason === r}
            onClick={() => setReason(r)}
            className={cn(
              "h-7 rounded-full border px-2.5 text-[12px] font-semibold",
              reason === r
                ? "border-text bg-text text-bg"
                : "border-line bg-transparent text-text hover:bg-panel2",
            )}
            data-testid={`original-reason-${r}`}
          >
            {words(r)}
          </button>
        ))}
      </div>
      <label htmlFor={noteId} className="text-[12.5px] font-bold">
        {t("note")}
      </label>
      <input
        id={noteId}
        value={note}
        maxLength={ORIGINAL_NOTE_MAX}
        onChange={(e) => setNote(e.target.value)}
        placeholder={t("notePh")}
        className="h-9 rounded-md border border-line bg-input px-3 text-[13px] text-text placeholder:text-faint"
      />
      <Button
        size="sm"
        className="self-start"
        disabled={!reason || busy}
        onClick={() => void submit()}
        data-testid="mod-claim-originals-open"
      >
        <Icon name="eye" size={13} />
        {t("submit")}
      </Button>
    </Panel>
  );
}
