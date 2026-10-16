"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

import { Presence } from "@/components/motion";
import { Button, Icon, WindowBackdrop } from "@/components/ui";
import { Link, useFormatter } from "@/i18n";
import { ApiError } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  checkTicketText,
  sendTicket,
  ticketReference,
  ticketTargets,
  uploadProof,
  type TicketReference,
  type TicketTarget,
} from "./api";
import { PROOFS, SUBJECT_LOOK } from "./data";
import {
  answered,
  linkOf,
  nextStep,
  previousStep,
  questionNumber,
  type TicketDraft,
  type TicketStep,
} from "./rules";

/** What a "Signaler" button already knows (the subject and the thing reported). */
export interface TicketPreset {
  subject?: string;
  targetType?: string;
  targetId?: string;
  /** How the thing reads on the slip ("Un message de la commande #CS-1048"). */
  targetLabel?: string;
  /**
   * The thing's link instead of an id: a public dispute is named by its public page (no claim id
   * is public), and the server makes the link that dispute.
   */
  targetUrl?: string;
}

interface TicketWindowApi {
  openTicket: (preset?: TicketPreset) => void;
}

const TicketContext = createContext<TicketWindowApi>({ openTicket: () => undefined });

/** Opens the ticket window from anywhere inside the app frame ("Signaler", the account menu). */
export function useTicketWindow(): TicketWindowApi {
  return useContext(TicketContext);
}

/** One ticket window for the whole site (the frame mounts it). */
export function TicketProvider({ children }: { children: ReactNode }) {
  const [preset, setPreset] = useState<TicketPreset | null>(null);
  const api = useMemo<TicketWindowApi>(
    () => ({ openTicket: (p?: TicketPreset) => setPreset(p ?? {}) }),
    [],
  );
  return (
    <TicketContext.Provider value={api}>
      {children}
      <Presence when={preset}>
        {(p) => <TicketWindow preset={p} onClose={() => setPreset(null)} />}
      </Presence>
    </TicketContext.Provider>
  );
}

type Proof = { id: string; name: string; key: string };

/**
 * "Contacter un modérateur" (docs/design/settings-desktop.dc.html, the ticket window; build map
 * TKT-1): four questions (the subject, which one, the reason, what happened with the proofs) and,
 * on the left, the ticket slip that fills itself. A problem with an order is a dispute: the
 * window says so. The reported side never learns who wrote.
 */
