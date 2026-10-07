"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Icon, Kbd, toast } from "@/components/ui";

import { addNote, type ClaimCase } from "../api";
import { splitEntries, TEXT_LIMITS, textValid } from "../data";
import { useErrorText } from "../hooks";
import { CopyId, ErrorLine, Panel, Section, When } from "./bits";

/** The staff notes (never shown to the parties), oldest first, and the box to add one (key N). */
export function NotesPart({
  c,
  inputRef,
  onAdded,
}: {
  c: ClaimCase;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  onAdded: () => void;
}) {
  const t = useTranslations("modClaims");
  const errorText = useErrorText();
  const { notes } = splitEntries(c);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = textValid("note", text);
  const send = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await addNote(c.claim.id, text.trim());
      setText("");
      toast.success(t("facts.note"));
      onAdded();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section
      id="notes"
      icon="pencil"
      title={t("parts.notes")}
      aside={<span className="font-mono text-[11px] text-muted">{notes.length}</span>}
    >
      <Panel className="p-4" data-testid="mod-claim-notes">
        <p className="m-0 flex items-start gap-2 text-[12px] text-muted">
          <Icon name="lock" size={12} className="mt-0.5 shrink-0" />
          {t("notes.private")}
        </p>
        {notes.length ? (
          <ol className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
            {notes.map((n) => (
              <li
                key={n.id}
                className="rounded-lg border border-line2 bg-panel2 px-3 py-2"
                data-testid="mod-claim-note"
              >
                <p className="m-0 text-[13px] [overflow-wrap:anywhere] whitespace-pre-wrap">
                  {n.text}
                </p>
                <p className="m-0 mt-1 flex items-center gap-2 text-[11px] text-faint">
                  <When at={n.created_at} className="text-faint" />
                  <CopyId id={n.id} />
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="m-0 mt-3 text-[13px] text-muted">{t("notes.none")}</p>
        )}
        <div className="mt-3">
          <textarea
            ref={inputRef}
            rows={3}
            value={text}
            maxLength={TEXT_LIMITS.note.max}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                void send();
              }
              if (e.key === "Escape") e.currentTarget.blur();
            }}
            placeholder={t("notes.placeholder")}
            aria-label={t("notes.aria")}
            className="w-full rounded-md border border-line bg-input px-3 py-2 text-[13px] text-text placeholder:text-muted"
            data-testid="mod-claim-note-input"
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={!valid}
              loading={busy}
              onClick={() => void send()}
              data-testid="mod-claim-note-add"
            >
              {t("notes.add")}
            </Button>
            <span className="inline-flex items-center gap-1 text-[11px] text-faint">
              <Kbd>N</Kbd> {t("notes.focus")} · <Kbd>Ctrl</Kbd>
              <Kbd>↵</Kbd> {t("notes.send")}
            </span>
            <span className="flex-1" />
            <span className="font-mono text-[10.5px] text-faint">
              {text.trim().length}/{TEXT_LIMITS.note.max}
            </span>
          </div>
          {error ? <ErrorLine className="mt-2" text={error} /> : null}
        </div>
      </Panel>
    </Section>
  );
}
