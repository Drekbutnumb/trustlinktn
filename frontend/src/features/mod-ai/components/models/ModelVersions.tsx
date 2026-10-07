"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Chip, Icon, Mono, Skeleton, toast } from "@/components/ui";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { activateVersion, listVersions, type AiModel, type AiVersion } from "../../api";
import { f1Delta, METRICS, WEAK_F1 } from "../../data";
import { CopyId, DateTime, ErrorLine, Meter, useErrorText, When } from "../bits";
import { ConfirmDialog } from "../ConfirmDialog";
import { LabelName, useLabelWords, useNoteWords } from "../names";
import { Block } from "../predictions/OutputView";
import { useLoad } from "../useLoad";

/**
 * The versions of a model, newest first, each one unfolding to its metrics as the API measured
 * them on a holdout; an inactive version can be made the active one (admin, confirmed).
 */
export function ModelVersions({
  model,
  version,
  admin,
  onChanged,
}: {
  model: AiModel;
  version: number;
  admin: boolean;
  onChanged: () => void;
}) {
  const t = useTranslations("modAi.models.versions");
  const labelWords = useLabelWords();
  const errorText = useErrorText();
  const versions = useLoad(`versions:${model.name}`, (s) => listVersions(model.name, s), version);
  const rows = [...(versions.data ?? [])].sort((a, b) => b.version - a.version);
  const [unfolded, setUnfolded] = useState<number | null>(null);
  const shownOpen = unfolded ?? model.active?.version ?? rows[0]?.version ?? null;
  const [asking, setAsking] = useState<AiVersion | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const activate = async () => {
    if (!asking) return;
    setBusy(true);
    setError(null);
    try {
      const v = await activateVersion(model.name, asking.version);
      setAsking(null);
      toast.success(t("activated", { tag: v.tag }), { description: t("activatedText") });
      onChanged();
    } catch (e) {
      setError(e);
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5" data-testid="ai-versions">
      {versions.error ? <ErrorLine error={versions.error} onRetry={versions.reload} /> : null}
      {!versions.data && versions.loading ? <Skeleton className="h-40 w-full" /> : null}
      {versions.data && !rows.length ? (
        <p className="m-0 text-[13px] text-muted">{t("empty")}</p>
      ) : null}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {rows.map((v) => (
          <VersionRow
            key={v.id}
            v={v}
            model={model.name}
            open={shownOpen === v.version}
            onToggle={() => setUnfolded(shownOpen === v.version ? -1 : v.version)}
            admin={admin}
            onActivate={() => {
              setError(null);
              setAsking(v);
            }}
          />
        ))}
      </ul>
      <Block title={t("labels", { n: model.labels.length })} testId="ai-model-labels">
        <ul className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-1.5 p-0 max-[760px]:grid-cols-1">
          {model.labels.map((l) => (
            <li key={l.code} className="flex flex-col text-[13px]">
              <LabelName model={model.name} label={l.code} className="font-bold" />
              {/* the API's description (English) only for a class the app has no words for */}
              {labelWords(model.name, l.code) ? null : (
                <span className="text-[12px] text-muted">{l.description}</span>
              )}
            </li>
          ))}
        </ul>
      </Block>
      <ConfirmDialog
        open={asking !== null}
        onOpenChange={(o) => !o && setAsking(null)}
        title={t("confirmTitle", { tag: asking?.tag ?? "" })}
        text={t("confirmText", {
          tag: asking?.tag ?? "",
          current: model.active?.tag ?? "—",
        })}
        confirmLabel={t("confirm")}
        onConfirm={() => void activate()}
        busy={busy}
        error={error}
        testId="ai-activate-dialog"
      />
    </div>
  );
}

function VersionRow({
  v,
  model,
  open,
  onToggle,
  admin,
  onActivate,
}: {
  v: AiVersion;
  model: string;
  open: boolean;
  onToggle: () => void;
  admin: boolean;
  onActivate: () => void;
}) {
  const t = useTranslations("modAi.models.versions");
  const metrics = useTranslations("modAi.metrics");
  const format = useFormatter();
  const noteWords = useNoteWords();
  const m = v.metrics;
  const delta = f1Delta(m.macro_f1, m.compared_with?.macro_f1);
  // the API's English note only for a code the page has no words for
  const note = noteWords(v.note_code, v.note_params) ?? v.notes;
  return (
    <li
      className={cn(
        "overflow-hidden rounded-xl border bg-panel",
        v.active ? "border-line-hi" : "border-line",
      )}
      data-testid="ai-version"
      data-active={v.active ? "true" : undefined}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full flex-wrap items-center gap-x-4 gap-y-1.5 border-0 bg-transparent px-4 py-3 text-start text-text hover:bg-panel2/60"
      >
        <Mono className="text-[14px] font-bold">{v.tag}</Mono>
        {v.active ? (
          <Chip variant="green" dot>
            {t("active")}
          </Chip>
        ) : (
          <Chip variant="neutral">{t("inactive")}</Chip>
        )}
        <span className="inline-flex items-center gap-1.5 text-[12px] text-muted">
          {metrics("macro_f1")} <Meter value={m.macro_f1} />
        </span>
        {delta != null ? (
          <span
            className={cn("font-mono text-[11.5px]", delta >= 0 ? "text-green" : "text-warn-text")}
          >
            {t("delta", {
              d: (delta > 0 ? "+" : "") + format.number(delta),
              v: m.compared_with!.version,
            })}
          </span>
        ) : null}
        <span className="flex-1" />
        <span className="text-[12px] text-muted">{t("samples", { n: v.samples })}</span>
        <When at={v.trained_at} />
        <Icon
          name="chevronDown"
          size={14}
          className={cn("text-muted motion-safe:transition-transform", open && "rotate-180")}
        />
      </button>
      {open ? (
        <div className="flex flex-col gap-4 border-t border-line2 px-4 py-4">
          <dl className="m-0 grid grid-cols-4 gap-px overflow-hidden rounded-lg border border-line2 bg-line2 max-[900px]:grid-cols-2">
            {METRICS.map((x) => {
              const value = m[x.key];
              return (
                <div key={x.key} className="bg-panel px-3 py-2.5">
                  <dt className="text-[11.5px] text-muted">{metrics(x.key)}</dt>
                  <dd className="m-0 mt-0.5 font-mono text-[15px] font-bold">
                    {value == null
                      ? "—"
                      : x.kind === "share"
                        ? format.number(value, { style: "percent", maximumFractionDigits: 1 })
                        : x.kind === "seconds"
                          ? t("seconds", { n: format.number(value, { maximumFractionDigits: 2 }) })
                          : format.number(value)}
                  </dd>
                </div>
              );
            })}
          </dl>
          <dl className="m-0 grid grid-cols-[150px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[12.5px] max-[600px]:grid-cols-1">
            <dt className="text-muted">{t("trainedAt")}</dt>
            <dd className="m-0">
              <DateTime at={v.trained_at} />
            </dd>
            <dt className="text-muted">{t("trainedBy")}</dt>
            <dd className="m-0">
              {v.trained_by ? (
                <span className="inline-flex items-center gap-1.5">
                  <Link
                    href={moderationHref("users", v.trained_by)}
                    className="font-bold text-text no-underline hover:underline"
                  >
                    {t("staffAccount")}
                  </Link>
                  <CopyId id={v.trained_by} />
                </span>
              ) : (
                <span className="text-muted">{t("automatic")}</span>
              )}
            </dd>
            {m.algo ? (
              <>
                <dt className="text-muted">{t("algo")}</dt>
                <dd className="m-0">
                  <Mono className="text-[11.5px] [overflow-wrap:anywhere]">{m.algo}</Mono>
                </dd>
              </>
            ) : null}
            {note ? (
              <>
                <dt className="text-muted">{t("notes")}</dt>
                <dd className="m-0 [overflow-wrap:anywhere]" data-testid="ai-version-note">
                  {note}
                </dd>
              </>
            ) : null}
            {m.skipped_classes?.length ? (
              <>
                <dt className="text-muted">{t("skipped")}</dt>
                <dd className="m-0 flex flex-wrap gap-1">
                  {m.skipped_classes.map((c) => (
                    <Chip key={c} variant="warn" className="font-mono">
                      {c}
                    </Chip>
                  ))}
                </dd>
              </>
            ) : null}
            <dt className="text-muted">{t("id")}</dt>
            <dd className="m-0">
              <CopyId id={v.id} />
            </dd>
          </dl>
          {m.per_class?.length ? <PerClass model={model} rows={m.per_class} /> : null}
          {!v.active ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" disabled={!admin} onClick={onActivate} data-testid="ai-activate">
                {t("activate", { tag: v.tag })}
              </Button>
              {!admin ? <span className="text-[12px] text-muted">{t("adminOnly")}</span> : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/** Precision, recall and F1 of each class on the holdout, weakest F1 first. */
function PerClass({
  model,
  rows,
}: {
  model: string;
  rows: NonNullable<AiVersion["metrics"]["per_class"]>;
}) {
  const t = useTranslations("modAi.models.versions");
  const format = useFormatter();
  const sorted = [...rows].sort((a, b) => a.f1 - b.f1);
  const pc = (n: number) => format.number(n, { style: "percent", maximumFractionDigits: 0 });
  return (
    <div className="overflow-x-auto rounded-lg border border-line2" data-testid="ai-per-class">
      <table className="w-full min-w-[520px] border-collapse text-[12.5px]">
        <caption className="px-3 py-2 text-start font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("perClass")}
        </caption>
        <thead>
          <tr className="border-y border-line2 text-muted">
            <th className="px-3 py-1.5 text-start font-medium">{t("class")}</th>
            <th className="px-2 py-1.5 text-end font-medium">{t("samplesCol")}</th>
            <th className="px-2 py-1.5 text-end font-medium">{t("precision")}</th>
            <th className="px-2 py-1.5 text-end font-medium">{t("recall")}</th>
            <th className="px-3 py-1.5 text-start font-medium">F1</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.label} className="border-b border-line2 last:border-b-0">
              <td className="px-3 py-1.5">
                <LabelName model={model} label={r.label} />
              </td>
              <td className="px-2 py-1.5 text-end">
                <Mono>{r.samples}</Mono>
                <Mono className="ms-1 text-faint">({r.support})</Mono>
              </td>
              <td className="px-2 py-1.5 text-end">
                <Mono>{pc(r.precision)}</Mono>
              </td>
              <td className="px-2 py-1.5 text-end">
                <Mono>{pc(r.recall)}</Mono>
              </td>
              <td className="px-3 py-1.5">
                <Meter value={r.f1} color={r.f1 < WEAK_F1 ? "var(--warn-text)" : "var(--tint)"} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
