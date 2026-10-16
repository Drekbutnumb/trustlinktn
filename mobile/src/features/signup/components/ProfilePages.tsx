/**
 * Step 3, "Votre profil" (website profile/ProfileStep.tsx), on the phone in four pages:
 *
 * - type: the done strips (number with "Modifier", code), "Vous êtes", and for a store the
 *   question "a-t-elle déjà une page ailleurs ?" with the link of its page (and the platform it
 *   was read as) or the name of a store born here;
 * - identity: Nom complet (privé), Pseudo (public, its live check and "Prendre @x");
 * - email: E-mail (privé; required for a store born here, its verification);
 * - password: Mot de passe + Confirmer, the live check, then "Créer mon compte".
 *
 * Every rule and word is the website's. Server refusals are said under their field; the field's
 * page opens and the field takes the focus. General errors (`formError`, `accountExists`) are
 * said at the bottom of the page, as the website's card footer does.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, TextInput, View } from "react-native";

import { Button, Icon, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { firstFieldOn, PROFILE_PAGES, type ProfilePageId } from "../data";
import { useErrorText } from "../errors";
import {
  formatFullPhone,
  isDetectedPlatform,
  STORE_NAME_MAX,
  type StoreNameStatus,
} from "../rules";
import { firstMissing, useSignupFlow } from "../useSignupFlow";
import type { SignupField } from "../web/types";
import { AccountTypeChoice, StoreKindChoice } from "./Choices";
import { Field, FieldError, FieldHint, type FieldTone } from "./Field";
import { PasswordCompact, PasswordPanel } from "./PasswordPanel";
import {
  AccountExists,
  DoneStrip,
  isolate,
  Pill,
  StepError,
  TextLink,
  useForwardIcon,
} from "./parts";

type NoteTone = "faint" | "warn" | "error" | "ok";

const NOTE_TEXT: Record<NoteTone, keyof ThemeColors> = {
  faint: "faint",
  warn: "warnText",
  error: "redText",
  ok: "green",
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

type Refs = Partial<Record<SignupField, TextInput | null>>;

/** The current page of the profile, with the focus requests of the flow. */
export function ProfilePages() {
  const { state, pages } = useSignupFlow();
  const refs = useRef<Refs>({});
  const page = PROFILE_PAGES[pages.page] ?? PROFILE_PAGES[0];

  // A refused or missing field: its page is open, the field takes the focus once it is drawn.
  useEffect(() => {
    const request = pages.focusRequest;
    if (!request || !page.fields.includes(request.field)) return;
    const id = setTimeout(() => refs.current[request.field]?.focus(), 120);
    return () => clearTimeout(id);
  }, [pages.focusRequest, page]);

  const register = (field: SignupField) => (node: TextInput | null) => {
    refs.current[field] = node;
  };
  const focusNext = (field: SignupField) => refs.current[field]?.focus();

  let body: ReactNode;
  switch (page.id) {
    case "type":
      body = <TypePage register={register} />;
      break;
    case "identity":
      body = <IdentityPage register={register} focusNext={focusNext} />;
      break;
    case "email":
      body = <EmailPage register={register} />;
      break;
    case "password":
      body = <PasswordPage register={register} focusNext={focusNext} />;
      break;
  }

  return (
    <View style={{ gap: 20 }} testID={`profile-page-${page.id}`}>
      {body}
      {state.accountExists ? (
        <AccountExists />
      ) : (
        <StepError code={state.formError} retryAt={state.rateLimitedUntil} />
      )}
    </View>
  );
}

type Register = (field: SignupField) => (node: TextInput | null) => void;

/* ---------------------------------------------------------------- type */

