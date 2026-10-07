"use client";

import { useTranslations } from "next-intl";
import { useId, type FormEvent } from "react";

import { LogoMark } from "@/components/brand";
import { Icon, Kbd } from "@/components/ui";
import { cn } from "@/lib/utils";

import { SAMPLES } from "../data";
import styles from "../verify.module.css";

/**
 * The search (drawing "1 · the search: same instrument as the home page, hero size"): a store link or
 * a number; words are not checked here. Ctrl+V pastes, "/" focuses.
 */
export function SearchBox({
  value,
  onChange,
  onRun,
  busy,
  onSample,
}: {
  value: string;
  onChange: (value: string) => void;
  onRun: () => void;
  busy: boolean;
  onSample: (value: string) => void;
}) {
  const t = useTranslations("verify.search");
  const id = useId();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy && value.trim()) onRun();
  };

  return (
    <section aria-label={t("aria")}>
      <form onSubmit={submit} className={styles.search}>
        <span aria-hidden="true" className="flex shrink-0">
          <LogoMark size={22} />
        </span>
        <label htmlFor={id} className="sr-only">
          {t("label")}
        </label>
        <input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t("placeholder")}
          autoComplete="off"
          spellCheck={false}
          className="h-12 min-w-0 flex-1 border-0 bg-transparent font-mono text-[17px] text-text outline-none placeholder:text-faint"
        />
        <button
          type="button"
          className={cn(styles.ghost, "max-[640px]:hidden")}
          onClick={async () => {
            const text = await navigator.clipboard?.readText().catch(() => "");
            if (text) onChange(text.trim());
          }}
        >
          <Icon name="clipboard" size={14} strokeWidth={2.2} />
          {t("paste")}
        </button>
        {/* the two keys of the box, as drawn */}
        <span aria-hidden="true" className="flex items-center gap-1.5 max-[640px]:hidden">
          <Kbd>Ctrl V</Kbd>
          <Kbd>/</Kbd>
        </span>
        <button type="submit" aria-disabled={busy || !value.trim()} className={styles.go}>
          {t("check")}
        </button>
      </form>
      <p className="mt-2.5 mb-0 text-[13px] text-muted">{t("help")}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-muted">
        {t("try")}
        {SAMPLES.map((s) => (
          <button
            key={s.key}
            type="button"
            className={styles.sample}
            onClick={() => onSample(s.value)}
          >
            {t(`samples.${s.key}`)}
          </button>
        ))}
      </div>
    </section>
  );
}
