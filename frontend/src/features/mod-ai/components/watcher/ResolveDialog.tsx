"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { resolveAlert, type WatcherAlert } from "../../api";
import { NOTE_MAX, NOTE_MIN, RESOLVE_REASONS } from "../../data";
import { ConfirmDialog } from "../ConfirmDialog";
import { useKindTitle } from "../names";

/**
 * "Marquer comme traitée": what was done, written (a ready reason to start from, then edited). The
 * same finding is not raised again during the cooldown; the note stays in the alert's history.
 */
export function ResolveDialog({
  alert,
  onClose,
  onDone,
}: {
  alert: WatcherAlert | null;
  onClose: () => void;
  onDone: (alert: WatcherAlert) => void;
}) {
  return alert ? (
    <ResolveForm key={alert.id} alert={alert} onClose={onClose} onDone={onDone} />
  ) : null;
}

function ResolveForm({
  alert,
  onClose,
  onDone,
}: {
  alert: WatcherAlert;
  onClose: () => void;
  onDone: (alert: WatcherAlert) => void;
}) {
  const t = useTranslations("modAi.watcher");
  const reasons = useTranslations("modAi.watcher.reasons");
  const kindTitle = useKindTitle();
  const [note, setNote] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const valid = note.trim().length >= NOTE_MIN;

  const confirm = async () => {
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      const a = await resolveAlert(alert.id, note.trim());
      onDone(a);
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("resolveTitle", { kind: kindTitle(alert.kind) })}
      text={t("resolveText")}
      confirmLabel={t("resolveConfirm")}
      onConfirm={() => void confirm()}
      busy={busy}
      error={error}
      disabled={!valid}
      testId="ai-resolve-dialog"
    >
      <fieldset className="m-0 flex flex-wrap gap-1.5 border-0 p-0">
        <legend className="mb-1.5 text-[12.5px] font-bold">{t("readyReasons")}</legend>
        {RESOLVE_REASONS.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={picked === r}
            onClick={() => {
              setPicked(r);
              setNote(reasons(r));
            }}
            className={
              picked === r
                ? "h-8 rounded-full border border-text bg-text px-3 text-[12px] font-bold text-bg"
                : "h-8 rounded-full border border-line bg-transparent px-3 text-[12px] font-bold text-text hover:border-line-hi"
            }
            data-testid={`ai-reason-${r}`}
          >
            {reasons(`${r}Short` as "checkedShort")}
          </button>
        ))}
      </fieldset>
      <label className="flex flex-col gap-1.5">
        <span className="text-[12.5px] font-bold">{t("noteLabel")}</span>
        <textarea
          rows={4}
          maxLength={NOTE_MAX}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t("notePh")}
          className="w-full rounded-md border border-line bg-input px-3 py-2 text-[13.5px] leading-normal text-text"
          data-testid="ai-resolve-note"
          data-autofocus
        />
        <span className="flex justify-between text-[11.5px] text-faint">
          <span>{valid ? "" : t("noteMin", { n: NOTE_MIN })}</span>
          <span className="font-mono">
            {note.length} / {NOTE_MAX}
          </span>
        </span>
      </label>
    </ConfirmDialog>
  );
}
