"use client";

import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";

import { Button, Icon, Mono, SegmentedSwitch } from "@/components/ui";
import { cn } from "@/lib/utils";

import { EMPTY_CREATE, STAFF_ROLES, type StaffAccount, type StaffCreateForm, type StaffRole } from "../data";
import { canCreate, createErrorKey, createFieldErrors, nicknameFrom } from "../logic";
import { INPUT, PasswordField } from "./PasswordField";

export interface CreateState {
  busy: boolean;
  error: string | null;
  created: { account: StaffAccount; password: string } | null;
}

export function CreateForm({
  state,
  onSubmit,
  onClose,
}: {
  state: CreateState;
  onSubmit: (form: StaffCreateForm) => void;
  onClose: () => void;
}) {
  const t = useTranslations("modStaff.create");
  const tr = useTranslations("modStaff.role");
  const te = useTranslations("modStaff.errors");
  const base = useId();
  const [form, setForm] = useState<StaffCreateForm>(EMPTY_CREATE);
  const [touched, setTouched] = useState(false);
  const [nickEdited, setNickEdited] = useState(false);
  const errors = touched ? createFieldErrors(form) : {};
  const errorKey = state.error ? createErrorKey(state.error) : null;

  const set = <K extends keyof StaffCreateForm>(key: K, value: StaffCreateForm[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (canCreate(form) && !state.busy) onSubmit({ ...form, email: form.email.trim(), display_name: form.display_name.trim() });
  }

  if (state.created) return <Created created={state.created} onClose={onClose} />;

  return (
    <form
      onSubmit={submit}
      className="relative flex flex-col gap-4 rounded-xl border border-line bg-panel p-5 tl-up"
      data-testid="staff-create"
    >
      <span aria-hidden="true" className="tl-gb" />
      <div className="flex items-center gap-3">
        <h2 className="m-0 font-display text-[18px] font-bold tracking-[-0.01em]">{t("title")}</h2>
        <span className="flex-1" />
        <button
          type="button"
          onClick={onClose}
          aria-label={t("cancel")}
          className="grid size-8 place-items-center rounded-sm border-0 bg-transparent text-muted hover:bg-panel2 hover:text-text"
        >
          <Icon name="close" size={14} />
        </button>
      </div>
      <p className="m-0 text-[13px] text-muted">{t("text")}</p>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 max-[720px]:grid-cols-1">
        <Field id={`${base}-email`} label={t("email")} invalid={!!errors.email}>
          <input
            id={`${base}-email`}
            type="email"
            autoComplete="off"
            spellCheck={false}
            value={form.email}
            onChange={(e) => {
              set("email", e.target.value);
              if (!nickEdited) set("nickname", nicknameFrom(e.target.value));
            }}
            aria-invalid={!!errors.email || undefined}
            className={cn(INPUT, errors.email ? "border-red-line" : "border-line")}
            data-testid="staff-create-email"
          />
        </Field>
        <Field id={`${base}-nick`} label={t("nickname")} hint={t("nicknameHint")} invalid={!!errors.nickname}>
          <input
            id={`${base}-nick`}
            type="text"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={form.nickname}
            onChange={(e) => {
              setNickEdited(true);
              set("nickname", e.target.value.toLowerCase());
            }}
            aria-invalid={!!errors.nickname || undefined}
            className={cn(INPUT, "font-mono", errors.nickname ? "border-red-line" : "border-line")}
            data-testid="staff-create-nickname"
          />
        </Field>
        <Field id={`${base}-name`} label={t("displayName")} invalid={!!errors.display_name}>
          <input
            id={`${base}-name`}
            type="text"
            autoComplete="off"
            value={form.display_name}
            onChange={(e) => set("display_name", e.target.value)}
            aria-invalid={!!errors.display_name || undefined}
            className={cn(INPUT, errors.display_name ? "border-red-line" : "border-line")}
            data-testid="staff-create-name"
          />
        </Field>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold">{t("role")}</span>
          <SegmentedSwitch
            size="sm"
            value={form.role}
            onValueChange={(v) => set("role", v as StaffRole)}
            options={STAFF_ROLES.map((r) => ({ value: r, label: tr(r) }))}
            aria-label={t("role")}
            data-testid="staff-create-role"
          />
        </div>
        <Field
          id={`${base}-password`}
          label={t("password")}
          hint={t("passwordHint")}
          invalid={!!errors.password}
          className="col-span-2 max-[720px]:col-span-1"
        >
          <PasswordField
            id={`${base}-password`}
            value={form.password}
            onChange={(v) => set("password", v)}
            invalid={!!errors.password}
            disabled={state.busy}
            testId="staff-create-password"
          />
        </Field>
      </div>
      {errorKey ? (
        <p role="alert" data-code={state.error} className="m-0 flex items-center gap-2 text-[13px] font-bold text-red-text" data-testid="staff-create-error">
          <Icon name="alert" size={14} />
          {te(errorKey)}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={state.busy} data-testid="staff-create-submit">
          {t("submit")}
        </Button>
        <Button variant="subtle" onClick={onClose}>
          {t("cancel")}
        </Button>
      </div>
    </form>
  );
}

function Field({
  id,
  label,
  hint,
  invalid,
  className,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  invalid?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <span className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className={cn("text-[13px] font-bold", invalid && "text-red-text")}>
          {label}
        </label>
        {hint ? <span className="text-[11.5px] text-faint">{hint}</span> : null}
      </span>
      {children}
    </div>
  );
}

function Created({
  created,
  onClose,
}: {
  created: NonNullable<CreateState["created"]>;
  onClose: () => void;
}) {
  const t = useTranslations("modStaff.create.done");
  const [copied, setCopied] = useState(false);
  const text = `${created.account.email}\n${created.password}`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {}
  }
  return (
    <div className="relative flex flex-col gap-4 rounded-xl border border-ok-line bg-panel p-5 tl-up" data-testid="staff-created">
      <div className="flex items-center gap-2.5">
        <span className="grid size-8 place-items-center rounded-full bg-green-bg text-green">
          <Icon name="check" size={15} strokeWidth={2.6} />
        </span>
        <h2 className="m-0 font-display text-[18px] font-bold tracking-[-0.01em]">
          {t("title", { name: created.account.display_name })}
        </h2>
      </div>
      <p className="m-0 text-[13px] text-muted">{t("text")}</p>
      <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-lg border border-line2 bg-input p-4 text-[13px]">
        <dt className="text-muted">{t("email")}</dt>
        <dd className="m-0">
          <Mono>{created.account.email}</Mono>
        </dd>
        <dt className="text-muted">{t("password")}</dt>
        <dd className="m-0">
          <Mono className="text-[14px] font-bold">{created.password}</Mono>
        </dd>
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={copy} data-testid="staff-created-copy">
          <Icon name={copied ? "check" : "copy"} size={14} />
          {copied ? t("copied") : t("copy")}
        </Button>
        <Button variant="subtle" onClick={onClose}>
          {t("close")}
        </Button>
      </div>
    </div>
  );
}
