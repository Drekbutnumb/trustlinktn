/**
 * The proofs of the claim flow (the website's `hooks/useProofs.ts`, on the phone): uploads from the
 * camera or the gallery with their progress (each with its kind), removal, a new kind (the file is
 * sent again with it, its masks carried over), the proposed zones once the image is read, the
 * reporter's masks, and a draft's proofs shown again. A refused file is named with its reason.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import {
  checkEvidenceFile,
  fileMime,
  toApiError,
  toUploadSource,
  uploadEvidence,
  type components,
  type PickedAsset,
  type ReferenceLimits,
} from "@/lib/api";

import { evidenceViewUrl, fileFrom } from "../api";
import {
  needsPicture,
  newDraftId,
  proofsFromDraft,
  stillReading,
  withSuggestions,
  type Proof,
} from "../data";
import { maskSuggestions, setMasks } from "../web/api";
import { refusalOf, type Box, type Refusal } from "../web/rules";

type Evidence = components["schemas"]["EvidenceOut"];

/** A file that was not added, and why ("x n'a pas été ajoutée : format / taille"). */
export interface RefusedFile {
  key: string;
  name: string;
  refusal: Refusal;
}

const POLLS = 8;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function useProofs(limits: ReferenceLimits | null | undefined) {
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
      if (!s || !alive.current) return;
      setProofs((prev) =>
        prev.map((p) => (p.key === key && p.id === id ? withSuggestions(p, s) : p)),
      );
      if (!stillReading(s.processing_status)) return;
    }
  }, []);

  const refuse = useCallback((name: string, error: unknown) => {
    const e = toApiError(error);
    setRefused((prev) => [
      ...prev,
      { key: newDraftId(), name, refusal: refusalOf(e.code, e.details) },
    ]);
  }, []);

  /** Adds picked files, each sent with the kind `kindFor` picks for its type. */
  const add = useCallback(
    async (assets: readonly PickedAsset[], kindFor: (mime: string) => string) => {
      for (const asset of assets) {
        const name = asset.fileName ?? asset.uri.split("/").pop() ?? "capture";
        let file;
        try {
          file = await toUploadSource(asset);
        } catch (error) {
          if (alive.current) refuse(name, error);
          continue;
        }
        const early = checkEvidenceFile(file, limits);
        if (early) {
          if (alive.current) refuse(name, early);
          continue;
        }
        const mime = fileMime(file);
        const kind = kindFor(mime);
        const key = newDraftId();
        const image = mime.startsWith("image/");
        if (!alive.current) return;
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
            ratio: 0,
            uri: asset.uri,
            local: true,
            width: asset.width || undefined,
            height: asset.height || undefined,
            suggestions: [],
            boxes: [],
            processing: "pending",
          },
        ]);
        try {
          const ev = await uploadEvidence(file, {
            kind,
            mime,
            onProgress: (p) => {
              if (alive.current) patch(key, { ratio: p.ratio });
            },
          });
          if (!alive.current) return;
          patch(key, { id: ev.id, kind: ev.kind, status: "ready", ratio: 1 });
          if (image) void watch(key, ev.id);
        } catch (error) {
          if (!alive.current) return;
          setProofs((prev) => prev.filter((p) => p.key !== key));
          refuse(name, error);
        }
      }
    },
    [limits, patch, refuse, watch],
  );

  const remove = useCallback((key: string) => {
    setProofs((prev) => prev.filter((p) => p.key !== key));
  }, []);

  /**
   * Another kind for a proof: the file goes again with that kind (an evidence keeps the kind it
   * was sent with), the masks drawn on it follow. Resolves false when it could not be sent.
   */
  const changeKind = useCallback(
    async (key: string, kind: string): Promise<boolean> => {
      const p = current.current.find((x) => x.key === key);
      if (!p || p.status !== "ready" || p.kind === kind) return true;
      patch(key, { status: "uploading", kind, ratio: 0 });
      try {
        // A proof resumed from a draft: its file comes back from storage first.
        const uri = p.local && p.uri ? p.uri : await evidenceViewUrl(p.id);
        if (!uri) throw new Error("no view link");
        const file = await fileFrom(uri, p.name || "capture", p.mime);
        const ev = await uploadEvidence(file, {
          kind,
          mime: p.mime,
          onProgress: (progress) => {
            if (alive.current) patch(key, { ratio: progress.ratio });
          },
        });
        if (p.boxes.length > 0) await setMasks(ev.id, p.boxes).catch(() => undefined);
        if (!alive.current) return true;
        patch(key, { id: ev.id, kind: ev.kind, status: "ready", ratio: 1 });
        if (p.image) void watch(key, ev.id);
        return true;
      } catch {
        if (alive.current) patch(key, { status: "ready", kind: p.kind, ratio: 1 });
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
      if (!alive.current) return;
      patch(key, { boxes: out.boxes.map(({ x, y, w, h }) => ({ x, y, w, h })), masked: true });
    },
    [patch],
  );

  /**
   * A draft's proofs, back in the list (their names and the masking already done), with their
   * pictures from a view link (the website shows an icon until its file is in memory).
   */
  const restore = useCallback(
    (evidence: readonly Evidence[], names: Record<string, string>, reviewed: readonly string[]) => {
      setProofs(proofsFromDraft(evidence, names, reviewed));
      for (const ev of evidence) {
        if (!ev.mime.startsWith("image/")) continue;
        if (needsPicture(ev)) {
          evidenceViewUrl(ev.id).then(
            (uri) => {
              if (alive.current && uri) patch(ev.id, { uri });
            },
            () => undefined,
          );
        }
        void watch(ev.id, ev.id);
      }
    },
    [patch, watch],
  );

  /**
   * Files kept in "Mes preuves" join the proofs as they are (the same evidence, no re-upload; the
   * website's `addKept`); one already in the list is not added twice. Their pictures come from a
   * view link, their proposed zones as for any image.
   */
  const addKept = useCallback(
    (evidence: readonly Evidence[], names: Record<string, string> = {}) => {
      const known = new Set(current.current.map((p) => p.id));
      const fresh = evidence.filter((ev) => !known.has(ev.id));
      if (!fresh.length) return;
      setProofs((prev) => [
        ...prev,
        ...proofsFromDraft(
          fresh.filter((ev) => !prev.some((p) => p.id === ev.id)),
          names,
          [],
        ),
      ]);
      for (const ev of fresh) {
        if (!ev.mime.startsWith("image/")) continue;
        if (needsPicture(ev)) {
          evidenceViewUrl(ev.id).then(
            (uri) => {
              if (alive.current && uri) patch(ev.id, { uri });
            },
            () => undefined,
          );
        }
        void watch(ev.id, ev.id);
      }
    },
    [patch, watch],
  );

  const dismissRefused = useCallback((key: string) => {
    setRefused((prev) => prev.filter((r) => r.key !== key));
  }, []);

  return { proofs, refused, add, addKept, remove, changeKind, saveMasks, restore, dismissRefused };
}

export type ProofsApi = ReturnType<typeof useProofs>;
