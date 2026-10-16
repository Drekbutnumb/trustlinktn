"use client";

/**
 * The composer's logic, one place for every box that writes in a conversation (the Messages page,
 * the order page's message box): the draft, the photo, the label-word check a little after typing
 * stops, the hints (`guardsOf`), sending (the photo uploaded first), and what the server answered
 * (a label word held back, a closed conversation, any other refusal in words).
 */
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { ApiError } from "@/lib/api";

import { checkDraft, uploadPhoto, type StreamItem } from "./api";
import { guardsOf, LABEL_ERRORS } from "./rules";

/** How long after the last key the draft is checked for label words. */
const CHECK_DELAY_MS = 400;

export interface ComposerBody {
  body?: string;
  media_id?: string;
}

export function useComposer({
  side,
  deliver,
  onSent,
}: {
  side: "buyer" | "store";
  /** Sends one message (the box may open the conversation first); resolves with its stream item. */
  deliver: (body: ComposerBody) => Promise<StreamItem>;
  onSent: (item: StreamItem) => void;
}) {
  const t = useTranslations("messages");
  const errors = useTranslations("errors.codes");
  const [draft, setDraft] = useState("");
  const [file, setFile] = useState<{ file: File; url: string } | null>(null);
  const [labels, setLabels] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);

  // label words: the community's check, a little after typing stops (a hint; the server decides)
  useEffect(() => {
    const text = draft.trim();
    const c = new AbortController();
    const timer = window.setTimeout(() => {
      if (!text) return setLabels(false);
      checkDraft(text, c.signal).then(
        (r) => setLabels((r.label_words ?? []).length > 0),
        () => undefined,
      );
    }, CHECK_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      c.abort();
    };
  }, [draft]);

  const guards = guardsOf(draft, side, labels);
  const canSend = (draft.trim().length > 0 || !!file) && !labels && !sending && !closed;

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    setError(null);
    // What is typed while the message travels stays in the box.
    const text = draft;
    const photo = file;
    try {
      const media = photo ? await uploadPhoto(photo.file) : null;
      const item = await deliver({ body: text.trim() || undefined, media_id: media?.id });
      setDraft((d) => (d === text ? "" : d));
      setFile((p) => (p === photo ? null : p));
      onSent(item);
    } catch (e) {
      if (e instanceof ApiError && e.is(...LABEL_ERRORS)) setLabels(true);
      else {
        // closed meanwhile (the order ended a while ago): nothing more can be sent here
        if (e instanceof ApiError && e.is("conversation_closed")) setClosed(true);
        setError(
          e instanceof ApiError && errors.has(e.code as never)
            ? errors(e.code as never)
            : t("composer.failed"),
        );
      }
    } finally {
      setSending(false);
    }
  };

  return { draft, setDraft, file, setFile, guards, canSend, sending, error, closed, send };
}

/** The colour of a hint: a held-back word in red, a warning in amber. */
export const GUARD_TONE = { block: "text-red-text", warn: "text-warn-text" } as const;
