/**
 * The claim window's state and actions (frontend/src/features/claim/components/ClaimWindow.tsx), for
 * the phone's four screens: who it is about (a store, a number or a wallet, a delivery company or one
 * of its agents, a buyer), what happened (the helper keeps the person's own words, the storyline of a
 * delivery report), the proofs (each with its kind, masked on the phone), who will see what and the
 * consent; started from an order (`?order=`), a draft (`?draft=`) or another claim (`?related=`), kept
 * as a draft on the account while writing, the daily limit, filing and the sent state. Same calls
 * (`../web/api`), same rules (`../web/rules`), same address and draft (`../web/start`).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useToast } from "@/components/ui";
import { keptFilesOf, storeLinkOf, type PickableFile } from "@/features/proofs";
import {
  lookupStore,
  toApiError,
  useReference,
  type components,
  type PickedAsset,
} from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useLookupWords } from "@/lib/lookups";
import { parseTunisianPhone } from "@/lib/scan";

import {
  aboutsFor,
  allowedAbout,
  answerDays,
  claimTypesFor,
  FACT_DAY,
  isoToday,
  newDraftId,
  noteKeyOf,
  partyOf,
  previewFacts,
  privateSetOf,
  sanitizeAmount,
  TEXT_MAX,
  TITLE_MAX,
} from "../data";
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
} from "../web/api";
import {
  FREE_KIND,
  NUMBER_PROVIDERS,
  RECOMMENDED_KINDS,
  type CompanyTarget,
  type NumberProvider,
} from "../web/data";
import {
  aboutOf,
  canSend,
  checklist,
  directionOf,
  isPrivateTarget,
  kindForFile,
  limitReached,
  maskNational,
  numbersIn,
  orderDay,
  timelineOf,
  wantedRows,
  type About,
  type StoryLine,
} from "../web/rules";
import { hasContent, readDraftData, readStart, type DraftData } from "../web/start";
import { useProofs } from "./useProofs";

export type Carrier = components["schemas"]["CarrierOut"];
export type ClaimType = components["schemas"]["ClaimTypeRef"];
type MyOrder = components["schemas"]["MyOrderDetailOut"];
export type Missing = { field: string; code: string };
type Who = Pick<DraftData, "about" | "provider" | "companyTarget" | "carrier" | "targetInput">;

/** The confirmed target: what is sent, and how the flow names it. */
export interface Target {
  api: TargetIn;
  label: string;
  /** A delivery report: the company (also for one of its agents). */
  carrierCode: string | null;
  /** It came from an order (`?order=`): not typed, so never shown in full. */
  fromOrder: boolean;
}

/** "Vous avez déjà un litige ouvert avec eux" (said, never blocked); `duplicate` said louder. */
export interface OpenNotice {
  dispute: OpenDispute;
  duplicate: boolean;
}

export interface UseClaimFormOptions {
  verifiedStore: boolean;
  /**
   * The address the flow opened with (`?about=`, `?direction=`, `?order=`, `?draft=`, `?related=`,
   * `?proofs=`: a purchase of "Mes preuves" whose files come in at once).
   */
  params: Readonly<Record<string, string | null | undefined>>;
}

const AUTOSAVE_MS = 1500;
const NOTICE_MS = 350;

