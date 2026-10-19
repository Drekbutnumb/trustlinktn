"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef } from "react";

import { Presence } from "@/components/motion";
import { usePathname } from "@/i18n/navigation";
import { assistantLanguage } from "@/lib/api";
import { useAuth } from "@/lib/auth";

import { AssistantLauncher } from "./AssistantLauncher";
import { AssistantPanel } from "./AssistantPanel";
import { assistantPanel, useAssistantPanel } from "../hooks/panelStore";
import { useAssistantChat } from "../hooks/useAssistantChat";

export interface AssistantBubbleProps {
  className?: string;
}

export function AssistantBubble({ className }: AssistantBubbleProps) {
  const t = useTranslations("assistant");
  const locale = useLocale();
  const pathname = usePathname();
  const { isSignedIn } = useAuth();
  const language = assistantLanguage(locale);
  const chat = useAssistantChat({ pathname, language, canRestore: isSignedIn });
  const { open } = useAssistantPanel();
  const launcherRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const panelId = useId();

  useEffect(() => {
    assistantPanel.setOffered(chat.available);
  }, [chat.available]);
  useEffect(() => assistantPanel.reset, []);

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
      <Presence when={open}>
        {() => (
          <AssistantPanel
            id={panelId}
            present={open}
            chat={chat}
            onClose={closePanel}
            onOpenedFrom={rememberOpener}
          />
        )}
      </Presence>
    </>
  );
}
