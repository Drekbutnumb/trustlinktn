"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Kbd, Mono, toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";

import { saveCarrier, type Carrier, type PublicCarrier } from "../../api";
import { changedFields, CODE_PATTERN, LIMITS, type Representative } from "../../data";
import { MiniLog } from "../audit/MiniLog";
import { ErrorLine, Switch } from "../common";
import { ActionBar, DetailHead, KBD_ON_RED } from "../layout";
import { CarrierFacts } from "./CarrierFacts";
import { Representatives } from "./Representatives";
import { ActiveChip, CodeField, Field } from "../lists/parts";

/**
 * A delivery company, opened or new: its name, website and "active" (hidden from new reports when
 * off), the facts everyone sees, its representatives, and its history in the log.
 */
export function CarrierEditor({
  carrier,
  codes,
  facts,
  reps,
  onSaved,
  onRepsChanged,
  logVersion,
}: {
  carrier: Carrier | null;
  codes: readonly string[];
  facts: PublicCarrier | null;
  reps: readonly Representative[];
  onSaved: (saved: Carrier) => void;
  onRepsChanged: () => void;
  logVersion: number;
}) {
  const t = useTranslations("modSystem.carriers");
  const isNew = !carrier;
  const before = {
    name: carrier?.name ?? "",
    website: carrier?.website ?? "",
    active: carrier?.active ?? true,
  };
  const [code, setCode] = useState("");
  const [d, setD] = useState(() => before);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const codeOk = CODE_PATTERN.test(code);
  const taken = isNew && codes.includes(code);
  const clean = { name: d.name.trim(), website: d.website.trim(), active: d.active };
  const patch = isNew ? clean : changedFields(before, clean);
  const dirty = Object.keys(patch).length > 0 && (!isNew || clean.name !== "");
  const ready = dirty && clean.name !== "" && (!isNew || (codeOk && !taken));

  const save = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      // An empty website clears it ("" is stored); a new company without one sends none.
      const body = isNew && !clean.website ? { ...patch, website: undefined } : patch;
      const saved = await saveCarrier(isNew ? code : carrier.code, body);
      toast.success(isNew ? t("created", { name: saved.name }) : t("saved", { name: saved.name }));
      refreshModCounts();
      onSaved(saved);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="flex min-h-full flex-1 flex-col"
      data-testid="carrier-editor"
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          void save();
        }
      }}
    >
      <DetailHead
        label={t("one")}
        title={isNew ? t("new") : carrier.name}
        aside={carrier ? <ActiveChip active={d.active} /> : null}
      >
        {carrier ? (
          <p className="m-0 mt-1 flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
            <Mono className="text-[12px] text-text">{carrier.code}</Mono>
            {carrier.website ? (
              <a
                href={carrier.website}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[12.5px] font-bold text-text"
              >
                {carrier.website.replace(/^https?:\/\//, "")} ↗
              </a>
            ) : null}
          </p>
        ) : null}
      </DetailHead>

      <div className="flex flex-col gap-5 px-4 py-4">
        {isNew ? <CodeField value={code} onChange={setCode} valid={codeOk} taken={taken} /> : null}
        <div className="grid grid-cols-2 gap-4 max-[640px]:grid-cols-1">
          <Field label={t("name")} htmlFor="carrier-name">
            <input
              id="carrier-name"
              value={d.name}
              maxLength={LIMITS.carrierName}
              onChange={(e) => setD((x) => ({ ...x, name: e.target.value }))}
              className="h-10 rounded-md border border-line bg-input px-3 text-[13.5px] text-text outline-none focus:border-line-hi"
              data-testid="carrier-name"
            />
          </Field>
          <Field label={t("website")} htmlFor="carrier-website">
            <input
              id="carrier-website"
              value={d.website}
              maxLength={LIMITS.carrierWebsite}
              inputMode="url"
              dir="ltr"
              placeholder="https://"
              onChange={(e) => setD((x) => ({ ...x, website: e.target.value }))}
              className="h-10 rounded-md border border-line bg-input px-3 font-mono text-[13px] text-text outline-none focus:border-line-hi"
            />
          </Field>
        </div>
        <div className="flex items-center gap-3">
          <Switch
            checked={d.active}
            onChange={(v) => setD((x) => ({ ...x, active: v }))}
            label={t("active")}
            testId="carrier-active"
          />
          <span className="text-[13px]">
            <strong>{d.active ? t("active") : t("inactive")}</strong>{" "}
            <span className="text-muted">{t("activeHint")}</span>
          </span>
        </div>
        {error ? <ErrorLine error={error} /> : null}

        {carrier ? (
          <>
            <CarrierFacts facts={facts} />
            <Representatives carrier={carrier.code} reps={reps} onChanged={onRepsChanged} />
            <MiniLog
              query={{ action: "carrier.upsert", target_id: carrier.code }}
              title={t("historyK")}
              version={logVersion}
              testId="carrier-history"
            />
          </>
        ) : null}
      </div>

      <ActionBar>
        <Button
          size="sm"
          onClick={() => void save()}
          disabled={!ready}
          loading={busy}
          data-testid="carrier-save"
        >
          {isNew ? t("create") : t("save")}
          <Kbd className={KBD_ON_RED}>Ctrl ↵</Kbd>
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!dirty || busy || isNew}
          onClick={() => {
            setD(before);
            setError(null);
          }}
        >
          {t("undo")}
        </Button>
      </ActionBar>
    </div>
  );
}
