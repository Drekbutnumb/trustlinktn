"use client";

import { ArrowUpRight, ThumbsDown, ThumbsUp, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, type ReactNode } from "react";

import { Button, Chip, Spinner, VisuallyHidden } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { cn, focusRing } from "@/lib/utils";

import { actionHref, engineLabelKey, type ActionModules } from "../data";
import { useActionModules } from "../hooks/useActionModules";
import type { AssistantChat } from "../hooks/useAssistantChat";
import type { AssistantReply, ChatError, UserMessage } from "../types";

export interface AssistantMessagesProps {
  chat: AssistantChat;
  /** Called when an action link is followed, so the panel can close. */
  onNavigate?: () => void;
}

const bubble =
  "max-w-[88%] rounded-(--r-tile) border px-3 py-2 text-[13.5px] leading-[1.45] break-words whitespace-pre-wrap";
const fromAssistant = "self-start rounded-es-(--r-xs) border-line bg-input text-text";
const fromUser = "self-end rounded-ee-(--r-xs) border-line-hi bg-panel2 text-text";

/**
 * The scrollable list: greeting, then the thread, the typing row, the failed send
 * with "Réessayer", and the "module off" note. `role="log"` + polite live region so
 * answers are announced; `data-lenis-prevent` keeps its own scrolling native.
 */
export function AssistantMessages({ chat, onNavigate }: AssistantMessagesProps) {
  const t = useTranslations("assistant");
  const listRef = useRef<HTMLDivElement>(null);
  const count = chat.messages.length;
  const busy = chat.status !== "idle";
  const modules = useActionModules();

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [count, busy, chat.error]);

  return (
    <div
      ref={listRef}
      role="log"
      aria-live="polite"
      aria-busy={busy || undefined}
      aria-label={t("log")}
      data-lenis-prevent=""
      data-slot="assistant-messages"
      className="flex flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 py-3.5"
    >
      <AssistantText>{t("greeting")}</AssistantText>
      <p className="m-0 px-1 text-[11px] leading-[1.4] text-faint" data-slot="assistant-disclaimer">
        {t("disclaimer")}
      </p>
      {chat.status === "restoring" ? <PendingRow>{t("restoring")}</PendingRow> : null}
      {chat.messages.map((message) =>
        message.role === "user" ? (
          <UserRow key={message.id} message={message} />
        ) : (
          <AnswerRow
            key={message.id}
            message={message}
            chat={chat}
            modules={modules}
            onNavigate={onNavigate}
          />
        ),
      )}
      {chat.status === "sending" ? <PendingRow>{t("thinking")}</PendingRow> : null}
      {chat.error ? <ErrorRow error={chat.error} chat={chat} /> : null}
      {chat.available ? null : (
        <p className={cn(bubble, "m-0 self-start border-line bg-panel2 text-muted")} dir="auto">
          {t("unavailable")}
        </p>
      )}
    </div>
  );
}

function AssistantText({ children }: { children: ReactNode }) {
  const t = useTranslations("assistant");
  return (
    <p className={cn(bubble, "m-0", fromAssistant)} dir="auto">
      <VisuallyHidden>{t("title")} : </VisuallyHidden>
      {children}
    </p>
  );
}

function UserRow({ message }: { message: UserMessage }) {
  const t = useTranslations("assistant");
  return (
    <p className={cn(bubble, "m-0", fromUser)} dir="auto" data-role="user">
      <VisuallyHidden>{t("you")} : </VisuallyHidden>
      {message.text}
    </p>
  );
}

function PendingRow({ children }: { children: ReactNode }) {
  return (
    <p
      className={cn(bubble, "m-0 flex items-center gap-2 text-muted", fromAssistant)}
      data-slot="assistant-pending"
    >
      <Spinner size={14} />
      {children}
    </p>
  );
}

function ErrorRow({ error, chat }: { error: ChatError; chat: AssistantChat }) {
  const t = useTranslations("assistant");
  return (
    <div
      className={cn(
        bubble,
        "flex flex-col items-start gap-1.5 self-start border-red-line bg-red-bg",
      )}
      data-slot="assistant-error"
    >
      <span dir="auto">{t(`errors.${error.kind}`)}</span>
      {/* A text link (about 18px high): the invisible hit zone makes it 44px in the sheet. */}
      <Button
        variant="link"
        size="sm"
        className="max-md:before:absolute max-md:before:-inset-x-2 max-md:before:-inset-y-3.5"
        onClick={() => void chat.retry()}
      >
        {t("retry")}
      </Button>
    </div>
  );
}

interface AnswerRowProps {
  message: AssistantReply;
  chat: AssistantChat;
  /** The switchable modules that are on: an action to a module that is off is not shown. */
  modules: ActionModules;
  onNavigate?: () => void;
}

