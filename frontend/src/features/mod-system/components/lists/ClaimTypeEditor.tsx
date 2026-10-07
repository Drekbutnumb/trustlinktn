"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Icon, Kbd, Mono, toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";

import { saveClaimType, type ClaimType, type EvidenceKind } from "../../api";
import {
  claimTypePatch,
  claimTypeProblems,
  CODE_PATTERN,
  DIRECTIONS,
  emptyClaimType,
  LIMITS,
  REPORTER_ROLES,
  wordsDraft,
  type ClaimTypeDraft,
  type Direction,
  type ReporterRole,
} from "../../data";
import { ErrorLine, Label, Switch } from "../common";
import { ActionBar, DetailHead, KBD_ON_RED } from "../layout";
import { ActiveChip, CodeField, Field, TogglePill, useAppLabel, WordsFields } from "./parts";
import { NumberField } from "../settings/fields";

function toDraft(t: ClaimType): ClaimTypeDraft {
  return {
    name: wordsDraft(t.name),
    descriptions: wordsDraft({ ...t.descriptions, en: t.descriptions?.en ?? t.description }),
    direction: (DIRECTIONS as readonly string[]).includes(t.direction)
      ? (t.direction as Direction)
      : "either",
    required_evidence: t.required_evidence.map((g) => [...g]),
    reporter_roles: (t.reporter_roles ?? []).filter((r): r is ReporterRole =>
      (REPORTER_ROLES as readonly string[]).includes(r),
    ),
    weight: t.weight,
    response_window_days: t.response_window_days,
    active: t.active,
  };
}

/**
 * A claim type, opened or new: its name and description in fr / ar / en, direction, who may file
 * it, the evidence it asks for (groups: at least one kind of each), its weight in the score, the
 * days to answer, active. Only what changed is sent; Ctrl+Enter saves.
 */