export function useClaimForm({ verifiedStore: store, params }: UseClaimFormOptions) {
  const t = useTranslations("claim");
  const format = useFormatter();
  const errors = useTranslations("errors.codes");
  const toast = useToast();
  const lookups = useLookupWords();
  const { data: ref } = useReference();
  const [start] = useState(() => {
    const s = readStart((key) => params[key] ?? null);
    return { ...s, about: allowedAbout(s.about, store) };
  });
  const abouts = useMemo(() => aboutsFor(store), [store]);

  // 1 · who
  const [about, setAbout] = useState<About>(start.about);
  const [provider, setProviderState] = useState<NumberProvider>("phone");
  const [companyTarget, setCompanyTargetState] = useState<CompanyTarget>("company");
  const [carrier, setCarrier] = useState("");
  const [targetInput, setTargetInput] = useState("");
  const [target, setTarget] = useState<Target | null>(null);
  const [targetError, setTargetError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [order, setOrder] = useState<{ id: string; reference: string | null } | null>(null);
  const [orderFailed, setOrderFailed] = useState(false);
  const [related, setRelated] = useState<string | null>(start.related);
  const [notice, setNotice] = useState<OpenNotice | null>(null);
  const [carriers, setCarriers] = useState<Carrier[]>([]);
  // 2 · what happened
  const [title, setTitleState] = useState("");
  const [text, setTextState] = useState("");
  const [original, setOriginal] = useState<string | null>(null);
  const [incidentDate, setIncidentDate] = useState("");
  const [amount, setAmountState] = useState("");
  const [type, setType] = useState<string | null>(null);
  const [labels, setLabels] = useState<string[]>([]);
  const [missing, setMissing] = useState<Missing[]>([]);
  const [helperRan, setHelperRan] = useState(false);
  const [helperBusy, setHelperBusy] = useState(false);
  const [timeline, setTimeline] = useState<StoryLine[]>([]);
  // 3 · proofs
  const limits = ref?.limits ?? null;
  const proofs = useProofs(limits);
  // 4 · before sending
  const [consent, setConsent] = useState(false);
  // the flow
  const [draftId, setDraftId] = useState<string | null>(start.draft);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [counts, setCounts] = useState<ClaimCounts | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [sent, setSent] = useState<Filed | null>(null);
  const [today] = useState(() => isoToday());

  const loaded = useRef(false);
  const live = useRef(true);
  const resolveSeq = useRef(0);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const direction = directionOf(about);
  const isPrivate = isPrivateTarget(about, companyTarget);
  const privateSet = privateSetOf(about);
  const party = partyOf(about);
  const noteKey = noteKeyOf(about, companyTarget);

  /* ---------- who: confirming a target ---------- */

  const resolve = useCallback(
    async (w: Who, quiet = false): Promise<boolean> => {
      const seq = ++resolveSeq.current;
      setTargetError(null);
      setResolving(true);
      let next: Target | null = null;
      try {
        if (w.about === "store") {
          const value = w.targetInput.trim();
          const r = value ? await lookupStore(value).catch(() => null) : null;
          if (r && !r.link_unresolved) {
            next = {
              api: { type: "profile", value },
              label: r.store?.name ?? r.display,
              carrierCode: null,
              fromOrder: false,
            };
          }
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
            if (phone) {
              next = {
                api: { type: "phone", value: phone.e164 },
                label: maskNational(phone.national),
                carrierCode: w.carrier,
                fromOrder: false,
              };
            }
          }
        } else {
          const phone = parseTunisianPhone(w.targetInput);
          const wallet = w.about === "number" && w.provider !== "phone";
          if (phone) {
            next = {
              api: wallet
                ? { type: "payment_handle", value: phone.e164, provider: w.provider }
                : { type: "phone", value: phone.e164 },
              label: maskNational(phone.national),
              carrierCode: null,
              fromOrder: false,
            };
          }
        }
      } finally {
        if (live.current && seq === resolveSeq.current) setResolving(false);
      }
      if (!live.current || seq !== resolveSeq.current) return false;
      setTarget(next);
      if (!next && !quiet) setTargetError(t("who.notRecognised"));
      return next !== null;
    },
    [t],
  );

  /* ---------- starting from an order ---------- */

  const applyOrderDraft = useCallback((d: OrderDraft, fill: boolean) => {
    const a = aboutOf(d.direction) ?? "store";
    setAbout(a);
    const agent = a === "company" && d.target.type === "phone";
    if (a === "company") {
      setCompanyTargetState(agent ? "agent" : "company");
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
    setTitleState((v) => v || d.title.slice(0, TITLE_MAX));
    setTextState((v) => v || d.text.slice(0, TEXT_MAX));
    setIncidentDate((v) => v || d.incident_date);
    setAmountState((v) => v || d.amount);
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
      setAmountState((v) => v || String(o.total));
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

  // What the flow needs, and where it starts: a draft, an order, or nothing.
  const restoreProofs = proofs.restore;
  const addKeptProofs = proofs.addKept;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    getCarriers(signal).then(
      (list) => {
        if (live.current) setCarriers(list);
      },
      () => undefined,
    );
    getCounts(signal).then(
      (c) => {
        if (!live.current) return;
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
          const a = allowedAbout(data.about, store);
          setAbout(a);
          setProviderState(data.provider);
          setCompanyTargetState(data.companyTarget);
          setCarrier(data.carrier);
          setTargetInput(data.targetInput);
          setTitleState(data.title.slice(0, TITLE_MAX));
          setTextState(data.text.slice(0, TEXT_MAX));
          setOriginal(data.original);
          setIncidentDate(data.incidentDate);
          setAmountState(sanitizeAmount(data.amount));
          setType(data.type);
          setTimeline(data.timeline);
          if (data.related) setRelated(data.related);
          restoreProofs(d.evidence, data.names, data.reviewed);
          // the target is confirmed again (an order's buyer comes back from the order)
          if (data.orderId) await fromOrder(data.orderId, a, false, signal);
          else if (data.targetInput.trim() || (a === "company" && data.carrier))
            await resolve({ ...data, about: a }, true);
        }
      } else if (start.order) {
        await fromOrder(start.order, start.about, true, signal);
      }
      // opened from a purchase of "Mes preuves" (`?proofs=`): its usable files come in at once
      // (the same evidence, no re-upload); a purchase outside names its store by its link
      if (start.proofs) {
        const kept = await keptFilesOf(start.proofs).catch(() => [] as PickableFile[]);
        if (signal.aborted) return;
        if (kept.length) {
          addKeptProofs(kept.map((f) => f.evidence));
          const link = storeLinkOf(kept);
          if (link && start.about === "store") setTargetInput((v) => (v.trim() ? v : link));
        }
      }
      if (!signal.aborted) loaded.current = true;
    };
    void begin();
    return () => controller.abort();
    // once, for the address the flow opened with
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The open-dispute notice follows the target, the day and the order (said, never blocked).
  useEffect(() => {
    // a company report: several may be open at once, nothing to say (cleared with the target)
    if (!target || target.api.type === "carrier") return;
    let current = true;
    const timer = setTimeout(() => {
      openCheck(target.api, incidentDate || null, order?.id ?? null).then(
        (c) => {
          if (current && live.current) {
            setNotice(c.open_dispute ? { dispute: c.open_dispute, duplicate: c.duplicate } : null);
          }
        },
        () => undefined,
      );
    }, NOTICE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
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
    const id = draftId ?? newDraftId();
    if (!draftId) setDraftId(id);
    await saveDraft(id, draftData as unknown as Record<string, unknown>, evidenceIds);
    if (live.current) setSaved(true);
  }, [draftData, draftId, evidenceIds]);

  // Autosave (CLM-2), a moment after the last change; never after sending.
  useEffect(() => {
    if (!loaded.current || sent || !worthKeeping) return;
    const timer = setTimeout(() => {
      saveNow().catch((e: unknown) => {
        if (!live.current) return;
        setSaved(false);
        // Sent or deleted meanwhile: the next change starts a new draft.
        if (toApiError(e).code === "draft_closed") setDraftId(null);
      });
    }, AUTOSAVE_MS);
    return () => clearTimeout(timer);
    // the evidence list is followed through its key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftData, evidenceKey, sent, worthKeeping]);

  /* ---------- what is ready ---------- */

  const reporterRole = store && about === "company" ? "store" : "buyer";
  const claimTypes = useMemo(
    () => claimTypesFor(ref?.claim_types ?? [], direction, reporterRole),
    [ref, direction, reporterRole],
  );
  const chosen = claimTypes.find((ty) => ty.code === type) ?? null;
  const required = chosen?.required_evidence ?? [];
  const minLimit = limits?.claim_min_photos;
  const minPhotos = typeof minLimit === "number" ? minLimit : 1;
  const activeKinds = useMemo(
    () => (ref ? new Set(ref.evidence_kinds.map((k) => k.code)) : undefined),
    [ref],
  );
  const kinds = useMemo(() => ref?.evidence_kinds.map((k) => k.code) ?? [], [ref]);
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
  const uploading = all.some((p) => p.status !== "ready");
  const sendable = canSend(checks) && !blocked && !uploading;
  const numbers = useMemo(() => numbersIn(text), [text]);
  const wanted = wantedRows(
    required,
    RECOMMENDED_KINDS[about],
    ready.map((p) => p.kind),
    activeKinds,
  );
  const checkState = (key: string) => checks.find((c) => c.key === key)?.state;
  const toMask = isPrivate ? 0 : (checks.find((c) => c.key === "masking")?.n ?? 0);
  const days = answerDays(chosen?.response_window_days, limits?.default_response_window_days);

  const carrierName = useCallback(
    (code: string | null) => carriers.find((c) => c.code === code)?.name ?? code ?? "",
    [carriers],
  );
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

  const typeName = chosen ? (lookups.type(chosen.code) ?? chosen.code) : null;
  const facts = previewFacts(
    { amount, incidentDate, typeName },
    {
      amount: t("preview.facts.amount"),
      date: t("preview.facts.date"),
      type: t("preview.facts.type"),
      amountValue: (a) => t("preview.amountValue", { amount: a }),
      day: (d) => format.dateTime(d, FACT_DAY),
    },
  );

  /* ---------- actions: who ---------- */

  const clearTarget = useCallback(() => {
    resolveSeq.current += 1;
    setTarget(null);
    setOrder(null);
    setNotice(null);
    setTargetError(null);
    setResolving(false);
  }, []);

  const chooseAbout = useCallback(
    (a: About) => {
      if (directionOf(a) !== directionOf(about)) setType(null);
      setAbout(a);
      setTargetInput("");
      setCompanyTargetState("company");
      clearTarget();
    },
    [about, clearTarget],
  );

  const setProvider = useCallback(
    (v: NumberProvider) => {
      setProviderState(v);
      clearTarget();
    },
    [clearTarget],
  );

  const setCompanyTarget = useCallback(
    (c: CompanyTarget) => {
      setCompanyTargetState(c);
      clearTarget();
      // the company itself needs nothing typed: it is confirmed at once
      if (c === "company" && carrier) {
        void resolve({ about, provider, companyTarget: c, carrier, targetInput: "" });
      }
    },
    [about, provider, carrier, clearTarget, resolve],
  );

  /** A company picked (a row): the company itself is confirmed at once, an agent waits for its number. */
  const pickCarrier = useCallback(
    (code: string) => {
      setCarrier(code);
      clearTarget();
      if (companyTarget === "company") {
        void resolve({ about, provider, companyTarget, carrier: code, targetInput });
      }
    },
    [about, provider, companyTarget, targetInput, clearTarget, resolve],
  );

  const editTarget = useCallback(
    (value: string) => {
      setTargetInput(value);
      clearTarget();
    },
    [clearTarget],
  );

  const confirmTarget = useCallback(
    (input?: string) =>
      resolve({ about, provider, companyTarget, carrier, targetInput: input ?? targetInput }),
    [about, provider, companyTarget, carrier, targetInput, resolve],
  );

  /* ---------- actions: what happened ---------- */

  const setTitle = useCallback((v: string) => setTitleState(v.slice(0, TITLE_MAX)), []);
  const setText = useCallback((v: string) => setTextState(v.slice(0, TEXT_MAX)), []);
  const setAmount = useCallback((v: string) => setAmountState(sanitizeAmount(v)), []);

  const restoreOriginal = useCallback(() => {
    if (original !== null) setTextState(original);
    setOriginal(null);
  }, [original]);

  const runHelper = useCallback(async () => {
    if (helperBusy) return;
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
    if (!live.current) return;
    setHelperBusy(false);
    if (!out) {
      toast.show(t("story.helperFailed"), "error");
      return;
    }
    if (!title && out.draft.title) setTitleState(out.draft.title.slice(0, TITLE_MAX));
    if (out.draft.text && out.draft.text.trim() !== text.trim()) {
      // the person's own words stay: one tap brings them back
      setOriginal((o) => o ?? text);
      setTextState(out.draft.text.slice(0, TEXT_MAX));
    }
    setLabels(out.draft.label_words_found);
    setMissing(out.missing ?? []);
    setHelperRan(true);
  }, [
    helperBusy,
    text,
    direction,
    type,
    incidentDate,
    amount,
    about,
    carrier,
    ready,
    title,
    toast,
    t,
  ]);

  /* ---------- actions: proofs ---------- */

  /** Picked files: with a wanted row's kinds ("Ajouter"), else as free files (`other`). */
  const addProofs = proofs.add;
  const addFiles = useCallback(
    (assets: readonly PickedAsset[], rowKinds: readonly string[] | null) =>
      addProofs(assets, (mime) => (rowKinds ? kindForFile(rowKinds, mime) : FREE_KIND)),
    [addProofs],
  );

  /**
   * "Depuis mes preuves": files kept in the locker join the proofs (no re-upload); a purchase
   * outside the platform fills the store's link when none is typed yet (still confirmed).
   */
  const takeKept = useCallback(
    (files: readonly PickableFile[]) => {
      addKeptProofs(files.map((f) => f.evidence));
      const link = storeLinkOf(files);
      if (link && about === "store" && !target && !targetInput.trim()) setTargetInput(link);
    },
    [addKeptProofs, about, target, targetInput],
  );

  const changeProofKind = proofs.changeKind;
  const changeKind = useCallback(
    (key: string, kind: string) => {
      void changeProofKind(key, kind).then((ok) => {
        if (!ok && live.current) toast.show(t("proofs.kindFailed"), "error");
      });
    },
    [changeProofKind, toast, t],
  );

  /* ---------- actions: sending, closing ---------- */

  /** Files the claim; the answer (the sent state), or null (the error is in `error`). */
  const send = useCallback(async (): Promise<Filed | null> => {
    if (!target || !sendable || busy || sent) return null;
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
      if (live.current) setSent(out);
      return out;
    } catch (e) {
      if (live.current) {
        const code = toApiError(e).code;
        if (code === "rate_limited") {
          setBlocked(true);
          getCounts().then(
            (c) => {
              if (live.current) setCounts(c);
            },
            () => undefined,
          );
        }
        setError(code && errors.has(code) ? errors(code) : t("failed"));
      }
      return null;
    } finally {
      if (live.current) setBusy(false);
    }
  }, [
    target,
    sendable,
    busy,
    sent,
    title,
    chosen,
    direction,
    incidentDate,
    amount,
    text,
    ready,
    order,
    about,
    store,
    timeline,
    related,
    draftId,
    errors,
    t,
  ]);

  /** "Garder et fermer": the draft is saved now (it stays in Mes litiges). */
  const keepDraft = useCallback(() => saveNow().catch(() => undefined), [saveNow]);

  /** "Supprimer": the draft goes (twice is fine). */
  const dropDraft = useCallback(async () => {
    if (draftId) await deleteDraft(draftId).catch(() => undefined);
  }, [draftId]);

  return {
    store,
    abouts,
    about,
    chooseAbout,
    provider,
    setProvider,
    companyTarget,
    setCompanyTarget,
    carrier,
    pickCarrier,
    carriers,
    targetInput,
    editTarget,
    confirmTarget,
    target,
    targetName,
    targetError,
    resolving,
    clearTarget,
    order,
    orderFailed,
    related,
    notice: target && target.api.type !== "carrier" ? notice : null,
    isPrivate,
    privateSet,
    party,
    noteKey,
    title,
    setTitle,
    text,
    setText,
    original,
    restoreOriginal,
    incidentDate,
    setIncidentDate,
    amount,
    setAmount,
    type,
    setType,
    claimTypes,
    typeName,
    labels,
    missing,
    helperRan,
    helperBusy,
    runHelper,
    numbers,
    timeline,
    setTimeline,
    storyline: about === "company",
    minPhotos,
    limits,
    kinds,
    kindName: (code: string) => lookups.kind(code) ?? code,
    wanted,
    toMask,
    proofs: all,
    refused: proofs.refused,
    addFiles,
    takeKept,
    removeProof: proofs.remove,
    changeKind,
    saveMasks: proofs.saveMasks,
    dismissRefused: proofs.dismissRefused,
    consent,
    setConsent,
    days,
    facts,
    checks,
    checkState,
    okChecks,
    sendable,
    uploading,
    saved,
    busy,
    error,
    counts,
    blocked,
    send,
    sent,
    worthKeeping,
    keepDraft,
    dropDraft,
    today,
  };
}

export type ClaimForm = ReturnType<typeof useClaimForm>;
