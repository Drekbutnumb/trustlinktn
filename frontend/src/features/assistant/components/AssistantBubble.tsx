"use client";

import { AnimatePresence } from "motion/react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef } from "react";

import { usePathname } from "@/i18n/navigation";
import { assistantLanguage } from "@/lib/api";
import { useAuth } from "@/lib/auth";

import { AssistantLauncher } from "./AssistantLauncher";
import { AssistantPanel } from "./AssistantPanel";
import { assistantPanel, useAssistantPanel } from "../hooks/panelStore";
import { useAssistantChat } from "../hooks/useAssistantChat";

export interface AssistantBubbleProps {
  /** Extra classes for the round button (e.g. to move it above a phone tab bar). */
  className?: string;
}

/**
 * The discreet assistant of every page (api map 11.1): the round glass button
 * bottom-right and, when opened, the chat panel. Mount it once in the locale layout.
 *
 * Feature detection: the AI module is probed once per session before the button is
 * offered (`GET /ai/help/topics`, 404 = off, see `assistantModule`), so with AI off
 * nothing ever shows. If a later call answers 404 all the same, the button disappears
 * at once and the panel, if open, says so until it is closed.
 * The greeting lives only inside the panel: the button itself carries no sentence.
 *
 * Phones (below `md`) have no round button (see `AssistantLauncher`): the panel is opened
 * from the menu sheet by `AssistantMenuEntry`, which is why the open state lives in the
 * shared `assistantPanel` store and not in this component. When the panel closes, the
 * focus goes back to the round button, or, when it is not displayed, to the element that
 * had the focus just before the panel took it (the Menu button, to which the closing sheet
 * returns the focus).
 */
export function AssistantBubble({ className }: AssistantBubbleProps) {
  const t = useTranslations("assistant");
  const locale = useLocale();
  const pathname = usePathname();
  const { isSignedIn } = useAuth();
  // The page's locale when the assistant speaks it; otherwise `null` and the backend picks
  // (the account's language or the message's), so a new app locale needs no change here.
  const language = assistantLanguage(locale);
  const chat = useAssistantChat({ pathname, language, canRestore: isSignedIn });
  const { open } = useAssistantPanel();
  const launcherRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const panelId = useId();

  // The menu entry only shows while the assistant can really be opened from here.
  useEffect(() => {
    assistantPanel.setOffered(chat.available);
  }, [chat.available]);
  useEffect(() => assistantPanel.reset, []);

  // Whoever opened the panel (the round button or the menu entry), an earlier thread of
  // this tab is restored once. `restore` changes identity with the chat state, so the
  // latest one is read from a ref: the effect must run on opening only.
  const restoreRef = useRef(chat.restore);
  useEffect(() => {
    restoreRef.current = chat.restore;
  });
  useEffect(() => {
    if (open) void restoreRef.current();
  }, [open]);

  const rememberOpener = useCallback((opener: HTMLElement | null) => {
    openerRef.current = opener;
  }, []);

  const openPanel = () => assistantPanel.setOpen(true);
  const closePanel = () => {
    assistantPanel.setOpen(false);
    const launcher = launcherRef.current;
    launcher?.focus();
    if (launcher && document.activeElement === launcher) return;
    // No round button on screen (phones, or the module went off): back to the opener.
    const opener = openerRef.current;
    if (opener?.isConnected) opener.focus();
  };

  if (!chat.available && !open) return null;

  return (
    <>
      {chat.available ? (
        <AssistantLauncher
          ref={launcherRef}
          label={t("button")}
          expanded={open}
          controls={panelId}
          onClick={open ? closePanel : openPanel}
          className={className}
        />
      ) : null}
      <AnimatePresence>
        {open ? (
          <AssistantPanel
            key="assistant-panel"
            id={panelId}
            chat={chat}
            onClose={closePanel}
            onOpenedFrom={rememberOpener}
          />
        ) : null}
      </AnimatePresence>
    </>
  );
}
