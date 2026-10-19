"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { ApiError } from "@/lib/api";

import { checkDraft, uploadPhoto, type StreamItem } from "./api";
import { guardsOf, LABEL_ERRORS } from "./rules";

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

export const GUARD_TONE = { block: "text-red-text", warn: "text-warn-text" } as const;
