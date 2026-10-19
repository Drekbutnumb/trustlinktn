"use client";

import { useEffect, useRef, type ChangeEvent } from "react";

import { TunisiaFlag } from "@/components/brand";

import { COUNTRY_PREFIX, formatPhone } from "./phone";

export interface PhoneRowProps {
  id: string;
  digits: string;
  onChange: (raw: string, caret: number | null) => void;
  placeholder: string;
  flag?: boolean;
  focus?: boolean;
  invalid?: boolean;
  describedBy?: string;
}

export function PhoneRow({
  id,
  digits,
  onChange,
  placeholder,
  flag = false,
  focus = false,
  invalid = false,
  describedBy,
}: PhoneRowProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focus) inputRef.current?.focus();
  }, [focus]);

  function change(event: ChangeEvent<HTMLInputElement>) {
    onChange(event.target.value, event.target.selectionStart);
  }

  return (
    <div dir="ltr" className="flex gap-2">
      <span
        aria-hidden="true"
        data-slot="phone-prefix"
        className="flex h-[50px] shrink-0 items-center gap-2 rounded-md border border-line bg-panel2 px-3 font-mono text-[14.5px] font-semibold"
      >
        {flag ? <TunisiaFlag width={20} decorative /> : null}
        {COUNTRY_PREFIX}
      </span>
      <input
        ref={inputRef}
        id={id}
        type="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        placeholder={placeholder}
        value={formatPhone(digits)}
        onChange={change}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        className="h-[50px] min-w-0 flex-1 rounded-md border border-line bg-input px-3.5 font-mono text-[16px] text-text"
      />
    </div>
  );
}
