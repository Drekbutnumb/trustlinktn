"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Icon, Mono } from "@/components/ui";
import { cn } from "@/lib/utils";

import {
  isPlainObject,
  parseJson,
  parseNumber,
  parseNumbers,
  parseWords,
  scalarKind,
  valueKind,
  type UnitId,
} from "../../data";
import { Switch } from "../common";

/**
 * The right input for a setting's value, from the shape of its default: a switch, a number with
 * its unit, a text, a list of words as chips, a list of numbers, a grid of named values, a table,
 * or JSON. `onChange(undefined)` = what is typed does not read yet (the save button waits).
 */
export function ValueField({
  def,
  value,
  onChange,
  unit,
  label,
  settingKey = "",
}: {
  def: unknown;
  value: unknown;
  onChange: (v: unknown) => void;
  unit: UnitId | null;
  label: string;
  /** The setting's key: some whole-number defaults take decimals (DECIMAL_KEYS). */
  settingKey?: string;
}) {
  const kind = valueKind(def, settingKey);
  switch (kind) {
    case "bool":
      return <BoolField value={value === true} onChange={onChange} label={label} />;
    case "int":
    case "float":
      return (
        <NumberField
          value={typeof value === "number" ? value : null}
          integer={kind === "int"}
          onChange={onChange}
          unit={unit}
          label={label}
          wide
        />
      );
    case "text":
      return <TextField value={String(value ?? "")} onChange={onChange} label={label} />;
    case "words":
      return (
        <WordsField
          value={Array.isArray(value) ? (value as string[]) : []}
          onChange={onChange}
          label={label}
        />
      );
    case "numbers":
      return (
        <NumbersField
          value={Array.isArray(value) ? (value as number[]) : []}
          onChange={onChange}
          label={label}
        />
      );
    case "map":
      return (
        <MapField
          settingKey={settingKey}
          def={def as Record<string, unknown>}
          value={isPlainObject(value) ? value : {}}
          onChange={onChange}
        />
      );
    case "table":
      return (
        <TableField
          settingKey={settingKey}
          def={def as Record<string, Record<string, unknown>>}
          value={isPlainObject(value) ? (value as Record<string, Record<string, unknown>>) : {}}
          onChange={onChange}
        />
      );
    default:
      return <JsonField value={value} onChange={onChange} label={label} />;
  }
}

const INPUT =
  "h-10 rounded-md border border-line bg-input px-3 text-[13.5px] text-text outline-none focus:border-line-hi";

function BoolField({
  value,
  onChange,
  label,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  const t = useTranslations("modSystem.settings");
  return (
    <div className="flex items-center gap-3" data-testid="setting-bool">
      <Switch checked={value} onChange={onChange} label={label} />
      <strong className={cn("text-[14px]", value ? "text-green" : "text-muted")}>
        {value ? t("on") : t("off")}
      </strong>
    </div>
  );
}

/** A number typed as text (so "0," or "-" can be on the way), with its unit after it. */
export function NumberField({
  value,
  integer,
  onChange,
  unit,
  label,
  wide,
  min,
  max,
  step,
}: {
  value: number | null;
  integer: boolean;
  onChange: (v: number | undefined) => void;
  unit?: UnitId | null;
  label: string;
  wide?: boolean;
  min?: number;
  max?: number;
  step?: number;
}) {
  const t = useTranslations("modSystem.settings");
  const [text, setText] = useState(() => (value === null ? "" : String(value)));
  const parsed = parseNumber(text, integer);
  const outOfRange =
    parsed !== null && ((min !== undefined && parsed < min) || (max !== undefined && parsed > max));
  const bad = parsed === null || outOfRange;
  return (
    <span className="inline-flex items-center gap-2">
      <input
        inputMode={integer ? "numeric" : "decimal"}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const n = parseNumber(e.target.value, integer);
          const inRange =
            n !== null && (min === undefined || n >= min) && (max === undefined || n <= max);
          onChange(inRange ? n : undefined);
        }}
        onKeyDown={(e) => {
          if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
          e.preventDefault();
          const base = parsed ?? 0;
          const s = step ?? (integer ? 1 : 0.1);
          const next = Math.round((base + (e.key === "ArrowUp" ? s : -s)) * 1000) / 1000;
          setText(String(next));
          onChange(next);
        }}
        aria-label={label}
        aria-invalid={bad || undefined}
        className={cn(
          INPUT,
          "font-mono",
          wide ? "w-[160px]" : "w-[96px]",
          bad && "border-red-text",
        )}
        data-testid="setting-number"
      />
      {unit ? <span className="text-[12.5px] text-muted">{t(`units.${unit}`)}</span> : null}
    </span>
  );
}

