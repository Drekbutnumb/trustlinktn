"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { usePresence } from "@/components/motion";
import { Button, Icon, WindowBackdrop } from "@/components/ui";
import { FromLocker } from "@/features/proofs";
import { AppPage } from "@/features/shell";
import { useFormatter, useRouter } from "@/i18n";
import { ApiError, lookupStore, useReference, type components } from "@/lib/api";
import { useMe } from "@/lib/api/hooks";
import { RequireAuth } from "@/lib/auth/guard";
import { useLookupWords } from "@/lib/lookups";
import { ROUTES } from "@/lib/routes";
import { parseTunisianPhone } from "@/lib/scan";
import { cn } from "@/lib/utils";

import {
  deleteDraft,
  fileClaim,
  getCarriers,
  getCounts,
  getDeliveryReportDraft,
  getDraft,
  getMyOrder,
  getOrderClaimDraft,
  helper,
  openCheck,
  saveDraft,
  type ClaimCounts,
  type Filed,
  type OpenDispute,
  type OrderDraft,
  type TargetIn,
} from "../api";
import {
  FIELD_IDS,
  FREE_KIND,
  NUMBER_PROVIDERS,
  RECOMMENDED_KINDS,
  type AskField,
  type CompanyTarget,
  type NumberProvider,
  type PrivateSet,
} from "../data";
import { useProofs } from "../hooks/useProofs";
import {
  aboutOf,
  canSend,
  checklist,
  directionOf,
  isPrivateTarget,
  limitReached,
  maskNational,
  numbersIn,
  orderDay,
  timelineOf,
  wantedRows,
  type About,
  type StoryLine,
} from "../rules";
import { hasContent, readDraftData, readStart, type DraftData } from "../start";
import { BeforeSendStep } from "./BeforeSendStep";
import { MaskEditor } from "./MaskEditor";
import { ProofsStep } from "./ProofsStep";
import { SentView } from "./SentView";
import { SidePanel } from "./SidePanel";
import { StoryStep, TEXT_MAX } from "./StoryStep";
import { WhoStep, type Target } from "./WhoStep";

type Carrier = components["schemas"]["CarrierOut"];
type MyOrder = components["schemas"]["MyOrderDetailOut"];
type Missing = { field: string; code: string };
type Who = Pick<DraftData, "about" | "provider" | "companyTarget" | "carrier" | "targetInput">;

const DEFAULT_ANSWER_DAYS = 10;

