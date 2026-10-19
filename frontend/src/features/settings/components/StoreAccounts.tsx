"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button, Icon } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { useLookupWords } from "@/lib/lookups";
import { cn } from "@/lib/utils";

import {
  checkOwnership,
  myStores,
  myVerifications,
  readOwnership,
  sendOwnershipScreenshot,
  startOwnership,
  type MyStore,
  type MyVerification,
  type Ownership,
} from "../api";
import { CHECK_RESULTS, REVERIFY_DAYS } from "../data";
import { openAttempts, verificationState } from "../rules";
import { AppealForm } from "./AppealForm";
import { useErrorText } from "./parts";

const KICKER = "m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] uppercase";
const CHIP =
  "inline-flex h-6 items-center rounded-xs border border-line px-2 text-[11.5px] font-bold whitespace-nowrap";
/** How often, and how many times, a running page check is read again. */
const POLL_MS = 2500;
const POLL_MAX = 12;

/**
 * "Vérification de la boutique" (drawing settings-desktop, shop section; kept by TrustLinkTN): the
 * pages whose ownership the account proved (GET /stores/mine), each with how long it stays
 * verified ("Vérifiée jusqu'au …", "Revérifier" near the end or once it lapsed); the pages being
 * proved, or refused (with "Faire appel"); and "Ajouter un compte", which runs the same proof: a
 * code to put on the page, then "Vérifier maintenant".
 */
