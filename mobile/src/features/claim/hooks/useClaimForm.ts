/**
 * The claim window's state and actions (frontend/src/features/claim/components/ClaimWindow.tsx), for
 * the phone's four screens: who it is about, what happened (with the helper), the proofs (uploaded
 * from the camera or the gallery, with progress; the zones the automatic check proposes), the draft
 * kept on the account while writing, and filing. Same calls (`../web/api`), same rules (`../web/rules`).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useToast } from "@/components/ui";
import {
  checkEvidenceFile,
  fileMime,
  lookupStore,
  toApiError,
  toUploadSource,
  uploadEvidence,
  useReference,
  type components,
  type PickedAsset,
} from "@/lib/api";
import { useTranslations } from "@/lib/i18n";

import {
  aboutsFor,
  draftData,
  evidenceKindFor,
  isoToday,
  masksPending,
  needsPicture,
  newDraftId,
  parsePhone,
  proofFromEvidence,
  readDraft,
  sanitizeAmount,
  TEXT_MAX,
  TITLE_MAX,
  withMasks,
  type Pending,
  type Proof,
} from "../data";
import { evidenceViewUrl } from "../api";
import {
  fileClaim,
  getCarriers,
  getDraft,
  helper,
  maskSuggestions,
  openCheck,
  saveDraft,
  setMasks,
  type TargetIn,
} from "../web/api";
import { canSend, checklist, directionOf, numbersIn, type About } from "../web/rules";

export type Carrier = components["schemas"]["CarrierOut"];
export type ClaimType = components["schemas"]["ClaimTypeRef"];

export interface Target {
  api: TargetIn;
  label: string;
}

export interface OpenNotice {
  caseNumber: string;
  claimId: string;
}

export interface UseClaimFormOptions {
  verifiedStore: boolean;
  /** `?about=` (the website's claim window reads it too). */
  startAbout: string | null;
  /** `?draft=<id>`: a draft to resume (Mes litiges links to it). */
  resumeId: string | null;
}

const AUTOSAVE_MS = 1500;
const MASK_POLL_MS = 2500;
const MASK_POLL_TRIES = 4;

