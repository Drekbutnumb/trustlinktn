"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useRef, useState } from "react";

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
import { Link } from "@/i18n";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { pickableFiles, type PickableFile } from "../api";
import { PICK_MAX } from "../data";
import { pickerGroups, purchaseName, togglePick } from "../rules";
import { FileFacts, FileThumb, useKindName } from "./parts";

export interface ProofPickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The files picked (the same evidence: pass their `evidence.id`, no re-upload). */
  onPick: (files: PickableFile[]) => void;
  /** Only these evidence kinds (Vérifier's proof of purchase: `rating_proof_kinds`). */
  kinds?: readonly string[];
  /** Only pictures. */
  images?: boolean;
  /** At most this many at once (1: one file, as a proof of purchase). */
  max?: number;
  /** The claim's order: its purchase comes first. */
  orderId?: string | null;
  /** Evidence ids already in the form (not offered again). */
  exclude?: readonly string[];
}

/**
 * "Depuis mes preuves" (no drawing; the look of the other windows): the files of the locker a
 * claim may still take, grouped by purchase, the claim's order first. The same files are sent
 * (no re-upload); once part of a claim a file is no longer offered.
 */
export function ProofPicker({
  open,
  onOpenChange,
  onPick,
  kinds,
  images = false,
  max = PICK_MAX,
  orderId = null,
  exclude = [],
}: ProofPickerProps) {
  const t = useTranslations("proofs.picker");
  const format = useFormatter();
  const kindName = useKindName();
  const titleId = useId();
  const [files, setFiles] = useState<PickableFile[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [round, setRound] = useState(0);
  const kindsKey = (kinds ?? []).join(",");

  useEffect(() => {
    if (!open) return;
    const c = new AbortController();
    pickableFiles({ kinds: kindsKey ? kindsKey.split(",") : undefined, images }, c.signal).then(
      (list) => {
        setFiles(list);
        setFailed(false);
      },
      () => {
        if (!c.signal.aborted) setFailed(true);
      },
    );
    return () => c.abort();
  }, [open, kindsKey, images, round]);

  const offered = useMemo(
    () => (files ?? []).filter((f) => !exclude.includes(f.evidence.id)),
    [files, exclude],
  );
  const groups = useMemo(() => pickerGroups(offered, orderId), [offered, orderId]);

  const close = (next: boolean) => {
    if (!next) {
      setPicked([]);
      setFiles(null);
    }
    onOpenChange(next);
  };

  const confirm = () => {
    const chosen = offered.filter((f) => picked.includes(f.id));
    if (!chosen.length) return;
    onPick(chosen);
    close(false);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent size="lg" closeLabel={t("close")} data-testid="proof-picker">
        <DialogHeader>
          <DialogTitle id={titleId}>{t("title")}</DialogTitle>
          <DialogDescription>{t("lead")}</DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-4">
          {failed ? (
            <div className="flex items-center gap-3 text-[13.5px] text-muted" role="alert">
              {t("failed")}
              <Button size="sm" variant="outline" onClick={() => setRound((n) => n + 1)}>
                {t("retry")}
              </Button>
            </div>
          ) : files === null ? (
            <span className="flex items-center gap-2 text-[13.5px] text-muted">
              <Spinner /> {t("loading")}
            </span>
          ) : groups.length === 0 ? (
            <div
              className="rounded-lg border border-dashed border-line-hi px-4 py-6 text-center text-[13.5px] text-muted"
              data-testid="proof-picker-empty"
            >
              <p className="m-0">{t("empty")}</p>
              <Link
                href={ROUTES.proofs}
                className="mt-2 inline-block font-bold text-text hover:underline"
              >
                {t("openLocker")} ›
              </Link>
            </div>
          ) : (
            groups.map((g) => {
              const p = g.files[0].purchase;
              return (
                <section key={g.purchaseId} className="flex flex-col gap-2">
                  <h3 className="m-0 flex flex-wrap items-baseline gap-x-2 text-[13.5px] font-bold">
                    {purchaseName(p)}
                    <span className="font-mono text-[11.5px] font-normal text-faint">
                      {p.order ? p.order.reference : null}
                      {p.order && p.purchased_on ? " · " : null}
                      {p.purchased_on
                        ? format.dateTime(new Date(`${p.purchased_on}T12:00:00`), {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })
                        : null}
                    </span>
                  </h3>
                  <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5 p-0">
                    {g.files.map((f) => {
                      const on = picked.includes(f.id);
                      const name = kindName(f.evidence.kind);
                      return (
                        <li key={f.id}>
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={on}
                            aria-label={t("pickAria", { name })}
                            onClick={() =>
                              setPicked((x) =>
                                max === 1 ? (on ? [] : [f.id]) : togglePick(x, f.id, max),
                              )
                            }
                            className={cn(
                              "flex w-full flex-col overflow-hidden rounded-lg border bg-panel text-start",
                              on
                                ? "border-text shadow-[0_0_0_1px_var(--text)]"
                                : "border-line hover:border-line-hi",
                            )}
                            data-testid="proof-pick"
                          >
                            <span className="relative">
                              <FileThumb file={f} className="h-[88px] w-full" />
                              <span
                                aria-hidden
                                className={cn(
                                  "absolute end-1.5 top-1.5 grid size-[22px] place-items-center rounded-xs",
                                  on ? "bg-text text-bg" : "bg-black/60 text-on-photo",
                                )}
                              >
                                {on ? <Icon name="check" size={12} strokeWidth={3} /> : null}
                              </span>
                            </span>
                            <span className="flex flex-col gap-1 px-2.5 pt-1.5 pb-2.5">
                              <span className="truncate text-[12.5px] font-bold">{name}</span>
                              <FileFacts file={f} />
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })
          )}
        </DialogBody>
        <DialogFooter>
          <Button onClick={confirm} disabled={picked.length === 0} data-testid="proof-picker-add">
            {t("add", { n: picked.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The "Depuis mes preuves" button and its window, for a form that takes evidence. */
export function FromLocker({
  label,
  className,
  autoPurchaseId = null,
  ...picker
}: Omit<ProofPickerProps, "open" | "onOpenChange"> & {
  label?: string;
  className?: string;
  /** Opened from a purchase of the locker: its usable files are taken at once (once). */
  autoPurchaseId?: string | null;
}) {
  const t = useTranslations("proofs.picker");
  const [open, setOpen] = useState(false);
  const took = useRef(false);
  const onPick = picker.onPick;

  useEffect(() => {
    if (!autoPurchaseId || took.current) return;
    let live = true;
    pickableFiles({}).then(
      (list) => {
        if (!live || took.current) return;
        took.current = true;
        const mine = list.filter((f) => f.purchase.id === autoPurchaseId);
        if (mine.length) onPick(mine.slice(0, picker.max ?? PICK_MAX));
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
    // once, for the purchase the form opened with
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPurchaseId]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex h-9 items-center gap-2 rounded-md border border-line-hi bg-transparent px-3 text-[13px] font-bold text-text hover:bg-panel2",
          className,
        )}
        data-testid="from-locker"
      >
        <Icon name="bookmark" size={14} strokeWidth={2.2} />
        {label ?? t("button")}
      </button>
      <ProofPicker {...picker} open={open} onOpenChange={setOpen} />
    </>
  );
}
