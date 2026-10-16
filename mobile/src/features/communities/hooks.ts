/**
 * The communities' composer helpers on the phone (website `post/hooks.ts`, which reads next-intl and
 * so can't be synced): the live rule check (debounced, as the API asks), the posting limits, the
 * community reference (report reasons, file limits) read once, and the report reasons in the app's
 * language. Shared by the composer sheet, the reply sheet, the edit sheets and the cards' menus.
 */
import { useCallback, useEffect, useMemo, useState } from "react";

import { useMe } from "@/lib/api";
import { useLocale, useTranslations } from "@/lib/i18n";

import {
  checkText,
  getCommunityReference,
  getPostingLimits,
  type CommunityReference,
  type PostingLimits,
  type TextCheck,
} from "./api";
import { REPORT_REASONS } from "./post/rules";

/** How long typing must pause before the live check runs (it is rate-limited server-side). */
const CHECK_DELAY_MS = 700;
/** Shorter texts are not checked (nothing to find yet). */
const CHECK_MIN_CHARS = 6;

/** The verdict of `POST /content-check` for `text`, once typing paused; null before / when short. */
export function useTextCheck(text: string, enabled = true): TextCheck | null {
  const { isSignedIn } = useMe();
  const wanted = enabled && isSignedIn ? text.trim() : "";
  const [state, setState] = useState<{ text: string; out: TextCheck } | null>(null);
  useEffect(() => {
    if (wanted.length < CHECK_MIN_CHARS) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      checkText(wanted, controller.signal).then(
        (out) => setState({ text: wanted, out }),
        () => undefined,
      );
    }, CHECK_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [wanted]);
  return state && state.text === wanted && wanted.length >= CHECK_MIN_CHARS ? state.out : null;
}

/** `GET /me/posting-limits` while `open` (read again by `refresh` after sending). */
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

/** The community reference (null while loading, or when the module is off). */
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

/**
 * "Signaler": the reasons of the lookup table in the app's language; the app's own words while the
 * reference is not there.
 */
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
