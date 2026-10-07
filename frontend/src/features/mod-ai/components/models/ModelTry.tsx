"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Kbd, Mono, toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";

import { addExample, listVersions, tryModel, type AiModel, type AiTry } from "../../api";
import { DIRECTIONS, REPORTER_ROLES, scoresOf, TRY_MAX } from "../../data";
import { CopyId, ErrorLine, Meter, useErrorText } from "../bits";
import { LabelName } from "../names";
import { Block, ScoreBars, Words } from "../predictions/OutputView";
import { useAiQuery } from "../useAiQuery";
import { useLoad } from "../useLoad";
import { LabelSelect, SelectField } from "./fields";

/**
 * The playground: a text, the model's answer with the words behind it and the text as the model
 * reads it (Derja normalised). A chosen version is a dry run; the active version's answer is logged.
 * The right label can then be taught to the model (a gold example from its next training).
 */
export function ModelTry({ model, initialText }: { model: AiModel; initialText: string | null }) {
  const t = useTranslations("modAi.models.try");
  const dirs = useTranslations("modAi.models.try.directions");
  const roles = useTranslations("modAi.models.try.roles");
  const errorText = useErrorText();
  const q = useAiQuery();
  const [text, setText] = useState(() => initialText ?? "");
  const [version, setVersion] = useState("");
  const [direction, setDirection] = useState("");
  const [role, setRole] = useState("");
  const [result, setResult] = useState<AiTry | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [label, setLabel] = useState("");
  const [teaching, setTeaching] = useState(false);
  const isClaimType = model.name === "claim_type";
  const listed = useLoad(`versions:${model.name}`, (sig) => listVersions(model.name, sig));
  const versions = (listed.data ?? []).map((v) => v.version).sort((a, b) => b - a);

  const run = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await tryModel(model.name, {
        text: text.trim(),
        version: version ? Number(version) : undefined,
        direction:
          isClaimType && direction ? (direction as (typeof DIRECTIONS)[number]) : undefined,
        reporter_role: isClaimType && role ? (role as (typeof REPORTER_ROLES)[number]) : undefined,
      });
      setResult(r);
      setLabel(r.prediction?.label ?? "");
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const teach = async () => {
    if (!label || text.trim().length < 3) return;
    setTeaching(true);
    try {
      const ex = await addExample(model.name, text.trim(), label);
      toast.success(t("taught", { label: ex.label }), { description: t("taughtText") });
      refreshModCounts();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setTeaching(false);
    }
  };

  const p = result?.prediction ?? null;
  return (
    <div className="flex flex-col gap-4" data-testid="ai-try">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
        className="flex flex-col gap-3"
      >
        <label className="flex flex-col gap-1.5">
          <span className="text-[12.5px] font-bold">{t("text")}</span>
          <textarea
            rows={5}
            maxLength={TRY_MAX}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                void run();
              }
            }}
            placeholder={t("placeholder")}
            className="w-full rounded-md border border-line bg-input px-3 py-2 text-[13.5px] leading-normal text-text"
            data-testid="ai-try-input"
          />
          <span className="text-end font-mono text-[11px] text-faint">
            {text.length} / {TRY_MAX}
          </span>
        </label>
        <div className="flex flex-wrap items-end gap-3">
          <SelectField
            label={t("version")}
            value={version}
            onChange={setVersion}
            testId="ai-try-version"
          >
            <option value="">{t("activeOption", { tag: model.active?.tag ?? "—" })}</option>
            {versions.map((n) => (
              <option key={n} value={n}>
                {`${model.name}@v${n}`}
                {model.active?.version === n ? ` · ${t("activeShort")}` : ` · ${t("dryRun")}`}
              </option>
            ))}
          </SelectField>
          {isClaimType ? (
            <>
              <SelectField label={t("direction")} value={direction} onChange={setDirection}>
                <option value="">{t("any")}</option>
                {DIRECTIONS.map((d) => (
                  <option key={d} value={d}>
                    {dirs(d)}
                  </option>
                ))}
              </SelectField>
              <SelectField label={t("role")} value={role} onChange={setRole}>
                <option value="">{t("any")}</option>
                {REPORTER_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {roles(r)}
                  </option>
                ))}
              </SelectField>
            </>
          ) : null}
          <Button
            type="submit"
            size="sm"
            loading={busy}
            disabled={!text.trim()}
            className="gap-1.5"
            data-testid="ai-try-run"
          >
            {t("run")}
            <Kbd className="ms-1 border-on-red/40 text-on-red">Ctrl ↵</Kbd>
          </Button>
        </div>
      </form>
      {error ? <ErrorLine error={error} /> : null}

      {result ? (
        <div
          className="flex flex-col gap-4 rounded-xl border border-line bg-input p-4"
          data-testid="ai-try-result"
        >
          <p className="m-0 text-[12px] text-muted">{t("informs")}</p>
          {p ? (
            <>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <LabelName model={model.name} label={p.label} className="text-[17px] font-bold" />
                <Meter value={p.confidence} wide testId="ai-try-confidence" />
                <Mono className="text-[11.5px] text-faint">{p.model}</Mono>
                <span className="text-[12px] text-muted">{t("latency", { n: p.latency_ms })}</span>
              </div>
              <Block title={t("scores")}>
                <ScoreBars scores={scoresOf(p.scores)} model={model.name} />
              </Block>
              {p.explanation.length ? (
                <Block title={t("words")}>
                  <Words words={p.explanation} />
                </Block>
              ) : null}
              {p.prediction_id ? (
                <p className="m-0 flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
                  {t("logged")}
                  <CopyId id={p.prediction_id} />
                  <button
                    type="button"
                    onClick={() =>
                      q.set(
                        { part: "predictions", target_type: "playground", id: p.prediction_id },
                        true,
                      )
                    }
                    className="border-0 bg-transparent p-0 font-bold text-text hover:underline"
                  >
                    {t("seeLog")}
                  </button>
                </p>
              ) : (
                <p className="m-0 text-[12.5px] text-muted">{t("notLogged")}</p>
              )}
            </>
          ) : (
            <p className="m-0 text-[13px] text-muted">{t("noAnswer")}</p>
          )}
          <Block title={t("normalized")}>
            <p className="m-0 rounded-md border border-line2 bg-panel px-3 py-2 font-mono text-[12.5px] leading-normal [overflow-wrap:anywhere]">
              {result.normalized || "—"}
            </p>
            <p className="m-0 text-[11.5px] text-faint">
              {result.version != null ? t("usedVersion", { v: result.version }) : t("noVersion")}
            </p>
          </Block>
          <Block title={t("teach")}>
            <div className="flex flex-wrap items-end gap-3">
              <LabelSelect model={model} value={label} onChange={setLabel} />
              <Button
                size="sm"
                variant="secondary"
                loading={teaching}
                disabled={!label || text.trim().length < 3}
                onClick={() => void teach()}
                data-testid="ai-try-teach"
              >
                {t("teachButton")}
              </Button>
            </div>
            <p className="m-0 text-[11.5px] text-faint">{t("teachNote")}</p>
          </Block>
        </div>
      ) : null}
    </div>
  );
}