function TextField({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  const long = value.length > 48;
  return long ? (
    <textarea
      rows={3}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      className="w-full rounded-md border border-line bg-input px-3 py-2 text-[13.5px] text-text outline-none focus:border-line-hi"
    />
  ) : (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      className={cn(INPUT, "w-full max-w-[420px]")}
      data-testid="setting-text"
    />
  );
}

/** A list of words as chips: × removes one, Enter (or a comma) adds what is typed; a pasted list
 * of lines or commas adds every word. */
function WordsField({
  value,
  onChange,
  label,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  label: string;
}) {
  const t = useTranslations("modSystem.settings");
  const [typed, setTyped] = useState("");
  const add = (text: string) => {
    const words = parseWords(text).filter((w) => !value.includes(w));
    if (words.length) onChange([...value, ...words]);
    setTyped("");
  };
  return (
    <div className="flex flex-col gap-2" data-testid="setting-words">
      <div className="flex flex-wrap gap-1.5">
        {value.map((w) => (
          <span
            key={w}
            className="inline-flex h-7 items-center gap-1 rounded-full border border-line bg-panel2 ps-2.5 pe-1 text-[12.5px]"
          >
            <bdi>{w}</bdi>
            <button
              type="button"
              onClick={() => onChange(value.filter((x) => x !== w))}
              aria-label={t("removeWord", { w })}
              className="grid size-5 place-items-center rounded-full border-0 bg-transparent text-muted hover:bg-panel hover:text-text"
            >
              <Icon name="close" size={11} />
            </button>
          </span>
        ))}
        {value.length === 0 ? (
          <span className="text-[12.5px] text-muted">{t("wordsNone")}</span>
        ) : null}
      </div>
      <div className="flex items-center gap-2">
        <input
          value={typed}
          onChange={(e) => {
            const v = e.target.value;
            if (/[\n,]/.test(v)) add(v);
            else setTyped(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
              e.preventDefault();
              add(typed);
            }
          }}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text");
            if (/[\n,]/.test(text)) {
              e.preventDefault();
              add(text);
            }
          }}
          placeholder={t("wordsPh")}
          aria-label={`${label} · ${t("wordsAdd")}`}
          className={cn(INPUT, "h-9 w-full max-w-[320px]")}
          data-testid="setting-word-input"
        />
        <span className="text-[12px] text-muted">{t("wordsCount", { n: value.length })}</span>
      </div>
    </div>
  );
}

function NumbersField({
  value,
  onChange,
  label,
}: {
  value: number[];
  onChange: (v: number[] | undefined) => void;
  label: string;
}) {
  const t = useTranslations("modSystem.settings");
  const [text, setText] = useState(() => value.join(", "));
  const bad = parseNumbers(text) === null;
  return (
    <input
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parseNumbers(e.target.value) ?? undefined);
      }}
      placeholder={t("numbersPh")}
      aria-label={label}
      aria-invalid={bad || undefined}
      className={cn(INPUT, "w-full max-w-[320px] font-mono", bad && "border-red-text")}
    />
  );
}

function ScalarField({
  sample,
  value,
  onChange,
  label,
  settingKey,
  cell,
}: {
  sample: unknown;
  settingKey: string;
  cell: string;
  value: unknown;
  onChange: (v: unknown) => void;
  label: string;
}) {
  const kind = scalarKind(sample, settingKey, cell);
  if (kind === "bool") return <Switch checked={value === true} onChange={onChange} label={label} />;
  if (kind === "int" || kind === "float")
    return (
      <NumberField
        value={typeof value === "number" ? value : null}
        integer={kind === "int"}
        onChange={onChange}
        label={label}
      />
    );
  return (
    <input
      value={String(value ?? "")}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      className={cn(INPUT, "h-9 w-full min-w-[120px]")}
    />
  );
}

