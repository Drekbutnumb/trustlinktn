"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button, Icon } from "@/components/ui";
import type { Tier } from "@/lib/api";
import { tierLook } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import {
  cardImage,
  createCard,
  getStoreSettings,
  revokeCard,
  type Reputation,
  type TrustCard,
} from "../api";
import { CARD_FORMATS, type CardFormat } from "../data";

type Facts = {
  orders?: { finished_total: number };
  as_pictured?: { yes: number; answered: number };
  reply_hours?: number | null;
};

/**
 * Réputation › Carte (drawing dashboard-desktop, sub card; holes 2026-10-16): the trust card's live
 * preview in its three formats (the bio card, the square post, the vertical story: the same facts
 * everywhere), "Créer ma carte" (an active card also lists the store in the communities'
 * suggestions and search), "Copier le lien", the image of the chosen format, "Retirer" (asked
 * first: the link stops working). The card shows facts kept by TrustLinkTN, never a score.
 */
export function TrustCardBlock({
  rep,
  onChange,
}: {
  rep: Reputation | null;
  onChange: () => void;
}) {
  const t = useTranslations("dashboard.reputation");
  const tc = useTranslations("dashboard.reputation.card");
  const tiers = useTranslations("tiers");
  const format = useFormatter();
  const [fmt, setFmt] = useState<CardFormat>("card");
  const [store, setStore] = useState<{ name: string; native: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [say, setSay] = useState<string | null>(null);
  useEffect(() => {
    const c = new AbortController();
    getStoreSettings(c.signal).then(
      (s) => setStore({ name: s.name, native: s.verification_kind === "native" }),
      () => undefined,
    );
    return () => c.abort();
  }, []);

  const card = ((rep?.cards ?? []) as TrustCard[])[0] ?? null;
  const shape = CARD_FORMATS.find((f) => f.key === fmt) ?? CARD_FORMATS[0];
  const raw = rep?.public?.tier;
  const code = (typeof raw === "string" ? raw : (raw as { code?: string } | null)?.code) as
    Tier | undefined;
  const f = (rep?.public?.facts ?? {}) as Facts;
  const facts = [
    { v: String(f.orders?.finished_total ?? 0), k: t("facts.finished") },
    {
      v: f.as_pictured?.answered
        ? t("facts.outOf", { yes: f.as_pictured.yes, all: f.as_pictured.answered })
        : "—",
      k: t("facts.pictured"),
    },
    {
      v: f.reply_hours != null ? t("facts.hours", { h: Math.round(f.reply_hours) }) : "—",
      k: t("facts.replies"),
    },
  ];
  const link = card ? card.url.replace(/^https?:\/\//, "") : tc("noLink");

  const act = async (work: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    setSay(null);
    try {
      await work();
      if (done) setSay(done);
    } catch {
      setSay(tc("failed"));
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    if (!card) return;
    const blob = await cardImage(card.slug, shape.image);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `trustlinktn-${card.slug}-${shape.key}.png`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section
      className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-[26px] max-[1000px]:grid-cols-1"
      data-testid="reputation-cards"
    >
      <div className="flex flex-col items-center gap-4 rounded-xl border border-line2 bg-input px-5 py-[30px]">
        <div
          role="group"
          aria-label={tc("formatsAria")}
          className="inline-flex rounded-md border border-line p-[3px]"
        >
          {CARD_FORMATS.map((x) => (
            <button
              key={x.key}
              type="button"
              aria-pressed={fmt === x.key}
              onClick={() => setFmt(x.key)}
              className={cn(
                "h-8 rounded-sm border-0 px-3 text-[13px] font-bold",
                fmt === x.key ? "bg-panel2 text-text" : "bg-transparent text-muted",
              )}
              data-testid={`card-format-${x.key}`}
            >
              {tc(`formats.${x.key}`)}
            </button>
          ))}
        </div>
        <div
          className="flex max-w-full flex-col overflow-hidden rounded-lg border border-line-hi bg-panel px-5 pt-[18px] pb-3.5 shadow-[var(--shadow-md),inset_3px_0_0_var(--red)]"
          style={{ width: shape.w, height: shape.h }}
          data-testid="card-preview"
          data-format={shape.key}
        >
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden
              className="grid size-11 shrink-0 place-items-center rounded-tile bg-avatar font-display text-[15px] font-bold text-avatar-text"
            >
              {(store?.name ?? "").slice(0, 2).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-[16px] font-bold">
                <span className="truncate">{store?.name ?? ""}</span>
                <Icon
                  name="verify"
                  size={13}
                  strokeWidth={2.4}
                  className="shrink-0 text-red-text"
                />
              </span>
              <span className="block text-[12px] text-muted">
                {store?.native ? tc("tagNative") : tc("tagSocial")}
              </span>
            </span>
            <Icon name="grid" size={34} strokeWidth={1.5} className="shrink-0 text-text" />
          </div>
          <div className={fmt === "card" ? "mt-3.5" : "mt-[26px]"}>
            {code ? (
              <span
                className="inline-block -rotate-3 rounded-xs border-2 border-current px-2 py-0.5 font-mono text-[11px] font-bold tracking-[0.08em] uppercase"
                style={{ color: `var(${tierLook(code).color})` }}
              >
                {tiers(`${code}.label` as "resolved.label")}
              </span>
            ) : null}
          </div>
          <dl
            className={cn(
              "m-0 grid",
              fmt === "story" ? "mt-6 grid-cols-1 gap-4" : "grid-cols-3 gap-2",
              fmt === "card" ? "mt-3.5" : fmt === "post" ? "mt-6" : "",
            )}
          >
            {facts.map((x) => (
              <div key={x.k}>
                <dd className="m-0 font-display text-[20px] font-bold">{x.v}</dd>
                <dt className="text-[11px] leading-[1.3] text-muted">{x.k}</dt>
              </div>
            ))}
          </dl>
          <p className="m-0 mt-auto truncate pt-3 font-mono text-[10.5px] text-faint">
            {tc("footer", {
              link,
              date: format.dateTime(new Date(), { day: "2-digit", month: "2-digit" }),
            })}
          </p>
        </div>
        <p className="m-0 max-w-[420px] text-center text-[12px] text-muted">{t("cardsLead")}</p>
      </div>

      <div>
        <p className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-(--tint) uppercase">
          {tc("k")}
        </p>
        <p className="m-0 mt-[7px] font-display text-[24px] leading-[1.15] font-bold">
          {tc("hero")}
        </p>
        <p className="m-0 mt-2 text-[13.5px] leading-[1.55] text-muted">{tc("text")}</p>
        {card ? (
          <>
            <div className="mt-3.5 flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  void act(() => navigator.clipboard.writeText(card.url), tc("copied"))
                }
                data-testid="card-copy"
              >
                <Icon name="copy" size={13} /> {tc("copy")}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => void act(download)}
                data-testid="card-download"
              >
                {tc(`download.${shape.image}`)}
              </Button>
              {asking ? null : (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setAsking(true)}
                  data-testid="card-revoke"
                >
                  {tc("revoke")}
                </Button>
              )}
            </div>
            {asking ? (
              <div
                className="mt-2.5 rounded-lg border border-line bg-panel px-3 py-2.5 text-[12.5px]"
                role="group"
                data-testid="card-revoke-ask"
              >
                <p className="m-0 text-muted">{tc("revokeAsk")}</p>
                <div className="mt-2 flex gap-2">
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        await revokeCard(card.id);
                        setAsking(false);
                        onChange();
                      })
                    }
                    data-testid="card-revoke-yes"
                  >
                    {tc("revokeYes")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>
                    {tc("cancel")}
                  </Button>
                </div>
              </div>
            ) : null}
            <p className="m-0 mt-2.5 font-mono text-[11.5px] text-muted">
              {t("cardViews", { n: card.views })}
            </p>
          </>
        ) : rep ? (
          <div className="mt-3.5">
            <p className="m-0 text-[13px] text-muted">{t("noCards")}</p>
            <Button
              className="mt-2"
              size="sm"
              disabled={busy}
              onClick={() =>
                void act(async () => {
                  await createCard();
                  onChange();
                })
              }
              data-testid="card-create"
            >
              {tc("create")}
            </Button>
            <p className="m-0 mt-2 text-[12px] leading-normal text-faint">{tc("listedNote")}</p>
          </div>
        ) : null}
        {say ? (
          <p role="status" className="m-0 mt-2 text-[12.5px] text-muted">
            {say}
          </p>
        ) : null}
        <p className="m-0 mt-4 rounded-lg border border-line2 bg-input px-3.5 py-3 text-[12.5px] leading-[1.55] text-muted">
          <strong className="text-text">{tc("formatsK")}</strong> {tc("formatsText")}
        </p>
      </div>
    </section>
  );
}
