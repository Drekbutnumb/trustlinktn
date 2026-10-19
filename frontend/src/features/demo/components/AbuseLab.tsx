"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button, Chip, EmptyState, Icon, Mono, PageHeader, Skeleton } from "@/components/ui";
import { toApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

import { listAttacks, runAttack, type LabAttack, type LabResult } from "../api";
import {
  factParams,
  isLabDefence,
  isLabFact,
  isLabKind,
  LAB_ICONS,
  type FactParams,
  type LabValue,
} from "../lab-data";

type Run =
  | { state: "idle" }
  | { state: "running" }
  | { state: "done"; result: LabResult }
  | { state: "error"; code: string };

export function AbuseLab() {
  const t = useTranslations("lab");
  const [attacks, setAttacks] = useState<LabAttack[] | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [runs, setRuns] = useState<Record<string, Run>>({});

  useEffect(() => {
    const c = new AbortController();
    listAttacks(c.signal).then(
      (rows) => setAttacks(rows),
      () => {
        if (!c.signal.aborted) setFailed(true);
      },
    );
    return () => c.abort();
  }, []);

  const launch = async (kind: string) => {
    setRuns((r) => ({ ...r, [kind]: { state: "running" } }));
    try {
      const result = await runAttack(kind);
      setRuns((r) => ({ ...r, [kind]: { state: "done", result } }));
    } catch (e) {
      setRuns((r) => ({ ...r, [kind]: { state: "error", code: toApiError(e).code } }));
    }
  };

  const launchAll = async () => {
    for (const a of attacks ?? []) await launch(a.kind);
  };

  const busy = Object.values(runs).some((r) => r.state === "running");
  const stopped = Object.values(runs).filter((r) => r.state === "done" && r.result.stopped).length;
  const done = Object.values(runs).filter((r) => r.state === "done").length;

  return (
    <main
      className="mx-auto flex w-full max-w-[1180px] flex-col gap-6 px-4 py-10"
      data-testid="abuse-lab"
    >
      <PageHeader
        eyebrow={t("eyebrow")}
        dot
        title={t("title")}
        description={t("lead")}
        actions={
          attacks?.length ? (
            <Button
              variant="primary"
              size="lg"
              onClick={() => void launchAll()}
              loading={busy}
              disabled={busy}
              data-testid="lab-run-all"
            >
              <Icon name="cycle" size={15} />
              {t("runAll")}
            </Button>
          ) : null
        }
      />
      {done ? (
        <p className="m-0 font-mono text-[12px] text-muted" data-testid="lab-summary">
          {t("summary", { stopped, done })}
        </p>
      ) : null}
      {attacks === undefined && !failed ? <Skeleton className="h-64 rounded-xl" /> : null}
      {failed || attacks === null ? (
        <EmptyState icon={<Icon name="padlock" />} title={t("off.title")} text={t("off.text")} />
      ) : null}
      {attacks?.length ? (
        <ol className="m-0 grid list-none grid-cols-2 gap-4 p-0 max-[900px]:grid-cols-1">
          {attacks.map((a, i) => (
            <AttackCard
              key={a.kind}
              n={i + 1}
              attack={a}
              run={runs[a.kind] ?? { state: "idle" }}
              onRun={() => void launch(a.kind)}
              disabled={busy}
            />
          ))}
        </ol>
      ) : null}
      <p className="m-0 text-[12.5px] text-muted">{t("footer")}</p>
    </main>
  );
}

function AttackCard({
  n,
  attack,
  run,
  onRun,
  disabled,
}: {
  n: number;
  attack: LabAttack;
  run: Run;
  onRun: () => void;
  disabled: boolean;
}) {
  const t = useTranslations("lab");
  const kind = isLabKind(attack.kind) ? attack.kind : null;
  const icon = kind ? LAB_ICONS[kind] : "shield";
  const result = run.state === "done" ? run.result : null;
  return (
    <li
      className={cn(
        "flex flex-col gap-3 rounded-xl border bg-panel p-4",
        result ? (result.stopped ? "border-line-hi" : "border-red-line") : "border-line",
      )}
      data-testid={`lab-attack-${attack.kind}`}
      data-state={run.state}
    >
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-panel2 text-muted">
          <Icon name={icon} size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("attackN", { n })}
          </p>
          <h2 className="m-0 font-display text-[17px] font-bold text-text">
            {kind ? t(`attacks.${kind}.title`) : attack.kind}
          </h2>
          {kind ? (
            <p className="m-0 mt-1 text-[13px] text-muted">{t(`attacks.${kind}.tried`)}</p>
          ) : null}
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={onRun}
          loading={run.state === "running"}
          disabled={disabled}
          data-testid={`lab-run-${attack.kind}`}
        >
          {t("run")}
        </Button>
      </div>
      <p className="m-0 flex flex-wrap items-center gap-2 text-[12.5px]">
        <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("defence")}
        </span>
        <span className="font-semibold text-text">
          {isLabDefence(attack.defence) ? t(`defences.${attack.defence}`) : attack.defence}
        </span>
      </p>
      {run.state === "error" ? (
        <p role="alert" className="m-0 text-[12.5px] text-red-text">
          {t("failed", { code: run.code })}
        </p>
      ) : null}
      {result ? <Outcome result={result} /> : null}
      <Mono className="truncate text-[11px] text-faint" dir="ltr" title={attack.test}>
        {attack.test}
      </Mono>
    </li>
  );
}

function Outcome({ result }: { result: LabResult }) {
  const t = useTranslations("lab");
  const word = (value: LabValue) => t(`values.${value}`);
  return (
    <div className="flex flex-col gap-2 border-t border-line2 pt-3" data-testid="lab-outcome">
      <div className="flex flex-wrap items-center gap-2">
        <Chip variant={result.stopped ? "green" : "red"} size="md" data-testid="lab-stopped">
          {t(result.stopped ? "stopped" : "notStopped")}
        </Chip>
        <Mono className="text-[11.5px] text-muted">{t("ms", { ms: result.ms })}</Mono>
        {result.rolled_back ? (
          <Mono className="text-[11.5px] text-muted">{t("rolledBack")}</Mono>
        ) : null}
      </div>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {result.facts.map((f, i) => (
          <li key={`${f.code}-${i}`} className="flex items-start gap-2 text-[13px] text-text">
            <Icon name="check" size={13} className="mt-1 shrink-0 text-muted" />
            <span>
              {isLabFact(f.code)
                ? t(`facts.${f.code}`, factParams(f.params as FactParams, word))
                : f.code}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
