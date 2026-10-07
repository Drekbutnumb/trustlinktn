"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Button, Icon } from "@/components/ui";
import { AppPage } from "@/features/shell";
import { Link, useRouter } from "@/i18n";
import { ApiError, lookupStore, type components } from "@/lib/api";
import { useMe } from "@/lib/api/hooks";
import { uploadEvidence } from "@/lib/api/uploads";
import { RequireAuth } from "@/lib/auth/guard";
import { useLookupWords } from "@/lib/lookups";
import { disputeHref, ROUTES } from "@/lib/routes";
import { parseTunisianPhone } from "@/lib/scan";
import { cn } from "@/lib/utils";

import {
  fileClaim,
  getCarriers,
  getDraft,
  getReference,
  helper,
  maskSuggestions,
  openCheck,
  saveDraft,
  setMasks,
  type TargetIn,
} from "../api";
import { canSend, checklist, directionOf, numbersIn, type About, type ProofState } from "../rules";

type ClaimType = components["schemas"]["ClaimTypeRef"];
type Carrier = components["schemas"]["CarrierOut"];
type Proof = ProofState & { name: string; boxes: { x: number; y: number; w: number; h: number }[] };

const ABOUT: readonly About[] = ["store", "number", "company", "buyer"];
const TEXT_MAX = 2000;

/**
 * "Déposer une réclamation" (docs/design/claim-desktop.dc.html, build map 2.5): who it is about, what
 * happened (with the helper), the proofs (at least one photo; personal details masked before sending),
 * then the public card as it will look and the checklist. Kept as a draft on the account while writing.
 */
export function ClaimWindow() {
  const t = useTranslations("claim");
  return (
    <RequireAuth fallback={<AppPage title={t("title")} narrow />}>
      <Window />
    </RequireAuth>
  );
}

