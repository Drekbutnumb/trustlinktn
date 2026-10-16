"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { Icon } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

import { saveDisplay, saveWords, setPicture } from "../api";
import { OWNER_MODES, type OwnerMode } from "../data";
import styles from "./Store.module.css";

const TAGLINE_MAX = 160;

/** The owner's three ways to look at her page (drawing store-desktop, `sp-seg` in the top bar). */
export function OwnerModes({ mode, onMode }: { mode: OwnerMode; onMode: (m: OwnerMode) => void }) {
  const t = useTranslations("store.owner");
  return (
    <span
      role="group"
      aria-label={t("modesAria")}
      className="inline-flex rounded-tile border border-line bg-panel p-[3px]"
      data-testid="store-owner-modes"
    >
      {OWNER_MODES.map((m) => (
        <button
          key={m.key}
          type="button"
          aria-pressed={mode === m.key}
          onClick={() => onMode(m.key)}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-md border-0 px-2.5 text-[12.5px] font-bold",
            mode === m.key ? "bg-panel2 text-text" : "bg-transparent text-muted hover:text-text",
          )}
          data-testid={`store-mode-${m.key}`}
        >
          <Icon name={m.icon} size={13} />
          {t(`modes.${m.key}`)}
        </button>
      ))}
    </span>
  );
}

/** "Vous voyez votre page comme un acheteur" with "Revenir à ma vue" (drawing `sp-float`). */
export function PreviewPill({ onBack }: { onBack: () => void }) {
  const t = useTranslations("store.owner");
  return (
    <div className={styles.float} role="status" data-testid="store-buyer-view">
      <Icon name="eye" size={15} className="text-muted" />
      <span>{t("asBuyer")}</span>
      <button
        type="button"
        onClick={onBack}
        className="h-8 rounded-full border-0 bg-red px-3.5 text-[12.5px] font-bold text-on-red"
        data-testid="store-back-to-mine"
      >
        {t("backToMine")}
      </button>
    </div>
  );
}

/** What went wrong with a picture, in words (a visible number, not a picture, anything else). */
function pictureError(e: unknown): "flagged" | "notPicture" | "failed" {
  if (!(e instanceof ApiError)) return "failed";
  if (e.code === "media_flagged") return "flagged";
  if (e.code === "media_not_found" || e.code === "invalid_input") return "notPicture";
  return "failed";
}

/**
 * The cover in "Modifier" (drawing store-desktop, `.sp-ctools`): "Changer l'image" with a real
 * file picker, checked like a product photo (a visible phone number is refused until masked: the
 * page shows the business number only), and "Retirer". Video covers wait for the video decision.
 */
export function CoverTools({ hasCover, onSaved }: { hasCover: boolean; onSaved: () => void }) {
  const t = useTranslations("store.edit");
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await setPicture("cover", file);
      onSaved();
    } catch (e) {
      setError(t(`picture.${pictureError(e)}`));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className={styles.coverTools} data-testid="store-cover-tools">
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => void pick(e.target.files?.[0])}
        data-testid="store-cover-file"
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        className={styles.coverButton}
      >
        <Icon name="image" size={14} />
        {t(busy ? "sending" : "coverChange")}
      </button>
      {hasCover ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            saveDisplay({ cover_media_id: null })
              .then(onSaved, () => setError(t("picture.failed")))
              .finally(() => setBusy(false));
          }}
          className={styles.coverButton}
        >
          {t("coverRemove")}
        </button>
      ) : null}
      <span className={styles.coverHint} role={error ? "alert" : undefined}>
        {error ?? t("coverHint")}
      </span>
    </div>
  );
}

/** "Changer" on the logo in "Modifier": the same picker and the same check as the cover. */
export function LogoChange({ onSaved }: { onSaved: () => void }) {
  const t = useTranslations("store.edit");
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          setBusy(true);
          setError(null);
          setPicture("logo", file)
            .then(onSaved, (err: unknown) => setError(t(`picture.${pictureError(err)}`)))
            .finally(() => {
              setBusy(false);
              if (input.current) input.current.value = "";
            });
        }}
        data-testid="store-logo-file"
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        className={styles.logoChange}
        title={error ?? undefined}
        aria-label={error ?? t("logoChange")}
      >
        {t(busy ? "sending" : error ? "logoRetry" : "logoChange")}
      </button>
    </>
  );
}

/** The one line under the name, edited in place (160 characters, no number, no label word). */
export function BioEdit({ value, onSaved }: { value: string; onSaved: () => void }) {
  const t = useTranslations("store.edit");
  const [text, setText] = useState(value);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const save = async () => {
    if (text.trim() === value.trim()) return;
    try {
      await saveWords({ tagline: text.trim() || null });
      setNote({ text: t("saved") });
      onSaved();
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      setNote({
        bad: true,
        text: t(
          code === "phone_number_not_allowed" || code === "accusation_not_allowed"
            ? "badWords"
            : "failed",
        ),
      });
    }
  };
  return (
    <div className="max-w-[680px]">
      <span className="relative block">
        <textarea
          value={text}
          maxLength={TAGLINE_MAX}
          rows={2}
          onChange={(e) => {
            setText(e.target.value);
            setNote(null);
          }}
          onBlur={() => void save()}
          aria-label={t("bioAria")}
          placeholder={t("bioPlaceholder")}
          className="w-full rounded-md border border-line-hi bg-input px-3 py-2 pe-16 text-[15px] leading-[1.5] text-text outline-none focus:border-text"
          data-testid="store-edit-tagline"
        />
        <span className="absolute end-2.5 bottom-2.5 font-mono text-[10.5px] text-faint">
          {text.length} / {TAGLINE_MAX}
        </span>
      </span>
      <p
        className={cn("m-0 mt-1 text-[12px]", note?.bad ? "text-warn-text" : "text-faint")}
        role={note?.bad ? "alert" : "status"}
      >
        {note?.text ?? t("bioHint")}
      </p>
    </div>
  );
}
