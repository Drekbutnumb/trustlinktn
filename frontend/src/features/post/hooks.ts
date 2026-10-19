"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useMe } from "@/lib/api";

import {
  checkText,
  getCommunityReference,
  getPostingLimits,
  type CommunityReference,
  type PostingLimits,
  type TextCheck,
} from "./api";
import { REPORT_REASONS } from "./rules";

const CHECK_DELAY_MS = 700;
const CHECK_MIN_CHARS = 6;

export function useTextCheck(text: string, enabled = true): TextCheck | null {
  const { isSignedIn } = useMe();
  const wanted = enabled && isSignedIn ? text.trim() : "";
  const [state, setState] = useState<{ text: string; out: TextCheck } | null>(null);
  useEffect(() => {
    if (wanted.length < CHECK_MIN_CHARS) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      checkText(wanted, controller.signal).then(
        (out) => setState({ text: wanted, out }),
        () => undefined,
      );
    }, CHECK_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [wanted]);
  return state && state.text === wanted && wanted.length >= CHECK_MIN_CHARS ? state.out : null;
}

export function usePostingLimits(open: boolean): {
  limits: PostingLimits | null;
  refresh: () => void;
} {
  const { isSignedIn } = useMe();
  const [limits, setLimits] = useState<PostingLimits | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!open || !isSignedIn) return;
    const controller = new AbortController();
    getPostingLimits(controller.signal).then(setLimits, () => undefined);
    return () => controller.abort();
  }, [open, isSignedIn, round]);
  const refresh = useCallback(() => setRound((n) => n + 1), []);
  return { limits: open && isSignedIn ? limits : null, refresh };
}

export function useCommunityReference(): CommunityReference | null {
  const [ref, setRef] = useState<CommunityReference | null>(null);
  useEffect(() => {
    let live = true;
    void getCommunityReference().then((r) => {
      if (live) setRef(r);
    });
    return () => {
      live = false;
    };
  }, []);
  return ref;
}

export function useReportReasons(): { code: string; label: string }[] {
  const ref = useCommunityReference();
  const locale = useLocale() as "fr" | "ar" | "en";
  const t = useTranslations("post.comment.reasons");
  return useMemo(() => {
    if (ref && ref.report_reasons.length > 0) {
      return ref.report_reasons.map((r) => ({
        code: r.code,
        label: r.name?.[locale] ?? (t.has(r.code as never) ? t(r.code as never) : r.label),
      }));
    }
    return REPORT_REASONS.map((code) => ({ code, label: t(code) }));
  }, [ref, locale, t]);
}
