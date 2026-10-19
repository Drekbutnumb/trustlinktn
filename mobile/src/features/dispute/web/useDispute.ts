// SYNCED FROM frontend/src/features/dispute/useDispute.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
"use client";

import { useCallback, useEffect, useState } from "react";

import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";

import {
  getClaim,
  getOtherDisputes,
  getProofUrl,
  getPublicDispute,
  type ClaimDetail,
  type PublicCard,
  type PublicThread,
} from "./api";
import { maskedCopyOpens } from "./rules";

/** A claim's uuid (the parties' link) or a public case number (`TL-2026-0143`). */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface DisputeData {
  /** The parties' thread (originals), when the reader is a party. */
  claim: ClaimDetail | null;
  /** The public thread, when the dispute is public. */
  pub: PublicThread | null;
  /** The same store's (or company's) other public disputes. */
  others: PublicCard[];
  /** Evidence id → a short-lived link to the original, or to its masked copy. */
  proofUrls: Record<string, string>;
}

export type DisputeState =
  | { status: "loading" }
  | { status: "notFound" }
  | { status: "signIn" }
  | { status: "error" }
  | { status: "ready"; data: DisputeData };

async function proofLinks(claim: ClaimDetail | null, signal: AbortSignal) {
  const wanted = (claim?.entries ?? []).flatMap((e) =>
    e.evidence
      .filter((ev) => ev.viewable || maskedCopyOpens(ev))
      .map((ev) => ({ id: ev.id, variant: ev.viewable ? undefined : ("redacted" as const) })),
  );
  const links = await Promise.allSettled(
    wanted.map(({ id, variant }) => getProofUrl(id, signal, variant)),
  );
  const out: Record<string, string> = {};
  links.forEach((r, i) => {
    if (r.status === "fulfilled") out[wanted[i].id] = r.value;
  });
  return out;
}

async function load(id: string, signedIn: boolean, signal: AbortSignal): Promise<DisputeData> {
  let claim: ClaimDetail | null = null;
  let pub: PublicThread | null = null;
  if (UUID.test(id)) {
    claim = await getClaim(id, signal);
    if (claim.case_number)
      pub = await getPublicDispute(claim.case_number, signal).catch(() => null);
  } else {
    pub = await getPublicDispute(id, signal);
    if (signedIn && pub.claim_id) claim = await getClaim(pub.claim_id, signal).catch(() => null);
  }
  const [others, proofUrls] = await Promise.all([
    pub
      ? getOtherDisputes(pub.respondent, signal)
          .then((cards) => cards.filter((c) => c.case_number !== pub?.case_number))
          .catch(() => [])
      : Promise.resolve([]),
    proofLinks(claim, signal),
  ]);
  return { claim, pub, others, proofUrls };
}

/**
 * Loads one dispute once the session is known (a party reading the public link gets its role and
 * the originals), and reloads after each action.
 */
export function useDispute(id: string): { state: DisputeState; reload: () => void } {
  const auth = useAuth();
  const [state, setState] = useState<DisputeState>({ status: "loading" });
  const [round, setRound] = useState(0);
  const reload = useCallback(() => setRound((n) => n + 1), []);

  useEffect(() => {
    if (auth.isRestoring) return;
    const controller = new AbortController();
    load(id, auth.isSignedIn, controller.signal).then(
      (data) => setState({ status: "ready", data }),
      (error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) setState({ status: "signIn" });
        else if (error instanceof ApiError && (error.status === 404 || error.status === 403))
          setState({ status: "notFound" });
        else setState({ status: "error" });
      },
    );
    return () => controller.abort();
  }, [id, auth.isRestoring, auth.isSignedIn, round]);

  return { state, reload };
}
