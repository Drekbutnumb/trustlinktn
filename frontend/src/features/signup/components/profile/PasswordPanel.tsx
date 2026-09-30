"use client";

/**
 * The password's live check under the two password fields (drawing: step 3). Open while a
 * password field has the focus or while a rule still fails: strength label + bar (width = the
 * score, red -> amber -> green, a light running through) and the three rules, red with a cross
 * until met, then green with a check. Once the focus left and every rule passes it folds into
 * one green line, "Mot de passe solide".
 *
 * The rules mirror the backend (`checkPassword()` in rules.ts); the server keeps the last word.
 */
import { useTranslations } from "next-intl";

import { Icon, VisuallyHidden } from "@/components/ui";
import { cn } from "@/lib/utils";

import styles from "./profile.module.css";
import { PASSWORD_MIN, type PasswordCheck, type PasswordLevel } from "../../rules";

/** Colour of the level word (drawing pwLevelColor). */
const LEVEL_TEXT: Record<PasswordLevel, string> = {
  empty: "text-faint",
  too_short: "text-red-text",
  refused: "text-red-text",
  medium: "text-warn-text",
  strong: "text-green",
  very_strong: "text-green",
};

export interface PasswordPanelProps {
  id: string;
  check: PasswordCheck;
  /** Something typed: the frame turns red or green. */
  hasPassword: boolean;
}

export function PasswordPanel({ id, check, hasPassword }: PasswordPanelProps) {
  const t = useTranslations("signup.profile.password");
  const frame = !hasPassword ? "border-line2" : check.allOk ? "border-mint/40" : "border-red/40";
  return (
    <div
      id={id}
      data-slot="password-panel"
      data-level={check.level}
      className={cn(
        styles.open,
        "flex flex-col gap-3 rounded-tile border bg-input px-4 py-3.5 sm:col-span-2",
        "transition-[border-color] duration-300 ease-[ease]",
        frame,
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-bold">{t("strength")}</span>
        <span
          data-slot="password-level"
          className={cn(
            "font-mono text-[12.5px] font-bold transition-colors duration-300 ease-[ease]",
            LEVEL_TEXT[check.level],
          )}
        >
          {t(`levels.${check.level}`)}
        </span>
      </div>
      <div aria-hidden="true" className="relative h-2 overflow-hidden rounded-[4px] bg-line2">
        <span
          data-slot="password-bar"
          data-level={check.level}
          className={cn(
            styles.bar,
            "absolute start-0 top-0 bottom-0 overflow-hidden rounded-[4px]",
          )}
          style={{ width: `${check.score}%` }}
        >
          <span className={styles.barShine} />
        </span>
      </div>
      <ul className="m-0 flex list-none flex-col gap-[7px] p-0">
        {check.rules.map((rule) => (
          <li
            key={rule.id}
            data-rule={rule.id}
            data-ok={rule.ok}
            className={cn(
              "flex items-center gap-2.5 text-[13px] font-semibold transition-colors duration-300 ease-[ease]",
              rule.ok ? "text-green" : "text-red-text",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "flex size-5 shrink-0 items-center justify-center rounded-full",
                "transition-[background-color,color] duration-300 ease-[ease]",
                rule.ok ? "bg-green text-black" : "bg-red/16 text-red-text",
              )}
            >
              {rule.ok ? (
                <Icon name="check" size={11} strokeWidth={3.6} className="tl-pop" />
              ) : (
                <Icon name="close" size={10} strokeWidth={3.6} />
              )}
            </span>
            <span>
              {rule.id === "length"
                ? t("rules.length", { min: PASSWORD_MIN })
                : t(`rules.${rule.id}`)}
              <VisuallyHidden> ({rule.ok ? t("rules.met") : t("rules.unmet")})</VisuallyHidden>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The folded state: every rule passes and the focus left the password fields. */
export function PasswordCompact({ id, level }: { id: string; level: PasswordLevel }) {
  const t = useTranslations("signup.profile.password");
  return (
    <span
      id={id}
      data-slot="password-compact"
      className="flex tl-pop items-center gap-2 text-[13px] font-bold text-green sm:col-span-2"
    >
      <span
        aria-hidden="true"
        className="flex size-[18px] items-center justify-center rounded-full bg-green text-black"
      >
        <Icon name="check" size={10} strokeWidth={3.6} />
      </span>
      {t("compact", { level })}
    </span>
  );
}