function TypePage({ register }: { register: Register }) {
  const t = useTranslations("signup.profile");
  const tStack = useTranslations("signup.stack");
  const tKinds = useTranslations("scanner.detected.kinds");
  const tCommon = useTranslations("common");
  const th = useTheme();
  const errorText = useErrorText();
  const { state, derived, actions } = useSignupFlow();
  const { fields, fieldErrors } = state;
  const isStore = state.accountType === "store";

  const storeNameServer = fieldErrors.storeName;
  const storeNameNote: { tone: NoteTone; text: string } = storeNameServer
    ? { tone: "warn", text: errorText(storeNameServer) }
    : {
        tone: STORE_NAME_HINT[derived.storeName].tone,
        text: t(`storeName.hint.${STORE_NAME_HINT[derived.storeName].key}`),
      };
  const store = derived.store;
  const storeError = fieldErrors.storeUrl;

  return (
    <>
      <View style={{ gap: 8 }}>
        <DoneStrip
          name={tStack("steps.phone.name")}
          value={isolate(formatFullPhone(state.phone))}
          badge={<Pill icon="lock" label={tStack("encrypted")} />}
        >
          <TextLink
            label={tStack("edit")}
            accessibilityLabel={tStack("editLabel")}
            onPress={actions.changeNumber}
            testID="strip-edit-phone"
            size={13.5}
          />
        </DoneStrip>
        <DoneStrip name={tStack("steps.code.name")} value={tStack("steps.code.done")} />
      </View>

      <AccountTypeChoice value={state.accountType} onChange={actions.setAccountType} />

      {isStore ? (
        <View style={{ gap: 14 }} testID="store-part">
          <StoreKindChoice value={state.storeKind} onChange={actions.setStoreKind} />
          {derived.native ? (
            <Field
              testID="field-storeName"
              inputRef={register("storeName")}
              label={t("storeName.label")}
              tone={NOTE_BORDER[storeNameNote.tone]}
              value={fields.storeName}
              onChangeText={(value) => actions.setField("storeName", value)}
              placeholder={t("storeName.placeholder")}
              maxLength={STORE_NAME_MAX}
              autoComplete="organization"
              textContentType="organizationName"
              returnKeyType="next"
              onFocus={() => actions.setFocus("storeName")}
              onBlur={() => actions.setFocus(null)}
              note={
                <>
                  <Text
                    size={12.5}
                    weight={600}
                    tone={NOTE_TEXT[storeNameNote.tone]}
                    accessibilityLiveRegion="polite"
                    testID="store-name-status"
                  >
                    {storeNameNote.text}
                  </Text>
                  <FieldHint>{t("storeName.after")}</FieldHint>
                </>
              }
            />
          ) : (
            <Field
              testID="field-storeUrl"
              inputRef={register("storeUrl")}
              label={t("store.label")}
              mono
              tone={storeError ? "error" : store ? "ok" : "neutral"}
              value={fields.storeUrl}
              onChangeText={(value) => actions.setField("storeUrl", value)}
              placeholder={t("store.placeholder")}
              keyboardType="url"
              autoComplete="url"
              textContentType="URL"
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              returnKeyType="next"
              onFocus={() => actions.setFocus("storeUrl")}
              onBlur={() => actions.setFocus(null)}
              note={
                <>
                  {store ? (
                    <View
                      testID="store-detected"
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        alignSelf: "flex-start",
                        gap: 6,
                        height: 28,
                        paddingHorizontal: 10,
                        borderRadius: 7,
                        backgroundColor: th.colors.panel2,
                      }}
                    >
                      <View
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: 3,
                          backgroundColor: th.colors.green,
                        }}
                      />
                      <Text size={12.5} weight={700}>
                        {isDetectedPlatform(store.platform)
                          ? tKinds(store.platform)
                          : store.platform}
                        {store.handle ? ` ${tCommon("separator")} ` : ""}
                        {store.handle ? isolate(`@${store.handle}`) : null}
                      </Text>
                    </View>
                  ) : null}
                  {storeError ? (
                    <FieldError>{errorText(storeError)}</FieldError>
                  ) : (
                    <FieldHint>{t("store.hint")}</FieldHint>
                  )}
                </>
              }
            />
          )}
        </View>
      ) : null}
    </>
  );
}

/* ---------------------------------------------------------------- identity */

interface NicknameNote {
  tone: NoteTone;
  text: string;
  dot: boolean;
  /** "Prendre @amira.tn" when the nickname is taken. */
  suggestion: string | null;
}

