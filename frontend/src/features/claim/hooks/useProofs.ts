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
import {
  duplicateOf,
  refusalOf,
  showsNoProduct,
  type Box,
  type ProofState,
  type Refusal,
} from "../rules";

type Evidence = components["schemas"]["EvidenceOut"];

export interface Proof extends ProofState {
  key: string;
  name: string;
  mime: string;
  status: "uploading" | "ready";
  file: Blob | null;
  preview: string | null;
  suggestions: SuggestedMask[];
  boxes: Box[];
  processing: string;
  looksLike?: string | null;
  kindKept?: boolean;
}

export interface RefusedFile {
  key: string;
  name: string;
  refusal: Refusal;
}

const POLLS = 30;

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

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
                looksLike: s.looks_like ?? null,
                toMask: s.suggestions.length > 0,
              }
            : p,
        ),
      );
      if (
        showsNoProduct({
          kind: current.current.find((p) => p.key === key)?.kind ?? "",
          looksLike: s.looks_like,
        })
      ) {
        setProofs((prev) => {
          const gone = prev.find((p) => p.key === key);
          if (gone?.preview) URL.revokeObjectURL(gone.preview);
          return prev.filter((p) => p.key !== key);
        });
        const name = current.current.find((p) => p.key === key)?.name ?? "capture";
        setRefused((prev) => [
          ...prev,
          { key: crypto.randomUUID(), name, refusal: { reason: "noProduct" } },
        ]);
        return;
      }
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
          const of = duplicateOf(current.current, ev.same_as_id, key);
          if (of !== null) {
            setProofs((prev) => {
              const gone = prev.find((p) => p.key === key);
              if (gone?.preview) URL.revokeObjectURL(gone.preview);
              return prev.filter((p) => p.key !== key);
            });
            setRefused((prev) => [
              ...prev,
              { key: crypto.randomUUID(), name, refusal: { reason: "duplicate", of } },
            ]);
            continue;
          }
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

  const changeKind = useCallback(
    async (key: string, kind: string): Promise<boolean> => {
      const p = current.current.find((x) => x.key === key);
      if (!p || p.status !== "ready" || p.kind === kind) return true;
      patch(key, { status: "uploading", kind });
      try {
        let source = p.file;
        if (!source) {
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

  const saveMasks = useCallback(
    async (key: string, boxes: Box[]) => {
      const p = current.current.find((x) => x.key === key);
      if (!p?.id) return;
      const out = await setMasks(p.id, boxes);
      patch(key, { boxes: out.boxes, masked: true });
    },
    [patch],
  );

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

  const keepKind = useCallback((key: string) => patch(key, { kindKept: true }), [patch]);

  return {
    proofs,
    refused,
    add,
    addKept,
    remove,
    changeKind,
    keepKind,
    saveMasks,
    restore,
    dismissRefused,
  };
}

export type ProofsApi = ReturnType<typeof useProofs>;
