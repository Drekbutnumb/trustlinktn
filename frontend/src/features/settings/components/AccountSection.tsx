"use client";

import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { setReducedMotion, usePrefersReducedMotion } from "@/components/motion";
import { setTheme, useTheme } from "@/components/theme";
import { Button, Icon } from "@/components/ui";
import { usePathname, useRouter, useFormatter } from "@/i18n";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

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
} from "../api";
import { LANGUAGES } from "../data";
import { Chip, SettingRow, Toggle, ToolButton } from "./parts";
import styles from "./Settings.module.css";

type Any = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Masks the middle of a value she may reveal ("Amira B••••••••"). */
function masked(v: string, keep = 7): string {
  const k = Math.min(keep, Math.max(1, Math.floor(v.length / 2)));
  return `${v.slice(0, k)}${"•".repeat(Math.max(3, Math.min(8, v.length - k)))}`;
}

/** Compte: nickname, full name, e-mail, phone, password, language, look. */
export function AccountSection({ s, onChanged }: { s: Settings | null; onChanged: () => void }) {
  const t = useTranslations("settings.account");
  const errors = useTranslations("errors.codes");
  const format = useFormatter();
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const { theme } = useTheme();
  const reduced = usePrefersReducedMotion();
  const a = (s ?? {}) as Any;
  const [open, setOpen] = useState<"nickname" | "email" | "phone" | "password" | null>(null);
  const [showName, setShowName] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  // A change of address started here waits for its own code (`/me/email/confirm`); with none, the
  // code to type is the one of the sign-up's mail (`/auth/email/verify-code`).
  const [changePending, setChangePending] = useState(false);
  const te = useTranslations("settings.email2");
  const [note, setNote] = useState<{ key: string; text: string; bad?: boolean } | null>(null);
  // The mail's link opens this page with ?email_token=: confirm it once.
  const params = useSearchParams();
  const token = params.get("email_token");
  const tried = useRef(false);
  useEffect(() => {
    if (!token || tried.current) return;
    tried.current = true;
    confirmEmail({ token }).then(
      () => {
        setNote({ key: "email", text: t("email.confirmed") });
        onChanged();
      },
      () => setNote({ key: "email", bad: true, text: t("email.linkFailed") }),
    );
  }, [token, onChanged, t]);
  const fail = (key: string, e: unknown) =>
    setNote({
      key,
      bad: true,
      text:
        e instanceof ApiError && errors.has(e.code as never)
          ? errors(e.code as never)
          : t("failed"),
    });

  return (
    <div className="divide-y divide-line2" data-testid="account-section">
      <SettingRow k={t("nickname.k")} sub={t("nickname.sub")}>
        <span className="font-mono text-[13px]" dir="ltr">
          @{str(a.nickname)}
        </span>
        <button
          type="button"
          aria-expanded={open === "nickname"}
          onClick={() => setOpen(open === "nickname" ? null : "nickname")}
          className="inline-flex h-[30px] items-center gap-1 rounded-sm border border-transparent ps-2.5 pe-1.5 text-[13px] font-semibold text-muted hover:border-line hover:bg-panel2 hover:text-text"
        >
          {t("change")}
          <span aria-hidden className="text-[17px] leading-none">
            ›
          </span>
        </button>
      </SettingRow>
      {open === "nickname" ? (
        <Editor
          label={t("nickname.new")}
          hint={
            a.nickname_change_after
              ? t("nickname.after", {
                  date: format.dateTime(new Date(str(a.nickname_change_after)), {
                    dateStyle: "medium",
                  }),
                })
              : t("nickname.rule")
          }
          onSubmit={async (v) => {
            try {
              await saveSettings({ nickname: v.replace(/^@/, "") });
              setOpen(null);
              setNote({ key: "nickname", text: t("saved") });
              onChanged();
            } catch (e) {
              fail("nickname", e);
            }
          }}
        />
      ) : null}
      <SettingRow k={t("fullName.k")} sub={t("fullName.sub")}>
        <span className="font-mono text-[13px]" dir="auto">
          {showName ? str(a.full_name) : masked(str(a.full_name))}
        </span>
        <ToolButton pressed={showName} onClick={() => setShowName((x) => !x)}>
          {t(showName ? "hide" : "show")}
        </ToolButton>
      </SettingRow>
      <SettingRow k={t("email.k")} sub={t("email.sub")}>
        <span className="font-mono text-[13px]" dir="ltr">
          {str(a.email) ? maskedEmail(str(a.email)) : "—"}
        </span>
        {a.email && !a.email_verified ? (
          <>
            <Chip tone="warn">{t("email.toConfirm")}</Chip>
            {/* the code is in the mail already sent: "Confirmer" opens the box for it */}
            <ToolButton
              pressed={emailSent}
              onClick={() => {
                setOpen(null);
                setEmailSent((x) => !x);
              }}
            >
              {t("confirm")}
            </ToolButton>
          </>
        ) : (
          <ToolButton
            pressed={open === "email"}
            onClick={() => setOpen(open === "email" ? null : "email")}
          >
            {t(a.email ? "changeIt" : "add")}
          </ToolButton>
        )}
      </SettingRow>
      {open === "email" ? (
        <Editor
          label={t("email.new")}
          type="email"
          hint={t("email.hint")}
          onSubmit={async (v) => {
            try {
              await startEmailChange(v);
              setOpen(null);
              setEmailSent(true);
              setChangePending(true);
              setNote({ key: "email", text: t("email.sent") });
            } catch (e) {
              fail("email", e);
            }
          }}
        />
      ) : null}
      {emailSent ? (
        <Editor
          label={t("email.code")}
          hint={t("email.codeHint")}
          extra={
            a.email && !a.email_verified ? (
              <>
                {changePending ? null : (
                  <ToolButton
                    onClick={() =>
                      void resendSignupEmail().then(
                        () => setNote({ key: "email", text: te("resent") }),
                        (e: unknown) => fail("email", e),
                      )
                    }
                  >
                    {te("resend")}
                  </ToolButton>
                )}
                <ToolButton
                  onClick={() => {
                    setEmailSent(false);
                    setOpen("email");
                  }}
                >
                  {t("email.other")}
                </ToolButton>
              </>
            ) : null
          }
          onSubmit={async (v) => {
            const code = v.replace(/\s/g, "");
            try {
              if (changePending || !a.email || a.email_verified) {
                await confirmEmail({ code });
              } else {
                await verifySignupEmail(code);
              }
              setEmailSent(false);
              setChangePending(false);
              setNote({ key: "email", text: t("email.confirmed") });
              onChanged();
            } catch (e) {
              fail("email", e);
            }
          }}
        />
      ) : null}
      <SettingRow k={t("phone.k")} sub={t("phone.sub")}>
        <span className="font-mono text-[13px]" dir="ltr">
          {phoneMasked(str(a.phone))}
        </span>
        <Chip tone="green">{t("phone.confirmed")}</Chip>
        <ToolButton
          pressed={open === "phone"}
          onClick={() => setOpen(open === "phone" ? null : "phone")}
        >
          {t("changeIt")}
        </ToolButton>
      </SettingRow>
      {open === "phone" ? (
        <PhoneChange
          onDone={() => {
            setOpen(null);
            setNote({ key: "phone", text: t("phone.done") });
            onChanged();
          }}
        />
      ) : null}
      <SettingRow
        k={t("password.k")}
        sub={
          a.password_changed_at
            ? t("password.changed", {
                when: format.relativeTime(new Date(str(a.password_changed_at)), new Date()),
              })
            : t("password.none")
        }
      >
        <ToolButton
          pressed={open === "password"}
          onClick={() => setOpen(open === "password" ? null : "password")}
        >
          {t("changeIt")}
        </ToolButton>
      </SettingRow>
      {open === "password" ? (
        <PasswordChange
          onDone={() => {
            setOpen(null);
            setNote({ key: "password", text: t("password.done") });
            onChanged();
          }}
        />
      ) : null}
      {note ? (
        <p
          className={cn("m-0 px-5 py-2 text-[12.5px]", note.bad ? "text-red-text" : "text-green")}
          role="status"
        >
          {note.text}
        </p>
      ) : null}

      <div className="ps-[26px] pe-6 pt-4 pb-[18px]">
        <p className="m-0 mb-3 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-text uppercase">
          {t("language")}
        </p>
        <div
          className="grid grid-cols-3 gap-3 max-[640px]:grid-cols-1"
          role="radiogroup"
          aria-label={t("language")}
        >
          {LANGUAGES.map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={locale === l}
              dir={l === "ar" ? "rtl" : "ltr"}
              onClick={() => {
                void saveSettings({ language: l }).catch(() => undefined);
                router.replace(pathname, { locale: l });
              }}
              className={styles.pick}
            >
              <span className="block font-display text-[17px] font-bold">
                {t(`languages.${l}.name`)}
              </span>
              <span className="mt-1.5 block text-[13px] leading-normal text-muted">
                {t(`languages.${l}.sentence`)}
              </span>
              <span className="mt-2 block font-mono text-[10.5px] text-faint">
                {t(`languages.${l}.dir`)}
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="ps-[26px] pe-6 pt-4 pb-[18px]">
        <p className="m-0 mb-3 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-text uppercase">
          {t("look")}
        </p>
        <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label={t("look")}>
          {(["dark", "light"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={theme === m}
              onClick={() => setTheme(m)}
              className={cn(styles.pick, styles.pickLook)}
            >
              <LookPreview mode={m} />
              <span className="mx-1.5 mt-[9px] block text-[14px] font-bold">{t(`looks.${m}`)}</span>
              <span className="mx-1.5 mt-px block text-[12px] text-muted">
                {t(`looksSub.${m}`)}
              </span>
            </button>
          ))}
        </div>
      </div>
      <SettingRow k={t("motion.k")} sub={t("motion.sub")}>
        <Toggle
          on={reduced}
          label={t("motion.k")}
          onFlip={() => setReducedMotion(!reduced)}
          testId="settings-motion"
        />
      </SettingRow>
    </div>
  );
}

function phoneMasked(p: string): string {
  const digits = p.replace(/\D/g, "");
  return digits.length >= 3 ? `+216 •• ••• ${digits.slice(-3)}` : "—";
}

/** The little page drawn in each look's card: where the menu, the titles and the cards sit. */
const LOOK_PARTS: {
  s: React.CSSProperties;
  c: "side" | "strong" | "weak" | "card" | "red" | "none";
}[] = [
  {
    s: {
      left: "5%",
      bottom: "10%",
      width: "12%",
      height: "13%",
      border: "1px solid var(--look-weak)",
    },
    c: "none",
  },
  { s: { left: 0, top: 0, bottom: 0, width: "22%", borderRadius: 0 }, c: "side" },
  { s: { left: "5%", top: "12%", width: "12%", height: "7%" }, c: "strong" },
  { s: { left: "5%", top: "28%", width: "10%", height: "5%" }, c: "weak" },
  { s: { left: "5%", top: "40%", width: "12%", height: "5%" }, c: "weak" },
  { s: { left: "28%", top: "12%", width: "34%", height: "9%" }, c: "strong" },
  { s: { left: "28%", top: "30%", width: "66%", height: "26%" }, c: "card" },
  { s: { left: "28%", top: "62%", width: "66%", height: "26%" }, c: "card" },
  { s: { left: "32%", top: "37%", width: "30%", height: "5%" }, c: "strong" },
  { s: { left: "32%", top: "46%", width: "22%", height: "4%" }, c: "weak" },
  { s: { right: "9%", top: "38%", width: "14%", height: "10%" }, c: "red" },
];

function LookPreview({ mode }: { mode: "dark" | "light" }) {
  return (
    <span aria-hidden className={styles.scr} data-mode={mode}>
      {LOOK_PARTS.map((p, i) => (
        <i key={i} style={{ ...p.s, background: `var(--look-${p.c})` }} />
      ))}
    </span>
  );
}

/** Her own address, the start hidden, the domain kept ("a••••@exemple.tn"). */
function maskedEmail(e: string): string {
  const at = e.indexOf("@");
  return at > 0 ? `${e.slice(0, 1)}••••${e.slice(at)}` : masked(e, 1);
}

function Editor({
  label,
  hint,
  type = "text",
  extra,
  onSubmit,
}: {
  label: string;
  hint?: string;
  type?: string;
  extra?: React.ReactNode;
  onSubmit: (v: string) => Promise<void>;
}) {
  const t = useTranslations("settings.account");
  const [v, setV] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex flex-wrap items-end gap-2 bg-input px-5 py-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!v.trim()) return;
        setBusy(true);
        await onSubmit(v.trim());
        setBusy(false);
      }}
    >
      <label className="min-w-56 flex-1">
        <span className="text-[12px] font-bold">{label}</span>
        <input
          type={type}
          value={v}
          onChange={(e) => setV(e.target.value)}
          className="mt-1 h-10 w-full rounded-md border border-line bg-bg px-3 text-[14px] text-text outline-none focus:border-line-hi"
        />
        {hint ? <span className="mt-1 block text-[11.5px] text-muted">{hint}</span> : null}
      </label>
      <Button type="submit" disabled={busy || !v.trim()}>
        {t("save")}
      </Button>
      {extra}
    </form>
  );
}

