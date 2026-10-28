"use client";

import { useTranslations } from "next-intl";

import { Button, Icon, Mono, Skeleton } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import { accessErrorKey, type CodeFlow, needsSetupPrompt } from "../../access-logic";
import { rankOf, type StaffAccess } from "../../console-data";
import { ErrorLine } from "../fields";
import { ModerationFrame } from "../ModerationFrame";
import { Avatar } from "../RankPlate";
import { EmailCodeCard } from "./EmailCodeCard";
import { PasswordCard, type PasswordChangeState } from "./PasswordCard";

export interface AccessScreenProps {
  access: StaffAccess | null;
  loadError: string | null;
  onRetry: () => void;
  flow: CodeFlow;
  onStartCode: () => void;
  onConfirmCode: (code: string) => void;
  onTurnOff: () => void;
  onSubmitTurnOff: (password: string) => void;
  onCancelCode: () => void;
  password: PasswordChangeState;
  onChangePassword: (current: string, next: string) => void;
}

export function AccessScreen(props: AccessScreenProps) {
  const t = useTranslations("staffConsole.access");
  return (
    <ModerationFrame
      section="overview"
      title={t("title")}
      job={t("job")}
      titleExtra={
        <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-line-hi px-2.5 font-mono text-[10.5px] font-bold tracking-[0.1em] text-muted uppercase rtl:tracking-normal">
          <Icon name="shield" size={11} />
          {t("eyebrow")}
        </span>
      }
    >
      <div className="flex max-w-[920px] flex-col gap-5" data-testid="access-screen">
        {props.access ? <Body {...props} access={props.access} /> : <Pending {...props} />}
      </div>
    </ModerationFrame>
  );
}

function Pending({ loadError, onRetry }: Pick<AccessScreenProps, "loadError" | "onRetry">) {
  const t = useTranslations("staffConsole.access");
  const te = useTranslations("staffConsole.access.errors");
  if (loadError)
    return (
      <div className="flex flex-col items-start gap-3 rounded-xl border border-line bg-panel p-5">
        <ErrorLine code={loadError} testId="access-load-error">
          {t("loadFailed")} {te(accessErrorKey(loadError))}
        </ErrorLine>
        <Button variant="outline" size="sm" onClick={onRetry}>
          {t("retry")}
        </Button>
      </div>
    );
  return (
    <div className="flex flex-col gap-4" aria-busy="true" data-testid="access-loading">
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

function Body({
  access,
  flow,
  onStartCode,
  onConfirmCode,
  onTurnOff,
  onSubmitTurnOff,
  onCancelCode,
  password,
  onChangePassword,
}: AccessScreenProps & { access: StaffAccess }) {
  const t = useTranslations("staffConsole.access");
  const tc = useTranslations("staffConsole");
  const format = useFormatter();
  const rank = rankOf(access.role) ?? "moderator";
  return (
    <>
      {needsSetupPrompt(access) && flow.stage === "idle" ? (
        <div
          className="relative flex flex-wrap items-center gap-x-5 gap-y-3 rounded-xl border border-line bg-panel px-5 py-4 tl-up"
          data-testid="access-prompt"
        >
          <span aria-hidden="true" className="tl-gb" />
          <span className="grid size-10 shrink-0 place-items-center rounded-tile bg-acc-bg text-red-text">
            <Icon name="shieldPlain" size={18} strokeWidth={2.2} />
          </span>
          <div className="min-w-0 flex-1 basis-[280px]">
            <p className="m-0 font-display text-[17px] font-bold">{t("prompt.title")}</p>
            <p className="m-0 mt-0.5 text-[13px] text-muted">{t("prompt.text")}</p>
          </div>
          <Button size="sm" onClick={onStartCode} data-testid="access-prompt-cta">
            {t("prompt.cta")}
          </Button>
        </div>
      ) : null}

      <section
        aria-label={t("identity.k")}
        className="flex flex-wrap items-center gap-5 rounded-xl border border-line bg-panel p-5"
        data-testid="access-identity"
      >
        <Avatar name={access.display_name} rank={rank} size={56} />
        <div className="min-w-0 flex-1 basis-[240px]">
          <p className="m-0 truncate font-display text-[22px] font-bold tracking-[-0.01em]">
            <bdi>{access.display_name}</bdi>
          </p>
          <p
            className={cn(
              "m-0 mt-0.5 flex items-center gap-1.5 font-mono text-[11px] font-bold tracking-[0.12em] uppercase rtl:tracking-normal",
              rank === "admin" ? "text-red-text" : "text-muted",
            )}
          >
            <Icon name="shieldCheck" size={12} strokeWidth={2.4} />
            {tc(`rank.${rank}`)}
          </p>
        </div>
        <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[13px]">
          <dt className="text-muted">{t("identity.email")}</dt>
          <dd className="m-0 truncate">
            <Mono className="text-[12.5px]">{access.email}</Mono>
          </dd>
          <dt className="text-muted">{t("identity.nickname")}</dt>
          <dd className="m-0 truncate">
            <Mono className="text-[12.5px]">@{access.nickname}</Mono>
          </dd>
          <dt className="text-muted">{t("identity.password")}</dt>
          <dd className="m-0">
            {access.password_changed_at
              ? t("identity.passwordChanged", {
                  when: format.relativeTime(new Date(access.password_changed_at), new Date()),
                })
              : t("identity.passwordNever")}
          </dd>
        </dl>
      </section>

      <EmailCodeCard
        access={access}
        flow={flow}
        onStart={onStartCode}
        onConfirm={onConfirmCode}
        onTurnOff={onTurnOff}
        onSubmitTurnOff={onSubmitTurnOff}
        onCancel={onCancelCode}
      />
      <PasswordCard state={password} onSubmit={onChangePassword} />
      <p className="m-0 flex items-center gap-2 text-[12px] text-faint">
        <Icon name="clipboard" size={12} />
        {tc("recorded.line")}
      </p>
    </>
  );
}
