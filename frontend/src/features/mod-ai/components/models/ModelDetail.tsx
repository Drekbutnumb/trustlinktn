"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import {
  Button,
  Chip,
  Icon,
  Kbd,
  Mono,
  Skeleton,
  Tab,
  TabList,
  Tabs,
  toast,
} from "@/components/ui";
import { refreshModCounts } from "@/features/shell";
import { useFormatter } from "@/i18n";
import { useMe } from "@/lib/api";

import { getModel, retrainModel } from "../../api";
import { isAdmin, MODEL_TABS, type ModelTab } from "../../data";
import { CopyId, DateTime, ErrorLine, Meter, Tiles, useErrorText } from "../bits";
import { ConfirmDialog } from "../ConfirmDialog";
import { useModelText, useModelTitle, useNoteWords } from "../names";
import { ActionBar } from "../SplitView";
import { useLoad } from "../useLoad";
import { ModelExamples } from "./ModelExamples";
import { ModelTry } from "./ModelTry";
import { ModelVersions } from "./ModelVersions";

/** One model: its job, its numbers, how it agrees with the external AI and with moderators. */
export function ModelDetail({
  name,
  tab,
  onTab,
  round,
  handoff,
  onChanged,
}: {
  name: string;
  tab: ModelTab;
  onTab: (tab: ModelTab) => void;
  round: number;
  handoff: string | null;
  onChanged: () => void;
}) {
  const t = useTranslations("modAi.models");
  const title = useModelTitle();
  const text = useModelText();
  const noteWords = useNoteWords();
  const format = useFormatter();
  const errorText = useErrorText();
  const { me } = useMe();
  const admin = isAdmin(me?.role);
  const [version, setVersion] = useState(0);
  const model = useLoad(`model:${name}`, (s) => getModel(name, s), round + version);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const m = model.data;
  const changed = () => {
    setVersion((n) => n + 1);
    refreshModCounts();
    onChanged();
  };

  const retrain = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await retrainModel(name);
      setAsking(false);
      toast.success(
        r.version
          ? r.activated
            ? t("retrain.doneActive", { tag: r.version.tag })
            : t("retrain.doneKept", { tag: r.version.tag })
          : t("retrain.doneNone"),
        { description: noteWords(r.reason_code, r.reason_params) ?? r.reason },
      );
      changed();
    } catch (e) {
      setError(e);
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (!m)
    return model.error ? (
      <div className="p-5">
        <ErrorLine error={model.error} onRetry={model.reload} />
      </div>
    ) : (
      <div className="flex flex-col gap-3 p-5">
        <Skeleton className="h-8 w-60" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );

  const teacher = m.teacher;
  const most = Math.max(1, ...teacher.weekly.map((w) => w.items));
  return (
    <article className="flex min-h-full flex-1 flex-col" data-testid="ai-model">
      <header className="flex flex-col gap-2 border-b border-line2 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <Mono className="text-[11.5px] text-faint">{m.name}</Mono>
          <Chip variant={m.status === "active" ? "green" : "warn"} dot>
            {m.status === "active" ? t("active") : t("notTrained")}
          </Chip>
          <span className="flex-1" />
          {m.active ? (
            <span className="inline-flex items-center gap-1.5 text-[12px] text-muted">
              {t("activeVersion")} <Mono className="text-text">{m.active.tag}</Mono>
              <CopyId id={m.active.id} />
            </span>
          ) : null}
        </div>
        <h2 className="m-0 font-display text-[22px] leading-tight font-bold">
          {title(m.name, m.title)}
        </h2>
        <p className="m-0 text-[13.5px] leading-normal text-muted">{text(m.name, m.description)}</p>
      </header>

      <div className="flex flex-col gap-5 px-5 py-5">
        <Tiles
          testId="ai-model-tiles"
          items={[
            { k: "versions", label: t("tiles.versions"), value: m.versions },
            {
              k: "real",
              label: t("tiles.real"),
              value: m.real_labels,
              sub: t("tiles.realSub"),
            },
            {
              k: "teacher",
              label: t("tiles.teacher"),
              value: m.teacher_labels,
              sub: t("tiles.teacherSub"),
            },
            { k: "today", label: t("tiles.today"), value: m.predictions_24h },
          ]}
        />

        <div className="grid grid-cols-2 gap-3 max-[760px]:grid-cols-1">
          <div
            className="rounded-lg border border-line2 bg-input p-3.5"
            data-testid="ai-model-gold"
          >
            <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {t("gold.title")}
            </p>
            <div className="mt-1.5 flex items-center gap-2">
              <Meter value={m.gold.accuracy_30d} wide />
            </div>
            <p className="m-0 mt-1 text-[12px] text-muted">
              {t("gold.text", { n: m.gold.items_30d })}
            </p>
          </div>
          <div
            className="rounded-lg border border-line2 bg-input p-3.5"
            data-testid="ai-model-teacher"
          >
            <p className="m-0 flex items-center gap-2 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {t("teacher.title")}
              {teacher.local_trusted ? <Chip variant="green">{t("teacher.trusted")}</Chip> : null}
            </p>
            <div className="mt-1.5 flex items-center gap-2">
              <Meter value={teacher.agreement_30d} wide />
            </div>
            <p className="m-0 mt-1 text-[12px] text-muted">
              {t("teacher.text", { n: teacher.items_30d })}
            </p>
            {teacher.weekly.length ? (
              <ol
                className="m-0 mt-2 flex h-10 list-none items-end gap-1 p-0"
                aria-label={t("teacher.weekly")}
              >
                {teacher.weekly.map((w) => (
                  <li
                    key={w.week}
                    className="flex-1 rounded-bar bg-step-blue"
                    style={{ height: `${Math.max(3, Math.round((w.items / most) * 40))}px` }}
                    title={`${w.week} · ${w.items} · ${
                      w.agreement != null
                        ? format.number(w.agreement, { style: "percent", maximumFractionDigits: 0 })
                        : "—"
                    }`}
                  />
                ))}
              </ol>
            ) : null}
          </div>
        </div>

        <Tabs value={tab} onValueChange={(v) => onTab(v as ModelTab)}>
          <TabList aria-label={t("tabsAria")}>
            {MODEL_TABS.map((k, i) => (
              <Tab key={k} value={k} data-testid={`ai-model-tab-${k}`}>
                {t(`tabs.${k}`)}
                <Kbd className="ms-1.5 hidden md:inline-flex" aria-hidden>
                  {i + 1}
                </Kbd>
              </Tab>
            ))}
          </TabList>
        </Tabs>
        {tab === "versions" ? (
          <ModelVersions model={m} version={round + version} admin={admin} onChanged={changed} />
        ) : null}
        {tab === "try" ? <ModelTry model={m} initialText={handoff} /> : null}
        {tab === "examples" ? <ModelExamples model={m} version={round + version} /> : null}
        {m.active ? (
          <p className="m-0 text-[12px] text-faint">
            {t("trainedAt")} <DateTime at={m.active.trained_at} />
          </p>
        ) : null}
      </div>

      <ActionBar testId="ai-model-actions">
        <Button
          size="sm"
          variant="secondary"
          className="gap-1.5"
          disabled={!admin}
          onClick={() => {
            setError(null);
            setAsking(true);
          }}
          data-testid="ai-retrain"
        >
          <Icon name="cycle" size={14} />
          {t("retrain.button")}
        </Button>
        {!admin ? (
          <span className="text-[12px] text-muted" data-testid="ai-admin-only">
            <Icon name="padlock" size={12} className="me-1 inline" />
            {t("adminOnly")}
          </span>
        ) : null}
      </ActionBar>

      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t("retrain.title", { model: title(m.name, m.title) })}
        text={t("retrain.text")}
        confirmLabel={t("retrain.confirm")}
        onConfirm={() => void retrain()}
        busy={busy}
        error={error}
        testId="ai-retrain-dialog"
      />
    </article>
  );
}
