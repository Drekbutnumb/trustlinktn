"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, EmptyState, Icon, Mono, toast } from "@/components/ui";
import { ErrorLine, FullDate, Notice, SectionHead } from "@/features/mod-stores";
import { refreshModCounts } from "@/features/shell";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";

import { restoreReports, revokeReports, traceCode, type Trace } from "../api";
import { cleanCode, codeOk, type Decision } from "../data";
import { DecideDialog } from "./DecideDialog";
import { NumbersStrip, RevocationLine, useErrorText, WhoChecked } from "./parts";

/**
 * Trace a code: the code printed on a buyer report a store read (a screenshot that turned up
 * somewhere else) -> which account and store read it, when, which number (masked; its group opens
 * in Identités), how often that account checked it and how its checks compare with its orders.
 * From there: revoke the account's buyer reports (red) or give them back, with a written reason.
 * Every trace is logged; the code is sent in the request body, never in the address.
 */
export function TracePart() {
  const t = useTranslations("modBuyerReports");
  const errorText = useErrorText();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Trace | null>(null);
  const [dialog, setDialog] = useState<{ kind: Decision; n: number; open: boolean } | null>(null);

  const trace = async (raw = code) => {
    if (!codeOk(raw)) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await traceCode(cleanCode(raw)));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const values = {
    store: result?.store?.name ?? result?.account?.nickname ?? "",
    checks: result?.numbers?.checks ?? 0,
    orders: result?.numbers?.orders ?? 0,
    code: result?.code ?? cleanCode(code),
  };
  const decide = async (reason: string) => {
    const account = result?.account;
    if (!account || !dialog) return;
    if (dialog.kind === "revoke") await revokeReports(account.id, reason, result?.flag_id);
    else await restoreReports(account.id, reason);
    toast.success(t(`done.${dialog.kind}`, values));
    refreshModCounts();
    await trace(values.code);
  };

  return (
    <div
      className="grid items-start gap-4 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]"
      data-testid="trace"
    >
      <section className="flex flex-col gap-3 rounded-xl border border-line-hi bg-panel p-4 shadow-md">
        <SectionHead>{t("trace.title")}</SectionHead>
        <p className="m-0 text-[13px] leading-snug text-text-soft">{t("trace.text")}</p>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void trace();
          }}
        >
          <input
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setError(null);
            }}
            placeholder={t("trace.placeholder")}
            aria-label={t("trace.label")}
            autoComplete="off"
            spellCheck={false}
            dir="ltr"
            maxLength={40}
            className="h-10 min-w-0 flex-1 rounded-md border border-line-hi bg-input px-3 font-mono text-[14px] tracking-[0.12em] text-text uppercase outline-none placeholder:tracking-normal placeholder:text-muted placeholder:normal-case focus:border-text"
            data-testid="trace-code"
          />
          <Button
            type="submit"
            variant="secondary"
            loading={busy}
            disabled={!codeOk(code)}
            data-testid="trace-go"
          >
            {t("trace.go")}
          </Button>
        </form>
        <ErrorLine>{error}</ErrorLine>
        <p className="m-0 flex items-start gap-1.5 text-[12px] leading-snug text-faint">
          <Icon name="eye" size={13} className="mt-px shrink-0" />
          {t("trace.logged")}
        </p>
      </section>

      <div className="min-w-0">
        {result === null ? (
          <EmptyState
            size="lg"
            icon={<Icon name="search" size={20} />}
            title={t("trace.empty.title")}
            text={t("trace.empty.text")}
            data-testid="trace-empty"
          />
        ) : !result.found ? (
          <EmptyState
            icon={<Icon name="info" size={20} />}
            title={t("trace.none.title")}
            text={t("trace.none.text")}
            data-testid="trace-none"
          />
        ) : (
          <article
            className="flex flex-col gap-5 rounded-xl border border-line-hi bg-panel px-5 py-4 shadow-md max-[640px]:px-4"
            data-testid="trace-result"
          >
            <header className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="m-0 font-display text-[19px] leading-tight font-bold">
                  {t("trace.found")} <Mono className="text-[17px]">{result.code}</Mono>
                </h2>
              </div>
              <WhoChecked account={result.account ?? null} store={result.store ?? null} />
              <p className="m-0 text-[12.5px] text-muted">
                {t("trace.when")} <FullDate at={result.checked_at} />
              </p>
            </header>
            <section className="flex flex-col gap-2">
              <SectionHead>{t("trace.number")}</SectionHead>
              <div className="flex flex-wrap items-center gap-3 text-[13.5px]">
                <Mono className="text-[15px]" data-testid="trace-number">
                  {result.number?.masked ?? t("trace.numberGone")}
                </Mono>
                <span className="text-muted">
                  {t("trace.sameNumber", { n: result.same_number_checks })}
                </span>
                {result.number?.cluster_id ? (
                  <Link
                    href={`${moderationHref("identity")}?part=groups&cluster=${result.number.cluster_id}`}
                    className="font-bold text-text underline-offset-2 hover:underline"
                    data-testid="trace-group"
                  >
                    {t("trace.openGroup")}
                  </Link>
                ) : null}
              </div>
            </section>
            {result.numbers ? (
              <section className="flex flex-col gap-2">
                <SectionHead>{t("trace.checks")}</SectionHead>
                <NumbersStrip n={result.numbers} />
                <p className="m-0 text-[12.5px] text-muted">
                  {t("trace.total", { n: result.numbers.checks_total })}
                </p>
              </section>
            ) : null}
            {result.flag_id ? (
              <Notice tone="warn" testId="trace-flag">
                {t("trace.flagged")}{" "}
                <Link
                  href={`${moderationHref("buyer-reports")}?id=${result.flag_id}`}
                  className="font-bold underline underline-offset-2"
                >
                  {t("trace.openFlag")}
                </Link>
              </Notice>
            ) : null}
            {result.revocation ? <RevocationLine r={result.revocation} /> : null}
            {result.account ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-line2 pt-4">
                {result.revocation ? (
                  <Button
                    variant="outline"
                    onClick={() =>
                      setDialog((d) => ({ kind: "restore", n: (d?.n ?? 0) + 1, open: true }))
                    }
                    data-testid="trace-restore"
                  >
                    <Icon name="refresh" size={15} />
                    {t("decisions.restore")}
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    onClick={() =>
                      setDialog((d) => ({ kind: "revoke", n: (d?.n ?? 0) + 1, open: true }))
                    }
                    data-testid="trace-revoke"
                  >
                    <Icon name="lock" size={15} />
                    {t("decisions.revoke")}
                  </Button>
                )}
                <span className="text-[12px] text-faint">{t("trace.told")}</span>
              </div>
            ) : null}
          </article>
        )}
      </div>
      {dialog ? (
        <DecideDialog
          key={dialog.n}
          kind={dialog.kind}
          open={dialog.open}
          onOpenChange={(o) => setDialog((d) => (d ? { ...d, open: o } : d))}
          values={values}
          onConfirm={decide}
        />
      ) : null}
    </div>
  );
}
