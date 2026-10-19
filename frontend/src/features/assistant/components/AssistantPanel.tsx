"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, type KeyboardEvent } from "react";

import { LogoMark } from "@/components/brand";
import { useFocusTrap, useMediaQuery, useScrollLock } from "@/components/ui";
import { cn, focusRing } from "@/lib/utils";

import { AssistantComposer } from "./AssistantComposer";
import { AssistantMessages } from "./AssistantMessages";
import type { AssistantChat } from "../hooks/useAssistantChat";

export interface AssistantPanelProps {
  id: string;
  present?: boolean;
  chat: AssistantChat;
  onClose: () => void;
  onOpenedFrom?: (opener: HTMLElement | null) => void;
}

export const ASSISTANT_SHEET_QUERY = "(width < 48rem)";

const COMPOSER_FIELD = "[data-slot='assistant-composer'] input:not([disabled])";

export function AssistantPanel({
  id,
  present = true,
  chat,
  onClose,
  onOpenedFrom,
}: AssistantPanelProps) {
  const t = useTranslations("assistant");
  const titleId = useId();
  const layerId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const sheet = useMediaQuery(ASSISTANT_SHEET_QUERY);
  const isPresent = present;
  const modal = sheet && isPresent;

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  const composerField = useCallback(
    () => panelRef.current?.querySelector<HTMLElement>(COMPOSER_FIELD) ?? null,
    [],
  );
  useScrollLock(modal);
  useFocusTrap(panelRef, modal, layerId, { initialFocus: composerField, returnFocus: false });

  useEffect(() => {
    if (isPresent || !sheet) return;
    const opener = openerRef.current;
    if (opener?.isConnected) opener.focus();
  }, [isPresent, sheet]);

  useEffect(() => {
    const onDocumentKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const panel = panelRef.current;
      const layers = Array.from(document.querySelectorAll('[aria-modal="true"]'));
      if (layers.some((layer) => layer !== panel)) return;
      onCloseRef.current();
    };
    document.addEventListener("keydown", onDocumentKeyDown);
    return () => document.removeEventListener("keydown", onDocumentKeyDown);
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  };

  const onBeforeAutoFocus = (previous: Element | null) => {
    if (previous?.closest("[data-slot='assistant-panel']")) return;
    const opener = previous instanceof HTMLElement && previous !== document.body ? previous : null;
    openerRef.current = opener;
    onOpenedFrom?.(opener);
  };

  return (
    <>
      <div
        aria-hidden="true"
        data-slot="assistant-scrim"
        className="fixed inset-0 z-[6] bg-black/40 tl-backdrop md:hidden"
        onClick={onClose}
      />
      <section
        ref={panelRef}
        id={id}
        role="dialog"
        aria-modal={sheet ? "true" : undefined}
        aria-labelledby={titleId}
        data-slot="assistant-panel"
        onKeyDown={onKeyDown}
        className={cn(
          "fixed z-[7] flex tl-popover flex-col overflow-clip border border-line bg-panel text-text shadow-lg tl-glass tl-origin-bottom-end max-md:tl-sheet",
          "before:pointer-events-none before:absolute before:inset-x-[14px] before:top-0 before:h-px before:rounded-[1px] before:bg-[linear-gradient(90deg,transparent,var(--hi),transparent)]",
          "md:end-7 md:bottom-[calc(90px+var(--assistant-offset,0px))] md:max-h-[min(640px,calc(100dvh-120px-var(--assistant-offset,0px)))] md:w-[360px] md:rounded-(--r-xl)",
          "max-md:inset-x-0 max-md:bottom-0 max-md:max-h-[85dvh] max-md:rounded-t-(--r-xl) max-md:pb-[env(safe-area-inset-bottom,0px)]",
        )}
      >
        <header className="flex shrink-0 items-center gap-2.5 border-b border-line2 px-4 py-3">
          <LogoMark size={22} strokeWidth={2.8} />
          <h2 id={titleId} className="m-0 flex-1 font-display text-[15px] leading-none font-bold">
            {t("title")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("close")}
            title={t("close")}
            className={cn(
              "inline-flex size-8 cursor-pointer items-center justify-center rounded-(--r-sm) text-muted transition-colors duration-200 hover:bg-panel2 hover:text-text",
              "relative max-md:before:absolute max-md:before:-inset-1.5",
              focusRing,
            )}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <AssistantMessages chat={chat} onNavigate={onClose} />

        <AssistantComposer
          disabled={!chat.available}
          sending={chat.status === "sending"}
          onSend={(text) => void chat.send(text)}
          onBeforeAutoFocus={onBeforeAutoFocus}
        />
      </section>
    </>
  );
}