function TicketWindow({ preset, onClose }: { preset: TicketPreset; onClose: () => void }) {
  const t = useTranslations("shell.tickets");
  const errors = useTranslations("errors.codes");
  const locale = useLocale() as "fr" | "ar" | "en";
  const format = useFormatter();
  const [ref, setRef] = useState<TicketReference | null>(null);
  const [subject, setSubject] = useState<string | null>(preset.subject ?? null);
  const [step, setStep] = useState<TicketStep>(
    preset.subject ? (preset.targetId || preset.targetUrl ? 3 : 2) : 1,
  );
  const [targets, setTargets] = useState<TicketTarget[] | null>(null);
  const [target, setTarget] = useState<{ type: string; id: string; name: string } | null>(
    preset.targetId && preset.targetType
      ? { type: preset.targetType, id: preset.targetId, name: preset.targetLabel ?? "" }
      : null,
  );
  const [link, setLink] = useState(preset.targetUrl ?? "");
  const [reason, setReason] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [textBad, setTextBad] = useState(false);
  const [proofs, setProofs] = useState<Proof[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ number: string } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const c = new AbortController();
    ticketReference(c.signal).then(setRef, () => undefined);
    return () => c.abort();
  }, []);

  // the things met recently, once a subject that points at something is chosen
  useEffect(() => {
    if (!subject) return;
    const c = new AbortController();
    ticketTargets(subject, c.signal).then(
      (r) => setTargets(r.items),
      () => setTargets([]),
    );
    return () => c.abort();
  }, [subject]);

  // label words in the text, a little after typing stops
  useEffect(() => {
    const value = text.trim();
    const c = new AbortController();
    const timer = window.setTimeout(() => {
      if (!value) return setTextBad(false);
      checkTicketText(value, c.signal).then(
        (r) => setTextBad((r.label_words ?? []).length > 0),
        () => undefined,
      );
    }, 400);
    return () => {
      window.clearTimeout(timer);
      c.abort();
    };
  }, [text]);

  // Esc closes; the focus starts in the window
  useEffect(() => {
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const subj = ref?.subjects.find((s) => s.code === subject) ?? null;
  const name = (n: unknown) => (n as Record<string, string> | null)?.[locale] ?? "";
  // what the slip calls the thing: the one picked, or the preset link's own label
  const targetName =
    target?.name || (preset.targetUrl && link === preset.targetUrl ? preset.targetLabel : "") || "";
  const reasonName = name(subj?.reasons.find((r) => r.code === reason)?.name);
  const draft: TicketDraft = {
    subject,
    needsTarget: !!subj?.target_type,
    proofRequired: !!subj?.proof_required,
    targetId: target?.id ?? null,
    link,
    reason,
    text,
    textBad,
    proofs: proofs.length,
  };
  const ok = answered(draft);
  const done = ok.filter(Boolean).length;
  const q = questionNumber(step, draft);

  const pickSubject = (code: string) => {
    const s = ref?.subjects.find((x) => x.code === code);
    setSubject(code);
    setTarget(null);
    setTargets(null);
    setLink("");
    setReason(null);
    setStep(s?.target_type ? 2 : 3);
  };

  const addProof = async (file: File, key: string, kind: string) => {
    setUploading(true);
    setError(null);
    try {
      const ev = await uploadProof(file, kind);
      setProofs((p) => [...p, { id: ev.id, name: file.name, key }]);
    } catch {
      setError(t("proofFailed"));
    } finally {
      setUploading(false);
    }
  };

  const send = async () => {
    if (!subject || !reason) return;
    setSending(true);
    setError(null);
    try {
      const out = await sendTicket({
        subject,
        reason,
        target_type: target?.type ?? null,
        target_id: target?.id ?? null,
        target_url: target ? null : linkOf(link),
        body: text.trim(),
        evidence_ids: proofs.map((p) => p.id),
      });
      setSent({ number: out.number });
    } catch (e) {
      setError(
        e instanceof ApiError && errors.has(e.code as never)
          ? errors(e.code as never)
          : t("failed"),
      );
    } finally {
      setSending(false);
    }
  };

  const next = () => {
    if (sent) return onClose();
    if (!ok[step - 1]) return;
    if (step < 4) setStep(nextStep(step, draft));
    else void send();
  };

  const stepVal = [
    subj ? name(subj.name) : t("vals.choose"),
    !subject
      ? t("vals.none")
      : !draft.needsTarget
        ? t("vals.notNeeded")
        : targetName || (linkOf(link) ? t("vals.link") : t("vals.choose")),
    reason ? reasonName : t("vals.choose"),
    text.trim()
      ? t("vals.chars", { n: text.trim().length }) + (proofs.length ? t("vals.withProof") : "")
      : t("vals.toWrite"),
  ];
  const hint = sent
    ? t("hints.sent")
    : ok[step - 1]
      ? step === 4
        ? t("hints.ok4")
        : ""
      : step === 4
        ? text.trim().length < 20
          ? t("hints.short")
          : textBad
            ? t("hints.bad")
            : t("hints.proof")
        : t(`hints.s${step}` as "hints.s1");
  const look = SUBJECT_LOOK[(subject ?? "") as keyof typeof SUBJECT_LOOK] ?? {
    icon: "flag" as const,
    color: "var(--red)",
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6 max-[700px]:p-2">
      <WindowBackdrop
        className="bg-[color-mix(in_srgb,var(--bg)_72%,transparent)] backdrop-blur-sm"
        onMouseDown={onClose}
      />
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={t("kicker")}
        className="relative grid h-[min(700px,100%)] w-[min(960px,100%)] grid-cols-[296px_minmax(0,1fr)] overflow-hidden rounded-xl border border-line-hi bg-bg shadow-lg tl-win outline-none max-[760px]:grid-cols-1"
        style={{ "--sc": look.color } as CSSProperties}
        data-testid="ticket-window"
      >
        <div className="flex min-h-0 flex-col overflow-y-auto border-e-[1.5px] border-dashed border-line-hi bg-input px-4 pt-5 pb-4 max-[760px]:hidden">
          <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-(--sc) uppercase">
            {t("kicker")}
          </p>
          <div className="mt-[5px] font-display text-[20px] leading-[1.2] font-bold">
            {t("title", { total: q.total })}
          </div>
          <ol className="m-0 mt-3.5 list-none p-0">
            {/* a subject with nothing to point at has no "Lequel": three questions, numbered 1 to 3 */}
            {(["subject", "target", "reason", "details"] as const)
              .map((k, i) => ({ k, i }))
              .filter(({ k }) => !(k === "target" && draft.subject && !draft.needsTarget))
              .map(({ k, i }, shown) => {
                const n = (i + 1) as TicketStep;
                const isDone = !!sent || (ok[i] && step > n);
                const cur = !sent && step === n;
                const can = !sent && n < step && !(n === 2 && !draft.needsTarget);
                return (
                  <li key={k}>
                    <button
                      type="button"
                      aria-current={cur ? "step" : undefined}
                      aria-disabled={!can}
                      onClick={() => can && setStep(n)}
                      className={cn(
                        "flex w-full items-start gap-[11px] rounded-tile border-0 bg-transparent px-2 py-[9px] text-start",
                        cur ? "bg-panel text-text" : "text-muted",
                        can ? "cursor-pointer" : "cursor-default",
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "grid size-6 shrink-0 place-items-center rounded-full font-mono text-[11px] font-bold",
                          isDone
                            ? "bg-text text-bg"
                            : cur
                              ? "border-2 border-red text-red-text"
                              : "border border-line-hi text-faint",
                        )}
                      >
                        {isDone ? "✓" : shown + 1}
                      </span>
                      <span className="min-w-0">
                        <span
                          className={cn(
                            "block text-[13.5px] font-bold",
                            (cur || isDone) && "text-text",
                          )}
                        >
                          {t(`steps.${k}`)}
                        </span>
                        <span className="block truncate text-[12px] leading-[1.35] text-muted">
                          {stepVal[i]}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
          </ol>
          <div
            className="mt-auto rounded-lg border border-dashed border-line-hi bg-bg p-3.5"
            data-testid="ticket-slip"
          >
            <div className="flex items-center gap-2">
              <span className="flex-1 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                {t("slipK")}
              </span>
              <span className="font-mono text-[10.5px] text-faint">
                {sent ? `#${sent.number}` : ""}
              </span>
            </div>
            <div className="mt-[9px] flex gap-[3px]">
              {[0, 1, 2, 3].map((i) => (
                <span
                  key={i}
                  className="h-[5px] flex-1 rounded-bar transition-colors duration-normal"
                  style={{ background: sent || i < done ? "var(--text)" : "var(--line-hi)" }}
                />
              ))}
            </div>
            <p className="m-0 mt-2 text-[12px] leading-[1.45] text-muted">
              {sent
                ? t("slipSent")
                : subj
                  ? `${name(subj.name)}${targetName ? ` : ${targetName}` : ""}${reason ? `. ${reasonName}.` : "."}`
                  : t("slipEmpty")}
            </p>
          </div>
        </div>

        <div className="flex min-h-0 min-w-0 flex-col">
          <div className="flex items-center gap-2.5 border-b border-line2 py-3.5 ps-6 pe-[18px]">
            <div className="min-w-0 flex-1">
              <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                {sent ? t("sentK") : t("question", q)}
              </p>
              <div className="mt-[3px] font-display text-[21px] font-bold tracking-[-0.01em]">
                {sent ? t("titles.sent") : t(`titles.s${step}` as "titles.s1")}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("close")}
              className="grid size-9 place-items-center rounded-md border border-line bg-transparent text-text"
            >
              <Icon name="close" size={13} strokeWidth={2.6} />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-[22px]">
            {sent ? (
              <div className="flex tl-up flex-col items-start gap-1.5" data-testid="ticket-sent">
                <span className="inline-flex h-7 -rotate-3 items-center rounded-sm border-2 border-green px-2.5 font-mono text-[11px] font-bold tracking-[0.1em] text-green uppercase">
                  {t("stamp")}
                </span>
                <div className="mt-2 font-display text-[28px] font-bold tracking-[-0.02em]">
                  #{sent.number}
                </div>
                <p className="m-0 max-w-[480px] text-[14.5px] leading-relaxed text-muted">
                  {t("sentText")}
                </p>
                <div className="mt-3.5 flex flex-wrap gap-2">
                  {(["received", "progress", "handled"] as const).map((k, i) => (
                    <div
                      key={k}
                      className={cn(
                        "min-w-[132px] rounded-tile border px-[13px] py-2.5",
                        i ? "border-line" : "border-green",
                      )}
                    >
                      <span
                        className={cn(
                          "block font-mono text-[10px] tracking-[0.1em] uppercase",
                          i ? "text-faint" : "text-green",
                        )}
                      >
                        {t(`track.${k}`)}
                      </span>
                      <span className="mt-[3px] block text-[12.5px] text-muted">
                        {t(`track.${k}V`)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : step === 1 ? (
              <>
                <div className="grid grid-cols-3 gap-2.5 max-[560px]:grid-cols-2">
                  {(ref?.subjects ?? []).map((s) => {
                    const l = SUBJECT_LOOK[s.code as keyof typeof SUBJECT_LOOK] ?? {
                      icon: "flag" as const,
                      color: "var(--muted)",
                    };
                    return (
                      <button
                        key={s.code}
                        type="button"
                        aria-pressed={subject === s.code}
                        onClick={() => pickSubject(s.code)}
                        className={cn(
                          "flex flex-col items-start gap-[9px] rounded-lg border bg-transparent p-[13px] text-start text-text transition-[border-color,transform] duration-normal hover:-translate-y-px hover:border-line-hi motion-reduce:transition-none motion-reduce:hover:translate-y-0",
                          subject === s.code ? "border-text bg-panel2" : "border-line",
                        )}
                        style={
                          subject === s.code
                            ? { boxShadow: `inset 0 -3px 0 ${l.color}` }
                            : undefined
                        }
                        data-testid={`ticket-subject-${s.code}`}
                      >
                        <span
                          className="grid size-[34px] place-items-center rounded-md"
                          style={{
                            color: l.color,
                            background: `color-mix(in srgb, ${l.color} 14%, transparent)`,
                          }}
                        >
                          <Icon name={l.icon} size={17} />
                        </span>
                        <span>
                          <span className="block text-[14px] font-bold">{name(s.name)}</span>
                          <span className="mt-0.5 block text-[12px] leading-[1.35] text-muted">
                            {t.has(`subjectHints.${s.code}` as never)
                              ? t(`subjectHints.${s.code}` as never)
                              : ""}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                <Link
                  href={ROUTES.newClaim}
                  onClick={onClose}
                  className="mt-3.5 flex items-center gap-3 rounded-strip border-[1.5px] border-dashed border-warn-text px-3.5 py-3 text-text no-underline"
                >
                  <Icon name="claims" size={18} className="text-warn-text" />
                  <span className="flex-1 text-[13px] leading-[1.45]">
                    <strong>{t("disputeK")}</strong>{" "}
                    <span className="text-muted">{t("disputeV")}</span>
                  </span>
                  <span className="text-[13px] font-bold whitespace-nowrap">{t("disputeGo")}</span>
                </Link>
              </>
            ) : step === 2 ? (
              <>
                <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                  {t("recent")}
                </p>
                {targets && targets.length === 0 ? (
                  <p className="m-0 mt-2 text-[13px] text-muted">{t("noRecent")}</p>
                ) : null}
                {(targets ?? []).map((x) => (
                  <button
                    key={`${x.type}-${x.id}`}
                    type="button"
                    aria-pressed={target?.id === x.id}
                    onClick={() => {
                      setTarget({ type: x.type, id: x.id, name: x.name });
                      setLink("");
                      setStep(3);
                    }}
                    className={cn(
                      "mt-2 grid w-full grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 rounded-strip border bg-transparent px-3 py-2.5 text-start text-text hover:border-line-hi",
                      target?.id === x.id ? "border-text bg-panel2" : "border-line",
                    )}
                    data-testid="ticket-target"
                  >
                    <span className="grid size-10 place-items-center rounded-tile bg-panel2">
                      <Icon name={look.icon} size={18} strokeWidth={1.6} />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-bold">{x.name}</span>
                      <span className="block truncate text-[12px] text-muted">{x.sub}</span>
                    </span>
                    <span className="font-mono text-[11px] text-faint">
                      {x.at
                        ? format.dateTime(new Date(x.at), { day: "2-digit", month: "2-digit" })
                        : ""}
                    </span>
                  </button>
                ))}
                <p className="m-0 mt-4 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                  {t("orLink")}
                </p>
                <input
                  type="url"
                  value={link}
                  onChange={(e) => {
                    setLink(e.target.value);
                    setTarget(null);
                  }}
                  placeholder={t("linkPh")}
                  aria-label={t("linkPh")}
                  className="mt-2 h-11 w-full rounded-md border border-line bg-input px-3 text-[14px] text-text outline-none focus:border-line-hi"
                />
              </>
            ) : step === 3 ? (
              <div className="flex flex-col gap-2">
                {(subj?.reasons ?? []).map((r) => (
                  <button
                    key={r.code}
                    type="button"
                    aria-pressed={reason === r.code}
                    onClick={() => {
                      setReason(r.code);
                      setStep(4);
                    }}
                    className={cn(
                      "grid w-full grid-cols-[22px_minmax(0,1fr)] items-center gap-3 rounded-strip border bg-transparent px-3 py-2.5 text-start text-text hover:border-line-hi",
                      reason === r.code ? "border-text bg-panel2" : "border-line",
                    )}
                    data-testid="ticket-reason"
                  >
                    <span
                      aria-hidden
                      className="box-border size-[18px] rounded-full"
                      style={{
                        border:
                          reason === r.code
                            ? "6px solid var(--text)"
                            : "1.5px solid var(--line-hi)",
                      }}
                    />
                    <span className="text-[14px] font-semibold">{name(r.name)}</span>
                  </button>
                ))}
              </div>
            ) : (
              <>
                <textarea
                  rows={5}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={t("textPh")}
                  aria-label={t("textAria")}
                  className="min-h-[130px] w-full rounded-md border border-line bg-input px-3 py-2.5 text-[14px] text-text outline-none focus:border-line-hi"
                  data-testid="ticket-text"
                />
                {textBad ? (
                  <div role="alert" className="mt-1.5 text-[12.5px] text-warn-text">
                    {t("textBad")}
                  </div>
                ) : null}
                <div className="mt-4 flex items-center gap-2">
                  <p className="m-0 flex-1 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                    {t(draft.proofRequired ? "proofNeeded" : "proofOptional")}
                  </p>
                  <span
                    className={cn(
                      "text-[12px]",
                      draft.proofRequired && !proofs.length ? "text-warn-text" : "text-muted",
                    )}
                  >
                    {draft.proofRequired
                      ? proofs.length
                        ? t("proofAttached")
                        : t("proofNeededFor")
                      : t("proofContent")}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2.5">
                  {PROOFS.map((p) => (
                    <label
                      key={p.key}
                      className={cn(
                        "flex cursor-pointer flex-col items-center gap-1.5 rounded-strip border border-dashed px-2 py-3 text-center text-[12.5px] font-bold",
                        proofs.some((x) => x.key === p.key)
                          ? "border-green text-green"
                          : "border-line-hi text-text",
                        uploading && "pointer-events-none opacity-60",
                      )}
                    >
                      <Icon name={p.icon} size={18} />
                      {t(`proofs.${p.key}`)}
                      {proofs.some((x) => x.key === p.key) ? " ✓" : ""}
                      <input
                        type="file"
                        accept={p.accept}
                        className="sr-only"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void addProof(f, p.key, p.kind);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  ))}
                </div>
                {proofs.length ? (
                  <ul className="m-0 mt-2 list-none p-0 text-[12px] text-muted">
                    {proofs.map((p) => (
                      <li key={p.id} className="truncate">
                        {p.name}
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div className="mt-3.5 flex gap-2.5 rounded-tile border border-line2 px-[13px] py-[11px] text-[12.5px] leading-normal text-muted">
                  <Icon name="eyeOff" size={14} className="mt-0.5 shrink-0 text-green" />
                  <span>
                    {t(draft.needsTarget && subject !== "delivery" ? "privacyTarget" : "privacy")}
                  </span>
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 border-t border-line2 py-3 ps-6 pe-[18px]">
            <span
              className={cn(
                "min-w-0 flex-1 text-[12.5px]",
                error ? "text-red-text" : sent || ok[step - 1] ? "text-muted" : "text-warn-text",
              )}
              role={error ? "alert" : undefined}
            >
              {error ?? hint}
            </span>
            {!sent && step > 1 ? (
              <Button variant="secondary" onClick={() => setStep(previousStep(step, draft))}>
                {t("back")}
              </Button>
            ) : null}
            <Button
              onClick={next}
              disabled={(!sent && !ok[step - 1]) || sending || uploading}
              data-testid="ticket-next"
            >
              {sent ? t("done") : step === 4 ? t("send") : t("next")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