export function ClaimTypeEditor({
  type,
  kinds,
  codes,
  onSaved,
  onWeightChanged,
}: {
  type: ClaimType | null;
  kinds: readonly EvidenceKind[];
  codes: readonly string[];
  onSaved: (saved: ClaimType) => void;
  onWeightChanged: () => void;
}) {
  const t = useTranslations("modSystem.lists");
  const kindLabel = useAppLabel("evidenceKinds");
  const typeLabel = useAppLabel("claimTypes");
  const before = type ? toDraft(type) : null;
  const [code, setCode] = useState("");
  const [d, setD] = useState<ClaimTypeDraft>(() => before ?? emptyClaimType());
  const [round, setRound] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const isNew = !type;
  const codeOk = CODE_PATTERN.test(code);
  const taken = isNew && codes.includes(code);
  const patch = claimTypePatch(before, d);
  const problems = claimTypeProblems(d);
  const dirty = Object.keys(patch).length > 0;
  const ready = dirty && problems.length === 0 && (!isNew || (codeOk && !taken));
  const set = <K extends keyof ClaimTypeDraft>(k: K, v: ClaimTypeDraft[K]) =>
    setD((x) => ({ ...x, [k]: v }));

  const save = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await saveClaimType(isNew ? code : type.code, patch);
      const weighs = "weight" in patch;
      toast.success(
        isNew ? t("created", { code: saved.code }) : t("savedType", { code: saved.code }),
        {
          description: Object.keys(patch)
            .map((k) => t(`fields.${k}` as "fields.description"))
            .join(" · "),
          action: weighs ? { label: t("recompute"), onClick: onWeightChanged } : undefined,
        },
      );
      refreshModCounts();
      onSaved(saved);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const shownKinds = kinds.filter(
    (k) => k.active || d.required_evidence.some((g) => g.includes(k.code)),
  );
  const label = type ? typeLabel(type.code, type.name) : null;

  return (
    <div
      className="flex min-h-full flex-1 flex-col"
      data-testid="claim-type-editor"
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          void save();
        }
      }}
    >
      <DetailHead
        label={t("claim_types.one")}
        title={isNew ? t("newType") : (label ?? type.code)}
        aside={type ? <ActiveChip active={d.active} /> : null}
      >
        {type ? (
          <p className="m-0 mt-1 flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
            <Mono className="text-[12px] text-text">{type.code}</Mono>
            {label ? null : <span>{t("noAppLabel")}</span>}
          </p>
        ) : null}
      </DetailHead>

      <div className="flex flex-col gap-5 px-4 py-4">
        {isNew ? <CodeField value={code} onChange={setCode} valid={codeOk} taken={taken} /> : null}

        <WordsFields
          idPrefix="type"
          name={d.name}
          descriptions={d.descriptions}
          onName={(lang, v) => set("name", { ...d.name, [lang]: v })}
          onDescriptions={(lang, v) => set("descriptions", { ...d.descriptions, [lang]: v })}
          maxDescription={LIMITS.typeDescription}
          hint={t("descriptionHint")}
        />

        <Field label={t("fields.direction")}>
          <div
            className="flex flex-wrap gap-1.5"
            role="radiogroup"
            aria-label={t("fields.direction")}
          >
            {DIRECTIONS.map((dir) => (
              <TogglePill
                key={dir}
                on={d.direction === dir}
                onClick={() => set("direction", dir)}
                testId={`type-direction-${dir}`}
              >
                {t(`directions.${dir}`)}
              </TogglePill>
            ))}
          </div>
        </Field>

        <Field
          label={t("fields.reporter_roles")}
          hint={d.reporter_roles.length === 0 ? t("anyone") : null}
        >
          <div className="flex flex-wrap gap-1.5">
            {REPORTER_ROLES.map((r) => {
              const on = d.reporter_roles.includes(r);
              return (
                <TogglePill
                  key={r}
                  on={on}
                  onClick={() =>
                    set(
                      "reporter_roles",
                      on ? d.reporter_roles.filter((x) => x !== r) : [...d.reporter_roles, r],
                    )
                  }
                >
                  {t(`roles.${r}`)}
                </TogglePill>
              );
            })}
          </div>
        </Field>

        <section className="flex flex-col gap-2" data-testid="type-evidence">
          <Label>{t("fields.required_evidence")}</Label>
          <p className="m-0 text-[12px] text-muted">{t("groupsHint")}</p>
          {d.required_evidence.map((group, gi) => (
            <div key={gi} className="rounded-lg border border-line2 bg-panel2/40 p-3">
              <div className="mb-2 flex items-center gap-2">
                <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                  {t("groupK", { n: gi + 1 })}
                </span>
                <span className="text-[12px] text-muted">{t("atLeastOne")}</span>
                <span className="flex-1" />
                {d.required_evidence.length > 1 ? (
                  <button
                    type="button"
                    onClick={() =>
                      set(
                        "required_evidence",
                        d.required_evidence.filter((_, i) => i !== gi),
                      )
                    }
                    aria-label={t("removeGroup", { n: gi + 1 })}
                    className="grid size-7 place-items-center rounded-md border-0 bg-transparent text-muted hover:bg-panel2 hover:text-text"
                  >
                    <Icon name="close" size={13} />
                  </button>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {shownKinds.map((k) => {
                  const on = group.includes(k.code);
                  return (
                    <TogglePill
                      key={k.code}
                      on={on}
                      onClick={() =>
                        set(
                          "required_evidence",
                          d.required_evidence.map((g, i) =>
                            i !== gi ? g : on ? g.filter((c) => c !== k.code) : [...g, k.code],
                          ),
                        )
                      }
                    >
                      {kindLabel(k.code, k.name) ?? k.code}
                    </TogglePill>
                  );
                })}
              </div>
              {group.length === 0 ? (
                <p className="m-0 mt-2 text-[12px] text-warn-text">{t("groupEmpty")}</p>
              ) : null}
            </div>
          ))}
          <div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => set("required_evidence", [...d.required_evidence, []])}
            >
              <Icon name="plus" size={14} />
              {t("addGroup")}
            </Button>
          </div>
        </section>

        <div className="grid grid-cols-2 gap-4 max-[640px]:grid-cols-1">
          <Field label={t("fields.weight")} hint={t("weightHint", LIMITS.typeWeight)}>
            <NumberField
              key={`w${round}`}
              value={d.weight}
              integer={false}
              min={LIMITS.typeWeight.min}
              max={LIMITS.typeWeight.max}
              step={LIMITS.typeWeight.step}
              onChange={(v) => set("weight", v ?? Number.NaN)}
              label={t("fields.weight")}
            />
          </Field>
          <Field label={t("fields.response_window_days")} hint={t("windowHint", LIMITS.windowDays)}>
            <NumberField
              key={`d${round}`}
              value={d.response_window_days}
              integer
              min={LIMITS.windowDays.min}
              max={LIMITS.windowDays.max}
              onChange={(v) => set("response_window_days", v ?? Number.NaN)}
              unit="days"
              label={t("fields.response_window_days")}
            />
          </Field>
        </div>

        <div className="flex items-center gap-3">
          <Switch
            checked={d.active}
            onChange={(v) => set("active", v)}
            label={t("fields.active")}
            testId="type-active"
          />
          <span className="text-[13px]">
            <strong>{d.active ? t("active") : t("inactive")}</strong>{" "}
            <span className="text-muted">
              {d.active ? t("activeTypeHint") : t("inactiveTypeHint")}
            </span>
          </span>
        </div>

        {dirty && problems.length ? (
          <p className="m-0 text-[12.5px] text-warn-text" data-testid="type-problems">
            {problems.map((p) => t(`problems.${p}` as "problems.description")).join(" · ")}
          </p>
        ) : null}
        {error ? <ErrorLine error={error} /> : null}
      </div>

      <ActionBar>
        <Button
          size="sm"
          onClick={() => void save()}
          disabled={!ready}
          loading={busy}
          data-testid="type-save"
        >
          {isNew ? t("create") : t("save")}
          <Kbd className={KBD_ON_RED}>Ctrl ↵</Kbd>
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!dirty || busy}
          onClick={() => {
            setD(before ?? emptyClaimType());
            setRound((r) => r + 1);
            setError(null);
          }}
        >
          {t("undo")}
        </Button>
      </ActionBar>
    </div>
  );
}
