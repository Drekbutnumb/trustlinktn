"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Chip, Icon, Mono, toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";

import { StateCard } from "./StateCard";
import { recomputeAllScores, sendWhatsAppTest } from "../../api";
import { WHATSAPP_TEST } from "../../data";
import { MiniLog } from "../audit/MiniLog";
import { ErrorLine, Panel } from "../common";
import { ConfirmDialog } from "../ConfirmDialog";

/** Outils: send a WhatsApp test, recompute every score (confirmed), and the platform's queues. */
export function ToolsPart({ onOpenJobs }: { onOpenJobs: (state: string) => void }) {
  return (
    <div
      className="grid grid-cols-2 items-start gap-4 max-[960px]:grid-cols-1"
      data-testid="system-tools"
    >
      <WhatsAppTest />
      <div className="flex flex-col gap-4">
        <Recompute />
        <StateCard onOpenJobs={onOpenJobs} />
      </div>
    </div>
  );
}

function WhatsAppTest() {
  const t = useTranslations("modSystem.tools.whatsapp");
  const [phone, setPhone] = useState("");
  const [template, setTemplate] = useState<string>(WHATSAPP_TEST.template);
  const [lang, setLang] = useState<string>(WHATSAPP_TEST.langs[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<{ ok: boolean; detail: string | null } | null>(null);
  const [round, setRound] = useState(0);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phone.trim().length < 6 || busy) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const r = await sendWhatsAppTest({ phone: phone.trim(), template: template.trim(), lang });
      setResult(r);
      setRound((n) => n + 1);
      if (r.ok) toast.success(t("accepted"));
      else toast.warn(t("refused"));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel label={t("k")} data-testid="tools-whatsapp">
      <p className="m-0 mb-3 text-[13px] text-muted">{t("lead")}</p>
      <form onSubmit={send} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("phone")}
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            inputMode="tel"
            dir="ltr"
            placeholder="+216 20 123 456"
            className="h-10 rounded-md border border-line bg-input px-3 font-mono text-[13.5px] tracking-normal text-text normal-case outline-none focus:border-line-hi"
            data-testid="tools-whatsapp-phone"
          />
        </label>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
          <label className="flex flex-col gap-1 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("template")}
            <input
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
              maxLength={64}
              dir="ltr"
              className="h-10 rounded-md border border-line bg-input px-3 font-mono text-[13px] tracking-normal text-text normal-case outline-none focus:border-line-hi"
            />
          </label>
          <label className="flex flex-col gap-1 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("lang")}
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              className="h-10 rounded-md border border-line bg-input px-2 font-mono text-[13px] tracking-normal text-text normal-case"
            >
              {WHATSAPP_TEST.langs.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="m-0 text-[12px] text-muted">{t("testMode")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="submit"
            size="sm"
            variant="whatsapp"
            loading={busy}
            disabled={phone.trim().length < 6 || !template.trim()}
            data-testid="tools-whatsapp-send"
          >
            <Icon name="whatsapp" size={14} />
            {t("send")}
          </Button>
          {result ? (
            <Chip
              variant={result.ok ? "green" : "warn"}
              size="md"
              dot
              data-testid="tools-whatsapp-result"
            >
              {result.ok ? t("accepted") : t("refused")}
            </Chip>
          ) : null}
        </div>
        {result?.detail ? <Mono className="text-[11.5px] text-muted">{result.detail}</Mono> : null}
        {error ? <ErrorLine error={error} /> : null}
      </form>
      <div className="mt-4">
        <MiniLog query={{ action: "whatsapp.test" }} title={t("history")} version={round} />
      </div>
    </Panel>
  );
}

function Recompute() {
  const t = useTranslations("modSystem.tools.recompute");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState<number | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await recomputeAllScores();
      setDone(r.recomputed);
      setOpen(false);
      toast.success(t("done", { n: r.recomputed }));
      refreshModCounts();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel label={t("k")} data-testid="tools-recompute">
      <p className="m-0 text-[13px] text-muted">{t("lead")}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setOpen(true)}
          data-testid="tools-recompute-open"
        >
          <Icon name="cycle" size={14} />
          {t("button")}
        </Button>
        {done !== null ? (
          <Chip
            variant="neutral"
            size="md"
            dot
            dotClassName="bg-green"
            className="border-line-hi bg-transparent text-text"
            data-testid="tools-recompute-done"
          >
            {t("done", { n: done })}
          </Chip>
        ) : null}
      </div>
      <ConfirmDialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setError(null);
        }}
        title={t("title")}
        text={t("text")}
        confirmLabel={t("confirm")}
        onConfirm={() => void run()}
        busy={busy}
        error={error}
        testId="tools-recompute-dialog"
      />
    </Panel>
  );
}
