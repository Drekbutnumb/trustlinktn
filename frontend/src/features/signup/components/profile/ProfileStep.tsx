"use client";

/**
 * Step 3's body (docs/design/signup-desktop.dc.html, "Votre profil"): the account-type cards,
 * under them, for a store, the question "Votre boutique a-t-elle déjà une page ailleurs ?" with
 * its two tiles and what each one asks (the link of its page, or the name of a store born
 * here), the grid of fields (Nom complet privé,
 * Pseudo public with its live check, E-mail privé, Mot de passe + Confirmer), the password's
 * live check and "Créer mon compte". The card shell and its header are the step stack's.
 *
 * Everything comes from the one flow state (`useSignupFlow()`); every field reports its focus
 * (`setFocus`) so the monitor lights up where that data goes. Server refusals come back per
 * field (`fieldErrors`) and are said under their field; the field then takes the focus.
 * General errors (`formError`, `accountExists`) are said by the card's footer (step stack).
 */
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, type FocusEvent, type FormEvent } from "react";

import { Icon, Spinner, VisuallyHidden } from "@/components/ui";
import { isDetectedPlatform } from "@/lib/scan";
import { cn } from "@/lib/utils";

import { ChoiceCards } from "./ChoiceCards";
import { useErrorText } from "./errors";
import { Field, FieldError, FieldHint, inputClass, type FieldTone } from "./Field";
import { PasswordCompact, PasswordPanel } from "./PasswordPanel";
import styles from "./profile.module.css";
import { StoreKindTiles } from "./StoreKindTiles";
import { useSignupFlow } from "../../hooks/useSignupFlow";
import { STORE_NAME_MAX, type StoreNameStatus } from "../../rules";
import type { SignupField } from "../../types";

/** Visual order: where "Créer mon compte" sends the focus when something is missing. */
const FIELD_ORDER: readonly SignupField[] = [
  "storeUrl",
  "storeName",
  "fullName",
  "nickname",
  "email",
  "password",
  "passwordConfirm",
];

/** Marks the elements that belong to a field (inputs, the eye toggle). */
const FIELD_ATTR = "data-signup-field";

type NoteTone = "faint" | "warn" | "error" | "ok";

const NOTE_TEXT: Record<NoteTone, string> = {
  faint: "text-faint",
  warn: "text-warn-text",
  error: "text-red-text",
  ok: "text-green",
};

const NOTE_DOT: Record<NoteTone, string> = {
  faint: "bg-faint",
  warn: "bg-warn-text",
  error: "bg-red-text",
  ok: "bg-green",
};

const NOTE_BORDER: Record<NoteTone, FieldTone> = {
  faint: "neutral",
  warn: "warn",
  error: "error",
  ok: "ok",
};

/** The live hint under the store's name: its tone and its `storeName.hint.<key>` text. */
const STORE_NAME_HINT: Record<
  StoreNameStatus,
  { tone: NoteTone; key: "empty" | "short" | "free" }
> = {
  empty: { tone: "faint", key: "empty" },
  short: { tone: "warn", key: "short" },
  ok: { tone: "ok", key: "free" },
};

interface NicknameNote {
  tone: NoteTone;
  text: string;
  dot: boolean;
  /** "Prendre @amira.tn" when the nickname is taken. */
  suggestion: string | null;
  /** The check is running. */
  pending?: boolean;
}