function PhoneChange({ onDone }: { onDone: () => void }) {
  const t = useTranslations("settings.account.phone");
  const errors = useTranslations("errors.codes");
  const [phone, setPhone] = useState("");
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const say = (e: unknown) =>
    setError(
      e instanceof ApiError && errors.has(e.code as never) ? errors(e.code as never) : t("failed"),
    );
  return (
    <div className="flex flex-col gap-2 bg-input px-5 py-3">
      {!challenge ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            try {
              const r = (await startPhoneChange(phone)) as { challenge_id: string };
              setChallenge(r.challenge_id);
            } catch (er) {
              say(er);
            }
          }}
        >
          <label className="min-w-56 flex-1">
            <span className="text-[12px] font-bold">{t("new")}</span>
            <input
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+216 •• ••• •••"
              className="mt-1 h-10 w-full rounded-md border border-line bg-bg px-3 font-mono text-[14px] text-text outline-none"
            />
          </label>
          <Button type="submit" disabled={!phone.trim()}>
            {t("sendCode")}
          </Button>
        </form>
      ) : (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            try {
              await verifyPhoneChange(challenge, code.trim());
              onDone();
            } catch (er) {
              say(er);
            }
          }}
        >
          <label className="flex-1">
            <span className="text-[12px] font-bold">{t("code")}</span>
            <input
              inputMode="numeric"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="mt-1 h-10 w-40 rounded-md border border-line bg-bg px-3 font-mono text-[16px] tracking-[0.3em] text-text outline-none"
            />
          </label>
          <Button type="submit" disabled={code.trim().length < 4}>
            {t("confirm")}
          </Button>
        </form>
      )}
      <p
        className={cn("m-0 text-[11.5px]", error ? "text-red-text" : "text-muted")}
        role={error ? "alert" : undefined}
      >
        <Icon name="info" size={11} /> {error ?? t("oldTold")}
      </p>
    </div>
  );
}

