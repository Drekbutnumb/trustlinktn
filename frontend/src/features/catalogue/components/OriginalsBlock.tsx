"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { Button, Icon } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { uploadEvidence } from "@/lib/api/uploads";

import { listOriginals, registerOriginal, type Original } from "../api";
import { ORIGINAL_WAITS } from "../tools";

type Phase = "idle" | "sending" | "waiting";

/** What happened to a photo sent in this visit (kept on screen with its local preview). */
interface Sent {
  id: string;
  preview: string;
  seen: number | null;
  error: string | null;
}

/** The anchor other places link to ("Une de vos photos est utilisée ailleurs" in the bell). */
export const ORIGINALS_ANCHOR = "originals";

/**
 * "Mes photos d'origine" (Ma boutique › Produits; holes 2026-10-16, project-context 14): the store
 * registers the photos it took itself. Each one is uploaded as private evidence of kind
 * `original_photo`, processed by the worker (seconds), then registered: the registration date is
 * the proof of who had it first, and how many other stores already showed it is said as a fact.
 * A copy used later by another store is flagged, never blocked.
 */
export function OriginalsBlock() {
  const t = useTranslations("catalogue.originals");
  const errors = useTranslations("errors.codes");
  const format = useFormatter();
  const [rows, setRows] = useState<Original[] | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [sent, setSent] = useState<Sent[]>([]);
  const [round, setRound] = useState(0);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    const c = new AbortController();
    listOriginals(c.signal).then(setRows, () => setRows([]));
    return () => {
      alive.current = false;
      c.abort();
    };
  }, [round]);

  // the local previews are let go when the page goes
  const previews = useRef<string[]>([]);
  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const wordOf = (e: unknown) =>
    e instanceof ApiError && errors.has(e.code as never) ? errors(e.code as never) : t("failed");

  /** Registers the photo, trying again while the worker is still on it (`not_processed`). */
  const register = async (evidenceId: string) => {
    for (let i = 0; ; i += 1) {
      try {
        return await registerOriginal(evidenceId);
      } catch (e) {
        if (!(e instanceof ApiError && e.code === "not_processed") || i >= ORIGINAL_WAITS.length)
          throw e;
        await new Promise((r) => window.setTimeout(r, ORIGINAL_WAITS[i]));
        if (!alive.current) throw e;
      }
    }
  };

  const add = async (file: File) => {
    const preview = URL.createObjectURL(file);
    previews.current.push(preview);
    const local = `local-${Date.now()}`;
    setPhase("sending");
    try {
      const evidence = await uploadEvidence(file, { kind: "original_photo" });
      setPhase("waiting");
      const out = await register(evidence.id);
      setSent((s) => [
        { id: out.original.id, preview, seen: out.seen_on_other_stores, error: null },
        ...s,
      ]);
      setRound((n) => n + 1);
    } catch (e) {
      setSent((s) => [{ id: local, preview, seen: null, error: wordOf(e) }, ...s]);
    } finally {
      setPhase("idle");
    }
  };

  const fresh = new Set(sent.map((s) => s.id));
  return (
    <section
      id={ORIGINALS_ANCHOR}
      className="mt-2 scroll-mt-24 rounded-xl border border-line bg-panel px-[18px] py-4"
      data-testid="originals"
    >
      <div className="mb-1 flex items-center gap-2.5">
        <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-(--tint)" />
        <h2 className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase">
          {t("k")}
        </h2>
        <span aria-hidden className="h-px flex-1 bg-linear-to-r from-line to-transparent" />
      </div>
      <p className="m-0 max-w-[760px] text-[13px] leading-normal text-muted">{t("lead")}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button asChild size="sm" variant="secondary" data-testid="original-add">
          <label className="cursor-pointer">
            <Icon name="plus" size={13} /> {t("add")}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              disabled={phase !== "idle"}
              data-testid="original-input"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void add(file);
              }}
            />
          </label>
        </Button>
        {phase !== "idle" ? (
          <span role="status" className="text-[12.5px] text-muted">
            {t(phase)}
          </span>
        ) : null}
      </div>
      {sent.length ? (
        <ul className="m-0 mt-3 flex list-none flex-wrap gap-3 p-0">
          {sent.map((s) => (
            <li
              key={s.id}
              className="flex w-[260px] items-center gap-2.5 rounded-lg border border-line2 bg-bg p-2 text-[12.5px]"
              data-testid="original-sent"
            >
              {/* the photo just chosen, from this device (never a public link) */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={s.preview}
                alt=""
                className="size-12 shrink-0 rounded-md border border-line object-cover"
              />
              <span className="min-w-0 flex-1">
                {s.error ? (
                  <span role="alert" className="text-red-text">
                    {s.error}
                  </span>
                ) : (
                  <>
                    <strong className="block">{t("done")}</strong>
                    <span className={s.seen ? "text-warn-text" : "text-muted"}>
                      {t("seen", { n: s.seen ?? 0 })}
                    </span>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {rows && rows.length === 0 && sent.length === 0 ? (
        <p className="m-0 mt-3 text-[12.5px] text-muted">{t("none")}</p>
      ) : null}
      {rows && rows.some((r) => !fresh.has(r.id)) ? (
        <ul className="m-0 mt-3 list-none divide-y divide-line2 p-0 text-[12.5px]">
          {rows
            .filter((r) => !fresh.has(r.id))
            .map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-1.5" data-testid="original-row">
                <Icon name="picture" size={14} className="text-muted" />
                <span className="flex-1">
                  {t("row", {
                    date: format.dateTime(new Date(r.registered_at), {
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                    }),
                  })}
                </span>
                {r.width && r.height ? (
                  <span className="font-mono text-[11.5px] text-muted">
                    {t("size", { w: r.width, h: r.height })}
                  </span>
                ) : null}
              </li>
            ))}
        </ul>
      ) : null}
    </section>
  );
}
