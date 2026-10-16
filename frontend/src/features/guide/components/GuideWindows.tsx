"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { AnimatedCheck } from "@/components/motion";
import {
  DialogDescription,
  DialogTitle,
  dialogVariants,
  Icon,
  ModalLayer,
  ModalRoot,
} from "@/components/ui";
import { useMe } from "@/lib/api";
import { cn } from "@/lib/utils";

import type { GuideServer } from "../api";
import { chapterMinutes, chapterSteps, chaptersFor, positionOf, type ChapterKey } from "../data";
import { allDone, contextOf, resumePoint, type GuideView } from "../machine";
import { guideStore } from "../store";
import { GuideButton, StepList } from "./parts";

const send = guideStore.dispatch;

/**
 * The guide's windows (docs/contracts/guide.md section 2): the welcome (also after "Plus tard"
 * and from the account menu), "Reprendre", the store verified, and "Pour aller plus loin" after a
 * chapter. One dialog each, so a closing window keeps its own words while it fades. Escape is
 * "Plus tard"; a press beside the window does nothing (a decision, with its three buttons).
 */
export function GuideWindows({ server, view }: { server: GuideServer; view: GuideView }) {
  return (
    <>
      <WelcomeWindow server={server} open={view.kind === "welcome"} />
      <ResumeWindow server={server} open={view.kind === "resume"} />
      <StoreReadyWindow server={server} open={view.kind === "storeReady"} />
      <EndWindow
        server={server}
        open={view.kind === "end"}
        chapter={view.kind === "end" ? view.chapter : null}
      />
    </>
  );
}

function Frame({
  open,
  kicker,
  title,
  text,
  testId,
  children,
  footer,
  onEscape = () => send({ type: "later" }),
}: {
  open: boolean;
  /** Escape: "Plus tard" (the end window with every chapter done: "Terminer"). */
  onEscape?: () => void;
  kicker: ReactNode;
  title: string;
  text: string;
  testId: string;
  children?: ReactNode;
  footer: ReactNode;
}) {
  return (
    <ModalRoot
      open={open}
      onOpenChange={(next) => {
        if (!next) onEscape();
      }}
    >
      {/* above every window of the pages (the claim window is z-60): the guide may end on one */}
      <ModalLayer
        motion="dialog"
        dismissible={false}
        onEscapeKeyDown={onEscape}
        frameClassName="z-95 items-center justify-center p-4"
        backdropClassName="z-95"
        className={cn(dialogVariants({ size: "md" }), "sm:max-w-[500px]")}
        data-guide-own=""
        data-testid={testId}
      >
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-6 pb-1 max-[639px]:px-5">
          <div className="font-mono text-[10.5px] font-semibold tracking-[0.14em] text-faint uppercase">
            {kicker}
          </div>
          <DialogTitle className="mt-2.5 text-[23px] leading-[1.2] tracking-[-0.02em]">
            {title}
          </DialogTitle>
          <DialogDescription className="mt-2 text-[14px] leading-[1.55]">{text}</DialogDescription>
          {children}
        </div>
        <div className="flex items-center gap-2 px-6 pt-4 pb-6 max-[639px]:flex-col-reverse max-[639px]:items-stretch max-[639px]:px-5 max-[639px]:pb-5 [&>button]:max-[639px]:w-full">
          {footer}
        </div>
      </ModalLayer>
    </ModalRoot>
  );
}

function WelcomeWindow({ server, open }: { server: GuideServer; open: boolean }) {
  const t = useTranslations("guide.welcome");
  const { me } = useMe();
  const ctx = contextOf(server);
  const steps = chapterSteps(ctx, "essentials");
  return (
    <Frame
      open={open}
      testId="guide-welcome"
      kicker={t("k")}
      title={t("title", { name: me?.nickname || "none" })}
      text={t("text", { track: ctx.track })}
      footer={
        <>
          <GuideButton
            variant="text"
            className="-ms-2 max-[639px]:ms-0"
            onClick={() => send({ type: "dismiss" })}
            data-testid="guide-dismiss"
          >
            {t("dismiss")}
          </GuideButton>
          <span className="flex-1 max-[639px]:hidden" />
          <GuideButton
            variant="secondary"
            onClick={() => send({ type: "later" })}
            data-testid="guide-later"
          >
            {t("later")}
          </GuideButton>
          <GuideButton
            data-autofocus=""
            onClick={() => send({ type: "begin", chapter: "essentials" })}
            data-testid="guide-start"
          >
            {t("start")}
            <Icon name="chevronRight" size={14} strokeWidth={2.6} className="rtl:-scale-x-100" />
          </GuideButton>
        </>
      }
    >
      <StepList
        className="mt-5"
        steps={steps}
        label={t("essentials", { n: steps.length, min: chapterMinutes(steps.length) })}
      />
      <p className="m-0 mt-3 text-[12.5px] text-faint">{t("note")}</p>
    </Frame>
  );
}

