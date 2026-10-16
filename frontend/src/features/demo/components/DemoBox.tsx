"use client";

import { GripVertical } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { Icon, Mono, Spinner } from "@/components/ui";
import { useRouter } from "@/i18n";
import { toApiError, type DevPersona } from "@/lib/api";
import { NEXT_PARAM, safeNextPath } from "@/lib/auth/guard";
import { ROUTES } from "@/lib/routes";
import { parseTunisianPhone } from "@/lib/scan";
import { cn, focusRing } from "@/lib/utils";

import { loginAs } from "../api";
import type { LoginErrorCode } from "../data";
import styles from "../demo.module.css";
import { useDemoBox } from "../hooks/useDemoBox";
import { useDemoPersonas } from "../hooks/useDemoPersonas";
import { useLastSms } from "../hooks/useLastSms";
import { loginErrorKey, personaName, splitAtCode } from "../logic";

export interface DemoBoxProps {
  /** E.164 number whose last SMS code the box shows (null before a number is typed). */
  phone: string | null;
  /** Fills the page's code input with the code read from the dev inbox (code step only). */
  onFillCode?: (code: string) => void;
  /** "Recommencer depuis le début". */
  onReset?: () => void;
}

/**
 * The dev-only demo box of docs/design/signup-desktop.dc.html: a glass card with a dashed
 * border, bottom-left, folded into its pill until opened (or until the code step needs it). It exists only when `GET /dev/personas` answers (the backend
 * serves the demo tools with `APP_ENV=dev` and `DEMO_TOOLS` on, a 404 everywhere else): until
 * then, and whenever it does not, it renders nothing.
 *
 * Header row: the handle (grip, "DÉMO", "en local seulement"; drag it anywhere, it snaps to
 * the nearest corner; arrow keys on the grip do the same) and the fold button (folds into a
 * small "DÉMO" pill). Inside: the last SMS the app sent to `phone` with "Remplir le code",
 * "Recommencer depuis le début", and "Se connecter en tant que" one of the demo personas.
 * Nothing here is simulated: codes come from the real inbox, sign-in from the real API.
 */
export function DemoBox(props: DemoBoxProps) {
  const personas = useDemoPersonas();
  if (!personas) return null;
  return <DemoCard personas={personas} {...props} />;
}

/** The generic button feedback: a press scales to `--press-scale`. */
const PRESS =
  "cursor-pointer transition-[scale,background-color,border-color,color] duration-200 active:scale-(--press-scale) motion-reduce:active:scale-100";

interface LoginError {
  key: LoginErrorCode | "unknown";
  code: string;
}

