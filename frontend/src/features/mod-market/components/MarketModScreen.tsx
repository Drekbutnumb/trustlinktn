"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";

import { Button, Icon, Kbd, useMediaQuery } from "@/components/ui";
import { isStaff, ModerationFrame } from "@/features/shell";
import { useRouter } from "@/i18n";
import { useMe } from "@/lib/api";
import { moderationHref } from "@/lib/routes";

import { listReports, listToReview, type MarketReport, type ReviewPage } from "../api";
import {
  POLL_MS,
  SUMMARY_LIMIT,
  caseKey,
  countBy,
  filterOf,
  partOf,
  statusOf,
  targetOf,
} from "../data";
import { ProductsPart } from "./ProductsPart";
import { ReportsPart, type OpenCounts } from "./ReportsPart";
import { ShortcutsDialog } from "./ShortcutsDialog";

/** A wide screen shows the list and the case side by side; a phone shows one, then the other. */
const WIDE = "(min-width: 1024px)";

/**
 * Moderation › Marché (no drawing: built like "Ma boutique" and Messages so it belongs): two parts,
 * the reports on products and comments under a product, and the products of a sensitive category
 * waiting for a first look. The URL keeps the part, the filters and the opened case
 * (`?part=products&id=…`, `?t=pcomment&id=…`), so a link opens the same case.
 */
export function MarketModScreen() {
  const t = useTranslations("modMarket");
  const params = useSearchParams();
  const router = useRouter();
  const wide = useMediaQuery(WIDE);
  const part = partOf(params.get("part"));
  const status = statusOf(params.get("status"));
  const filter = filterOf(params.get("type"));
  const id = params.get("id");
  const target = targetOf(params.get("t"));
  const openKey = part === "reports" && id && target ? caseKey(target, id) : null;
  const openId = part === "products" ? id : null;

  const [summaryRound, setSummaryRound] = useState(0);
  const [listRound, setListRound] = useState(0);
  const [help, setHelp] = useState(false);
  const { me } = useMe();
  // asked once the frame knows a moderator is signed in (never before the session is back)
  const summary = useSummary(summaryRound, isStaff(me?.role));

  const setQuery = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === "") next.delete(k);
        else next.set(k, v);
      }
      const qs = next.toString();
      const base = moderationHref("market");
      router.replace(qs ? `${base}?${qs}` : base, { scroll: false });
    },
    [params, router],
  );
  const reloadSummary = useCallback(() => setSummaryRound((n) => n + 1), []);
  const refresh = () => {
    setSummaryRound((n) => n + 1);
    setListRound((n) => n + 1);
  };

  const subs = [
    { id: "reports", label: t("parts.reports"), count: summary.open?.counts.all },
    { id: "products", label: t("parts.products"), count: summary.review?.total },
  ];

  return (
    <ModerationFrame
      section="market"
      subs={subs}
      sub={part}
      onSub={(next) =>
        setQuery({
          part: next === "reports" ? null : next,
          id: null,
          t: null,
          status: null,
          type: null,
        })
      }
      actions={
        <span className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={refresh}
            aria-keyshortcuts="."
            data-testid="mod-market-refresh"
          >
            <Icon name="refresh" size={14} />
            {t("refresh")}
            <Kbd className="ms-1 px-1 py-0 text-[10px]">.</Kbd>
          </Button>
          <Button
            variant="subtle"
            size="sm"
            onClick={() => setHelp(true)}
            aria-keyshortcuts="?"
            data-testid="mod-market-keys"
          >
            {t("keysButton")}
            <Kbd className="ms-1 px-1 py-0 text-[10px]">?</Kbd>
          </Button>
        </span>
      }
    >
      <div data-testid="mod-market" data-part={part}>
        {part === "reports" ? (
          <ReportsPart
            status={status}
            filter={filter}
            openKey={openKey}
            wide={wide}
            counts={summary.open?.counts ?? null}
            round={listRound}
            onOpenKey={(key) => {
              const [tt, tid] = key ? key.split(":") : [null, null];
              setQuery({ t: tt ?? null, id: tid ?? null });
            }}
            onQuery={setQuery}
            onChanged={reloadSummary}
            onHelp={() => setHelp(true)}
          />
        ) : (
          <ProductsPart
            page={summary.review}
            error={summary.reviewError}
            openId={openId}
            wide={wide}
            onOpenId={(pid) => setQuery({ id: pid })}
            onChanged={reloadSummary}
            onHelp={() => setHelp(true)}
          />
        )}
      </div>
      <ShortcutsDialog open={help} onClose={() => setHelp(false)} />
    </ModerationFrame>
  );
}

/**
 * What waits, for the part buttons and the type chips: the open reports (one page of the largest
 * size; `more` when there are others) and the products to check (with the queue's `total`). Asked
 * again after each decision and now and then while the tab is in view.
 */
function useSummary(round: number, enabled: boolean) {
  const [open, setOpen] = useState<{ items: MarketReport[]; more: boolean } | null>(null);
  const [review, setReview] = useState<ReviewPage | null>(null);
  const [reviewError, setReviewError] = useState<unknown>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const c = new AbortController();
    listReports({ status: "open", limit: SUMMARY_LIMIT }, c.signal).then(
      (p) => setOpen({ items: p.items, more: !!p.next_cursor }),
      () => undefined,
    );
    listToReview(c.signal).then(
      (page) => {
        setReview(page);
        setReviewError(null);
      },
      (e: unknown) => {
        if (!c.signal.aborted) setReviewError(e);
      },
    );
    return () => c.abort();
  }, [round, tick, enabled]);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setTick((n) => n + 1);
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, []);
  const counts = useMemo<OpenCounts | null>(() => {
    if (!open) return null;
    const by = countBy(open.items, (r) => r.target_type);
    return {
      all: open.items.length,
      product: by.product ?? 0,
      pcomment: by.pcomment ?? 0,
      more: open.more,
    };
  }, [open]);
  return { open: open ? { counts: counts! } : null, review, reviewError };
}
