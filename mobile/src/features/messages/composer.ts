/**
 * The composer's logic, one place for every box that writes in a conversation (the website's
 * `composer.ts`, on the phone: the conversation's composer and the order page's message box): the
 * draft, the photo, the label-word check a little after typing stops (`POST /content-check`), the
 * hints (the website's `guardsOf`), sending (the photo uploaded first), and what the server
 * answered (a label word held back, a closed conversation, any other refusal in words).
 */
import { useEffect, useState } from "react";

import { ApiError, type PickedAsset } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";

import { checkDraft, uploadPickedPhoto, type StreamItem } from "./api";
import { CHECK_DEBOUNCE_MS } from "./data";
import { canSendDraft, isLabelRefusal } from "./logic";
import { guardsOf } from "./web/rules";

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
  const [photo, setPhoto] = useState<PickedAsset | null>(null);
  const [labels, setLabels] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);

  // label words: the community's check, a little after typing stops (a hint; the server decides)
  useEffect(() => {
    const text = draft.trim();
    const c = new AbortController();
    const timer = setTimeout(() => {
      if (!text) return setLabels(false);
      checkDraft(text, c.signal).then(
        (r) => setLabels((r.label_words ?? []).length > 0),
        () => undefined,
      );
    }, CHECK_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [draft]);

  const guards = guardsOf(draft, side, labels);
  const canSend = canSendDraft(draft, !!photo, labels, sending, closed);

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    setError(null);
    // what is typed while the message travels stays in the box
    const text = draft;
    const picked = photo;
    try {
      const media = picked ? await uploadPickedPhoto(picked) : null;
      const item = await deliver({ body: text.trim() || undefined, media_id: media?.id });
      setDraft((d) => (d === text ? "" : d));
      setPhoto((p) => (p === picked ? null : p));
      onSent(item);
    } catch (e) {
      if (e instanceof ApiError && isLabelRefusal(e.code)) setLabels(true);
      else {
        // closed meanwhile (the order ended a while ago): nothing more can be sent here
        if (e instanceof ApiError && e.code === "conversation_closed") setClosed(true);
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

  return {
    draft,
    setDraft,
    photo,
    setPhoto,
    guards,
    canSend,
    sending,
    error,
    setError,
    closed,
    send,
  };
}
