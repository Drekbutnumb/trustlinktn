"use client";

/**
 * "Mot de passe" / "Code SMS" (drawing: the tab list under the title): a sliding white pill
 * under the selected tab, a green dot on the method used last on this device. Real tabs:
 * `role="tablist"`, one tab stop, arrow keys move between them (mirrored in Arabic),
 * Home / End jump to the ends.
 */
import { MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, type KeyboardEvent } from "react";

import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import { SIGNIN_METHODS, type SigninMethod } from "./logic";
import styles from "../../signin.module.css";

export interface MethodTabsProps {
  /** Base of the tab ids: `${idBase}-tab-<method>`; the panel is `${idBase}-panel`. */
  idBase: string;
  selected: SigninMethod;
  last: SigninMethod | null;
  onSelect: (method: SigninMethod) => void;
}

export function tabId(idBase: string, method: SigninMethod): string {
  return `${idBase}-tab-${method}`;
}

export function panelId(idBase: string): string {
  return `${idBase}-panel`;
}

export function MethodTabs({ idBase, selected, last, onSelect }: MethodTabsProps) {
  const t = useTranslations("signin.card");
  const refs = useRef<Partial<Record<SigninMethod, HTMLButtonElement | null>>>({});

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const index = SIGNIN_METHODS.indexOf(selected);
    const count = SIGNIN_METHODS.length;
    let next: number | null = null;
    if (event.key === "ArrowRight") next = index + (rtl ? -1 : 1);
    else if (event.key === "ArrowLeft") next = index + (rtl ? 1 : -1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = count - 1;
    if (next === null) return;
    event.preventDefault();
    const method = SIGNIN_METHODS[(next + count) % count];
    onSelect(method);
    refs.current[method]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={t("tabs.label")}
      onKeyDown={onKeyDown}
      className="relative flex rounded-tile border border-line bg-panel2 p-1"
    >
      <span
        aria-hidden="true"
        data-slot="tab-pill"
        data-tab={selected}
        className={cn(
          styles.pill,
          "absolute start-1 top-1 bottom-1 w-[calc(50%-4px)] rounded-pill",
        )}
      />
      {SIGNIN_METHODS.map((method) => {
        const active = method === selected;
        return (
          <button
            key={method}
            ref={(node) => {
              refs.current[method] = node;
            }}
            type="button"
            role="tab"
            id={tabId(idBase, method)}
            aria-selected={active}
            aria-controls={panelId(idBase)}
            tabIndex={active ? 0 : -1}
            data-method={method}
            onClick={() => onSelect(method)}
            className={cn(
              "relative flex h-10 flex-1 items-center justify-center gap-2 rounded-pill border-0 bg-transparent font-sans text-[14.5px] font-bold",
              "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-red",
              active ? "text-text" : "text-muted",
            )}
          >
            {method === "password" ? (
              <Icon name="lock" size={15} strokeWidth={2.3} />
            ) : (
              <MessageCircle size={15} strokeWidth={2.3} aria-hidden="true" />
            )}
            {t(`tabs.${method}`)}
            {last === method ? (
              <span
                title={t("lastUsedDot")}
                data-slot="last-dot"
                className="size-1.5 rounded-full bg-green"
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