/**
 * "Déposer une réclamation" (docs/design/claim-desktop.dc.html, build map 2.5): who it is about
 * (a store, a number or a wallet, a delivery company or one of its agents, a buyer), what happened
 * (with the helper, the person's own words kept), the proofs (each with its kind; at least one
 * photo; personal details masked in the window), who will see what; then the card as it will look
 * (or the private report's) and the checklist. Starts from an order (`?order=`), a draft
 * (`?draft=`) or another claim (`?related=`); kept as a draft on the account while writing.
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
  const format = useFormatter();
  const lookups = useLookupWords();
  const router = useRouter();
  const params = useSearchParams();
  const { me } = useMe();
  const { data: ref } = useReference();
  // Only a verified store reports a buyer (hard rule); a store reports a delivery company as the store.
  const store = me?.verified_store ?? false;
  const [start] = useState(() => readStart((key) => params.get(key)));

  // 1 · who
  const [about, setAbout] = useState<About>(start.about);
  const [provider, setProvider] = useState<NumberProvider>("phone");
  const [companyTarget, setCompanyTarget] = useState<CompanyTarget>("company");
  const [carrier, setCarrier] = useState("");
  const [targetInput, setTargetInput] = useState("");
  const [target, setTarget] = useState<Target | null>(null);
  const [order, setOrder] = useState<{ id: string; reference: string | null } | null>(null);
  const [orderFailed, setOrderFailed] = useState(false);
  const [related, setRelated] = useState<string | null>(start.related);
  const [notice, setNotice] = useState<{ dispute: OpenDispute; duplicate: boolean } | null>(null);
  const [carriers, setCarriers] = useState<Carrier[]>([]);
  // 2 · what happened
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [original, setOriginal] = useState<string | null>(null);
  const [incidentDate, setIncidentDate] = useState("");
  const [amount, setAmount] = useState("");
  const [type, setType] = useState<string | null>(null);
  const [labels, setLabels] = useState<string[]>([]);
  const [missing, setMissing] = useState<Missing[]>([]);
  const [helperRan, setHelperRan] = useState(false);
  const [helperBusy, setHelperBusy] = useState(false);
  const [timeline, setTimeline] = useState<StoryLine[]>([]);
  // 3 · proofs
  const limits = ref?.limits ?? null;
  const proofs = useProofs(limits);
  const [masking, setMasking] = useState<string | null>(null);
  // 4 · before sending
  const [consent, setConsent] = useState(false);
  // the window
  const [draftId, setDraftId] = useState<string | null>(start.draft);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [counts, setCounts] = useState<ClaimCounts | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [sent, setSent] = useState<Filed | null>(null);
  const [closing, setClosing] = useState(false);
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const loaded = useRef(false);

  const direction = directionOf(about);
  const isPrivate = isPrivateTarget(about, companyTarget);
  const privateSet: PrivateSet =
    about === "buyer" ? "buyer" : about === "company" ? "agent" : "number";
  const party = about === "company" ? "company" : "store";

  /* ---------- who: confirming a target ---------- */

  const resolve = useCallback(
    async (w: Who, quiet = false) => {
      setError(null);
      let next: Target | null = null;
      if (w.about === "store") {
        const r = await lookupStore(w.targetInput).catch(() => null);
        if (r && !r.link_unresolved)
          next = {
            api: { type: "profile", value: w.targetInput.trim() },
            label: r.store?.name ?? r.display,
            carrierCode: null,
            fromOrder: false,
          };
      } else if (w.about === "company") {
        if (w.carrier && w.companyTarget === "company") {
          next = {
            api: { type: "carrier", value: w.carrier },
            label: "",
            carrierCode: w.carrier,
            fromOrder: false,
          };
        } else if (w.carrier) {
          // one of its agents (a verified store): by number, never public
          const phone = parseTunisianPhone(w.targetInput);
          if (phone)
            next = {
              api: { type: "phone", value: phone.e164 },
              label: maskNational(phone.national),
              carrierCode: w.carrier,
              fromOrder: false,
            };
        }
      } else {
        const phone = parseTunisianPhone(w.targetInput);
        const wallet = w.about === "number" && w.provider !== "phone";
        if (phone)
          next = {
            api: wallet
              ? { type: "payment_handle", value: phone.e164, provider: w.provider }
              : { type: "phone", value: phone.e164 },
            label: maskNational(phone.national),
            carrierCode: null,
            fromOrder: false,
          };
      }
      setTarget(next);
      if (!next && !quiet) setError(t("who.notRecognised"));
    },
    [t],
  );

  /* ---------- starting from an order ---------- */

  const applyOrderDraft = useCallback((d: OrderDraft, fill: boolean) => {
    const a = aboutOf(d.direction) ?? "store";
    setAbout(a);
    const agent = a === "company" && d.target.type === "phone";
    if (a === "company") {
      setCompanyTarget(agent ? "agent" : "company");
      setCarrier(d.carrier_code ?? d.target.value);
    }
    setTarget({
      api: { type: d.target.type as TargetIn["type"], value: d.target.value },
      label: d.target_display ?? "",
      carrierCode: a === "company" ? (d.carrier_code ?? d.target.value) : null,
      fromOrder: true,
    });
    setOrder({ id: d.order_id, reference: d.order_reference ?? null });
    if (!fill) return;
    setTitle((v) => v || d.title.slice(0, 120));
    setText((v) => v || d.text.slice(0, TEXT_MAX));
    setIncidentDate((v) => v || d.incident_date);
    setAmount((v) => v || d.amount);
    if (d.type) setType((v) => v ?? d.type);
  }, []);

  const applyBuyerOrder = useCallback(
    (o: MyOrder, fill: boolean) => {
      setAbout("store");
      setTarget({
        api: { type: "profile", value: o.store.url },
        label: o.store.name,
        carrierCode: null,
        fromOrder: true,
      });
      setOrder({ id: o.id, reference: o.reference });
      if (!fill) return;
      setAmount((v) => v || String(o.total));
      setIncidentDate((v) => v || orderDay(o.last_event?.at, o.created_at, today));
    },
    [today],
  );

  const fromOrder = useCallback(
    async (orderId: string, a: About, fill: boolean, signal: AbortSignal) => {
      try {
        if (a === "buyer" || a === "company") {
          // the store's own order: refused / returned parcel (a buyer), or its delivery company
          const d =
            a === "buyer"
              ? await getOrderClaimDraft(orderId, signal)
              : await getDeliveryReportDraft(orderId, signal);
          if (!signal.aborted) applyOrderDraft(d, fill);
        } else {
          const o = await getMyOrder(orderId, signal);
          if (!signal.aborted) applyBuyerOrder(o, fill);
        }
      } catch {
        if (!signal.aborted) setOrderFailed(true);
      }
    },
    [applyBuyerOrder, applyOrderDraft],
  );

  // What the window needs, and where it starts: a draft, an order, or nothing.
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    getCarriers(signal).then(setCarriers, () => undefined);
    getCounts(signal).then(
      (c) => {
        setCounts(c);
        setBlocked(limitReached(c));
      },
      () => undefined,
    );
    const begin = async () => {
      if (start.draft) {
        const d = await getDraft(start.draft, signal).catch(() => null);
        if (signal.aborted) return;
        if (d) {
          const data = readDraftData(d.data as Record<string, unknown>);
          setAbout(data.about);
          setProvider(data.provider);
          setCompanyTarget(data.companyTarget);
          setCarrier(data.carrier);
          setTargetInput(data.targetInput);
          setTitle(data.title);
          setText(data.text);
          setOriginal(data.original);
          setIncidentDate(data.incidentDate);
          setAmount(data.amount);
          setType(data.type);
          setTimeline(data.timeline);
          if (data.related) setRelated(data.related);
          proofs.restore(d.evidence, data.names, data.reviewed);
          // the target is confirmed again (an order's buyer comes back from the order)
          if (data.orderId) await fromOrder(data.orderId, data.about, false, signal);
          else if (data.targetInput.trim() || (data.about === "company" && data.carrier))
            await resolve(data, true);
        }
      } else if (start.order) {
        await fromOrder(start.order, start.about, true, signal);
      }
      if (!signal.aborted) loaded.current = true;
    };
    void begin();
    return () => controller.abort();
    // once, for the address the window opened with
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The open-dispute notice follows the target, the day and the order (said, never blocked).
  useEffect(() => {
    // a company report: several may be open at once, nothing to say (cleared with the target)
    if (!target || target.api.type === "carrier") return;
    let live = true;
    const timer = window.setTimeout(() => {
      openCheck(target.api, incidentDate || null, order?.id ?? null).then(
        (c) => {
          if (live)
            setNotice(c.open_dispute ? { dispute: c.open_dispute, duplicate: c.duplicate } : null);
        },
        () => undefined,
      );
    }, 350);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [target, incidentDate, order]);

  /* ---------- the draft on the account ---------- */

  const all = proofs.proofs;
  const ready = useMemo(() => all.filter((p) => p.status === "ready" && p.id), [all]);
  const draftData = useMemo<DraftData>(
    () => ({
      about,
      provider,
      companyTarget,
      carrier,
      targetInput: target?.fromOrder ? "" : targetInput,
      title,
      text,
      original,
      incidentDate,
      amount,
      type,
      timeline,
      orderId: order?.id ?? null,
      related,
      names: Object.fromEntries(ready.map((p) => [p.id, p.name])),
      reviewed: ready.filter((p) => p.masked).map((p) => p.id),
    }),
    [
      about,
      provider,
      companyTarget,
      carrier,
      target,
      targetInput,
      title,
      text,
      original,
      incidentDate,
      amount,
      type,
      timeline,
      order,
      related,
      ready,
    ],
  );
  const evidenceIds = useMemo(() => ready.map((p) => p.id), [ready]);
  const evidenceKey = evidenceIds.join(",");
  const worthKeeping = hasContent(draftData, ready.length);

  const saveNow = useCallback(async () => {
    const id = draftId ?? crypto.randomUUID();
    if (!draftId) setDraftId(id);
    await saveDraft(id, draftData as unknown as Record<string, unknown>, evidenceIds);
    setSaved(true);
  }, [draftData, draftId, evidenceIds]);

  // Autosave (CLM-2), a moment after the last change; never after sending.
  useEffect(() => {
    if (!loaded.current || sent || !worthKeeping) return;
    const timer = window.setTimeout(() => {
      saveNow().catch(() => setSaved(false));
    }, 1500);
    return () => window.clearTimeout(timer);
    // the evidence list is followed through its key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftData, evidenceKey, sent, worthKeeping]);

  /* ---------- what is ready ---------- */

  const reporterRole = store && about === "company" ? "store" : "buyer";
  const claimTypes = (ref?.claim_types ?? []).filter(
    (ty) =>
      (ty.direction === direction || (ty.direction === "either" && direction !== "to_delivery")) &&
      (direction !== "to_delivery" ||
        !ty.reporter_roles ||
        ty.reporter_roles.includes(reporterRole)),
  );
  const chosen = claimTypes.find((ty) => ty.code === type) ?? null;
  const required = chosen?.required_evidence ?? [];
  const minLimit = limits?.claim_min_photos;
  const minPhotos = typeof minLimit === "number" ? minLimit : 1;
  const activeKinds = useMemo(
    () => (ref ? new Set(ref.evidence_kinds.map((k) => k.code)) : undefined),
    [ref],
  );
  const checks = checklist(
    {
      about,
      targetOk: target !== null,
      title,
      text,
      incidentDate,
      labels,
      required,
      // nothing of a private report is ever public: no masking is asked for
      proofs: ready.map((p) => ({ ...p, toMask: isPrivate ? false : p.toMask })),
      minPhotos,
      consent,
    },
    today,
  );
  const okChecks = checks.filter((c) => c.state === "ok").length;
  const sendable = canSend(checks) && !blocked && proofs.proofs.every((p) => p.status === "ready");
  const numbers = useMemo(() => numbersIn(text), [text]);
  const wanted = wantedRows(
    required,
    RECOMMENDED_KINDS[about],
    ready.map((p) => p.kind),
    activeKinds,
  );
  const state = (key: string) => checks.find((c) => c.key === key)?.state;
  const toMask = isPrivate ? 0 : (checks.find((c) => c.key === "masking")?.n ?? 0);
  const days =
    chosen?.response_window_days ??
    (typeof limits?.default_response_window_days === "number"
      ? limits.default_response_window_days
      : DEFAULT_ANSWER_DAYS);

  const carrierName = (code: string | null) =>
    carriers.find((c) => c.code === code)?.name ?? code ?? "";
  const targetName = !target
    ? null
    : target.carrierCode && target.api.type === "carrier"
      ? carrierName(target.carrierCode)
      : target.carrierCode
        ? t("who.agentLabel", { number: target.label, company: carrierName(target.carrierCode) })
        : target.api.type === "payment_handle"
          ? t("who.walletLabel", {
              provider: NUMBER_PROVIDERS.includes(target.api.provider as NumberProvider)
                ? t(`who.provider.${target.api.provider as NumberProvider}`)
                : (target.api.provider ?? ""),
              number: target.label,
            })
          : target.label;

  const facts = [
    amount ? { k: t("preview.facts.amount"), v: t("preview.amountValue", { amount }) } : null,
    incidentDate
      ? {
          k: t("preview.facts.date"),
          // the public card says the date in words ("5 oct. 2026"), never the form's 2026-10-05
          v: /^\d{4}-\d{2}-\d{2}$/.test(incidentDate)
            ? format.dateTime(new Date(`${incidentDate}T12:00:00Z`), {
                day: "numeric",
                month: "short",
                year: "numeric",
              })
            : incidentDate,
        }
      : null,
    chosen ? { k: t("preview.facts.type"), v: lookups.type(chosen.code) ?? chosen.code } : null,
  ].filter((f): f is { k: string; v: string } => f !== null);

  /* ---------- actions ---------- */

  const clearTarget = () => {
    setTarget(null);
    setOrder(null);
    setNotice(null);
  };

  const runHelper = async () => {
    setHelperBusy(true);
    const out = await helper({
      story: text,
      direction,
      type,
      incident_date: incidentDate || null,
      amount: amount || null,
      carrier_code: about === "company" ? carrier || null : null,
      evidence_kinds: ready.map((p) => p.kind),
      photos: ready.filter((p) => p.image).length,
    }).catch(() => null);
    setHelperBusy(false);
    if (!out) {
      setError(t("story.helperFailed"));
      return;
    }
    if (!title && out.draft.title) setTitle(out.draft.title.slice(0, 120));
    if (out.draft.text && out.draft.text.trim() !== text.trim()) {
      // the person's own words stay: one click brings them back
      setOriginal((o) => o ?? text);
      setText(out.draft.text.slice(0, TEXT_MAX));
    }
    setLabels(out.draft.label_words_found);
    setMissing(out.missing ?? []);
    setHelperRan(true);
  };

  const focusField = (field: AskField) => {
    const el = document.getElementById(FIELD_IDS[field]);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    el?.focus({ preventScroll: true });
  };

  const send = async () => {
    if (!target || !sendable || busy || sent) return;
    setBusy(true);
    setError(null);
    try {
      const out = await fileClaim({
        title: title.trim(),
        type: chosen?.code ?? null,
        direction,
        target: target.api,
        incident_date: incidentDate,
        amount: amount || null,
        text: text.trim(),
        evidence_ids: ready.map((p) => p.id),
        order_id: order?.id ?? null,
        carrier_code: about === "company" ? target.carrierCode : null,
        as_store: about === "company" && store,
        timeline: about === "company" ? timelineOf(timeline) : null,
        related_claim_id: related,
        draft_id: draftId,
      });
      setSent(out);
      setClosing(false);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      if (code === "rate_limited") {
        setBlocked(true);
        getCounts().then(setCounts, () => undefined);
      }
      setError(errors.has(code as never) ? errors(code as never) : t("failed"));
    } finally {
      setBusy(false);
    }
  };

  // Closing plays the window's exit first, then "Mes litiges" comes in with the page transition
  // (the window is the whole page: nothing else would take its place meanwhile).
  const [leaving, setLeaving] = useState(false);
  const presence = usePresence(!leaving);
  const leave = () => setLeaving(true);
  const gone = leaving && !presence.mounted;
  useEffect(() => {
    if (gone) router.push(ROUTES.disputes);
  }, [gone, router]);
  const askClose = () => {
    if (sent || !worthKeeping) leave();
    else setClosing(true);
  };
  const keepClose = async () => {
    await saveNow().catch(() => undefined);
    leave();
  };
  const dropClose = async () => {
    if (draftId) await deleteDraft(draftId).catch(() => undefined);
    leave();
  };

  // Ctrl V anywhere in the window: the pasted captures become proofs.
  const add = proofs.add;
  useEffect(() => {
    if (sent) return;
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length === 0) return;
      e.preventDefault();
      void add(files, () => FREE_KIND);
      document.getElementById("cl-proofs-step")?.scrollIntoView({ block: "nearest" });
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [add, sent]);

  const maskingProof = masking ? proofs.proofs.find((p) => p.key === masking) : undefined;
  const maskingIndex = maskingProof ? proofs.proofs.indexOf(maskingProof) : -1;

  const hours =
    counts?.limit_resets_in_seconds != null
      ? Math.max(1, Math.ceil(counts.limit_resets_in_seconds / 3600))
      : null;

  const footText = blocked
    ? t("limit.short")
    : sendable
      ? t("allReady")
      : t("ready", { n: okChecks, of: checks.length });

  if (!presence.mounted) return null;

  return createPortal(
    <div
      {...presence.props}
      className="fixed inset-0 z-60 flex items-center justify-center p-6 max-[760px]:p-0"
      onKeyDown={(e) => {
        // "Ctrl ↵" sends, as drawn; Escape asks before closing
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void send();
        if (e.key === "Escape" && !masking) {
          if (closing) setClosing(false);
          else askClose();
        }
      }}
    >
      <WindowBackdrop className="bg-bg/70 backdrop-blur-[6px]" />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="claim-title"
        className="relative flex max-h-[calc(100vh-48px)] w-[min(1080px,100%)] flex-col overflow-hidden rounded-xl border border-line-hi bg-paper shadow-lg tl-win max-[760px]:max-h-screen max-[760px]:rounded-none max-[760px]:tl-sheet"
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
            {targetName ? (
              <span className="block truncate text-[12.5px] text-muted">
                {t("about", { name: targetName })}
              </span>
            ) : null}
          </span>
          {saved && !sent ? <span className="text-[12.5px] text-green">● {t("saved")}</span> : null}
          <button
            type="button"
            onClick={askClose}
            aria-label={t("close")}
            title={t("close")}
            className="grid size-8 place-items-center rounded-md text-muted hover:text-text"
            data-testid="claim-close"
          >
            <Icon name="close" size={15} />
          </button>
        </header>

        {closing && !sent ? (
          <div
            role="alertdialog"
            aria-label={t("closing.title")}
            className="flex tl-up flex-wrap items-center gap-2.5 border-b border-line bg-warn-bg px-4 py-2.5 text-[13.5px]"
            data-testid="claim-closing"
          >
            <strong>{t("closing.title")}</strong>
            <span className="text-text-soft">{t("closing.note")}</span>
            <span className="flex-1" />
            <Button size="sm" variant="outline" onClick={() => void keepClose()}>
              {t("closing.keep")}
            </Button>
            <Button size="sm" variant="subtle" onClick={() => void dropClose()}>
              {t("closing.drop")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setClosing(false)} autoFocus>
              {t("closing.stay")}
            </Button>
          </div>
        ) : null}

        {blocked && !sent ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 border-b border-line bg-warn-bg px-4 py-2.5 text-[13.5px] leading-[1.5]"
            data-testid="claim-limit"
          >
            <Icon
              name="clock"
              size={16}
              strokeWidth={2.4}
              className="mt-0.5 shrink-0 text-warn-text"
            />
            <span>
              <strong>
                {t("limit.title", {
                  n: counts?.filed_today ?? counts?.claims_per_user_per_day ?? 0,
                })}
              </strong>{" "}
              {hours !== null ? t("limit.noteHours", { h: hours }) : t("limit.note")}
            </span>
          </div>
        ) : null}

        {sent ? (
          <SentView
            filed={sent}
            isPrivate={isPrivate}
            privateSet={privateSet}
            party={party}
            days={days}
          />
        ) : (
          <>
            <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,420px)] overflow-y-auto max-[1000px]:grid-cols-1">
              {maskingProof ? (
                <MaskEditor
                  key={maskingProof.key}
                  proof={maskingProof}
                  n={maskingIndex + 1}
                  isPrivate={isPrivate}
                  onDone={async (boxes) => {
                    await proofs.saveMasks(maskingProof.key, boxes);
                    setMasking(null);
                  }}
                />
              ) : (
                <div className="flex flex-col gap-3 p-4">
                  <WhoStep
                    about={about}
                    onAbout={(a) => {
                      setAbout(a);
                      setTargetInput("");
                      setCompanyTarget("company");
                      clearTarget();
                    }}
                    store={store}
                    provider={provider}
                    onProvider={(v) => {
                      setProvider(v);
                      clearTarget();
                    }}
                    companyTarget={companyTarget}
                    onCompanyTarget={(c) => {
                      setCompanyTarget(c);
                      clearTarget();
                    }}
                    carrier={carrier}
                    onCarrier={(code) => {
                      setCarrier(code);
                      clearTarget();
                    }}
                    carriers={carriers}
                    targetInput={targetInput}
                    onTargetInput={setTargetInput}
                    target={target}
                    targetName={targetName}
                    onConfirm={() =>
                      void resolve({ about, provider, companyTarget, carrier, targetInput })
                    }
                    onChange={clearTarget}
                    notice={target && target.api.type !== "carrier" ? notice : null}
                    order={order}
                    orderFailed={orderFailed}
                    related={related}
                    isPrivate={isPrivate}
                  />
                  <StoryStep
                    done={state("story") === "ok" && state("date") === "ok"}
                    text={text}
                    onText={setText}
                    original={original}
                    onRestore={() => {
                      if (original !== null) setText(original);
                      setOriginal(null);
                    }}
                    title={title}
                    onTitle={setTitle}
                    incidentDate={incidentDate}
                    onDate={setIncidentDate}
                    amount={amount}
                    onAmount={setAmount}
                    today={today}
                    types={claimTypes}
                    type={type}
                    onType={setType}
                    labels={labels}
                    missing={missing}
                    helperRan={helperRan}
                    helperBusy={helperBusy}
                    onHelper={() => void runHelper()}
                    onAsk={focusField}
                    numbers={numbers}
                    isPrivate={isPrivate}
                    storyline={about === "company"}
                    timeline={timeline}
                    onTimeline={setTimeline}
                  />
                  <ProofsStep
                    done={state("required") === "ok" && state("photo") === "ok"}
                    summary={
                      t("proofs.summary", { n: proofs.proofs.length }) +
                      (toMask > 0
                        ? ` · ${t("proofs.toMaskSummary", { n: toMask })}`
                        : state("required") !== "ok" && proofs.proofs.length > 0
                          ? ` · ${t("proofs.missingSummary")}`
                          : "")
                    }
                    warn={proofs.proofs.length > 0 && (toMask > 0 || state("required") !== "ok")}
                    minPhotos={minPhotos}
                    typeName={chosen ? (lookups.type(chosen.code) ?? chosen.code) : null}
                    wanted={wanted}
                    proofs={proofs.proofs}
                    refused={proofs.refused}
                    kinds={ref?.evidence_kinds.map((k) => k.code) ?? []}
                    kindName={(code) => lookups.kind(code) ?? code}
                    onAdd={(files, kindFor) => void proofs.add(files, kindFor)}
                    onRemove={proofs.remove}
                    onKind={(key, kind) => {
                      void proofs.changeKind(key, kind).then((ok) => {
                        if (!ok) setError(t("proofs.kindFailed"));
                      });
                    }}
                    onMask={setMasking}
                    onDismiss={proofs.dismissRefused}
                    limitsText={t("proofs.limits", {
                      image: Number(limits?.evidence_max_image_mb ?? 0),
                      video: Number(limits?.evidence_max_video_mb ?? 0),
                      pdf: Number(limits?.evidence_max_pdf_mb ?? 0),
                    })}
                    fromLocker={
                      <FromLocker
                        orderId={order?.id ?? null}
                        exclude={proofs.proofs.map((p) => p.id)}
                        autoPurchaseId={start.proofs}
                        onPick={(files) => {
                          proofs.addKept(files.map((f) => f.evidence));
                          // a purchase outside: its store link fills the target (still confirmed)
                          const link = files.find((f) => !f.purchase.order)?.purchase.store_url;
                          if (link && about === "store" && !target && !targetInput.trim())
                            setTargetInput(link);
                        }}
                      />
                    }
                  />
                  <BeforeSendStep
                    isPrivate={isPrivate}
                    privateSet={privateSet}
                    party={party}
                    days={days}
                    consent={consent}
                    onConsent={setConsent}
                  />
                </div>
              )}

              <SidePanel
                isPrivate={isPrivate}
                privateSet={privateSet}
                name={targetName}
                title={title}
                text={text}
                numbers={numbers}
                facts={facts}
                proofs={ready.length}
                checks={checks}
              />
            </div>
            <footer className="flex flex-wrap items-center gap-3 border-t border-line2 px-5 py-3">
              <span aria-hidden className="flex gap-1">
                {checks.map((c) => (
                  <span
                    key={c.key}
                    className={cn(
                      "h-1 w-4 rounded-bar",
                      c.state === "ok" ? "bg-green" : "bg-line-hi",
                    )}
                  />
                ))}
              </span>
              <strong className="text-[12.5px]">{footText}</strong>
              <span className="flex-1" />
              {error ? (
                <span role="alert" className="text-[12.5px] text-red-text">
                  {error}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[12.5px] text-muted">
                  <span
                    aria-hidden
                    className={cn(
                      "size-1.5 rounded-full",
                      isPrivate ? "bg-line-hi" : "bg-warn-text",
                    )}
                  />
                  {isPrivate ? t("sendNotePrivate") : t("sendNote")}
                </span>
              )}
              <kbd className="rounded-xs border border-line px-1.5 font-mono text-[10.5px] text-muted">
                Ctrl ↵
              </kbd>
              <Button
                disabled={!sendable || busy}
                loading={busy}
                onClick={() => void send()}
                data-testid="claim-send"
              >
                {t("send")}
                <Icon name="arrowRight" size={16} strokeWidth={2.4} className="rtl:-scale-x-100" />
              </Button>
            </footer>
          </>
        )}
      </section>
    </div>,
    document.body,
  );
}
