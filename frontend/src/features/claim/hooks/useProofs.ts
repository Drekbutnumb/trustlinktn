"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { toApiError, type components } from "@/lib/api";
import {
  checkEvidenceFile,
  fileMime,
  uploadEvidence,
  type ReferenceLimits,
} from "@/lib/api/uploads";

import { maskSuggestions, setMasks, viewEvidence, type SuggestedMask } from "../api";
import { refusalOf, type Box, type ProofState, type Refusal } from "../rules";

type Evidence = components["schemas"]["EvidenceOut"];

/** One proof of the window: uploading, then ready (with its proposed zones and saved masks). */
export interface Proof extends ProofState {
  /** Local key (the evidence id changes when the kind is changed: the file is sent again). */
  key: string;
  name: string;
  mime: string;
  status: "uploading" | "ready";
  /** The file, kept in memory to send it again with another kind. */
  file: Blob | null;
  /** A local link to the picture while the file is in memory (revoked when it goes). */
  preview: string | null;
  /** Zones the automatic check proposes (faces, lines with a number). */
  suggestions: SuggestedMask[];
  /** The zones the reporter keeps hidden (saved on the evidence). */
  boxes: Box[];
  processing: string;
}

/** A file that was not added, and why ("x n'a pas été ajoutée : format / taille"). */
export interface RefusedFile {
  key: string;
  name: string;
  refusal: Refusal;
}

const POLLS = 8;

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

/**
 * The proofs of the claim window: uploads (each with its kind), removal, a new kind (the file is
 * sent again with it, its masks carried over), the proposed zones once the image is read, and the
 * reporter's masks. A refused file is named with its reason.
 */