export function StoreAccounts() {
  const t = useTranslations("settings.accounts");
  const format = useFormatter();
  const words = useLookupWords();
  const [stores, setStores] = useState<MyStore[] | null>(null);
  const [attempts, setAttempts] = useState<MyVerification[]>([]);
  const [tick, setTick] = useState(0);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [flow, setFlow] = useState<{ challenge: Ownership; name: string } | null>(null);
  const [appealing, setAppealing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const errorText = useErrorText(t("failed"));
  useEffect(() => {
    const c = new AbortController();
    myStores(c.signal).then(setStores, () => setStores([]));
    myVerifications(c.signal).then(setAttempts, () => setAttempts([]));
    return () => c.abort();
  }, [tick]);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  const native = (stores ?? []).some((s) => s.verification_kind === "native");
  const verifiedUrls = (stores ?? []).filter((s) => s.active).map((s) => s.store.url);
  const open = openAttempts(attempts, verifiedUrls);
  const platform = (code: string) => words.named("platforms", code);
  const day = (iso: string) =>
    format.dateTime(new Date(iso), { day: "numeric", month: "long", year: "numeric" });

  const start = async (url: string, name: string) => {
    setError(null);
    try {
      const r = await startOwnership(url);
      setFlow({ challenge: r.challenge, name });
      setAdding(false);
      setDraft("");
      reload();
    } catch (er) {
      setError(errorText(er));
    }
  };

  return (
    <div
      id="store-accounts"
      className="px-[26px] py-4"
      data-testid="store-accounts"
      data-guide="store-accounts"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className={cn(KICKER, "flex-1 text-text")}>{t("k")}</h3>
        <span className="inline-flex h-6 items-center gap-1.5 rounded-xs border border-line px-2 font-mono text-[10.5px] text-muted">
          <Icon name="padlock" size={11} />
          {t("kept")}
        </span>
      </div>
      <ul className="m-0 mt-2.5 flex list-none flex-col gap-2 p-0">
        {(stores ?? []).map((s) => {
          const state = verificationState(s, now, REVERIFY_DAYS);
          const name = s.verification_kind === "native" ? t("here") : platform(s.store.platform);
          return (
            <li
              key={s.profile_id}
              className="flex flex-wrap items-center gap-3 rounded-strip border border-line bg-panel px-3.5 py-2.5"
              data-testid="store-account"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-md bg-panel2 text-muted">
                <Icon name="chain" size={15} />
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block text-[14px]">{name}</strong>
                <span className="block truncate text-[12px] text-muted">
                  {s.store.handle ? `@${s.store.handle.replace(/^@/, "")}` : s.store.url}
                </span>
                <span
                  className={cn(
                    "block text-[12px]",
                    state === "lapsed" || state === "soon" ? "text-warn-text" : "text-muted",
                  )}
                  data-testid="store-account-until"
                >
                  {state === "native"
                    ? t("never")
                    : state === "lapsed"
                      ? s.valid_until
                        ? t("lapsedOn", { date: day(s.valid_until) })
                        : t("lapsed")
                      : s.valid_until
                        ? t("until", { date: day(s.valid_until) })
                        : t("since", { date: day(s.verified_since) })}
                </span>
              </span>
              <span className={cn(CHIP, state === "lapsed" ? "text-warn-text" : "text-green")}>
                {t(`state.${state}`)}
              </span>
              {s.verification_kind === "social" ? (
                <Button
                  size="sm"
                  variant={state === "lapsed" || state === "soon" ? "primary" : "subtle"}
                  onClick={() => void start(s.store.url, name)}
                  data-testid="reverify"
                >
                  {t("reverify")}
                </Button>
              ) : null}
            </li>
          );
        })}
        {open.map((a) => {
          const name = platform(a.store.platform);
          const refused = a.status === "rejected";
          return (
            <li
              key={a.id}
              className="rounded-strip border border-dashed border-line-hi bg-panel px-3.5 py-2.5"
              data-testid="store-attempt"
            >
              <div className="flex flex-wrap items-center gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-md bg-panel2 text-muted">
                  <Icon name="chain" size={15} />
                </span>
                <span className="min-w-0 flex-1">
                  <strong className="block text-[14px]">{name}</strong>
                  <span className="block truncate text-[12px] text-muted">{a.store.url}</span>
                </span>
                <span className={cn(CHIP, refused ? "text-warn-text" : "text-step-blue")}>
                  {t(
                    `attempt.${refused ? "rejected" : a.status === "pending_review" ? "review" : "pending"}`,
                  )}
                </span>
                {a.status === "pending" ? (
                  <Button
                    size="sm"
                    variant="subtle"
                    onClick={() => setFlow({ challenge: a, name })}
                  >
                    {t("resume")}
                  </Button>
                ) : null}
                {refused && a.appealable ? (
                  <Button
                    size="sm"
                    variant="outline"
                    aria-expanded={appealing === a.id}
                    onClick={() => setAppealing(appealing === a.id ? null : a.id)}
                    data-testid="attempt-appeal"
                  >
                    {t("appeal")}
                  </Button>
                ) : null}
              </div>
              {refused && a.decision_reason ? (
                <p className="m-0 mt-1.5 text-[12.5px] text-muted">
                  {t("reason", { reason: a.decision_reason })}
                </p>
              ) : null}
              {refused && a.appeal_id ? (
                <p className="m-0 mt-1 text-[12px] text-muted">{t("appealed")}</p>
              ) : null}
              {appealing === a.id ? (
                <AppealForm
                  target="ownership_rejection"
                  id={a.id}
                  onCancel={() => setAppealing(null)}
                  onDone={() => {
                    setAppealing(null);
                    reload();
                  }}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
      {flow ? (
        <OwnershipFlow
          key={flow.challenge.id}
          challenge={flow.challenge}
          name={flow.name}
          onClose={() => setFlow(null)}
          onChanged={reload}
        />
      ) : null}
      <button
        type="button"
        aria-expanded={adding}
        onClick={() => setAdding((v) => !v)}
        className="mt-2.5 inline-flex h-10 w-full items-center justify-center gap-2 rounded-strip border-[1.5px] border-dashed border-line-hi bg-transparent text-[13px] font-bold text-text hover:border-text"
        data-testid="account-add"
      >
        <Icon name="plus" size={14} />
        {t(native ? "addPage" : "add")}
      </button>
      {adding ? (
        <form
          className="mt-2 flex flex-wrap items-center gap-2 rounded-md bg-input p-3"
          onSubmit={(e) => {
            e.preventDefault();
            const url = draft.trim();
            if (url.length < 9 || !url.includes(".")) return;
            void start(url, url.replace(/^https?:\/\//, "").split("/")[0] ?? url);
          }}
        >
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t("linkPh")}
            aria-label={t("linkLabel")}
            className="h-10 min-w-56 flex-1 rounded-md border border-line bg-panel px-3 text-[13.5px] text-text outline-none focus:border-line-hi"
            data-testid="account-link"
          />
          <Button type="submit" disabled={draft.trim().length < 9 || !draft.includes(".")}>
            {t("prove")}
          </Button>
          <span className="basis-full text-[12px] text-muted">{t("proveNote")}</span>
        </form>
      ) : null}
      {error ? (
        <p role="alert" className="m-0 mt-2 text-[12.5px] text-warn-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * One proof running: the code to put on the page, "Vérifier maintenant" (a job reads the page; the
 * answer is read again until it comes), and when the platform hides the page, a screenshot of the
 * bio for a moderator.
 */
function OwnershipFlow({
  challenge: first,
  name,
  onClose,
  onChanged,
}: {
  challenge: Ownership;
  name: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const t = useTranslations("settings.accounts.flow");
  const format = useFormatter();
  const errorText = useErrorText(t("failed"));
  const [c, setC] = useState<Ownership>(first);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  const check = async () => {
    setBusy(true);
    setError(null);
    try {
      let now = await checkOwnership(c.id);
      setC(now);
      for (let i = 0; i < POLL_MAX && alive.current && now.status === "checking"; i += 1) {
        await new Promise((r) => window.setTimeout(r, POLL_MS));
        now = await readOwnership(c.id);
        if (alive.current) setC(now);
      }
      onChanged();
    } catch (er) {
      setError(errorText(er));
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const result = c.last_check_result;
  const knownResult = (CHECK_RESULTS as readonly string[]).includes(result ?? "");
  const verified = c.status === "verified";
  const review = c.status === "pending_review";
  return (
    <div
      className="mt-2.5 rounded-md border border-line-hi bg-input p-3.5"
      data-testid="ownership-flow"
      aria-live="polite"
    >
      <div className="flex flex-wrap items-center gap-2">
        <strong className="min-w-0 flex-1 text-[14px]">{t("title", { name })}</strong>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("close")}
          className="grid size-8 place-items-center rounded-full border border-line bg-transparent text-muted hover:text-text"
        >
          <Icon name="close" size={12} strokeWidth={2.6} />
        </button>
      </div>
      {verified ? (
        <p className="m-0 mt-2 flex items-center gap-2 text-[13.5px] font-bold text-green">
          <Icon name="check" size={14} strokeWidth={2.6} />
          {t("done")}
        </p>
      ) : review ? (
        <p className="m-0 mt-2 text-[13px] text-muted">
          {c.method === "bio_code" ? t("results.code_in_page_body") : t("review")}
        </p>
      ) : (
        <>
          <p className="m-0 mt-1.5 text-[13px] leading-normal text-muted">{t("how")}</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <span
              className="inline-flex h-11 items-center rounded-md border border-line-hi bg-panel px-4 font-mono text-[18px] font-bold tracking-[0.12em]"
              data-testid="ownership-code"
            >
              {c.code}
            </span>
            <Button
              size="sm"
              variant="subtle"
              onClick={() =>
                void navigator.clipboard?.writeText(c.code).then(
                  () => setCopied(true),
                  () => undefined,
                )
              }
            >
              <Icon name="copy" size={12} />
              {copied ? t("copied") : t("copy")}
            </Button>
            <span className="text-[12px] text-muted">
              {t("valid", {
                date: format.dateTime(new Date(c.expires_at), {
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                }),
              })}
            </span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button onClick={() => void check()} disabled={busy} data-testid="ownership-check">
              {busy ? t("checking") : t("check")}
            </Button>
            {result === "blocked" ? (
              <>
                <input
                  ref={file}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  aria-label={t("screenshot")}
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setBusy(true);
                    setError(null);
                    try {
                      setC(await sendOwnershipScreenshot(c.id, f));
                      onChanged();
                    } catch (er) {
                      setError(errorText(er));
                    } finally {
                      setBusy(false);
                    }
                  }}
                />
                <Button variant="outline" disabled={busy} onClick={() => file.current?.click()}>
                  <Icon name="picture" size={13} />
                  {t("screenshot")}
                </Button>
              </>
            ) : null}
          </div>
          {result && !busy ? (
            <p
              className={cn(
                "m-0 mt-2 text-[12.5px] leading-normal",
                result === "code_found" ? "text-green" : "text-warn-text",
              )}
              data-testid="ownership-result"
            >
              {knownResult ? t(`results.${result as (typeof CHECK_RESULTS)[number]}`) : result}
            </p>
          ) : null}
        </>
      )}
      {error ? (
        <p role="alert" className="m-0 mt-2 text-[12.5px] text-warn-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}
