/**
 * Compte (website: AccountSection): nickname, full name (hidden until she taps "Voir"), e-mail,
 * phone and password, each change confirmed by a code or her password. Phone touch: each change
 * opens in a sheet, the result comes back as a toast. The phone's own preferences (language of
 * the app, dark mode, fewer animations) live in Profil: this section links there, and keeps the
 * account's language (the one of the e-mails and SMS) in step with the app's.
 */
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { Button, Input, Sheet, Text, useToast } from "@/components/ui";
import { useAppLocale, useFormatter, useTranslations } from "@/lib/i18n";

import { masked, maskedEmail, phoneMasked, str } from "../logic";
import {
  changePassword,
  confirmEmail,
  resendSignupEmail,
  saveSettings,
  startEmailChange,
  startPhoneChange,
  verifyPhoneChange,
  verifySignupEmail,
  type Settings,
} from "../web/api";
import { Block, Fact, GoLink, Loading, Note, Row, useErrorText, Value, type Loaded } from "./parts";

type Open = "nickname" | "email" | "emailCode" | "phone" | "password" | null;

export function AccountSection({
  s,
  emailToken,
}: {
  s: Loaded<Settings>;
  emailToken: string | null;
}) {
  const t = useTranslations("settings.account");
  const ta = useTranslations("app.settings");
  const format = useFormatter();
  const toast = useToast();
  const { locale } = useAppLocale();
  const [open, setOpen] = useState<Open>(null);
  const [showName, setShowName] = useState(false);
  const a = (s.data ?? {}) as Record<string, unknown>;

  // the mail's link opens this page with ?email_token=: confirm it once
  const tried = useRef(false);
  useEffect(() => {
    if (!emailToken || tried.current) return;
    tried.current = true;
    confirmEmail({ token: emailToken }).then(
      () => {
        toast.show(t("email.confirmed"), "success");
        s.reload();
      },
      () => toast.show(t("email.linkFailed"), "error"),
    );
  }, [emailToken, s, t, toast]);

  if (!s.data) return <Loading rows={5} />;

  const done = (text: string) => {
    setOpen(null);
    toast.show(text, "success");
    s.reload();
  };
  const unconfirmed = !!a.email && !a.email_verified;
  const accountLang = str(a.language) as "fr" | "ar" | "en";

  return (
    <View style={{ gap: 14 }}>
      <Block testID="account-section">
        <Row k={t("nickname.k")} sub={t("nickname.sub")}>
          <Value>@{str(a.nickname)}</Value>
          <View style={{ flex: 1 }} />
          <Button
            size="sm"
            variant="outline"
            label={t("change")}
            onPress={() => setOpen("nickname")}
          />
        </Row>
        <Row k={t("fullName.k")} sub={t("fullName.sub")}>
          <Value>{showName ? str(a.full_name) : masked(str(a.full_name))}</Value>
          <View style={{ flex: 1 }} />
          <Button
            size="sm"
            variant={showName ? "secondary" : "outline"}
            label={t(showName ? "hide" : "show")}
            icon={showName ? "eyeOff" : "eye"}
            haptic={false}
            onPress={() => setShowName((x) => !x)}
          />
        </Row>
        <Row k={t("email.k")} sub={t("email.sub")}>
          <Value>{str(a.email) ? maskedEmail(str(a.email)) : "—"}</Value>
          {unconfirmed ? <Fact tone="warn" label={t("email.toConfirm")} /> : null}
          <View style={{ flex: 1 }} />
          {unconfirmed ? (
            // the code is in the mail already sent: "Confirmer" opens the box for it
            <Button size="sm" label={t("confirm")} onPress={() => setOpen("emailCode")} />
          ) : (
            <Button
              size="sm"
              variant="outline"
              label={t(a.email ? "changeIt" : "add")}
              onPress={() => setOpen("email")}
            />
          )}
        </Row>
        <Row k={t("phone.k")} sub={t("phone.sub")}>
          <Value>{phoneMasked(str(a.phone))}</Value>
          <Fact tone="green" label={t("phone.confirmed")} />
          <View style={{ flex: 1 }} />
          <Button
            size="sm"
            variant="outline"
            label={t("changeIt")}
            onPress={() => setOpen("phone")}
          />
        </Row>
        <Row
          k={t("password.k")}
          sub={
            a.password_changed_at
              ? t("password.changed", {
                  when: format.relativeTime(new Date(str(a.password_changed_at)), new Date()),
                })
              : t("password.none")
          }
          end={
            <Button
              size="sm"
              variant="outline"
              label={t("changeIt")}
              onPress={() => setOpen("password")}
            />
          }
        />
      </Block>

      <Block>
        <Row k={ta("prefs.k")} sub={ta("prefs.sub")}>
          <GoLink label={ta("prefs.go")} href="/profile" testID="settings-prefs" />
        </Row>
        <Row
          k={ta("accountLanguage.k")}
          sub={ta("accountLanguage.sub", {
            lang: accountLang ? t(`languages.${accountLang}.name`) : "—",
          })}
        >
          {accountLang && accountLang !== locale ? (
            <Button
              size="sm"
              variant="outline"
              label={ta("accountLanguage.use", { lang: t(`languages.${locale}.name`) })}
              onPress={() =>
                void saveSettings({ language: locale }).then(
                  () => done(t("saved")),
                  () => toast.show(t("failed"), "error"),
                )
              }
            />
          ) : (
            <Fact tone="green" label={ta("accountLanguage.same")} />
          )}
        </Row>
      </Block>

      <NicknameSheet
        open={open === "nickname"}
        after={str(a.nickname_change_after)}
        onClose={() => setOpen(null)}
        onDone={() => done(t("saved"))}
      />
      <EmailSheet
        mode={open === "email" ? "new" : open === "emailCode" ? "code" : null}
        canChange={unconfirmed}
        unconfirmed={unconfirmed}
        onMode={setOpen}
        onDone={(text) => done(text)}
      />
      <PhoneSheet
        open={open === "phone"}
        onClose={() => setOpen(null)}
        onDone={() => done(t("phone.done"))}
      />
      <PasswordSheet
        open={open === "password"}
        onClose={() => setOpen(null)}
        onDone={() => done(t("password.done"))}
      />
    </View>
  );
}

