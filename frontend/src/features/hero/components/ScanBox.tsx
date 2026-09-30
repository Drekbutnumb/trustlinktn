"use client";

import { useTranslations } from "next-intl";
import { useId, useMemo, useRef, type FormEvent, type HTMLAttributes } from "react";

import { Typewriter } from "@/components/motion";
import { Button, Icon, Input, Kbd } from "@/components/ui";
import { detect, formatPhoneInput } from "@/lib/scan";
import { cn } from "@/lib/utils";

import { SCAN_SAMPLES } from "../data";
import { useScanMode } from "../hooks/useScanMode";
import type { ScanInput } from "../types";

export interface ScanBoxProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  "onSubmit" | "onChange" | "defaultValue"
> {
  /** Called with what was recognised when the visitor presses Enter or the red button. */
  onScan: (input: ScanInput) => void;
  /** The console is waiting (default): the typewriter samples show while the box is empty. */
  idle?: boolean;
  /**
   * A scan is running: the button blocks but keeps its content and size, as in
   * the drawing (the console shows the progress, so no spinner here).
   */
  loading?: boolean;
  /** `id` of the input (for an external label); generated when omitted. */
  inputId?: string;
  autoFocus?: boolean;
}

/**
 * The paste box of the drawing: 60 px mono input with the cycling samples, the
 * `Ctrl + V` hint, the red Scanner / Vérifier button with its light sweep, the
 * helper line per mode and the "Détecté :" chip. Reads and writes the shared
 * query (see `useScanMode`). The form never submits natively (`method="post"`
 * plus `preventDefault`): a lookup input must never end up in a URL.
 */
export function ScanBox({
  onScan,
  idle = true,
  loading = false,
  inputId,
  autoFocus,
  className,
  ...rest
}: ScanBoxProps) {
  const t = useTranslations("scanner");
  const { mode, query, setQuery } = useScanMode();
  const generatedId = useId();
  const id = inputId ?? `scan-${generatedId}`;
  const inputRef = useRef<HTMLInputElement>(null);

  const detection = useMemo(() => detect(query, mode), [query, mode]);
  const samples = SCAN_SAMPLES[mode];
  const showSamples = idle && query === "";

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!detection) {
      inputRef.current?.focus();
      return;
    }
    onScan({ ...detection, mode });
  };

  return (
    <div data-slot="scan-box" className={cn("flex flex-col gap-3", className)} {...rest}>
      <form
        method="post"
        onSubmit={submit}
        className="relative flex flex-col gap-2 rounded-strip border border-line bg-panel p-2 tl-glass md:flex-row md:rounded-lg md:p-[10px] md:shadow-lg"
      >
        {/* Phone drawing: a plain panel (1 px line, radius 14). The red gradient ring and the
            large shadow belong to the desktop drawing only. */}
        <span className="tl-gb max-md:hidden" aria-hidden="true" />
        {/* Links and numbers read left to right whatever the page direction. */}
        <div dir="ltr" className="relative min-w-0 grow">
          <label htmlFor={id} className="sr-only">
            {t("label")}
          </label>
          <Input
            ref={inputRef}
            id={id}
            variant="scanner"
            value={query}
            onChange={(event) => setQuery(formatPhoneInput(event.target.value, query))}
            placeholder={t("placeholder")}
            autoFocus={autoFocus}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            className="max-md:h-[52px] max-md:px-3.5 max-md:pe-3.5 max-md:text-[15px] md:placeholder:text-transparent"
            trailing={
              <span className="hidden md:contents">
                <Kbd>Ctrl</Kbd>+<Kbd>V</Kbd>
              </span>
            }
          />
          {showSamples ? (
            <span
              data-slot="scan-samples"
              className="pointer-events-none absolute inset-y-0 start-[19px] hidden items-center md:flex"
            >
              <Typewriter strings={samples} className="font-mono text-base text-faint" />
            </span>
          ) : null}
        </div>
        <Button
          type="submit"
          size="xl"
          // Not Button's `loading`: its spinner widens the button by 26 px, which
          // shrinks the input and moves the Ctrl+V hint. Blocked, same look.
          disabled={loading}
          aria-busy={loading || undefined}
          className="gap-2.5 overflow-hidden data-[disabled]:opacity-100 max-md:h-[52px] max-md:w-full max-md:text-[17px]"
        >
          <span className="tl-shine" aria-hidden="true" />
          {t(`submit.${mode}`)}
          <Icon name="search" size={20} strokeWidth={2.4} className="max-md:size-[18px]" />
        </Button>
      </form>

      <div className="flex items-center justify-between gap-4 px-1 text-xs text-faint md:text-[13px] md:text-muted">
        <span data-slot="scan-helper">
          <span className="md:hidden">
            {t(mode === "buyer" ? "helper.buyerShort" : "helper.store")}
          </span>
          <span className="hidden md:inline">{t(`helper.${mode}`)}</span>
        </span>
        <span role="status" className="flex shrink-0">
          {detection?.platform ? (
            <span
              key={detection.platform}
              data-slot="scan-detected"
              className="flex tl-pop items-center gap-1.5 font-bold whitespace-nowrap text-text"
            >
              <span aria-hidden="true" className="size-1.5 rounded-full bg-green" />
              {t("detected.label", { platform: t(`detected.kinds.${detection.platform}`) })}
            </span>
          ) : null}
        </span>
      </div>
    </div>
  );
}