function PasswordChange({ onDone }: { onDone: () => void }) {
  const t = useTranslations("settings.account.password");
  const errors = useTranslations("errors.codes");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex flex-wrap items-end gap-2 bg-input px-5 py-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        try {
          await changePassword(current, next);
          onDone();
        } catch (er) {
          setError(
            er instanceof ApiError && errors.has(er.code as never)
              ? errors(er.code as never)
              : t("failed"),
          );
        }
      }}
    >
      <label className="min-w-48 flex-1">
        <span className="text-[12px] font-bold">{t("current")}</span>
        <input
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          className="mt-1 h-10 w-full rounded-md border border-line bg-bg px-3 text-[14px] text-text outline-none"
        />
      </label>
      <label className="min-w-48 flex-1">
        <span className="text-[12px] font-bold">{t("new")}</span>
        <input
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          className="mt-1 h-10 w-full rounded-md border border-line bg-bg px-3 text-[14px] text-text outline-none"
        />
      </label>
      <Button type="submit" disabled={!current || next.length < 8}>
        {t("save")}
      </Button>
      <p
        className={cn("m-0 w-full text-[11.5px]", error ? "text-red-text" : "text-muted")}
        role={error ? "alert" : undefined}
      >
        {error ?? t("others")}
      </p>
    </form>
  );
}