function Window() {
  const t = useTranslations("claim");
  const errors = useTranslations("errors.codes");
  const router = useRouter();
  const params = useSearchParams();
  const { me } = useMe();
  // Only a verified store reports a buyer (hard rule); a store reports a delivery company as the store.
  const store = me?.verified_store ?? false;
  const startAbout = (params.get("about") as About | null) ?? "store";
  const [about, setAbout] = useState<About>(ABOUT.includes(startAbout) ? startAbout : "store");
  const [targetInput, setTargetInput] = useState("");
  const [target, setTarget] = useState<{
    api: TargetIn;
    label: string;
    platform: string | null;
  } | null>(null);
  const [carriers, setCarriers] = useState<Carrier[]>([]);
  const [types, setTypes] = useState<ClaimType[]>([]);
  const [minPhotos, setMinPhotos] = useState(1);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [incidentDate, setIncidentDate] = useState("");
  const [amount, setAmount] = useState("");
  const [type, setType] = useState<string | null>(null);
  const [labels, setLabels] = useState<string[]>([]);
  const [missing, setMissing] = useState<string[]>([]);
  const [proofs, setProofs] = useState<Proof[]>([]);
  const [openNotice, setOpenNotice] = useState<string | null>(null);
  const [draftId, setDraftId] = useState<string | null>(params.get("draft"));
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const loaded = useRef(false);

  // Lists the window needs, and a draft to resume.
  useEffect(() => {
    const controller = new AbortController();
    getCarriers(controller.signal).then(setCarriers, () => undefined);
    getReference(controller.signal).then(
      (ref) => {
        setTypes(ref.claim_types);
        const limit = (ref.limits as Record<string, number>).claim_min_photos;
        if (typeof limit === "number") setMinPhotos(limit);
      },
      () => undefined,
    );
    const resume = params.get("draft");
    if (resume) {
      getDraft(resume, controller.signal).then(
        (d) => {
          const data = (d?.data ?? {}) as Record<string, string>;
          setTitle(data.title ?? "");
          setText(data.text ?? "");
          setIncidentDate(data.incidentDate ?? "");
          setAmount(data.amount ?? "");
          setTargetInput(data.targetInput ?? "");
          loaded.current = true;
        },
        () => undefined,
      );
    } else loaded.current = true;
    return () => controller.abort();
  }, [params]);

  // Autosave on the account (CLM-2), a moment after the last change.
  useEffect(() => {
    if (!loaded.current || (!title && !text && !targetInput)) return;
    const timer = window.setTimeout(() => {
      const id = draftId ?? crypto.randomUUID();
      if (!draftId) setDraftId(id);
      saveDraft(
        id,
        { about, title, text, incidentDate, amount, targetInput },
        proofs.map((p) => p.id),
      ).then(
        () => setSaved(true),
        () => setSaved(false),
      );
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [about, title, text, incidentDate, amount, targetInput, proofs, draftId]);

  const direction = directionOf(about);
  const claimTypes = types.filter((ty) => ty.direction === direction);
  const required = claimTypes.find((ty) => ty.code === type)?.required_evidence ?? [];
  const checks = checklist(
    {
      about,
      targetOk: target !== null,
      title,
      text,
      incidentDate,
      labels,
      required,
      proofs,
      minPhotos,
    },
    today,
  );
  const ready = canSend(checks);
  const numbers = useMemo(() => numbersIn(text), [text]);

  const resolveTarget = async () => {
    setError(null);
    setTarget(null);
    setOpenNotice(null);
    let next: { api: TargetIn; label: string; platform: string | null } | null = null;
    if (about === "store") {
      const r = await lookupStore(targetInput).catch(() => null);
      if (r && !r.link_unresolved)
        next = {
          api: { type: "profile", value: targetInput.trim() },
          label: r.store?.name ?? r.display,
          platform: null,
        };
    } else if (about === "company") {
      const c = carriers.find((x) => x.code === targetInput);
      if (c) next = { api: { type: "carrier", value: c.code }, label: c.name, platform: null };
    } else {
      const phone = parseTunisianPhone(targetInput);
      if (phone)
        next = { api: { type: "phone", value: phone.e164 }, label: phone.display, platform: null };
    }
    if (!next) {
      setError(t("who.notRecognised"));
      return;
    }
    setTarget(next);
    const check = await openCheck(next.api, incidentDate || null).catch(() => null);
    if (check?.open_dispute) setOpenNotice(check.open_dispute.case_number ?? "");
  };

  const addFiles = async (files: FileList | null) => {
    for (const file of Array.from(files ?? [])) {
      const image = file.type.startsWith("image/");
      const ev = await uploadEvidence(file, { kind: image ? "chat_screenshot" : "other" }).catch(
        (e: unknown) => {
          setError(
            e instanceof ApiError && errors.has(e.code as never)
              ? errors(e.code as never)
              : t("proofs.failed"),
          );
          return null;
        },
      );
      if (!ev) continue;
      const proof: Proof = {
        id: ev.id,
        kind: ev.kind,
        image,
        toMask: false,
        masked: false,
        name: file.name,
        boxes: [],
      };
      setProofs((prev) => [...prev, proof]);
      if (image) {
        // The automatic check proposes zones (a number, a face) once the file is processed.
        window.setTimeout(async () => {
          const s = await maskSuggestions(ev.id).catch(() => null);
          if (s && s.suggestions.length > 0) {
            setProofs((prev) =>
              prev.map((p) => (p.id === ev.id ? { ...p, toMask: true, boxes: s.suggestions } : p)),
            );
          }
        }, 2500);
      }
    }
  };

  const send = async () => {
    if (!target || !ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const out = await fileClaim({
        title: title.trim(),
        type,
        direction,
        target: target.api,
        incident_date: incidentDate,
        amount: amount || null,
        text: text.trim(),
        evidence_ids: proofs.map((p) => p.id),
        carrier_code: about === "company" ? target.api.value : null,
        as_store: about === "company" && store,
        draft_id: draftId,
      });
      router.push(disputeHref(out.id));
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      setError(errors.has(code as never) ? errors(code as never) : t("failed"));
      setBusy(false);
    }
  };

  const okChecks = checks.filter((c) => c.state === "ok").length;
  return createPortal(
    <div
      className="fixed inset-0 z-60 flex items-center justify-center bg-bg/70 p-6 backdrop-blur-[6px] max-[760px]:p-0"
      onKeyDown={(e) => {
        // "Ctrl ↵" sends, as drawn
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void send();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="claim-title"
        className="flex max-h-[calc(100vh-48px)] w-[min(1080px,100%)] flex-col overflow-hidden rounded-xl border border-line-hi bg-paper shadow-lg max-[760px]:max-h-screen max-[760px]:rounded-none"
        data-testid="claim-window"
      >
        <header className="flex items-center gap-3 border-b border-line2 px-5 py-3.5">
          <span
            aria-hidden
            className="grid size-8 shrink-0 place-items-center rounded-full bg-red text-on-red"
          >
            <Icon name="plus" size={16} strokeWidth={2.6} />
          </span>
          <span className="min-w-0 flex-1">
            <h1 id="claim-title" className="m-0 font-display text-[17px] font-bold">
              {t("title")}
            </h1>
            {target ? (
              <span className="block truncate text-[12.5px] text-muted">
                {t("about", { name: target.label })}
              </span>
            ) : null}
          </span>
          {saved ? <span className="text-[12.5px] text-green">● {t("saved")}</span> : null}
          <Link
            href={ROUTES.disputes}
            aria-label={t("close")}
            className="grid size-8 place-items-center rounded-md text-muted no-underline hover:text-text"
            data-testid="claim-close"
          >
            <Icon name="close" size={15} />
          </Link>
        </header>
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,420px)] overflow-y-auto max-[1000px]:grid-cols-1">
          <div className="flex flex-col gap-3 p-4">
            {/* 1 · who */}
            <Step n={1} title={t("who.title")} done={target !== null} summary={target?.label}>
              <div role="group" aria-label={t("who.aboutAria")} className="flex flex-wrap gap-2">
                {ABOUT.filter((a) => a !== "buyer" || store).map((a) => (
                  <button
                    key={a}
                    type="button"
                    aria-pressed={about === a}
                    onClick={() => {
                      setAbout(a);
                      setTarget(null);
                      setTargetInput("");
                    }}
                    className={cn(
                      "h-9 rounded-full border px-3.5 text-[13px] font-bold",
                      about === a
                        ? "border-text bg-text text-bg"
                        : "border-line bg-transparent text-text",
                    )}
                  >
                    {t(`who.about.${a}`)}
                  </button>
                ))}
              </div>
              <form
                className="mt-3 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (targetInput.trim()) void resolveTarget();
                }}
              >
                {about === "company" ? (
                  <select
                    value={targetInput}
                    onChange={(e) => setTargetInput(e.target.value)}
                    aria-label={t("who.company")}
                    className="h-11 flex-1 rounded-md border border-line bg-input px-3 text-[14px] text-text"
                  >
                    <option value="">{t("who.pickCompany")}</option>
                    {carriers.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={targetInput}
                    onChange={(e) => setTargetInput(e.target.value)}
                    placeholder={t(`who.placeholder.${about}`)}
                    aria-label={t(`who.placeholder.${about}`)}
                    className="h-11 flex-1 rounded-md border border-line bg-input px-3 font-mono text-[14px] text-text"
                  />
                )}
                <Button type="submit" variant="secondary" disabled={!targetInput.trim()}>
                  {t("who.confirm")}
                </Button>
              </form>
              <p className="mt-2 mb-0 text-[12.5px] text-muted">{t(`who.note.${about}`)}</p>
              {openNotice !== null ? (
                <p
                  className="mt-2 mb-0 rounded-md border border-dashed border-warn-text px-3 py-2 text-[13px] text-warn-text"
                  data-testid="open-notice"
                >
                  {openNotice ? t("who.openWithCase", { case: openNotice }) : t("who.open")}
                </p>
              ) : null}
            </Step>

            {/* 2 · what happened */}
            <Step
              n={2}
              title={t("story.title")}
              done={checks[1].state === "ok" && checks[2].state === "ok"}
            >
              <label className="block text-[13.5px]">
                <strong>{t("story.label")}</strong>{" "}
                <span className="text-muted">· {t("story.langs")}</span>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value.slice(0, TEXT_MAX))}
                  rows={5}
                  className="mt-1.5 w-full resize-y rounded-md border border-line bg-input p-3 text-[15px] leading-[1.6] text-text"
                />
              </label>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-[12.5px] text-muted">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={text.trim().length < 10}
                  onClick={async () => {
                    const out = await helper({
                      story: text,
                      direction,
                      type,
                      incident_date: incidentDate || null,
                      amount: amount || null,
                      evidence_kinds: proofs.map((p) => p.kind),
                      photos: proofs.filter((p) => p.image).length,
                    }).catch(() => null);
                    if (!out) return;
                    if (!title && out.draft.title) setTitle(out.draft.title);
                    if (out.draft.text) setText(out.draft.text);
                    setLabels(out.draft.label_words_found);
                    setMissing((out.missing ?? []).map((m) => m.code));
                  }}
                >
                  <Icon name="sparkles" size={14} strokeWidth={2.2} />
                  {t("story.helper")}
                </Button>
                <span className="flex-1">{t("story.helperNote")}</span>
                <span className="font-mono">
                  {text.length} / {TEXT_MAX}
                </span>
              </div>
              {numbers.length > 0 ? (
                <p className="mt-2 mb-0 flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
                  {t("story.willMask")}
                  {numbers.map((n) => (
                    <span
                      key={n}
                      className="rounded-xs border border-dashed border-warn-text px-1.5 font-mono text-warn-text"
                    >
                      {n}
                    </span>
                  ))}
                </p>
              ) : null}
              {labels.length > 0 ? (
                <p className="mt-2 mb-0 text-[12.5px] text-red-text">
                  {t("story.labels", { words: labels.join(", ") })}
                </p>
              ) : null}
              {missing.length > 0 ? (
                <p className="mt-2 mb-0 text-[12.5px] text-muted">
                  {t("story.missing", { n: missing.length })}
                </p>
              ) : null}
              <label className="mt-3 block text-[13.5px]">
                <strong>{t("story.titleLabel")}</strong>{" "}
                <span className="text-muted">· {t("story.titleHint")}</span>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value.slice(0, 120))}
                  placeholder={t("story.titlePh")}
                  className="mt-1.5 h-11 w-full rounded-md border border-line bg-input px-3 text-[15px] text-text"
                />
              </label>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="block text-[13.5px]">
                  <strong>{t("story.date")}</strong>
                  <input
                    type="date"
                    value={incidentDate}
                    max={today}
                    onChange={(e) => setIncidentDate(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-md border border-line bg-input px-3 font-mono text-[14px] text-text"
                  />
                </label>
                <label className="block text-[13.5px]">
                  <strong>{t("story.amount")}</strong>{" "}
                  <span className="text-muted">· {t("story.optional")}</span>
                  <input
                    inputMode="decimal"
                    value={amount}
                    onChange={(e) =>
                      setAmount(e.target.value.replace(/[^\d.,]/g, "").replace(",", "."))
                    }
                    placeholder="0"
                    className="mt-1.5 h-11 w-full rounded-md border border-line bg-input px-3 font-mono text-[14px] text-text"
                  />
                </label>
              </div>
              {claimTypes.length > 0 ? (
                <div className="mt-3 text-[13.5px]">
                  <strong>{t("story.type")}</strong>{" "}
                  <span className="text-muted">· {t("story.typeHint")}</span>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {claimTypes.map((ty) => (
                      <button
                        key={ty.code}
                        type="button"
                        aria-pressed={type === ty.code}
                        onClick={() => setType(type === ty.code ? null : ty.code)}
                        className={cn(
                          "h-8 rounded-full border px-3 text-[12.5px] font-bold",
                          type === ty.code
                            ? "border-text bg-text text-bg"
                            : "border-line bg-transparent text-text",
                        )}
                      >
                        <TypeLabel code={ty.code} />
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </Step>

            {/* 3 · proofs */}
            <Step
              n={3}
              title={t("proofs.title")}
              done={checks[5].state === "ok"}
              summary={t("proofs.summary", { n: proofs.length })}
            >
              <p className="m-0 text-[13px] text-muted">{t("proofs.note", { n: minPhotos })}</p>
              <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
                {proofs.map((p, i) => (
                  <li
                    key={p.id}
                    className="flex flex-wrap items-center gap-3 rounded-md border border-line px-3 py-2 text-[13px]"
                  >
                    <span className="font-mono text-[12px] font-bold">P{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate">{p.name}</span>
                    {p.toMask && !p.masked ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          await setMasks(p.id, p.boxes).catch(() => undefined);
                          setProofs((prev) =>
                            prev.map((x) => (x.id === p.id ? { ...x, masked: true } : x)),
                          );
                        }}
                      >
                        {t("proofs.mask")}
                      </Button>
                    ) : p.masked ? (
                      <span className="text-green">{t("proofs.masked")}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
              <label className="mt-2 inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border border-dashed border-line-hi px-3.5 text-[13.5px] font-bold">
                <Icon name="plus" size={14} strokeWidth={2.4} />
                {t("proofs.add")}
                <input
                  type="file"
                  accept="image/*,application/pdf,video/*"
                  multiple
                  className="sr-only"
                  onChange={(e) => void addFiles(e.target.files)}
                />
              </label>
            </Step>
          </div>

          {/* the public card as it will look, and the checklist */}
          <aside className="flex flex-col gap-3 border-s border-line2 bg-input/40 p-4 max-[1000px]:border-s-0 max-[1000px]:border-t">
            <div
              className="rounded-xl border border-dashed border-line-hi bg-panel p-4"
              data-testid="claim-preview"
            >
              <div className="font-mono text-[11px] font-semibold tracking-[0.14em] text-faint">
                {t("preview.k")}
              </div>
              <strong className="mt-2 block text-[15px]">
                {target?.label ?? t("preview.noTarget")}
              </strong>
              <span className="mt-1 inline-flex h-7 items-center gap-1.5 rounded-sm border border-dashed border-line-hi px-2 text-[12px] font-bold text-muted">
                <Icon name="clock" size={12} strokeWidth={2.4} />
                {t("preview.state")}
              </span>
              <p className="mt-2 mb-0 text-[13px] text-buyer">{t("preview.buyer")}</p>
              <strong className="mt-1 block text-[16px]">{title || "—"}</strong>
              <p className="mt-1 mb-0 line-clamp-4 text-[13.5px] text-text-soft">
                {numbers.reduce((acc, n) => acc.split(n).join("•••"), text) || "…"}
              </p>
              <p className="mt-2 mb-0 text-[12px] text-muted">{t("preview.foot")}</p>
            </div>
            <div
              className="rounded-xl border border-line bg-panel p-4"
              data-testid="claim-checklist"
            >
              <div className="font-mono text-[11px] font-semibold tracking-[0.14em] text-faint">
                {t("checks.k", {
                  n: checks.filter((c) => c.state === "ok").length,
                  of: checks.length,
                })}
              </div>
              <ul className="m-0 mt-2 flex list-none flex-col gap-1.5 p-0">
                {checks.map((c) => (
                  <li key={c.key} className="flex items-center gap-2 text-[13.5px]">
                    <span
                      className={
                        c.state === "ok"
                          ? "text-green"
                          : c.state === "warn"
                            ? "text-warn-text"
                            : "text-faint"
                      }
                    >
                      {c.state === "ok" ? "✓" : c.state === "warn" ? "!" : "·"}
                    </span>
                    <span className={c.state === "ok" ? "" : "font-bold"}>
                      {t(`checks.${c.key}`, { n: c.n ?? 0 })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
        <footer className="flex flex-wrap items-center gap-3 border-t border-line2 px-5 py-3">
          <span aria-hidden className="flex gap-1">
            {checks.map((c) => (
              <span
                key={c.key}
                className={cn("h-1 w-4 rounded-bar", c.state === "ok" ? "bg-green" : "bg-line-hi")}
              />
            ))}
          </span>
          <strong className="text-[12.5px]">
            {t("ready", { n: okChecks, of: checks.length })}
          </strong>
          <span className="flex-1" />
          {error ? (
            <span role="alert" className="text-[12.5px] text-red-text">
              {error}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[12.5px] text-muted">
              <span aria-hidden className="size-1.5 rounded-full bg-warn-text" />
              {t("sendNote")}
            </span>
          )}
          <kbd className="rounded-xs border border-line px-1.5 font-mono text-[10.5px] text-muted">
            Ctrl ↵
          </kbd>
          <Button disabled={!ready || busy} onClick={() => void send()} data-testid="claim-send">
            {t("send")}
            <Icon name="arrowRight" size={16} strokeWidth={2.4} />
          </Button>
        </footer>
      </section>
    </div>,
    document.body,
  );
}

function Step({
  n,
  title,
  done,
  summary,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  summary?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={`step-${n}`}
      className="rounded-xl border border-line bg-panel px-4 py-3.5"
      style={done ? undefined : { boxShadow: "inset 3px 0 0 var(--red)" }}
    >
      <div className="mb-3 flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className={cn(
            "flex size-7 items-center justify-center rounded-full border text-[13px] font-bold",
            done ? "border-green bg-green text-bg" : "border-red-text text-red-text",
          )}
        >
          {done ? "✓" : n}
        </span>
        <h2 id={`step-${n}`} className="m-0 font-display text-[17px] font-bold">
          {title}
        </h2>
        {summary ? <span className="truncate text-[13px] text-muted">{summary}</span> : null}
      </div>
      {children}
    </section>
  );
}

/** A claim type's name in the page's locale (the database's words, src/lib/lookups). */
function TypeLabel({ code }: { code: string }) {
  const t = useTranslations("claimTypes");
  const lookups = useLookupWords();
  return <>{lookups.type(code) ?? t("other")}</>;
}
