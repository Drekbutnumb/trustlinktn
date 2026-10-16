"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui";
import { ApiError } from "@/lib/api";

import { getReportReasons, report, type ReportReason } from "../api";

let reasonsOnce: Promise<ReportReason[]> | null = null;

/** The reasons of `GET /content-reports/reasons` (a lookup table), read once per visit. */
function loadReasons(): Promise<ReportReason[]> {
  reasonsOnce ??= getReportReasons().catch((e: unknown) => {
    reasonsOnce = null;
    throw e;
  });
  return reasonsOnce;
}

/** A reason that needs a few words ("other"): the lookup's own rule, said by the API. */
const NEEDS_NOTE = new Set(["other"]);

/**
 * "Signaler ce produit" / "Signaler" a comment (`POST /content-reports`, `product` or `pcomment`):
 * the reasons of the lookup table, in the reader's language. A product is only queued for the
 * moderators (never hidden by reports); a comment may be hidden until a moderator decides.
 */
export function ReportPicker({
  targetType,
  targetId,
  onDone,
  onCancel,
}: {
  targetType: "product" | "pcomment";
  targetId: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("market.report");
  const locale = useLocale() as "fr" | "ar" | "en";
  const [reasons, setReasons] = useState<ReportReason[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadReasons().then(setReasons, () => setReasons([]));
  }, []);

  const send = async (code: string) => {
    if (busy) return;
    if (NEEDS_NOTE.has(code) && note.trim().length < 3) {
      setPicked(code);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await report(targetType, targetId, code, NEEDS_NOTE.has(code) ? note.trim() : null);
      onDone();
    } catch (e) {
      if (e instanceof ApiError && e.code === "already_reported") onDone();
      else setError(t("failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div role="group" aria-label={t("title")} className="flex flex-col gap-1" data-testid="report">
      <p className="m-0 px-2.5 pt-1 font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
        {t("title")}
      </p>
      {(reasons ?? []).map((r) => (
        <button
          key={r.code}
          type="button"
          role="menuitem"
          disabled={busy}
          onClick={() => void send(r.code)}
          className="min-h-9 rounded-md border-0 bg-transparent px-2.5 py-1.5 text-start text-[13.5px] font-semibold text-text hover:bg-panel2"
        >
          {r.name?.[locale] ?? r.name?.fr ?? r.label}
        </button>
      ))}
      {picked ? (
        <div className="flex flex-col gap-1.5 px-2.5 pb-1">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 300))}
            placeholder={t("note")}
            aria-label={t("note")}
            className="h-9 rounded-md border border-line bg-input px-2 text-[13px] text-text"
          />
          <Button
            size="sm"
            disabled={note.trim().length < 3 || busy}
            onClick={() => void send(picked)}
          >
            {t("send")}
          </Button>
        </div>
      ) : null}
      {error ? (
        <p className="m-0 px-2.5 text-[12.5px] text-red" role="alert">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        onClick={onCancel}
        className="min-h-8 rounded-md border-0 bg-transparent px-2.5 text-start text-[12.5px] font-bold text-muted"
      >
        {t("cancel")}
      </button>
    </div>
  );
}
