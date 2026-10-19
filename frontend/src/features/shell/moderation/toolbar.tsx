"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { usePresence } from "@/components/motion";
import { Button, Icon, Kbd, useDismiss } from "@/components/ui";
import { composeRefs } from "@/lib/utils";

import { isPageKey, TOOLBAR_KEYS } from "./sections";

export interface ModKey {
  keys: readonly string[];
  label: string;
}

export interface ModHelp {
  notes?: React.ReactNode;
  groups?: readonly { title?: string; keys: readonly ModKey[] }[];
  testId?: string;
}

export interface ModRefresh {
  onRefresh: () => void;
  busy?: boolean;
  testId?: string;
  ownKey?: boolean;
  title?: string;
}

export function keyCap(key: string): string {
  if (key === "Enter") return "↵";
  if (key === "Escape") return "Esc";
  return key.length === 1 ? key.toUpperCase() : key;
}

export function RefreshButton({ refresh }: { refresh: ModRefresh }) {
  const t = useTranslations("shell.moderation.toolbar");
  const { onRefresh, ownKey } = refresh;
  useEffect(() => {
    if (ownKey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== TOOLBAR_KEYS.refresh || !isPageKey(e)) return;
      e.preventDefault();
      onRefresh();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onRefresh, ownKey]);
  return (
    <Button
      variant="outline"
      onClick={onRefresh}
      loading={refresh.busy}
      aria-keyshortcuts="r"
      title={refresh.title}
      className="h-10 gap-2 px-3.5 text-[13px]"
      data-testid={refresh.testId ?? "mod-refresh"}
    >
      {refresh.busy ? null : <Icon name="refresh" size={15} />}
      {t("refresh")}
      <Kbd className="max-sm:hidden">R</Kbd>
    </Button>
  );
}

export function HelpButton({ help, refresh }: { help: ModHelp; refresh: boolean }) {
  const t = useTranslations("shell.moderation.toolbar");
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, root);
  const layer = usePresence(open);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== TOOLBAR_KEYS.help || !isPageKey(e)) return;
      e.preventDefault();
      setOpen((o) => !o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const wasOpen = useRef(false);
  useEffect(() => {
    const active = document.activeElement;
    if (open) panel.current?.focus({ preventScroll: true });
    else if (wasOpen.current && (active === document.body || root.current?.contains(active)))
      button.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);

  const groups = [
    ...(help.groups ?? []),
    {
      title: help.groups?.length ? t("everywhere") : undefined,
      keys: [
        ...(refresh ? [{ keys: ["R"], label: t("keys.refresh") }] : []),
        { keys: ["?"], label: t("keys.help") },
      ],
    },
  ];

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-keyshortcuts="?"
        aria-label={t("help")}
        title={t("help")}
        onClick={() => setOpen((o) => !o)}
        className={
          "grid size-10 place-items-center rounded-md border border-line-hi bg-transparent font-mono text-[15px] font-bold text-text hover:bg-panel2 aria-expanded:bg-panel2"
        }
        data-testid="mod-help"
      >
        ?
      </button>
      {layer.mounted ? (
        <div
          {...layer.props}
          ref={composeRefs(panel, layer.props.ref)}
          id={id}
          role="dialog"
          aria-label={t("helpTitle")}
          tabIndex={-1}
          data-mod-help=""
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              e.nativeEvent.stopImmediatePropagation();
              setOpen(false);
            }
          }}
          className="absolute end-0 top-[calc(100%+8px)] z-50 flex max-h-[min(560px,calc(100dvh-140px))] w-[min(380px,calc(100vw-32px))] tl-popover flex-col gap-3 overflow-y-auto rounded-xl border border-line-hi bg-paper p-4 text-start shadow-lg outline-none tl-origin-top-end"
          data-testid={help.testId ?? "mod-help-panel"}
        >
          <div className="flex items-center gap-2">
            <p className="m-0 font-display text-[16px] font-bold">{t("helpTitle")}</p>
            <span className="flex-1" />
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t("close")}
              className="grid size-7 place-items-center rounded-sm border-0 bg-transparent text-muted hover:bg-panel2 hover:text-text"
            >
              <Icon name="close" size={13} />
            </button>
          </div>
          {help.notes ? (
            <div className="flex flex-col gap-2.5 text-[13px] leading-snug text-muted">
              {help.notes}
            </div>
          ) : null}
          {groups.map((g, i) =>
            g.keys.length ? (
              <div key={i} className="flex flex-col gap-1.5 border-t border-line2 pt-3">
                {g.title ? (
                  <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                    {g.title}
                  </p>
                ) : null}
                <KeyList keys={g.keys} />
              </div>
            ) : null,
          )}
        </div>
      ) : null}
    </div>
  );
}

export function KeyList({
  keys,
  inline = false,
  label,
}: {
  keys: readonly ModKey[];
  inline?: boolean;
  label?: string;
}) {
  return (
    <ul
      aria-label={label}
      className={
        inline
          ? "m-0 flex list-none flex-wrap justify-center gap-x-4 gap-y-2 p-0 text-[12px] text-muted"
          : "m-0 grid list-none grid-cols-1 gap-y-1.5 p-0 text-[12.5px] text-muted"
      }
    >
      {keys.map((k) => (
        <li key={k.keys.join("+") + k.label} className="inline-flex items-center gap-1.5">
          {k.keys.map((key) => (
            <Kbd key={key} className="min-w-[22px]">
              {keyCap(key)}
            </Kbd>
          ))}
          <span className={inline ? undefined : "ms-0.5 text-text"}>{k.label}</span>
        </li>
      ))}
    </ul>
  );
}