function ResumeWindow({ server, open }: { server: GuideServer; open: boolean }) {
  const t = useTranslations("guide");
  const ctx = contextOf(server);
  const at = resumePoint(server);
  const steps = at ? chapterSteps(ctx, at.chapter) : [];
  const { n, total } = at ? positionOf(steps, at.step) : { n: 1, total: 1 };
  const stepTitle = at ? t(`steps.${at.step}.title` as "steps.check.title") : "";
  return (
    <Frame
      open={open}
      testId="guide-resume"
      kicker={t("resume.k")}
      title={t("resume.title")}
      text={t("resume.text", { n, total, step: stepTitle })}
      footer={
        <>
          <GuideButton
            variant="text"
            className="-ms-2 max-[639px]:ms-0"
            onClick={() => send({ type: "later" })}
            data-testid="guide-later"
          >
            {t("welcome.later")}
          </GuideButton>
          <span className="flex-1 max-[639px]:hidden" />
          <GuideButton
            variant="secondary"
            onClick={() => send({ type: "restart" })}
            data-testid="guide-restart"
          >
            {t("resume.restart")}
          </GuideButton>
          <GuideButton
            data-autofocus=""
            onClick={() => send({ type: "resume" })}
            data-testid="guide-resume-go"
          >
            {t("resume.go")}
            <Icon name="chevronRight" size={14} strokeWidth={2.6} className="rtl:-scale-x-100" />
          </GuideButton>
        </>
      }
    >
      <div aria-hidden="true" className="mt-5 flex gap-1">
        {steps.map((s, i) => (
          <span
            key={s.key}
            className={cn("h-[3px] flex-1 rounded-bar", i < n - 1 ? "bg-text" : "bg-line")}
          />
        ))}
      </div>
    </Frame>
  );
}

function StoreReadyWindow({ server, open }: { server: GuideServer; open: boolean }) {
  const t = useTranslations("guide");
  const steps = chapterSteps(contextOf(server), "essentials");
  return (
    <Frame
      open={open}
      testId="guide-store-ready"
      kicker={t("storeReady.k")}
      title={t("storeReady.title")}
      text={t("storeReady.text", { n: steps.length })}
      footer={
        <>
          <GuideButton
            variant="text"
            className="-ms-2 max-[639px]:ms-0"
            onClick={() => send({ type: "dismiss" })}
            data-testid="guide-dismiss"
          >
            {t("welcome.dismiss")}
          </GuideButton>
          <span className="flex-1 max-[639px]:hidden" />
          <GuideButton
            variant="secondary"
            onClick={() => send({ type: "later" })}
            data-testid="guide-later"
          >
            {t("welcome.later")}
          </GuideButton>
          <GuideButton
            data-autofocus=""
            onClick={() => send({ type: "begin", chapter: "essentials" })}
            data-testid="guide-start"
          >
            {t("storeReady.go")}
            <Icon name="chevronRight" size={14} strokeWidth={2.6} className="rtl:-scale-x-100" />
          </GuideButton>
        </>
      }
    >
      <StepList
        className="mt-5"
        steps={steps}
        label={t("welcome.essentials", { n: steps.length, min: chapterMinutes(steps.length) })}
      />
    </Frame>
  );
}

function EndWindow({
  server,
  open,
  chapter,
}: {
  server: GuideServer;
  open: boolean;
  chapter: ChapterKey | null;
}) {
  const t = useTranslations("guide");
  const ctx = contextOf(server);
  const done = allDone(server);
  const more = chaptersFor(ctx).filter((c) => c.key !== "essentials");
  return (
    <Frame
      open={open}
      testId="guide-end"
      kicker={
        <span className="inline-flex items-center gap-2">
          {open ? <AnimatedCheck size={14} strokeWidth={3} delay={0.15} /> : null}
          {t("end.k")}
        </span>
      }
      title={t("end.title")}
      text={done ? t("end.allDone") : t("end.text")}
      onEscape={() => send({ type: done ? "finish" : "later" })}
      footer={
        <>
          <span className="flex-1 max-[639px]:hidden" />
          {done ? null : (
            <GuideButton
              variant="secondary"
              onClick={() => send({ type: "later" })}
              data-testid="guide-later"
            >
              {t("end.later")}
            </GuideButton>
          )}
          <GuideButton
            data-autofocus=""
            onClick={() => send({ type: "finish" })}
            data-testid="guide-finish"
          >
            {t("end.finish")}
          </GuideButton>
        </>
      }
    >
      {more.length > 0 ? (
        <div className="mt-5" data-chapter={chapter ?? undefined}>
          <p className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.14em] text-faint uppercase">
            {t("end.more")}
          </p>
          <ul
            className="m-0 mt-2.5 list-none border-t border-line2 p-0"
            data-testid="guide-chapters"
          >
            {more.map((c) => {
              const count = chapterSteps(ctx, c.key).length;
              const isDone = server.chapters_done.includes(c.key);
              const name = t(`chapters.${c.key}` as "chapters.shop", { track: ctx.track });
              return (
                <li
                  key={c.key}
                  className="flex items-center gap-3 border-b border-line2 py-2.5"
                  data-testid={`guide-chapter-${c.key}`}
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-md border border-line text-muted">
                    <Icon name={c.icon} size={16} strokeWidth={2} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-semibold text-text">{name}</span>
                    <span className="block text-[12px] text-faint">
                      {t("end.steps", { n: count, min: chapterMinutes(count) })}
                    </span>
                  </span>
                  {isDone ? (
                    <span className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-green">
                      <Icon name="check" size={14} strokeWidth={2.8} />
                      {t("end.done")}
                    </span>
                  ) : (
                    <GuideButton
                      variant="secondary"
                      className="h-8 px-3 text-[12.5px]"
                      onClick={() => send({ type: "begin", chapter: c.key })}
                      aria-label={`${t("end.open")} · ${name}`}
                    >
                      {t("end.open")}
                      <Icon
                        name="chevronRight"
                        size={13}
                        strokeWidth={2.6}
                        className="rtl:-scale-x-100"
                      />
                    </GuideButton>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </Frame>
  );
}