function IdentityPage({
  register,
  focusNext,
}: {
  register: Register;
  focusNext: (field: SignupField) => void;
}) {
  const t = useTranslations("signup.profile");
  const th = useTheme();
  const errorText = useErrorText();
  const { state, derived, actions, pages } = useSignupFlow();
  const { fields, fieldErrors } = state;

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
    if (!fields.nickname)
      return { tone: "faint", text: t("nickname.hint"), dot: false, suggestion: null };
    switch (check.status) {
      case "checking":
        return { tone: "faint", text: t("nickname.checking"), dot: true, suggestion: null };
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

  return (
    <>
      <Field
        testID="field-fullName"
        inputRef={register("fullName")}
        label={t("fullName.label")}
        privacy="private"
        lead="user"
        tone={fieldErrors.fullName ? "error" : "neutral"}
        value={fields.fullName}
        onChangeText={(value) => actions.setField("fullName", value)}
        placeholder={t("fullName.placeholder")}
        autoComplete="name"
        textContentType="name"
        autoCapitalize="words"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => focusNext("nickname")}
        onFocus={() => actions.setFocus("fullName")}
        onBlur={() => actions.setFocus(null)}
        note={
          fieldErrors.fullName ? <FieldError>{errorText(fieldErrors.fullName)}</FieldError> : null
        }
      />
      <Field
        testID="field-nickname"
        inputRef={register("nickname")}
        label={t("nickname.label")}
        privacy="public"
        lead="at"
        mono
        tone={NOTE_BORDER[nick.tone]}
        value={fields.nickname}
        onChangeText={(value) => actions.setField("nickname", value)}
        placeholder={t("nickname.placeholder")}
        autoComplete="username-new"
        textContentType="username"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        returnKeyType="next"
        onSubmitEditing={() => {
          if (firstFieldOn(pages.page, derived.missing) === null) pages.setPage(pages.page + 1);
        }}
        onFocus={() => actions.setFocus("nickname")}
        onBlur={() => actions.setFocus(null)}
        note={
          <View
            testID="nickname-status"
            accessibilityLiveRegion="polite"
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 6,
              minHeight: 18,
            }}
          >
            {nick.dot ? (
              <View
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: th.colors[NOTE_TEXT[nick.tone]],
                }}
              />
            ) : null}
            <Text size={12.5} weight={600} tone={NOTE_TEXT[nick.tone]} style={{ flexShrink: 1 }}>
              {nick.text}
            </Text>
            {nick.suggestion ? (
              <Pressable
                testID="nickname-suggestion"
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => {
                  actions.useNicknameSuggestion();
                  pages.requestFocus("nickname");
                }}
                style={{ minHeight: 32, justifyContent: "center", paddingStart: 4 }}
              >
                <Text
                  size={12.5}
                  weight={700}
                  style={{ textDecorationLine: "underline", textDecorationColor: th.colors.red }}
                >
                  {t.rich("nickname.suggest", { suggestion: nick.suggestion, ltr: isolate })}
                </Text>
              </Pressable>
            ) : null}
          </View>
        }
      />
    </>
  );
}

/* ---------------------------------------------------------------- e-mail */

function EmailPage({ register }: { register: Register }) {
  const t = useTranslations("signup.profile");
  const errorText = useErrorText();
  const { state, derived, actions, pages } = useSignupFlow();
  const { fields, fieldErrors, focus } = state;
  // A typed address that does not look right, once the reader moved on.
  const emailFormatHint =
    !fieldErrors.email &&
    fields.email.trim().length > 0 &&
    !derived.emailValid &&
    focus !== "email";
  return (
    <Field
      testID="field-email"
      inputRef={register("email")}
      label={t("email.label")}
      privacy="private"
      lead="mail"
      tone={
        fieldErrors.email
          ? "error"
          : emailFormatHint
            ? "warn"
            : derived.emailValid
              ? "ok"
              : "neutral"
      }
      value={fields.email}
      onChangeText={(value) => actions.setField("email", value)}
      placeholder={t("email.placeholder")}
      keyboardType="email-address"
      autoComplete="email"
      textContentType="emailAddress"
      autoCapitalize="none"
      autoCorrect={false}
      spellCheck={false}
      ltr
      returnKeyType="next"
      onSubmitEditing={() => {
        if (firstFieldOn(pages.page, derived.missing) === null) pages.setPage(pages.page + 1);
      }}
      onFocus={() => actions.setFocus("email")}
      onBlur={() => actions.setFocus(null)}
      note={
        fieldErrors.email ? (
          <FieldError>{errorText(fieldErrors.email)}</FieldError>
        ) : emailFormatHint ? (
          <Text size={12.5} weight={600} tone="warnText" testID="email-format">
            {errorText("email_invalid")}
          </Text>
        ) : (
          <FieldHint>{derived.native ? t("email.hintStore") : t("email.hint")}</FieldHint>
        )
      }
    />
  );
}

/* ---------------------------------------------------------------- password */

