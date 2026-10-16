"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useId, useMemo, useRef, useState } from "react";

import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Icon,
  Spinner,
} from "@/components/ui";
import { ApiError, toApiError, useReference } from "@/lib/api";
import { EVIDENCE_ACCEPT, checkEvidenceFile, uploadEvidence } from "@/lib/api/uploads";
import { cn } from "@/lib/utils";

import { createPurchase, keepFiles, type Purchase, type Side } from "../api";
import { FIRST_KINDS, KEEP_ERRORS, type KeepError } from "../data";
import { useKindName } from "./parts";
import { useProofsReference } from "../hooks/useProofsReference";

/** Where the files go: a purchase of the locker, an order of the account, or a new purchase. */
export type KeepTarget =
  { purchaseId: string } | { orderId: string; side: Side } | { outside: true };

interface Sent {
  key: string;
  name: string;
  kind: string;
  status: "sending" | "ready" | "failed";
  evidenceId: string | null;
  error: string | null;
}

const FIELD =
  "h-11 w-full rounded-md border border-line bg-input px-3 text-[14px] text-text placeholder:text-faint";

/**
 * "Ajouter un achat" / "Ajouter des fichiers" / "Garder une preuve" (no drawing; the look of the
 * other windows): files uploaded with their kind (the reference's kinds, the usual ones first),
 * and for a purchase outside the store link, the day, what was bought and a private note. Each
 * file is sent at once (one evidence each), then kept with one call.
 */