function DemoCard({
  personas,
  phone,
  onFillCode,
  onReset,
}: DemoBoxProps & { personas: readonly DevPersona[] }) {
  const t = useTranslations("demo");
  const router = useRouter();
  const bodyId = useId();
  const personasLabelId = useId();
  // the code step wants the box open: the last SMS and "Remplir le code"
  const { boxRef, corner, open, toggleOpen, drag, onHandlePointerDown, onHandleKeyDown } =
    useDemoBox(onFillCode !== undefined);
  // Reading again at once when the page reaches its code step (`onFillCode` appears).
  const sms = useLastSms(phone, open, onFillCode !== undefined);
  const phoneDisplay = phone ? parseTunisianPhone(phone)?.display : undefined;
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<LoginError | null>(null);
  // The persona list is long (16 accounts): folded by default so the box never covers the page.
  const [showPersonas, setShowPersonas] = useState(false);

  const accounts = personas.filter((persona) => persona.can_sign_in);

  const signInAs = async (key: string) => {
    setPending(key);
    setError(null);
    try {
      await loginAs(key);
      const next = new URLSearchParams(window.location.search).get(NEXT_PARAM);
      router.push(next ? safeNextPath(next) : ROUTES.landing);
    } catch (failure) {
      const { code } = toApiError(failure);
      setError({ key: loginErrorKey(code), code });
    } finally {
      setPending(null);
    }
  };

  const [before, after] = sms ? splitAtCode(sms) : ["", ""];

  return (
    <aside
      ref={boxRef}
      aria-label={t("label")}
      data-slot="demo-box"
      data-corner={drag ? undefined : corner}
      data-dragging={drag ? "" : undefined}
      data-open={open ? "" : undefined}
      style={drag ? { left: drag.x, top: drag.y } : undefined}
      className={cn(
        styles.box,
        "z-[6] flex flex-col overflow-hidden rounded-strip border border-dashed border-line-hi bg-console text-text shadow-md tl-glass",
        open ? "w-[min(300px,calc(100vw-48px))]" : "w-[150px]",
      )}
    >
      {/* The handle: the whole row drags (the drawing's .tl-grip), the fold button does not. */}
      <div
        data-slot="demo-handle"
        onPointerDown={onHandlePointerDown}
        className={cn(
          styles.handle,
          "flex h-10 shrink-0 items-center justify-between gap-2 ps-3 pe-1.5",
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            aria-label={t("move")}
            aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight"
            onKeyDown={onHandleKeyDown}
            className={cn(
              "-m-1 flex shrink-0 cursor-[inherit] items-center justify-center rounded-xs bg-transparent p-1 text-faint",
              focusRing,
            )}
          >
            <GripVertical size={16} strokeWidth={2.4} aria-hidden="true" />
          </button>
          <span className="flex h-[22px] shrink-0 items-center rounded-xs bg-warn-bg px-2 font-mono text-[11px] font-bold tracking-[.1em] text-warn-text rtl:tracking-normal">
            {t("chip")}
          </span>
          {open ? (
            <span className="truncate text-[11.5px] text-faint">{t("localOnly")}</span>
          ) : null}
        </span>
        <button
          type="button"
          onClick={toggleOpen}
          // A press on the fold button never starts a drag (the drawing's stopDrag).
          onPointerDown={(event) => event.stopPropagation()}
          aria-label={open ? t("fold") : t("unfold")}
          aria-expanded={open}
          aria-controls={open ? bodyId : undefined}
          className={cn(
            PRESS,
            "flex size-8 shrink-0 items-center justify-center rounded-sm bg-transparent text-muted hover:bg-panel2 hover:text-text",
            focusRing,
          )}
        >
          <Icon name={open ? "minus" : "plus"} size={14} strokeWidth={2.6} />
        </button>
      </div>

      {open ? (
        <div
          id={bodyId}
          className="flex max-h-[calc(100svh-180px)] flex-col gap-2.5 overflow-y-auto px-3.5 pt-0.5 pb-3.5"
        >
          {sms && phoneDisplay ? (
            <div
              key={`${sms.at}-${sms.code}`}
              data-slot="demo-sms"
              className="flex tl-up flex-col gap-2"
            >
              <span className="text-[12px] text-muted">
                {t.rich("lastSms", {
                  number: phoneDisplay,
                  phone: (chunks) => <Mono>{chunks}</Mono>,
                })}
              </span>
              <Mono className="block rounded-sm border border-line2 bg-input px-2.5 py-2 text-[13px]">
                {before}
                <span className="font-bold">{sms.code}</span>
                {after}
              </Mono>
              {onFillCode ? (
                <button
                  type="button"
                  onClick={() => onFillCode(sms.code)}
                  className={cn(
                    PRESS,
                    "h-9 rounded-sm border border-line-hi bg-transparent text-[13px] font-bold text-text hover:bg-panel2",
                    focusRing,
                  )}
                >
                  {t("fillCode")}
                </button>
              ) : null}
            </div>
          ) : null}

          {onReset ? (
            <button
              type="button"
              onClick={onReset}
              className={cn(
                PRESS,
                "flex h-9 items-center justify-center gap-2 rounded-sm border border-line-hi bg-panel2 text-[13px] font-bold text-text hover:border-faint",
                focusRing,
              )}
            >
              <Icon name="reset" size={14} strokeWidth={2.4} />
              {t("reset")}
            </button>
          ) : null}

          {accounts.length > 0 ? (
            <>
              <button
                type="button"
                id={personasLabelId}
                aria-expanded={showPersonas}
                onClick={() => setShowPersonas((v) => !v)}
                className={cn(
                  "flex items-center justify-between gap-2 text-start text-[12px] text-muted hover:text-text",
                  focusRing,
                )}
              >
                <span>
                  {t("signInAs")} ({accounts.length})
                </span>
                <Icon
                  name="chevronDown"
                  size={14}
                  strokeWidth={2.4}
                  className={cn(showPersonas && "rotate-180")}
                />
              </button>
              <div
                hidden={!showPersonas}
                role="group"
                aria-labelledby={personasLabelId}
                className="flex flex-wrap gap-1.5"
              >
                {accounts.map((persona) => (
                  <button
                    key={persona.key}
                    type="button"
                    title={persona.label}
                    data-persona={persona.key}
                    aria-busy={pending === persona.key || undefined}
                    disabled={pending !== null}
                    onClick={() => void signInAs(persona.key)}
                    className={cn(
                      PRESS,
                      "flex h-8 items-center gap-1.5 rounded-[7px] border border-line bg-panel2 px-2.5 font-mono text-[12px] text-text hover:border-line-hi",
                      "disabled:cursor-default disabled:opacity-60",
                      focusRing,
                    )}
                  >
                    {pending === persona.key ? <Spinner size={12} /> : null}
                    {personaName(persona.label)}
                  </button>
                ))}
              </div>
            </>
          ) : null}

          {error ? (
            <p role="alert" className="m-0 text-[12px] leading-[1.4] text-red-text">
              {error.key === "unknown"
                ? t("errors.unknown", { code: error.code })
                : t(`errors.${error.key}`)}
            </p>
          ) : null}
        </div>
      ) : null}
    </aside>
  );
}
