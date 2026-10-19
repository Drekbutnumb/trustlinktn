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
