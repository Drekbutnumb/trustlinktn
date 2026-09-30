"use client";

import { X } from "lucide-react";
import { motion, useIsPresent } from "motion/react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, type KeyboardEvent } from "react";

import { LogoMark } from "@/components/brand";
import { EASE_OUT, usePrefersReducedMotion } from "@/components/motion";
import { useFocusTrap, useMediaQuery, useScrollLock } from "@/components/ui";
import { cn, focusRing } from "@/lib/utils";

import { AssistantComposer } from "./AssistantComposer";
import { AssistantMessages } from "./AssistantMessages";
import type { AssistantChat } from "../hooks/useAssistantChat";

export interface AssistantPanelProps {
  id: string;
  chat: AssistantChat;
  onClose: () => void;
  /**
   * Called when the panel opens, with the element that had the focus just before the
   * composer took it (the round button, or the Menu button on phones): where the focus may
   * go back when the panel closes. `null` when nothing had the focus.
   */
  onOpenedFrom?: (opener: HTMLElement | null) => void;
}

/**
 * Where the panel is a bottom sheet behind a scrim: below Tailwind's `md` (the `max-md:`
 * classes of the panel; Tailwind writes the same `width < 48rem`). There the sheet is modal.
 */
export const ASSISTANT_SHEET_QUERY = "(width < 48rem)";

/** The composer's field, when it can take the focus (it is disabled while the module is off). */
const COMPOSER_FIELD = "[data-slot='assistant-composer'] input:not([disabled])";

/**
 * The small glass panel above the button (360px, `--r-xl`, `--shadow-lg`, top hairline
 * like the cards). On phones (below `md`, where there is no round button and the menu
 * sheet opens the panel) it becomes a full-width bottom sheet behind a scrim.
 * Escape or the X closes it; rendered inside `AnimatePresence`.
 *
 * Two behaviours, one element:
 * - from `md` up: a non-modal dialog (the page stays usable next to the panel);
 * - below `md` (the sheet): a modal dialog, because the scrim covers the page. It runs on
 *   the shared overlay core of `Dialog` / `Sheet` (`useFocusTrap` + `useScrollLock` from
 *   `@/components/ui`): `aria-modal`, Tab / Shift+Tab stay inside, the page behind does not
 *   scroll. It takes the hooks and not `ModalLayer` so the panel is one element at every
 *   width: nothing is remounted when the width crosses `md` (a phone turned on its side),
 *   the thread and the text being typed stay.
 *
 * Escape is handled twice on purpose: on the panel (the focus is inside it) and on the
 * document (the focus is elsewhere: on `<body>` after a click on a control that changed,
 * or on the page behind, when the dialog is not modal). The document listener yields to
 * another modal layer above the panel (a sheet or a dialog closes itself and marks the
 * event handled) and to the panel's own handler, so one Escape closes one thing.
 */
export function AssistantPanel({ id, chat, onClose, onOpenedFrom }: AssistantPanelProps) {
  const t = useTranslations("assistant");
  const reduced = usePrefersReducedMotion();
  const titleId = useId();
  const layerId = useId();
  const transition = reduced ? { duration: 0 } : { duration: 0.25, ease: EASE_OUT };
  const panelRef = useRef<HTMLElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const sheet = useMediaQuery(ASSISTANT_SHEET_QUERY);
  // False while the exit animation runs: the trap and the scroll lock are released at once.
  const isPresent = useIsPresent();
  const modal = sheet && isPresent;

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  const composerField = useCallback(
    () => panelRef.current?.querySelector<HTMLElement>(COMPOSER_FIELD) ?? null,
    [],
  );
  useScrollLock(modal);
  // The focus is given back by hand (below): when the trap starts, the composer already
  // holds the focus, so the trap cannot know the opener.
  useFocusTrap(panelRef, modal, layerId, { initialFocus: composerField, returnFocus: false });

  // Closing the sheet: the bubble gives the focus back to the opener while the trap is still
  // on, and the trap pulls it back in. The trap is off now (its cleanup ran first): do it
  // for good.
  useEffect(() => {
    if (isPresent || !sheet) return;
    const opener = openerRef.current;
    if (opener?.isConnected) opener.focus();
  }, [isPresent, sheet]);

  useEffect(() => {
    const onDocumentKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // The sheet is itself `aria-modal`: only another modal layer takes the key.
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

  // `document.activeElement` is read directly (not a focus event's `relatedTarget`): it is
  // right even when the window itself is not focused and no focus event fires. An element of
  // the panel itself is not an opener (React's development double mount runs the composer's
  // effect twice: the second time the field already has the focus).
  const onBeforeAutoFocus = (previous: Element | null) => {
    if (previous?.closest("[data-slot='assistant-panel']")) return;
    const opener = previous instanceof HTMLElement && previous !== document.body ? previous : null;
    openerRef.current = opener;
    onOpenedFrom?.(opener);
  };

  return (
    <>
      <motion.div
        aria-hidden="true"
        data-slot="assistant-scrim"
        className="fixed inset-0 z-[6] bg-black/40 md:hidden"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={transition}
        onClick={onClose}
      />
      <motion.section
        ref={panelRef}
        id={id}
        role="dialog"
        aria-modal={sheet ? "true" : undefined}
        aria-labelledby={titleId}
        data-slot="assistant-panel"
        onKeyDown={onKeyDown}
        className={cn(
          "fixed z-[7] flex flex-col overflow-hidden border border-line bg-panel text-text shadow-lg tl-glass",
          "before:pointer-events-none before:absolute before:inset-x-[14px] before:top-0 before:h-px before:rounded-[1px] before:bg-[linear-gradient(90deg,transparent,var(--hi),transparent)]",
          // Above the round button, which itself moves up over the tab bar below `xl`.
          "md:end-7 md:bottom-[calc(90px+var(--assistant-offset,0px))] md:max-h-[min(640px,calc(100dvh-120px-var(--assistant-offset,0px)))] md:w-[360px] md:rounded-(--r-xl)",
          "max-md:inset-x-0 max-md:bottom-0 max-md:max-h-[85dvh] max-md:rounded-t-(--r-xl) max-md:pb-[env(safe-area-inset-bottom,0px)]",
        )}
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.98 }}
        transition={transition}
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
              // 32px as drawn; an invisible hit zone makes it a 44px touch target in the sheet.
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
      </motion.section>
    </>
  );
}
