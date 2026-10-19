"use client";

import { SendHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { Button, Input } from "@/components/ui";

import { ASSISTANT_MESSAGE_MAX } from "../api";

export interface AssistantComposerProps {
  disabled?: boolean;
  sending?: boolean;
  onSend: (text: string) => void;
  onBeforeAutoFocus?: (previous: Element | null) => void;
}

export function AssistantComposer({
  disabled = false,
  sending = false,
  onSend,
  onBeforeAutoFocus,
}: AssistantComposerProps) {
  const t = useTranslations("assistant");
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const canSend = !disabled && !sending && text.trim().length > 0;
  const onBeforeAutoFocusRef = useRef(onBeforeAutoFocus);

  useEffect(() => {
    onBeforeAutoFocusRef.current?.(document.activeElement);
    inputRef.current?.focus();
  }, []);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSend) return;
    const value = text;
    setText("");
    onSend(value);
    inputRef.current?.focus();
  };

  return (
    <form
      onSubmit={submit}
      data-slot="assistant-composer"
      className="flex shrink-0 items-center gap-2 border-t border-line2 px-3 py-3"
    >
      <Input
        ref={inputRef}
        name="message"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={t("placeholder")}
        aria-label={t("placeholder")}
        maxLength={ASSISTANT_MESSAGE_MAX}
        autoComplete="off"
        enterKeyHint="send"
        disabled={disabled}
      />
      <Button
        type="submit"
        size="icon"
        aria-label={t("send")}
        disabled={!canSend}
        loading={sending}
        className="shrink-0"
      >
        {sending ? null : (
          <SendHorizontal size={18} aria-hidden="true" className="rtl:-scale-x-100" />
        )}
      </Button>
    </form>
  );
}