/** Named values ({"gemini": "...", "groq": "..."}): one row per name, the right input each. */
function MapField({
  def,
  value,
  onChange,
  settingKey,
}: {
  settingKey: string;
  def: Record<string, unknown>;
  value: Record<string, unknown>;
  onChange: (v: Record<string, unknown>) => void;
}) {
  const names = [...new Set([...Object.keys(def), ...Object.keys(value)])];
  const sample = Object.values(def)[0];
  return (
    <dl
      className="m-0 grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] items-center gap-x-4 gap-y-2"
      data-testid="setting-map"
    >
      {names.map((k) => (
        <div key={k} className="contents">
          <dt>
            <Mono className="text-[12px] text-muted">{k}</Mono>
          </dt>
          <dd className="m-0">
            <ScalarField
              sample={k in def ? def[k] : sample}
              value={value[k]}
              onChange={(v) => onChange({ ...value, [k]: v })}
              label={k}
              settingKey={settingKey}
              cell={k}
            />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Named rows of named values ({"gemini": {"per_minute": 8, "per_day": 200}}): a table. */
function TableField({
  def,
  value,
  onChange,
  settingKey,
}: {
  settingKey: string;
  def: Record<string, Record<string, unknown>>;
  value: Record<string, Record<string, unknown>>;
  onChange: (v: Record<string, Record<string, unknown>>) => void;
}) {
  const rows = [...new Set([...Object.keys(def), ...Object.keys(value)])];
  const sampleRow = Object.values(def)[0] ?? {};
  const cols = [...new Set(rows.flatMap((r) => Object.keys(def[r] ?? value[r] ?? sampleRow)))];
  return (
    <div className="overflow-x-auto" data-testid="setting-table">
      <table className="w-full border-collapse text-[12.5px]">
        <thead>
          <tr>
            <th className="py-1.5 pe-3 text-start" />
            {cols.map((c) => (
              <th
                key={c}
                className="py-1.5 pe-3 text-start font-mono text-[10.5px] font-medium tracking-[0.08em] text-muted uppercase"
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r} className="border-t border-line2">
              <th scope="row" className="py-2 pe-3 text-start">
                <Mono className="text-[12px]">{r}</Mono>
              </th>
              {cols.map((c) => (
                <td key={c} className="py-2 pe-3">
                  <ScalarField
                    sample={(def[r] ?? sampleRow)[c]}
                    value={value[r]?.[c]}
                    onChange={(v) => onChange({ ...value, [r]: { ...value[r], [c]: v } })}
                    label={`${r} · ${c}`}
                    settingKey={settingKey}
                    cell={c}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function JsonField({
  value,
  onChange,
  label,
}: {
  value: unknown;
  onChange: (v: unknown) => void;
  label: string;
}) {
  const t = useTranslations("modSystem.settings");
  const [text, setText] = useState(() => JSON.stringify(value, null, 2));
  const bad = parseJson(text) === undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <textarea
        rows={Math.min(16, Math.max(4, text.split("\n").length))}
        value={text}
        spellCheck={false}
        dir="ltr"
        onChange={(e) => {
          setText(e.target.value);
          onChange(parseJson(e.target.value));
        }}
        aria-label={label}
        aria-invalid={bad || undefined}
        className={cn(
          "w-full rounded-md border border-line bg-input px-3 py-2 font-mono text-[12.5px] leading-relaxed text-text outline-none focus:border-line-hi",
          bad && "border-red-text",
        )}
        data-testid="setting-json"
      />
      <span className={cn("text-[12px]", bad ? "text-red-text" : "text-muted")}>
        {bad ? t("jsonInvalid") : t("jsonHint")}
      </span>
    </div>
  );
}
