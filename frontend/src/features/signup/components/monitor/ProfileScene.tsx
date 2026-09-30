"use client";

import { useTranslations } from "next-intl";

import { Icon, Mono } from "@/components/ui";
import { cn } from "@/lib/utils";

import { PRIVACY_ROWS, type PrivacyRowId } from "./data";
import styles from "./monitor.module.css";
import { SceneTitle, titleTags } from "./SceneTitle";
import { maskPhone, type PasswordLevel } from "../../rules";
import type { AccountType, FocusTarget, NicknameCheck, SignupField } from "../../types";

export interface ProfileSceneProps {
  fields: Record<SignupField, string>;
  accountType: AccountType;
  nicknameCheck: NicknameCheck;
  focus: FocusTarget;
  /** 8 digits: shown masked only. */
  phone: string;
  passwordLevel: PasswordLevel;
}

const EMPTY_VALUE = "—";
const PASSWORD_DOTS = "••••••••";

/**
 * Step 3 on the screen: the public card others will see (initial, @nickname, account type) and
 * the private rows nobody else sees. The row of the focused field lights up with a red edge;
 * the nickname field lights the card; a taken nickname shakes it with a "déjà pris" badge.
 */
export function ProfileScene({
  fields,
  accountType,
  nicknameCheck,
  focus,
  phone,
  passwordLevel,
}: ProfileSceneProps) {
  const t = useTranslations("signup.monitor");
  const nickFocused = focus === "nickname";
  const taken = nicknameCheck.reason === "nickname_taken";
  const nickname = fields.nickname;

  const value = (id: PrivacyRowId) => {
    if (id === "name") {
      if (!fields.fullName.trim()) return EMPTY_VALUE;
      return (
        <span dir="auto" className="truncate">
          {fields.fullName}
        </span>
      );
    }
    if (id === "email") {
      return fields.email ? <Mono className="truncate">{fields.email}</Mono> : EMPTY_VALUE;
    }
    if (id === "phone") return <Mono className="truncate">{maskPhone(phone)}</Mono>;
    if (!fields.password || passwordLevel === "empty") return EMPTY_VALUE;
    return (
      <>
        <Mono>{PASSWORD_DOTS}</Mono>
        <span className="ms-3">{t(`profile.levels.${passwordLevel}`)}</span>
      </>
    );
  };

  return (
    <div data-scene="profile" className="flex flex-col gap-3.5">
      <SceneTitle>{t.rich("profile.title", titleTags)}</SceneTitle>

      <div className="tl-up2">
        <div
          data-slot="public-card"
          data-focus={nickFocused || undefined}
          data-taken={taken || undefined}
          className={cn(
            "flex items-center gap-3.5 rounded-strip border p-4",
            "transition-[background-color,border-color,box-shadow] duration-300",
            nickFocused ? cn(styles.cardFocus, "bg-white/8") : "bg-white/5",
            taken
              ? cn(styles.shake, "border-red-hi/60")
              : nickFocused
                ? "border-white/35"
                : "border-white/10",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              styles.avatar,
              "flex size-[54px] shrink-0 items-center justify-center rounded-full bg-screen-panel",
              "font-display text-2xl font-bold",
            )}
          >
            {(nickname || "?").charAt(0).toUpperCase()}
          </span>
          <span className="flex min-w-0 grow flex-col gap-[5px]">
            <span className="flex min-w-0 items-center gap-2">
              <Mono data-slot="nickname" className="truncate text-[19px] font-semibold">
                @{nickname || t("profile.nicknamePlaceholder")}
              </Mono>
              {taken ? (
                <span
                  data-slot="taken"
                  className={cn(
                    styles.pop,
                    "flex h-5 shrink-0 items-center rounded-tag bg-red/18 px-[7px] text-[11px] font-bold text-(--m-red-soft)",
                  )}
                >
                  {t("profile.taken")}
                </span>
              ) : null}
            </span>
            <span className="flex items-center gap-1.5 text-[12.5px] text-screen-muted">
              <span className="flex h-[22px] items-center rounded-xs bg-white/7 px-2 font-bold text-screen-text">
                {t(`profile.type.${accountType}`)}
              </span>
              {t("profile.memberSince")}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-[5px] text-[11.5px] font-bold text-(--m-soft-text)">
            <Icon name="eye" size={12} strokeWidth={2.4} />
            {t("profile.public")}
          </span>
        </div>
      </div>

      <ul className="m-0 flex tl-up3 list-none flex-col gap-1 p-0">
        {PRIVACY_ROWS.map((row) => {
          const active = row.focus.includes(focus);
          return (
            <li
              key={row.id}
              data-row={row.id}
              data-active={active || undefined}
              className={cn(
                "flex items-center justify-between gap-3 rounded-md px-2.5 py-[9px] text-[13.5px]",
                "transition-[background-color,box-shadow] duration-300",
                active && styles.rowActive,
              )}
            >
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-screen-muted">{t(`profile.rows.${row.id}`)}</span>
                <span className="flex min-w-0 font-mono text-[13px] whitespace-nowrap text-screen-text">
                  {value(row.id)}
                </span>
              </span>
              <span
                className={cn(
                  "flex h-6 shrink-0 items-center gap-1.5 rounded-xs px-[9px] text-xs font-bold",
                  "transition-colors duration-300",
                  active ? "bg-red/24 text-white" : "bg-red/12 text-(--m-red-soft)",
                )}
              >
                <Icon name="lock" size={11} strokeWidth={2.6} />
                {t(`profile.tags.${row.tag}`)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