export function useClaimForm({ verifiedStore, startAbout, resumeId }: UseClaimFormOptions) {
  const t = useTranslations("claim");
  const errors = useTranslations("errors.codes");
  const toast = useToast();
  const { data: reference } = useReference();

  const abouts = useMemo(() => aboutsFor(verifiedStore), [verifiedStore]);
  const firstAbout: About = abouts.includes(startAbout as About) ? (startAbout as About) : "store";

  const [about, setAbout] = useState<About>(firstAbout);
  const [targetInput, setTargetInput] = useState("");
  const [target, setTarget] = useState<Target | null>(null);
  const [targetError, setTargetError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [openNotice, setOpenNotice] = useState<OpenNotice | null>(null);
  const [carriers, setCarriers] = useState<Carrier[]>([]);
  const [title, setTitleState] = useState("");
  const [text, setTextState] = useState("");
  const [incidentDate, setIncidentDate] = useState("");
  const [amount, setAmountState] = useState("");
  const [type, setType] = useState<string | null>(null);
  const [labels, setLabels] = useState<string[]>([]);
  const [missing, setMissing] = useState<string[]>([]);
  const [helperBusy, setHelperBusy] = useState(false);
  const [proofs, setProofs] = useState<Proof[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [draftId, setDraftId] = useState<string | null>(resumeId);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [today] = useState(() => isoToday());

  const loaded = useRef(false);
  const live = useRef(true);
  const resolveSeq = useRef(0);
  const carriersRef = useRef<Carrier[]>([]);
  const dateRef = useRef("");

  useEffect(() => {
    dateRef.current = incidentDate;
  }, [incidentDate]);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const errorText = useCallback(
    (code: string, fallback: string) => (code && errors.has(code) ? errors(code) : fallback),
    [errors],
  );

  /* ---- who it is about ---- */

  const resolveTarget = useCallback(
    async (a: About, input: string): Promise<boolean> => {
      const seq = ++resolveSeq.current;
      setTargetError(null);
      setTarget(null);
      setOpenNotice(null);
      const value = input.trim();
      if (!value) return false;
      setResolving(true);
      let next: Target | null = null;
      try {
        if (a === "store") {
          const r = await lookupStore(value).catch(() => null);
          if (r && !r.link_unresolved) {
            next = { api: { type: "profile", value }, label: r.store?.name ?? r.display };
          }
        } else if (a === "company") {
          const list = carriersRef.current.length
            ? carriersRef.current
            : await getCarriers().catch(() => [] as Carrier[]);
          const c = list.find((x) => x.code === value);
          if (c) next = { api: { type: "carrier", value: c.code }, label: c.name };
        } else {
          const phone = parsePhone(value);
          if (phone) next = { api: { type: "phone", value: phone.e164 }, label: phone.display };
        }
      } finally {
        if (live.current && seq === resolveSeq.current) setResolving(false);
      }
      if (!live.current || seq !== resolveSeq.current) return false;
      if (!next) {
        setTargetError(t("who.notRecognised"));
        return false;
      }
      setTarget(next);
      // Another open dispute with them is said, never blocking (another order, another day).
      const check = await openCheck(next.api, dateRef.current || null).catch(() => null);
      if (live.current && seq === resolveSeq.current && check?.open_dispute) {
        setOpenNotice({
          caseNumber: check.open_dispute.case_number ?? "",
          claimId: check.open_dispute.claim_id,
        });
      }
      return true;
    },
    [t],
  );

  const chooseAbout = useCallback(
    (a: About) => {
      resolveSeq.current += 1;
      if (directionOf(a) !== directionOf(about)) setType(null);
      setAbout(a);
      setTarget(null);
      setTargetInput("");
      setTargetError(null);
      setOpenNotice(null);
      setResolving(false);
    },
    [about],
  );

  const editTarget = useCallback((value: string) => {
    resolveSeq.current += 1;
    setTargetInput(value);
    setTarget(null);
    setTargetError(null);
    setOpenNotice(null);
    setResolving(false);
  }, []);

  /* ---- the zones to mask, and a draft's files shown again ---- */

  const pollMasks = useCallback(async (evidenceId: string) => {
    for (let attempt = 0; attempt < MASK_POLL_TRIES; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, MASK_POLL_MS));
      if (!live.current) return;
      const s = await maskSuggestions(evidenceId).catch(() => null);
      if (!live.current || !s) return;
      if (s.suggestions.length > 0) {
        const boxes = s.suggestions.map(({ x, y, w, h }) => ({ x, y, w, h }));
        setProofs((prev) =>
          prev.map((p) => (p.id === evidenceId ? { ...p, toMask: true, boxes } : p)),
        );
        return;
      }
      // Still being processed: ask again a moment later (the website asks once).
      if (s.processing_status !== "pending" && s.processing_status !== "processing") return;
    }
  }, []);

  /**
   * A draft's pictures: the view link for the thumbnail and the full view, and the masks the
   * account keeps (masked by me, or the zones proposed). The website's window starts its files over.
   */
  const restorePictures = useCallback(
    async (evidence: { id: string; mime: string; viewable?: boolean }[], signal: AbortSignal) => {
      await Promise.all(
        evidence.filter(needsPicture).map(async (ev) => {
          const [view, masks] = await Promise.all([
            evidenceViewUrl(ev.id, signal).catch(() => null),
            maskSuggestions(ev.id).catch(() => null),
          ]);
          if (!live.current || signal.aborted) return;
          setProofs((prev) =>
            prev.map((p) => (p.id === ev.id ? withMasks({ ...p, uri: view ?? p.uri }, masks) : p)),
          );
          if (masksPending(masks)) void pollMasks(ev.id);
        }),
      );
    },
    [pollMasks],
  );

  /* ---- the lists, and a draft to resume ---- */

  useEffect(() => {
    const controller = new AbortController();
    getCarriers(controller.signal).then(
      (list) => {
        carriersRef.current = list;
        if (live.current) setCarriers(list);
      },
      () => undefined,
    );
    if (resumeId) {
      getDraft(resumeId, controller.signal).then(
        (d) => {
          if (!live.current) return;
          if (d) {
            const f = readDraft(d.data, verifiedStore);
            setAbout(f.about);
            setTitleState(f.title);
            setTextState(f.text);
            setIncidentDate(f.incidentDate);
            setAmountState(f.amount);
            setTargetInput(f.targetInput);
            // The phone keeps the draft's files too (the website's window starts them over).
            setProofs(d.evidence.map((ev) => proofFromEvidence(ev)));
            void restorePictures(d.evidence, controller.signal);
            if (f.targetInput) void resolveTarget(f.about, f.targetInput);
          }
          loaded.current = true;
        },
        () => undefined,
      );
    } else loaded.current = true;
    return () => controller.abort();
    // The draft is read once per opening (as the website reads `?draft=` once).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeId]);

  /* ---- autosave on the account, a moment after the last change (CLM-2) ---- */

  useEffect(() => {
    if (!loaded.current || (!title && !text && !targetInput)) return;
    const timer = setTimeout(() => {
      const id = draftId ?? newDraftId();
      if (!draftId) setDraftId(id);
      saveDraft(
        id,
        draftData({ about, title, text, incidentDate, amount, targetInput }),
        proofs.map((p) => p.id),
      ).then(
        () => {
          if (live.current) setSaved(true);
        },
        (e: unknown) => {
          if (!live.current) return;
          setSaved(false);
          // Sent or deleted meanwhile: the next change starts a new draft.
          if (toApiError(e).code === "draft_closed") setDraftId(null);
        },
      );
    }, AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [about, title, text, incidentDate, amount, targetInput, proofs, draftId]);

  /* ---- what happened ---- */

  const setTitle = useCallback((v: string) => setTitleState(v.slice(0, TITLE_MAX)), []);
  const setText = useCallback((v: string) => setTextState(v.slice(0, TEXT_MAX)), []);
  const setAmount = useCallback((v: string) => setAmountState(sanitizeAmount(v)), []);

  const direction = directionOf(about);
  const claimTypes = useMemo(
    () => (reference?.claim_types ?? []).filter((ty) => ty.direction === direction),
    [reference, direction],
  );
  const required = claimTypes.find((ty) => ty.code === type)?.required_evidence ?? [];
  const limits = (reference?.limits ?? {}) as Record<string, unknown>;
  const minPhotos = typeof limits.claim_min_photos === "number" ? limits.claim_min_photos : 1;

  const runHelper = useCallback(async () => {
    if (helperBusy) return;
    setHelperBusy(true);
    const out = await helper({
      story: text,
      direction,
      type,
      incident_date: incidentDate || null,
      amount: amount || null,
      evidence_kinds: proofs.map((p) => p.kind),
      photos: proofs.filter((p) => p.image).length,
    }).catch(() => null);
    if (!live.current) return;
    setHelperBusy(false);
    if (!out) return;
    if (!title && out.draft.title) setTitleState(out.draft.title.slice(0, TITLE_MAX));
    if (out.draft.text) setTextState(out.draft.text.slice(0, TEXT_MAX));
    setLabels(out.draft.label_words_found);
    setMissing((out.missing ?? []).map((m) => m.code));
  }, [helperBusy, text, direction, type, incidentDate, amount, proofs, title]);

  /* ---- the proofs ---- */

  const addAssets = useCallback(
    async (assets: PickedAsset[]) => {
      for (const asset of assets) {
        const key = `${asset.uri}#${Date.now()}`;
        const name = asset.fileName ?? asset.uri.split("/").pop() ?? "file";
        setPending((prev) => [
          ...prev,
          { key, uri: asset.uri, name, image: asset.type !== "video", ratio: 0 },
        ]);
        try {
          const file = await toUploadSource(asset);
          const refused = checkEvidenceFile(file, reference?.limits);
          if (refused) throw refused;
          const mime = fileMime(file);
          const ev = await uploadEvidence(file, {
            kind: evidenceKindFor(mime),
            mime,
            onProgress: (p) => {
              if (live.current) {
                setPending((prev) =>
                  prev.map((x) => (x.key === key ? { ...x, ratio: p.ratio } : x)),
                );
              }
            },
          });
          if (!live.current) return;
          const image = mime.startsWith("image/");
          setProofs((prev) => [
            ...prev,
            {
              id: ev.id,
              kind: ev.kind,
              image,
              toMask: false,
              masked: false,
              name,
              mime,
              boxes: [],
              uri: asset.uri,
              width: asset.width,
              height: asset.height,
            },
          ]);
          // The automatic check proposes zones (a number, a face) once the file is processed.
          if (image) void pollMasks(ev.id);
        } catch (e) {
          if (live.current) toast.show(errorText(toApiError(e).code, t("proofs.failed")), "error");
        } finally {
          if (live.current) setPending((prev) => prev.filter((x) => x.key !== key));
        }
      }
    },
    [reference, pollMasks, toast, errorText, t],
  );

  const removeProof = useCallback((id: string) => {
    setProofs((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const maskProof = useCallback(
    async (id: string) => {
      const proof = proofs.find((p) => p.id === id);
      if (!proof) return;
      await setMasks(id, proof.boxes).catch(() => undefined);
      if (live.current)
        setProofs((prev) => prev.map((x) => (x.id === id ? { ...x, masked: true } : x)));
    },
    [proofs],
  );

  /* ---- the checklist, and filing ---- */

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
  const ready = canSend(checks) && pending.length === 0;
  const numbers = useMemo(() => numbersIn(text), [text]);

  /** Files the claim; the new dispute's id, or null (the error is in `error`). */
  const send = useCallback(async (): Promise<string | null> => {
    if (!target || !ready || busy) return null;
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
        as_store: about === "company" && verifiedStore,
        draft_id: draftId,
      });
      return out.id;
    } catch (e) {
      if (live.current) {
        setError(errorText(toApiError(e).code, t("failed")));
        setBusy(false);
      }
      return null;
    }
  }, [
    target,
    ready,
    busy,
    title,
    type,
    direction,
    incidentDate,
    amount,
    text,
    proofs,
    about,
    verifiedStore,
    draftId,
    errorText,
    t,
  ]);

  /** A fresh window after a claim was sent (the tab stays mounted). */
  const reset = useCallback(() => {
    resolveSeq.current += 1;
    loaded.current = true;
    setAbout(firstAbout);
    setTargetInput("");
    setTarget(null);
    setTargetError(null);
    setOpenNotice(null);
    setTitleState("");
    setTextState("");
    setIncidentDate("");
    setAmountState("");
    setType(null);
    setLabels([]);
    setMissing([]);
    setProofs([]);
    setPending([]);
    setDraftId(null);
    setSaved(false);
    setBusy(false);
    setError(null);
  }, [firstAbout]);

  return {
    abouts,
    about,
    chooseAbout,
    targetInput,
    editTarget,
    target,
    targetError,
    resolving,
    resolveTarget: (input?: string) => resolveTarget(about, input ?? targetInput),
    openNotice,
    carriers,
    title,
    setTitle,
    text,
    setText,
    incidentDate,
    setIncidentDate,
    amount,
    setAmount,
    type,
    setType,
    claimTypes,
    labels,
    missing,
    numbers,
    helperBusy,
    runHelper,
    minPhotos,
    proofs,
    pending,
    addAssets,
    removeProof,
    maskProof,
    checks,
    ready,
    saved,
    busy,
    error,
    send,
    reset,
    today,
  };
}

export type ClaimForm = ReturnType<typeof useClaimForm>;