function PasswordPage({
  register,
  focusNext,
}: {
  register: Register;
  focusNext: (field: SignupField) => void;
}) {
  const t = useTranslations("signup.profile");
  const th = useTheme();
  const errorText = useErrorText();
  const { state, derived, actions } = useSignupFlow();
  const { fields, fieldErrors, focus } = state;
  const [shown, setShown] = useState(false);

  const password = derived.password;
  const hasPassword = fields.password.length > 0;
  // Open while typing the password itself (drawing), or while a rule still fails.
  const showPanel = focus === "password" || (hasPassword && !password.allOk);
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

  return (
    <>
      <Field
        testID="field-password"
        inputRef={register("password")}
        label={t("password.label")}
        lead="lock"
        mono
        tone={passwordTone}
        value={fields.password}
        onChangeText={(value) => actions.setField("password", value)}
        secureTextEntry={!shown}
        autoComplete="new-password"
        textContentType="newPassword"
        passwordRules="minlength: 8;"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => focusNext("passwordConfirm")}
        onFocus={() => actions.setFocus("password")}
        onBlur={() => actions.setFocus(null)}
        trailing={
          <Pressable
            testID="password-toggle"
            accessibilityRole="button"
            accessibilityLabel={shown ? t("password.hide") : t("password.show")}
            onPress={() => setShown((v) => !v)}
            style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name={shown ? "eyeOff" : "eye"} size={18} strokeWidth={2.2} tone="muted" />
          </Pressable>
        }
        note={
          fieldErrors.password ? <FieldError>{errorText(fieldErrors.password)}</FieldError> : null
        }
      />
      <Field
        testID="field-passwordConfirm"
        inputRef={register("passwordConfirm")}
        label={t("password.confirm")}
        lead="lock"
        mono
        tone={confirmTone}
        value={fields.passwordConfirm}
        onChangeText={(value) => actions.setField("passwordConfirm", value)}
        secureTextEntry={!shown}
        autoComplete="new-password"
        textContentType="newPassword"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="go"
        onSubmitEditing={() => {
          if (derived.formValid) void actions.submit();
        }}
        onFocus={() => actions.setFocus("passwordConfirm")}
        onBlur={() => actions.setFocus(null)}
        trailing={
          derived.passwordsMatch ? (
            <View
              testID="password-match"
              accessibilityLabel={t("password.match")}
              style={{
                width: 44,
                height: 44,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <View
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: 10,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: th.colors.green,
                }}
              >
                <Icon name="check" size={11} strokeWidth={3.6} tone="bg" />
              </View>
            </View>
          ) : null
        }
      />
      {showPanel ? <PasswordPanel check={password} hasPassword={hasPassword} /> : null}
      {showCompact ? <PasswordCompact level={password.level} /> : null}
    </>
  );
}

/* ---------------------------------------------------------------- footer */

/**
 * The sticky action of a profile page: "Continuer" to the next page, "Créer mon compte" on the
 * last. It looks off until the page is complete; a press then sends the focus to what is missing
 * (the website's "Créer mon compte" does the same for the whole form).
 */
export function ProfileFooter() {
  const t = useTranslations("signup.profile");
  const tApp = useTranslations("app.signup");
  const { state, derived, actions, pages } = useSignupFlow();
  const forward = useForwardIcon();
  const last = pages.page === PROFILE_PAGES.length - 1;
  const pageMissing = firstFieldOn(pages.page, derived.missing);
  const ready = last ? derived.formValid && !state.submitting : pageMissing === null;

  function press() {
    if (last) {
      if (state.submitting) return;
      const missing = firstMissing(derived);
      if (missing) {
        pages.requestFocus(missing);
        return;
      }
      void actions.submit();
      return;
    }
    if (pageMissing) {
      pages.requestFocus(pageMissing);
      return;
    }
    pages.setPage(pages.page + 1);
  }

  return (
    <Button
      testID={last ? "profile-submit" : "profile-next"}
      label={last ? (state.submitting ? t("submitting") : t("submit")) : tApp("next")}
      iconEnd={state.submitting ? undefined : forward}
      loading={last && state.submitting}
      size="xl"
      block
      accessibilityHint={
        last && !derived.formValid ? t("missing", { count: derived.missing.length }) : undefined
      }
      style={ready ? undefined : { opacity: 0.5 }}
      onPress={press}
    />
  );
}

/** The page ids, for the screen's titles (`app.signup.pages.<id>`). */
export type { ProfilePageId };