function NicknameSheet({
  open,
  after,
  onClose,
  onDone,
}: {
  open: boolean;
  after: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("settings.account");
  const format = useFormatter();
  const errorText = useErrorText(t("failed"));
  const [v, setV] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    if (!v.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await saveSettings({ nickname: v.trim().replace(/^@/, "") });
      setV("");
      onDone();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("nickname.k")}
      footer={
        <Button
          block
          size="lg"
          label={t("save")}
          loading={busy}
          disabled={!v.trim()}
          onPress={() => void submit()}
        />
      }
    >
      <Input
        label={t("nickname.new")}
        value={v}
        onChangeText={setV}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        mono
        error={error}
        hint={
          after
            ? t("nickname.after", {
                date: format.dateTime(new Date(after), { dateStyle: "medium" }),
              })
            : t("nickname.rule")
        }
        onSubmitEditing={() => void submit()}
      />
    </Sheet>
  );
}

function EmailSheet({
  mode,
  canChange,
  unconfirmed,
  onMode,
  onDone,
}: {
  mode: "new" | "code" | null;
  canChange: boolean;
  /** Her address is not confirmed yet (the sign-up's mail, or a change). */
  unconfirmed: boolean;
  onMode: (m: Open) => void;
  onDone: (text: string) => void;
}) {
  const t = useTranslations("settings.account");
  const te = useTranslations("settings.email2");
  const errorText = useErrorText(t("failed"));
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A change of address started here waits for its own code (`/me/email/confirm`); with none, the
  // code to type is the one of the sign-up's mail (`/auth/email/verify-code`).
  const [sent, setSent] = useState(false);
  const [resent, setResent] = useState(false);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (mode === "new") {
        await startEmailChange(email.trim());
        setEmail("");
        setSent(true);
        setResent(false);
        onMode("emailCode");
      } else {
        const typed = code.replace(/\s/g, "");
        if (sent || !unconfirmed) await confirmEmail({ code: typed });
        else await verifySignupEmail(typed);
        setCode("");
        setSent(false);
        onDone(t("email.confirmed"));
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const resend = async () => {
    setError(null);
    try {
      await resendSignupEmail();
      setResent(true);
    } catch (e) {
      setError(errorText(e));
    }
  };
  const ready =
    mode === "new" ? /\S+@\S+\.\S+/.test(email.trim()) : code.replace(/\s/g, "").length >= 6;
  return (
    <Sheet
      open={mode !== null}
      onClose={() => {
        setError(null);
        onMode(null);
      }}
      title={t("email.k")}
      footer={
        <Button
          block
          size="lg"
          label={mode === "new" ? t("save") : t("confirm")}
          loading={busy}
          disabled={!ready}
          onPress={() => void submit()}
        />
      }
    >
      {mode === "new" ? (
        <Input
          label={t("email.new")}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          autoFocus
          error={error}
          hint={t("email.hint")}
        />
      ) : (
        <>
          {sent ? <Note text={t("email.sent")} /> : null}
          {resent ? <Note text={te("resent")} /> : null}
          <Input
            label={t("email.code")}
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={8}
            mono
            autoFocus
            error={error}
            hint={t("email.codeHint")}
            style={{ fontSize: 20, letterSpacing: 6 }}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {unconfirmed && !sent ? (
              <Button
                variant="outline"
                size="sm"
                icon="mail"
                label={te("resend")}
                haptic={false}
                onPress={() => void resend()}
                testID="email-resend"
              />
            ) : null}
            {canChange ? (
              <Button
                variant="ghost"
                size="sm"
                label={t("email.other")}
                haptic={false}
                onPress={() => {
                  setError(null);
                  onMode("email");
                }}
              />
            ) : null}
          </View>
        </>
      )}
    </Sheet>
  );
}

function PhoneSheet({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("settings.account.phone");
  const errorText = useErrorText(t("failed"));
  const [phone, setPhone] = useState("");
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reset = () => {
    setPhone("");
    setChallenge(null);
    setCode("");
    setError(null);
  };
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (!challenge) {
        const r = (await startPhoneChange(phone.trim())) as { challenge_id: string };
        setChallenge(r.challenge_id);
      } else {
        await verifyPhoneChange(challenge, code.trim());
        reset();
        onDone();
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title={t("k")}
      footer={
        <Button
          block
          size="lg"
          label={challenge ? t("confirm") : t("sendCode")}
          loading={busy}
          disabled={challenge ? code.trim().length < 4 : !phone.trim()}
          onPress={() => void submit()}
        />
      }
    >
      <Input
        label={t("new")}
        value={phone}
        onChangeText={setPhone}
        editable={!challenge}
        keyboardType="phone-pad"
        autoComplete="tel"
        placeholder="+216 •• ••• •••"
        mono
        autoFocus
        error={challenge ? null : error}
      />
      {challenge ? (
        <Input
          label={t("code")}
          value={code}
          onChangeText={setCode}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={8}
          mono
          autoFocus
          error={error}
          style={{ fontSize: 20, letterSpacing: 6 }}
        />
      ) : null}
      <Text size={12.5} tone="muted">
        {t("oldTold")}
      </Text>
    </Sheet>
  );
}

function PasswordSheet({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("settings.account.password");
  const errorText = useErrorText(t("failed"));
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reset = () => {
    setCurrent("");
    setNext("");
    setError(null);
  };
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await changePassword(current, next);
      reset();
      onDone();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title={t("k")}
      footer={
        <Button
          block
          size="lg"
          label={t("save")}
          loading={busy}
          disabled={!current || next.length < 8}
          onPress={() => void submit()}
        />
      }
    >
      <Input
        label={t("current")}
        value={current}
        onChangeText={setCurrent}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        autoFocus
      />
      <Input
        label={t("new")}
        value={next}
        onChangeText={setNext}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        error={error}
        hint={t("others")}
      />
    </Sheet>
  );
}
