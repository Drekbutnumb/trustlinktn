"use client";

import { useSearchParams } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { setReducedMotion, usePrefersReducedMotion } from "@/components/motion";
import { setTheme, useTheme } from "@/components/theme";
import { Button, Icon } from "@/components/ui";
import { usePathname, useRouter } from "@/i18n";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

import {
  changePassword,
  confirmEmail,
  saveSettings,
  startEmailChange,
  startPhoneChange,
  verifyPhoneChange,
  type Settings,
} from "../api";
import { LANGUAGES } from "../data";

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
      <Row k={t("nickname.k")} sub={t("nickname.sub")}>
        <span className="font-mono text-[13px] font-bold">@{str(a.nickname)}</span>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setOpen(open === "nickname" ? null : "nickname")}
        >
          {t("change")} ›
        </Button>
      </Row>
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
      <Row k={t("fullName.k")} sub={t("fullName.sub")}>
        <span className="font-mono text-[13px] font-bold">
          {showName ? str(a.full_name) : masked(str(a.full_name))}
        </span>
        <Button variant="secondary" size="sm" onClick={() => setShowName((x) => !x)}>
          {t(showName ? "hide" : "show")}
        </Button>
      </Row>
      <Row k={t("email.k")} sub={t("email.sub")}>
        <span className="font-mono text-[13px] font-bold">
          {str(a.email) ? masked(str(a.email), 1) : "—"}
        </span>
        {a.email && !a.email_verified ? (
          <span className="rounded-sm border border-warn-text px-1.5 text-[11px] font-bold text-warn-text">
            {t("email.toConfirm")}
          </span>
        ) : null}
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setOpen(open === "email" ? null : "email")}
        >
          {t(a.email ? "change" : "add")}
        </Button>
      </Row>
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
          onSubmit={async (v) => {
            try {
              await confirmEmail({ code: v.replace(/s/g, "") });
              setEmailSent(false);
              setNote({ key: "email", text: t("email.confirmed") });
              onChanged();
            } catch (e) {
              fail("email", e);
            }
          }}
        />
      ) : null}
      <Row k={t("phone.k")} sub={t("phone.sub")}>
        <span className="font-mono text-[13px] font-bold">{phoneMasked(str(a.phone))}</span>
        <span className="rounded-sm border border-green px-1.5 text-[11px] font-bold text-green">
          {t("phone.confirmed")}
        </span>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setOpen(open === "phone" ? null : "phone")}
        >
          {t("change")}
        </Button>
      </Row>
      {open === "phone" ? (
        <PhoneChange
          onDone={() => {
            setOpen(null);
            setNote({ key: "phone", text: t("phone.done") });
            onChanged();
          }}
        />
      ) : null}
      <Row
        k={t("password.k")}
        sub={
          a.password_changed_at
            ? t("password.changed", {
                when: format.relativeTime(new Date(str(a.password_changed_at)), new Date()),
              })
            : t("password.none")
        }
      >
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setOpen(open === "password" ? null : "password")}
        >
          {t("change")}
        </Button>
      </Row>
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

      <div className="px-5 py-4">
        <p className="m-0 mb-2 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("language")}
        </p>
        <div
          className="grid grid-cols-3 gap-2.5 max-[640px]:grid-cols-1"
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
              className={cn(
                "rounded-lg border p-3 text-start",
                locale === l
                  ? "border-text bg-panel2"
                  : "border-line bg-transparent hover:border-line-hi",
              )}
            >
              <strong className="block text-[14px]">{t(`languages.${l}.name`)}</strong>
              <span className="mt-1 block text-[12.5px] text-muted">
                {t(`languages.${l}.sentence`)}
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="px-5 py-4">
        <p className="m-0 mb-2 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("look")}
        </p>
        <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label={t("look")}>
          {(["dark", "light"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={theme === m}
              onClick={() => setTheme(m)}
              className={cn(
                "flex items-center gap-3 rounded-lg border p-3 text-start",
                theme === m
                  ? "border-text bg-panel2"
                  : "border-line bg-transparent hover:border-line-hi",
              )}
            >
              <span
                aria-hidden
                className="h-10 w-16 rounded-sm border border-line-hi"
                style={{ background: m === "dark" ? "var(--screen)" : "var(--screen-text)" }}
              />
              <strong className="text-[13.5px]">{t(`looks.${m}`)}</strong>
            </button>
          ))}
        </div>
        <label className="mt-3 flex cursor-pointer items-center gap-3 rounded-lg border border-line p-3">
          <span className="min-w-0 flex-1">
            <strong className="block text-[13.5px]">{t("motion.k")}</strong>
            <span className="text-[12.5px] text-muted">{t("motion.sub")}</span>
          </span>
          <input
            type="checkbox"
            checked={reduced}
            onChange={(e) => setReducedMotion(e.target.checked)}
            className="size-5"
            data-testid="settings-motion"
          />
        </label>
      </div>
    </div>
  );
}

function phoneMasked(p: string): string {
  const digits = p.replace(/\D/g, "");
  return digits.length >= 3 ? `+216 •• ••• ${digits.slice(-3)}` : "—";
}

function Row({ k, sub, children }: { k: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-5 py-3.5">
      <span className="min-w-0 flex-1">
        <strong className="block text-[14px]">{k}</strong>
        {sub ? <span className="text-[12.5px] text-muted">{sub}</span> : null}
      </span>
      <span className="flex flex-wrap items-center gap-2">{children}</span>
    </div>
  );
}

function Editor({
  label,
  hint,
  type = "text",
  onSubmit,
}: {
  label: string;
  hint?: string;
  type?: string;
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