export function KeepDialog({
  open,
  onOpenChange,
  target,
  onKept,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: KeepTarget;
  onKept: (purchase: Purchase) => void;
}) {
  const t = useTranslations("proofs.keep");
  const errorWords = useTranslations("errors.codes");
  const format = useFormatter();
  const reference = useReference();
  const ref = useProofsReference();
  const kindName = useKindName();
  const titleId = useId();
  const input = useRef<HTMLInputElement>(null);
  const outside = "outside" in target;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Tunis" });

  const kinds = useMemo(() => {
    const all = ref?.kinds ?? [...FIRST_KINDS];
    const first = FIRST_KINDS.filter((k) => all.includes(k));
    return [...first, ...all.filter((k) => !first.includes(k as never))];
  }, [ref]);
  const [kind, setKind] = useState<string | null>(null);
  const chosen = kind && kinds.includes(kind) ? kind : kinds[0];
  const [sent, setSent] = useState<Sent[]>([]);
  const [store, setStore] = useState("");
  const [day, setDay] = useState(today);
  const [label, setLabel] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setKind(null);
    setSent([]);
    setStore("");
    setDay(today);
    setLabel("");
    setNote("");
    setSaving(false);
    setError(null);
  };

  const words = (code: string) =>
    (KEEP_ERRORS as readonly string[]).includes(code)
      ? t(`errors.${code as KeepError}`)
      : errorWords.has(code as never)
        ? errorWords(code as never)
        : t("errors.generic");

  const add = async (files: File[]) => {
    for (const file of files) {
      const key = crypto.randomUUID();
      const early = checkEvidenceFile(file, reference.data?.limits);
      if (early) {
        setSent((s) => [
          ...s,
          {
            key,
            name: file.name,
            kind: chosen,
            status: "failed",
            evidenceId: null,
            error: words(early.code),
          },
        ]);
        continue;
      }
      setSent((s) => [
        ...s,
        { key, name: file.name, kind: chosen, status: "sending", evidenceId: null, error: null },
      ]);
      try {
        const ev = await uploadEvidence(file, { kind: chosen });
        setSent((s) =>
          s.map((x) => (x.key === key ? { ...x, status: "ready", evidenceId: ev.id } : x)),
        );
      } catch (e) {
        const code = toApiError(e).code;
        setSent((s) =>
          s.map((x) => (x.key === key ? { ...x, status: "failed", error: words(code) } : x)),
        );
      }
    }
  };

  const ready = sent.filter((s) => s.status === "ready" && s.evidenceId).map((s) => s.evidenceId!);
  const sending = sent.some((s) => s.status === "sending");
  const canSave = outside
    ? (store.trim() !== "" || label.trim() !== "") && !sending
    : ready.length > 0 && !sending;

  const save = async () => {
    if (!canSave || saving) return;
    setSaving(true);
    setError(null);
    try {
      const purchase =
        "purchaseId" in target
          ? await keepFiles(target.purchaseId, ready)
          : "orderId" in target
            ? await createPurchase({
                order_id: target.orderId,
                side: target.side,
                evidence_ids: ready,
              })
            : await createPurchase({
                side: "buyer",
                store_url: store.trim() || null,
                purchased_on: day || null,
                label: label.trim() || null,
                note: note.trim() || null,
                evidence_ids: ready,
              });
      onKept(purchase);
      reset();
      onOpenChange(false);
    } catch (e) {
      setError(words(e instanceof ApiError ? e.code : "network_error"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent size="md" closeLabel={t("close")} data-testid="keep-window">
        <DialogHeader>
          <DialogTitle id={titleId}>
            {t(outside ? "titleNew" : "orderId" in target ? "titleOrder" : "titleFiles")}
          </DialogTitle>
          <DialogDescription>{t("lead")}</DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-4">
          {outside ? (
            <div className="grid grid-cols-2 gap-3 max-[560px]:grid-cols-1">
              <label className="col-span-full flex flex-col gap-1.5">
                <span className="text-[13px] font-bold">{t("store")}</span>
                <input
                  value={store}
                  onChange={(e) => setStore(e.target.value)}
                  placeholder={t("storePh")}
                  inputMode="url"
                  maxLength={500}
                  className={cn(FIELD, "font-mono")}
                  data-testid="keep-store"
                />
                <span className="text-[12px] text-faint">{t("storeHint")}</span>
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-bold">{t("label")}</span>
                <input
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder={t("labelPh")}
                  maxLength={ref?.label_max_chars ?? 120}
                  className={FIELD}
                  data-testid="keep-label"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-bold">{t("day")}</span>
                <input
                  type="date"
                  value={day}
                  max={today}
                  onChange={(e) => setDay(e.target.value)}
                  className={FIELD}
                  data-testid="keep-day"
                />
              </label>
              <label className="col-span-full flex flex-col gap-1.5">
                <span className="text-[13px] font-bold">{t("note")}</span>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={ref?.note_max_chars ?? 1000}
                  rows={2}
                  className="w-full rounded-md border border-line bg-input px-3 py-2 text-[14px] text-text"
                />
              </label>
            </div>
          ) : null}

          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-2 p-0 text-[13px] font-bold">{t("kindK")}</legend>
            <div role="radiogroup" aria-label={t("kindK")} className="flex flex-wrap gap-1.5">
              {kinds.map((code) => (
                <button
                  key={code}
                  type="button"
                  role="radio"
                  aria-checked={code === chosen}
                  onClick={() => setKind(code)}
                  className={cn(
                    "h-8 rounded-full border px-3 text-[12.5px] font-bold",
                    code === chosen
                      ? "border-text bg-text text-bg"
                      : "border-line bg-transparent text-text hover:bg-panel2",
                  )}
                >
                  {kindName(code)}
                </button>
              ))}
            </div>
            <input
              ref={input}
              type="file"
              multiple
              accept={EVIDENCE_ACCEPT}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              data-testid="keep-file"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                if (files.length) void add(files);
              }}
            />
            <button
              type="button"
              onClick={() => input.current?.click()}
              className="mt-2.5 flex min-h-[56px] w-full items-center justify-center gap-2.5 rounded-xl border border-dashed border-line-hi px-3 text-[13.5px] font-bold text-muted hover:bg-panel2 hover:text-text"
            >
              <Icon name="plus" size={16} strokeWidth={2.4} />
              {t("drop")}
              <span className="font-normal text-faint">{t("dropHint")}</span>
            </button>
          </fieldset>

          {sent.length ? (
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0" data-testid="keep-files">
              {sent.map((s) => (
                <li
                  key={s.key}
                  className="flex items-center gap-2.5 rounded-md border border-line px-3 py-2 text-[13px]"
                >
                  {s.status === "sending" ? (
                    <Spinner />
                  ) : (
                    <Icon
                      name={s.status === "ready" ? "check" : "alert"}
                      size={14}
                      strokeWidth={2.6}
                      className={s.status === "ready" ? "text-green" : "text-red-text"}
                    />
                  )}
                  <span className="min-w-0 flex-1 truncate font-mono" title={s.name}>
                    {s.name}
                  </span>
                  <span className="text-[12px] text-muted">
                    {s.error ?? (s.status === "sending" ? t("uploading") : kindName(s.kind))}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSent((all) => all.filter((x) => x.key !== s.key))}
                    aria-label={t("removeAria", { name: s.name })}
                    className="grid size-7 place-items-center rounded-sm text-muted hover:bg-panel2 hover:text-text"
                  >
                    <Icon name="close" size={12} strokeWidth={2.6} />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          {outside && !store.trim() && !label.trim() ? (
            <p className="m-0 text-[12px] text-faint">{t("needOne")}</p>
          ) : null}
          {ref ? (
            <p className="m-0 text-[12px] text-faint">
              {t("limit", { n: format.number(ref.files_per_purchase) })}
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="m-0 text-[13.5px] text-red-text" data-testid="keep-error">
              {error}
            </p>
          ) : null}
        </DialogBody>
        <DialogFooter>
          <Button
            onClick={() => void save()}
            disabled={!canSave}
            loading={saving}
            data-testid="keep-save"
          >
            {saving ? t("saving") : t("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