export function useProofs(limits: ReferenceLimits | null) {
  const [proofs, setProofs] = useState<Proof[]>([]);
  const [refused, setRefused] = useState<RefusedFile[]>([]);
  const current = useRef<Proof[]>([]);
  const alive = useRef(true);

  useEffect(() => {
    current.current = proofs;
  }, [proofs]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      for (const p of current.current) if (p.preview) URL.revokeObjectURL(p.preview);
    };
  }, []);

  const patch = useCallback((key: string, change: Partial<Proof>) => {
    setProofs((prev) => prev.map((p) => (p.key === key ? { ...p, ...change } : p)));
  }, []);

  /** Asks for the proposed zones until the image is read (a few seconds after the upload). */
  const watch = useCallback(async (key: string, id: string) => {
    for (let i = 0; i < POLLS && alive.current; i++) {
      await wait(i === 0 ? 1200 : 2000);
      if (!alive.current) return;
      const s = await maskSuggestions(id).catch(() => null);
      if (!s) return;
      setProofs((prev) =>
        prev.map((p) =>
          p.key === key && p.id === id
            ? {
                ...p,
                suggestions: s.suggestions,
                boxes: s.boxes,
                processing: s.processing_status,
                toMask: s.suggestions.length > 0,
              }
            : p,
        ),
      );
      if (s.processing_status !== "pending") return;
    }
  }, []);

  const refuse = useCallback((name: string, error: unknown) => {
    const e = toApiError(error);
    setRefused((prev) => [
      ...prev,
      { key: crypto.randomUUID(), name, refusal: refusalOf(e.code, e.details) },
    ]);
  }, []);

  /** Adds files, each sent with the kind `kindFor` picks for its type. */
  const add = useCallback(
    async (files: readonly File[], kindFor: (mime: string) => string) => {
      for (const file of files) {
        const name = file.name || "capture";
        const early = checkEvidenceFile(file, limits);
        if (early) {
          refuse(name, early);
          continue;
        }
        const mime = fileMime(file);
        const kind = kindFor(mime);
        const key = crypto.randomUUID();
        const image = mime.startsWith("image/");
        setProofs((prev) => [
          ...prev,
          {
            key,
            id: "",
            kind,
            name,
            mime,
            image,
            toMask: false,
            masked: false,
            status: "uploading",
            file,
            preview: image ? URL.createObjectURL(file) : null,
            suggestions: [],
            boxes: [],
            processing: "pending",
          },
        ]);
        try {
          const ev = await uploadEvidence(file, { kind, mime });
          patch(key, { id: ev.id, kind: ev.kind, status: "ready" });
          if (image) void watch(key, ev.id);
        } catch (error) {
          setProofs((prev) => {
            const gone = prev.find((p) => p.key === key);
            if (gone?.preview) URL.revokeObjectURL(gone.preview);
            return prev.filter((p) => p.key !== key);
          });
          refuse(name, error);
        }
      }
    },
    [limits, patch, refuse, watch],
  );

  const remove = useCallback((key: string) => {
    setProofs((prev) => {
      const gone = prev.find((p) => p.key === key);
      if (gone?.preview) URL.revokeObjectURL(gone.preview);
      return prev.filter((p) => p.key !== key);
    });
  }, []);

  /**
   * Another kind for a proof: the file goes again with that kind (an evidence keeps the kind it
   * was sent with), the masks drawn on it follow. Resolves false when it could not be sent.
   */
  const changeKind = useCallback(
    async (key: string, kind: string): Promise<boolean> => {
      const p = current.current.find((x) => x.key === key);
      if (!p || p.status !== "ready" || p.kind === kind) return true;
      patch(key, { status: "uploading", kind });
      try {
        let source = p.file;
        if (!source) {
          // A proof resumed from a draft: its file comes back from storage first.
          const view = await viewEvidence(p.id);
          const response = await fetch(view.url);
          if (!response.ok) throw new Error(`file not readable (${response.status})`);
          source = await response.blob();
        }
        const ev = await uploadEvidence(source, { kind, mime: p.mime });
        if (p.boxes.length > 0) await setMasks(ev.id, p.boxes).catch(() => undefined);
        patch(key, {
          id: ev.id,
          kind: ev.kind,
          status: "ready",
          file: source,
          preview: p.preview ?? (p.image ? URL.createObjectURL(source) : null),
        });
        if (p.image) void watch(key, ev.id);
        return true;
      } catch {
        patch(key, { status: "ready", kind: p.kind });
        return false;
      }
    },
    [patch, watch],
  );

  /** "Terminé": the zones kept hidden on this proof (a moderator still checks them). */
  const saveMasks = useCallback(
    async (key: string, boxes: Box[]) => {
      const p = current.current.find((x) => x.key === key);
      if (!p?.id) return;
      const out = await setMasks(p.id, boxes);
      patch(key, { boxes: out.boxes, masked: true });
    },
    [patch],
  );

  /** A draft's proofs, back in the list (their names and the masking already done). */
  const restore = useCallback(
    (evidence: readonly Evidence[], names: Record<string, string>, reviewed: readonly string[]) => {
      setProofs(
        evidence.map((ev) => ({
          key: ev.id,
          id: ev.id,
          kind: ev.kind,
          name: names[ev.id] ?? "",
          mime: ev.mime,
          image: ev.mime.startsWith("image/"),
          toMask: false,
          masked: reviewed.includes(ev.id),
          status: "ready" as const,
          file: null,
          preview: null,
          suggestions: [],
          boxes: [],
          processing: ev.processing_status,
        })),
      );
      for (const ev of evidence) if (ev.mime.startsWith("image/")) void watch(ev.id, ev.id);
    },
    [watch],
  );

  /**
   * Files kept in "Mes preuves" join the proofs as they are (the same evidence, no re-upload);
   * one already in the list is not added twice.
   */
  const addKept = useCallback(
    (evidence: readonly Evidence[], names: Record<string, string> = {}) => {
      const known = new Set(current.current.map((p) => p.id));
      const fresh = evidence.filter((ev) => !known.has(ev.id));
      if (!fresh.length) return;
      setProofs((prev) => [
        ...prev,
        ...fresh
          .filter((ev) => !prev.some((p) => p.id === ev.id))
          .map((ev) => ({
            key: ev.id,
            id: ev.id,
            kind: ev.kind,
            name: names[ev.id] ?? "",
            mime: ev.mime,
            image: ev.mime.startsWith("image/"),
            toMask: false,
            masked: false,
            status: "ready" as const,
            file: null,
            preview: null,
            suggestions: [],
            boxes: [],
            processing: ev.processing_status,
          })),
      ]);
      for (const ev of fresh) if (ev.mime.startsWith("image/")) void watch(ev.id, ev.id);
    },
    [watch],
  );

  const dismissRefused = useCallback((key: string) => {
    setRefused((prev) => prev.filter((r) => r.key !== key));
  }, []);

  return { proofs, refused, add, addKept, remove, changeKind, saveMasks, restore, dismissRefused };
}

export type ProofsApi = ReturnType<typeof useProofs>;