export function ProfileStep() {
  const { state, derived, actions } = useSignupFlow();
  const t = useTranslations("signup.profile");
  const tKinds = useTranslations("scanner.detected.kinds");
  const tCommon = useTranslations("common");
  const errorText = useErrorText();
  const base = useId();
  const idOf = (field: SignupField) => `${base}-${field}`;
  const [showPassword, setShowPassword] = useState(false);

  const { fields, fieldErrors, focus } = state;
  const isStore = state.accountType === "store";

  // A refused submit: the first field the server named takes the focus (once per answer, so
  // typing in another field never pulls the focus back).
  const wasSubmitting = useRef(state.submitting);
  useEffect(() => {
    if (wasSubmitting.current && !state.submitting) {
      const first = FIELD_ORDER.find((field) => fieldErrors[field]);
      if (first) document.getElementById(`${base}-${first}`)?.focus();
    }
    wasSubmitting.current = state.submitting;
  }, [state.submitting, fieldErrors, base]);

  /** Focus in / out of a field: the monitor follows. Moving to another field skips the null. */
  const focusProps = (field: SignupField) => ({
    [FIELD_ATTR]: field,
    onFocus: () => actions.setFocus(field),
    onBlur: (event: FocusEvent<HTMLElement>) => {
      const next = event.relatedTarget;
      if (next instanceof HTMLElement && next.hasAttribute(FIELD_ATTR)) return;
      actions.setFocus(null);
    },
  });

  const describedBy = (...ids: (string | false | null | undefined)[]) =>
    ids.filter(Boolean).join(" ") || undefined;

  // ---------- nickname: live status ----------
  function nicknameNote(): NicknameNote {
    const server = fieldErrors.nickname;
    const check = state.nicknameCheck;
    if (server === "nickname_taken") {
      return {
        tone: "error",
        text: t("nickname.takenNow"),
        dot: true,
        suggestion: check.suggestion,
      };
    }
    if (server) return { tone: "warn", text: errorText(server), dot: true, suggestion: null };
    if (!fields.nickname) {
      return { tone: "faint", text: t("nickname.hint"), dot: false, suggestion: null };
    }
    switch (check.status) {
      case "checking":
        return {
          tone: "faint",
          text: t("nickname.checking"),
          dot: true,
          suggestion: null,
          pending: true,
        };
      case "available":
        return { tone: "ok", text: t("nickname.available"), dot: true, suggestion: null };
      case "invalid":
        return {
          tone: "warn",
          text:
            check.reason === "nickname_not_allowed"
              ? t("nickname.noPhone")
              : errorText(check.reason ?? "nickname_invalid"),
          dot: true,
          suggestion: null,
        };
      case "unavailable":
        return !check.reason || check.reason === "nickname_taken"
          ? {
              tone: "error",
              text: errorText("nickname_taken"),
              dot: true,
              suggestion: check.suggestion,
            }
          : { tone: "warn", text: errorText(check.reason), dot: true, suggestion: null };
      default:
        return { tone: "faint", text: t("nickname.hint"), dot: false, suggestion: null };
    }
  }
  const nick = nicknameNote();

  // ---------- store name (a store born here): live hint, then the server's word ----------
  const storeNameServer = fieldErrors.storeName;
  const storeNameNote: { tone: NoteTone; text: string } = storeNameServer
    ? { tone: "warn", text: errorText(storeNameServer) }
    : {
        tone: STORE_NAME_HINT[derived.storeName].tone,
        text: t(`storeName.hint.${STORE_NAME_HINT[derived.storeName].key}`),
      };

  // ---------- password ----------
  const password = derived.password;
  const hasPassword = fields.password.length > 0;
  // Only while typing the password itself (drawing): open during "Confirmer" it folded on the
  // next click and moved the submit button under the pointer, losing the click.
  const inPassword = focus === "password";
  const showPanel = inPassword || (hasPassword && !password.allOk);
  const showCompact = !showPanel && hasPassword && password.allOk;
  const passwordTone: FieldTone = fieldErrors.password
    ? "error"
    : !hasPassword
      ? "neutral"
      : password.allOk
        ? "ok"
        : "bad";
  const confirmTone: FieldTone = !fields.passwordConfirm
    ? "neutral"
    : derived.passwordsMatch
      ? "ok"
      : "bad";

  // ---------- e-mail: a typed address that does not look right, once the user moved on ----------
  const emailFormatHint =
    !fieldErrors.email &&
    fields.email.trim().length > 0 &&
    !derived.emailValid &&
    focus !== "email";

  const ids = {
    storeNote: `${base}-store-note`,
    storeNameNote: `${base}-store-name-note`,
    storeNameAfter: `${base}-store-name-after`,
    fullNameError: `${base}-fullname-error`,
    nicknameNote: `${base}-nickname-note`,
    emailNote: `${base}-email-note`,
    passwordError: `${base}-password-error`,
    passwordCheck: `${base}-password-check`,
    match: `${base}-match`,
    missing: `${base}-missing`,
  };

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.submitting) return;
    if (!derived.formValid) {
      const first = FIELD_ORDER.find((field) => derived.missing.includes(field));
      if (first) document.getElementById(idOf(first))?.focus();
      return;
    }
    void actions.submit();
  }

  function takeSuggestion() {
    actions.useNicknameSuggestion();
    document.getElementById(idOf("nickname"))?.focus();
  }

  const store = derived.store;
  const storeError = fieldErrors.storeUrl;

  return (
    <form noValidate onSubmit={onSubmit} data-slot="profile-step" className="flex flex-col gap-5">
      <ChoiceCards value={state.accountType} onChange={actions.setAccountType} />

      {isStore ? (
        <div data-slot="store-part" className={cn(styles.open, "flex flex-col gap-3.5")}>
          <StoreKindTiles value={state.storeKind} onChange={actions.setStoreKind} />

          {derived.native ? (
            <Field
              id={idOf("storeName")}
              label={t("storeName.label")}
              className={styles.open}
              note={
                <>
                  <span
                    id={ids.storeNameNote}
                    aria-live="polite"
                    data-slot="store-name-status"
                    data-tone={storeNameNote.tone}
                    className={cn(
                      "flex min-h-[18px] items-center gap-1.5 text-[12.5px] font-semibold",
                      NOTE_TEXT[storeNameNote.tone],
                    )}
                  >
                    {storeNameNote.text}
                  </span>
                  <FieldHint id={ids.storeNameAfter}>{t("storeName.after")}</FieldHint>
                </>
              }
            >
              <input
                id={idOf("storeName")}
                type="text"
                autoComplete="organization"
                maxLength={STORE_NAME_MAX}
                dir="auto"
                value={fields.storeName}
                onChange={(event) => actions.setField("storeName", event.target.value)}
                placeholder={t("storeName.placeholder")}
                aria-invalid={storeNameNote.tone === "warn" && fields.storeName ? true : undefined}
                aria-describedby={`${ids.storeNameNote} ${ids.storeNameAfter}`}
                className={inputClass({ lead: "none", tone: NOTE_BORDER[storeNameNote.tone] })}
                {...focusProps("storeName")}
              />
            </Field>
          ) : (
            <Field
              id={idOf("storeUrl")}
              label={t("store.label")}
              trailing={
                store ? (
                  <span
                    data-slot="store-detected"
                    className="absolute end-2.5 top-[11px] flex h-7 tl-pop items-center gap-1.5 rounded-[7px] bg-panel2 px-2.5 text-[12.5px] font-bold"
                  >
                    <span aria-hidden="true" className="size-1.5 rounded-full bg-green" />
                    {isDetectedPlatform(store.platform) ? tKinds(store.platform) : store.platform}
                    {store.handle ? (
                      <>
                        <span aria-hidden="true">{tCommon("separator")}</span>
                        <bdi dir="ltr">@{store.handle}</bdi>
                      </>
                    ) : null}
                  </span>
                ) : null
              }
              note={
                storeError ? (
                  <FieldError id={ids.storeNote}>{errorText(storeError)}</FieldError>
                ) : (
                  <FieldHint id={ids.storeNote}>{t("store.hint")}</FieldHint>
                )
              }
            >
              <input
                id={idOf("storeUrl")}
                type="url"
                inputMode="url"
                autoComplete="url"
                autoCapitalize="none"
                spellCheck={false}
                value={fields.storeUrl}
                onChange={(event) => actions.setField("storeUrl", event.target.value)}
                placeholder={t("store.placeholder")}
                aria-invalid={storeError ? true : undefined}
                aria-describedby={ids.storeNote}
                className={cn(
                  inputClass({ mono: true, lead: "none", tone: storeError ? "error" : "neutral" }),
                  "text-[15px]",
                )}
                {...focusProps("storeUrl")}
              />
            </Field>
          )}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-x-3.5 gap-y-4 sm:grid-cols-2">
        <Field
          id={idOf("fullName")}
          label={t("fullName.label")}
          privacy="private"
          lead="user"
          note={
            fieldErrors.fullName ? (
              <FieldError id={ids.fullNameError}>{errorText(fieldErrors.fullName)}</FieldError>
            ) : null
          }
        >
          <input
            id={idOf("fullName")}
            type="text"
            autoComplete="name"
            value={fields.fullName}
            onChange={(event) => actions.setField("fullName", event.target.value)}
            placeholder={t("fullName.placeholder")}
            aria-invalid={fieldErrors.fullName ? true : undefined}
            aria-describedby={describedBy(fieldErrors.fullName && ids.fullNameError)}
            className={inputClass({ tone: fieldErrors.fullName ? "error" : "neutral" })}
            {...focusProps("fullName")}
          />
        </Field>

        <Field
          id={idOf("nickname")}
          label={t("nickname.label")}
          privacy="public"
          lead="at"
          controlClassName={fieldErrors.nickname === "nickname_taken" ? styles.shake : undefined}
          note={
            <span
              id={ids.nicknameNote}
              aria-live="polite"
              data-slot="nickname-status"
              data-tone={nick.tone}
              className={cn(
                "flex min-h-[18px] flex-wrap items-center gap-1.5 text-[12.5px] font-semibold",
                NOTE_TEXT[nick.tone],
              )}
            >
              {nick.dot ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-1.5 shrink-0 rounded-full",
                    NOTE_DOT[nick.tone],
                    nick.pending && "tl-pulse",
                  )}
                />
              ) : null}
              {nick.text}
              {nick.suggestion ? (
                <button
                  type="button"
                  onClick={takeSuggestion}
                  className="border-0 bg-transparent ps-1 font-bold text-text underline decoration-red decoration-2 underline-offset-4"
                >
                  {t.rich("nickname.suggest", {
                    suggestion: nick.suggestion,
                    ltr: (chunks) => <bdi dir="ltr">{chunks}</bdi>,
                  })}
                </button>
              ) : null}
            </span>
          }
        >
          <input
            id={idOf("nickname")}
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={fields.nickname}
            onChange={(event) => actions.setField("nickname", event.target.value)}
            placeholder={t("nickname.placeholder")}
            aria-invalid={nick.tone === "error" || nick.tone === "warn" ? true : undefined}
            aria-describedby={ids.nicknameNote}
            className={inputClass({ mono: true, lead: "at", tone: NOTE_BORDER[nick.tone] })}
            {...focusProps("nickname")}
          />
        </Field>

        <Field
          id={idOf("email")}
          label={t("email.label")}
          privacy="private"
          lead="mail"
          className="sm:col-span-2"
          note={
            fieldErrors.email ? (
              <FieldError id={ids.emailNote}>{errorText(fieldErrors.email)}</FieldError>
            ) : emailFormatHint ? (
              <span
                id={ids.emailNote}
                data-slot="email-format"
                className="text-[12.5px] leading-[1.4] font-semibold text-warn-text"
              >
                {errorText("email_invalid")}
              </span>
            ) : (
              <FieldHint id={ids.emailNote}>
                {derived.native ? t("email.hintStore") : t("email.hint")}
              </FieldHint>
            )
          }
        >
          <input
            id={idOf("email")}
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            value={fields.email}
            onChange={(event) => actions.setField("email", event.target.value)}
            placeholder={t("email.placeholder")}
            aria-invalid={fieldErrors.email || emailFormatHint ? true : undefined}
            aria-describedby={ids.emailNote}
            className={inputClass({
              tone: fieldErrors.email ? "error" : emailFormatHint ? "warn" : "neutral",
            })}
            {...focusProps("email")}
          />
        </Field>

        <Field
          id={idOf("password")}
          label={t("password.label")}
          lead="lock"
          leadSize={16}
          leadStrokeWidth={2.1}
          trailing={
            <button
              type="button"
              aria-label={showPassword ? t("password.hide") : t("password.show")}
              data-slot="password-toggle"
              // Keep the caret in the field when the eye is clicked.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setShowPassword((shown) => !shown)}
              className="absolute end-[3px] top-[3px] flex size-11 items-center justify-center rounded-sm border-0 bg-transparent text-muted"
              {...focusProps("password")}
            >
              <Icon name="eye" size={18} strokeWidth={2.2} />
            </button>
          }
          note={
            fieldErrors.password ? (
              <FieldError id={ids.passwordError}>{errorText(fieldErrors.password)}</FieldError>
            ) : null
          }
        >
          <input
            id={idOf("password")}
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            value={fields.password}
            onChange={(event) => actions.setField("password", event.target.value)}
            aria-invalid={passwordTone === "error" || passwordTone === "bad" ? true : undefined}
            aria-describedby={describedBy(
              fieldErrors.password && ids.passwordError,
              (showPanel || showCompact) && ids.passwordCheck,
            )}
            className={inputClass({ mono: true, trail: "toggle", tone: passwordTone })}
            {...focusProps("password")}
          />
        </Field>

        <Field
          id={idOf("passwordConfirm")}
          label={t("password.confirm")}
          lead="lock"
          leadSize={16}
          leadStrokeWidth={2.1}
          trailing={
            <>
              {derived.passwordsMatch ? (
                <span
                  aria-hidden="true"
                  data-slot="password-match"
                  className="absolute end-3.5 top-[15px] flex size-5 tl-pop items-center justify-center rounded-full bg-green text-black"
                >
                  <Icon name="check" size={11} strokeWidth={3.6} />
                </span>
              ) : null}
              <VisuallyHidden id={ids.match} aria-live="polite">
                {derived.passwordsMatch ? t("password.match") : ""}
              </VisuallyHidden>
            </>
          }
        >
          <input
            id={idOf("passwordConfirm")}
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            value={fields.passwordConfirm}
            onChange={(event) => actions.setField("passwordConfirm", event.target.value)}
            aria-invalid={confirmTone === "bad" ? true : undefined}
            aria-describedby={derived.passwordsMatch ? ids.match : undefined}
            className={inputClass({ mono: true, trail: "check", tone: confirmTone })}
            {...focusProps("passwordConfirm")}
          />
        </Field>

        {showPanel ? (
          <PasswordPanel id={ids.passwordCheck} check={password} hasPassword={hasPassword} />
        ) : null}
        {showCompact ? <PasswordCompact id={ids.passwordCheck} level={password.level} /> : null}
      </div>

      <button
        type="submit"
        aria-disabled={!derived.formValid || state.submitting ? true : undefined}
        aria-describedby={derived.formValid ? undefined : ids.missing}
        data-slot="profile-submit"
        data-valid={derived.formValid}
        // Keep the focus where it is on press: a blur here folds the password panel and would
        // move this button before the click lands.
        onMouseDown={(event) => event.preventDefault()}
        className={cn(
          "relative flex h-[58px] items-center justify-center gap-2.5 overflow-hidden rounded-md border-0 bg-red font-display text-[18px] font-bold text-on-red tl-cta",
          !derived.formValid && "opacity-50",
        )}
      >
        <span aria-hidden="true" className="tl-shine" />
        {state.submitting ? <Spinner size={20} /> : null}
        {state.submitting ? t("submitting") : t("submit")}
        {state.submitting ? null : (
          <Icon name="arrowRight" size={20} strokeWidth={2.4} className="rtl:-scale-x-100" />
        )}
      </button>
      {derived.formValid ? null : (
        <VisuallyHidden id={ids.missing}>
          {t("missing", { count: derived.missing.length })}
        </VisuallyHidden>
      )}
    </form>
  );
}