/**
 * One answer: the text, the action buttons (backend routes translated to app pages by
 * `actionHref`; a route without a page, or to a module that is switched off, is not
 * shown), the suggestion chips, the sources and the engine line with the thumbs.
 *
 * The chips and the thumbs are never `disabled` while a request runs: a button that
 * disables itself under the pointer loses the focus to `<body>`, so Escape would no longer
 * reach the panel and Tab would restart from the top of the page. They carry
 * `aria-disabled` and ignore the click instead, so the focus stays inside the dialog.
 *
 * Touch targets in the sheet (below `md`): the action links and the chips grow to 44px
 * (`min-h-11`); the thumbs stay 28px as drawn and get an invisible 44px hit zone, with a
 * 16px gap so the two zones touch without overlapping.
 */
function AnswerRow({ message, chat, modules, onNavigate }: AnswerRowProps) {
  const t = useTranslations("assistant");
  const engineKey = message.engine ? engineLabelKey(message.engine) : null;
  const busy = chat.status !== "idle";
  const links = message.actions.flatMap((action) => {
    const href = actionHref(action.route, modules);
    return href ? [{ ...action, href }] : [];
  });

  return (
    <div className="flex max-w-[92%] flex-col gap-2 self-start" data-role="assistant">
      <AssistantText>{message.text}</AssistantText>

      {links.length > 0 ? (
        <div role="group" aria-label={t("actions")} className="flex flex-wrap gap-1.5">
          {links.map((link) => (
            <Button key={link.id} asChild variant="outline" size="sm" className="max-md:min-h-11">
              <Link href={link.href} onClick={onNavigate}>
                {link.label}
                <ArrowUpRight size={14} aria-hidden="true" className="rtl:-scale-x-100" />
              </Link>
            </Button>
          ))}
        </div>
      ) : null}

      {message.suggestions.length > 0 ? (
        <div role="group" aria-label={t("suggestions")} className="flex flex-wrap gap-1.5">
          {message.suggestions.map((suggestion) => (
            <Chip key={suggestion} asChild variant="neutral" size="md">
              <button
                type="button"
                aria-disabled={busy || undefined}
                onClick={() => {
                  if (busy) return;
                  void chat.send(suggestion);
                }}
                className={cn(
                  "cursor-pointer text-start font-semibold whitespace-normal transition-colors duration-200 hover:border-faint hover:text-text aria-disabled:cursor-default aria-disabled:opacity-60 max-md:min-h-11",
                  focusRing,
                )}
              >
                {suggestion}
              </button>
            </Chip>
          ))}
        </div>
      ) : null}

      {message.sources.length > 0 ? (
        <p className="m-0 text-[11.5px] leading-[1.4] text-faint" data-slot="assistant-sources">
          {t("sources")} {message.sources.map((source) => source.title).join(" · ")}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-faint">
        <span data-slot="assistant-engine">
          {t("suggestion")}
          {engineKey ? ` · ${t(engineKey)}` : ""}
        </span>
        {message.messageId ? (
          <span className="ms-auto flex items-center gap-1 max-md:gap-4">
            <span>
              {message.feedback.helpful === null ? t("feedback.question") : t("feedback.thanks")}
            </span>
            <FeedbackButton
              icon={ThumbsUp}
              label={t("feedback.helpful")}
              pressed={message.feedback.helpful === true}
              disabled={message.feedback.pending}
              className="aria-pressed:text-green"
              onClick={() => void chat.sendFeedback(message.id, true)}
            />
            <FeedbackButton
              icon={ThumbsDown}
              label={t("feedback.notHelpful")}
              pressed={message.feedback.helpful === false}
              disabled={message.feedback.pending}
              className="aria-pressed:text-red-text"
              onClick={() => void chat.sendFeedback(message.id, false)}
            />
          </span>
        ) : null}
      </div>
    </div>
  );
}

interface FeedbackButtonProps {
  icon: LucideIcon;
  label: string;
  pressed: boolean;
  /** The feedback is on its way: the click is ignored (`aria-disabled`, focus kept). */
  disabled: boolean;
  className?: string;
  onClick: () => void;
}

function FeedbackButton({
  icon: Icon,
  label,
  pressed,
  disabled,
  className,
  onClick,
}: FeedbackButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      aria-disabled={disabled || undefined}
      onClick={() => {
        if (disabled) return;
        onClick();
      }}
      className={cn(
        "inline-flex size-7 cursor-pointer items-center justify-center rounded-(--r-xs) text-faint transition-colors duration-200 hover:bg-panel2 hover:text-text aria-disabled:cursor-default",
        "relative max-md:before:absolute max-md:before:-inset-2",
        focusRing,
        className,
      )}
    >
      <Icon size={14} aria-hidden="true" />
    </button>
  );
}
