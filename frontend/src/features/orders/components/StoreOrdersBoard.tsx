"use client";

import { useSearchParams } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Presence } from "@/components/motion";
import { Button, Icon, Portal, WindowBackdrop } from "@/components/ui";
import { PackRecorder } from "@/features/proofs";
import { Link, useRouter } from "@/i18n";
import { ApiError, useReference } from "@/lib/api";
import { uploadEvidence } from "@/lib/api/uploads";
import { formatDinars } from "@/lib/money";
import { dashboardHref, ROUTES, storeOrderHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  createBookOrder,
  getBoard,
  lookupBuyer,
  myProducts,
  setParcelPhoto,
  storeAction,
  whatsappAgain,
  type Board,
  type BoardItem,
} from "../api";
import { BOARD_COLUMNS, BOARD_DOT, CHANNELS, CLAIM_STATES, type BoardColumn } from "../data";
import { boardMove, reportRowExtras, type BoardMove } from "../rules";

/** The buyer report a verified store gets for a full number (reviewed claims only, logged). */
type BuyerReport = NonNullable<Awaited<ReturnType<typeof lookupBuyer>>["buyer_report"]>;

type Source = "all" | "market" | "book";

/**
 * "Ma boutique › Commandes" (drawing dashboard-desktop, tab orders): one column per step (à
 * confirmer, à préparer, chez le livreur, attend l'acheteur, terminées), the orders of the Marché
 * and of the order book together, filtered by where they came from and by governorate. A card
 * opens its order; the column's action is done on the card. Several cards: the bulk bar. "Mode
 * préparation" packs today's parcels in big, with the private photo before shipping and the
 * packing video filmed in the app (`PackRecorder`, the proof locker). "+ Commande
 * hors Marché" (`?new=1`) types an order taken elsewhere: the buyer confirms it on WhatsApp.
 */
export function StoreOrdersBoard() {
  const t = useTranslations("orders.board");
  const lang = useLocale();
  const params = useSearchParams();
  const router = useRouter();
  const [source, setSource] = useState<Source>("all");
  const [gov, setGov] = useState<string | null>(null);
  const [board, setBoard] = useState<Board | null>(null);
  const [round, setRound] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [pack, setPack] = useState(false);
  // a card being dragged to its next column (the drop runs the card's own button)
  const [drag, setDrag] = useState<{ id: string; move: BoardMove } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const drawer = params.get("new") === "1";
  const reload = useCallback(() => setRound((n) => n + 1), []);

  useEffect(() => {
    const c = new AbortController();
    getBoard(
      { source: source === "all" ? undefined : source, governorate: gov ?? undefined },
      c.signal,
    ).then(setBoard, () => undefined);
    return () => c.abort();
  }, [source, gov, round]);

  const items = useMemo(() => board?.columns.flatMap((c) => c.items) ?? [], [board]);
  const sel = items.filter((o) => picked.includes(o.id));
  const canConfirm = sel.filter((o) => o.next_action === "confirm" && o.source === "market");
  // only what a carrier takes: a pickup or the store's own delivery is handed over in person
  const canShip = sel.filter(
    (o) => o.status === "confirmed" && boardMove("to_prepare", o)?.action === "ship",
  );
  const toPrepare = board?.columns.find((c) => c.key === "to_prepare")?.items ?? [];

  const act = async (run: () => Promise<unknown>) => {
    setBusy(true);
    await run().catch(() => undefined);
    setBusy(false);
    setPicked([]);
    reload();
  };
  const closeDrawer = () => router.replace(dashboardHref("orders"), { scroll: false });

  return (
    <div className="flex flex-col gap-3" data-testid="orders-board">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("sourceAria")} className="flex gap-1.5">
          {(["all", "market", "book"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={source === k}
              onClick={() => setSource(k)}
              className={chip(source === k)}
              data-testid={`board-source-${k}`}
            >
              {t(`source.${k}`)}{" "}
              <span className="font-mono text-[11px] opacity-70">{board?.sources[k] ?? ""}</span>
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <Link href={ROUTES.check} className="text-[13px] font-bold text-text no-underline">
          {t("checkBuyer")} ›
        </Link>
        <button
          type="button"
          onClick={() => setPack(true)}
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-red bg-transparent px-3 text-[13px] font-bold text-text"
          data-testid="pack-open"
        >
          <Icon name="box" size={14} /> {t("pack.open", { n: toPrepare.length })}
        </button>
      </div>

      {board && board.governorates.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="me-1 font-mono text-[10.5px] tracking-[0.14em] text-muted uppercase">
            {t("governorate")}
          </span>
          <button
            type="button"
            aria-pressed={gov === null}
            onClick={() => setGov(null)}
            className={chip(gov === null, true)}
          >
            {t("allGov")}
          </button>
          {board.governorates.map((g) => (
            <button
              key={g.code}
              type="button"
              aria-pressed={gov === g.code}
              onClick={() => setGov(gov === g.code ? null : g.code)}
              className={chip(gov === g.code, true)}
            >
              {nameOf(g.name, lang)}
            </button>
          ))}
        </div>
      ) : null}

      {sel.length > 0 ? (
        <div
          className="flex flex-wrap items-center gap-2 rounded-lg border border-line-hi bg-panel px-3 py-2"
          data-testid="board-bulk"
        >
          <strong className="text-[13px]">{t("bulk.picked", { n: sel.length })}</strong>
          <span className="flex-1" />
          <button
            type="button"
            disabled={busy || canConfirm.length === 0}
            onClick={() =>
              act(() => Promise.all(canConfirm.map((o) => storeAction(o.id, "confirm"))))
            }
            className={btn(false)}
          >
            {t("bulk.confirm", { n: canConfirm.length })}
          </button>
          <button
            type="button"
            disabled={busy || canShip.length === 0}
            onClick={() => act(() => Promise.all(canShip.map((o) => storeAction(o.id, "ship"))))}
            className={btn(false)}
          >
            {t("bulk.ship", { n: canShip.length })}
          </button>
          <button
            type="button"
            onClick={() =>
              printLabels(sel, {
                title: t("label.title"),
                cash: (total) => t("label.cash", { total }),
              })
            }
            className={btn(true)}
          >
            {t("bulk.labels")}
          </button>
          <button type="button" onClick={() => setPicked([])} className={btn(false)}>
            {t("bulk.none")}
          </button>
        </div>
      ) : null}

      <div
        className="grid grid-cols-5 items-start gap-2.5 max-[1180px]:grid-cols-3 max-[760px]:grid-cols-1"
        data-testid="board-columns"
        data-guide="board"
      >
        {BOARD_COLUMNS.map((key) => {
          const col = board?.columns.find((c) => c.key === key);
          const target = drag?.move.to === key;
          return (
            <section
              key={key}
              className={cn(
                "flex min-w-0 flex-col gap-2 rounded-lg border bg-panel p-2.5 motion-safe:transition-colors",
                target ? "border-dashed border-red" : "border-line",
                target && over === key && "bg-panel2",
              )}
              data-testid={`board-col-${key}`}
              data-drop={target ? "ok" : undefined}
              aria-label={t(`col.${key}.title`)}
              onDragOver={(e) => {
                if (!target) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (over !== key) setOver(key);
              }}
              onDragLeave={(e) => {
                if (over === key && !e.currentTarget.contains(e.relatedTarget as Node | null))
                  setOver(null);
              }}
              onDrop={(e) => {
                if (!drag || !target) return;
                e.preventDefault();
                const { id, move } = drag;
                setDrag(null);
                setOver(null);
                void act(() => storeAction(id, move.action));
              }}
            >
              <header className="flex items-start gap-2 px-1">
                <span
                  aria-hidden
                  className="mt-[5px] size-[7px] shrink-0 rounded-full"
                  style={{ background: BOARD_DOT[key] }}
                />
                <span className="min-w-0 flex-1">
                  <strong className="block text-[13px]">{t(`col.${key}.title`)}</strong>
                  <span className="block text-[11.5px] leading-snug text-muted">
                    {t(`col.${key}.sub`)}
                  </span>
                </span>
                <span className="font-display text-[22px] leading-none font-bold">
                  {col?.count ?? 0}
                </span>
              </header>
              {key === "done" ? (
                <Done items={col?.items ?? []} />
              ) : (
                (col?.items ?? []).map((o) => (
                  <Card
                    key={o.id}
                    o={o}
                    column={key}
                    picked={picked.includes(o.id)}
                    onPick={(on) =>
                      setPicked((p) => (on ? [...p, o.id] : p.filter((x) => x !== o.id)))
                    }
                    busy={busy}
                    onAct={act}
                    onDrag={(move) => {
                      setDrag(move ? { id: o.id, move } : null);
                      if (!move) setOver(null);
                    }}
                  />
                ))
              )}
              {key === "done" ? (
                <Link
                  href={`${dashboardHref("orders")}?view=list`}
                  className="px-1 text-[12.5px] font-bold text-text no-underline"
                >
                  {t("allDone")} ›
                </Link>
              ) : null}
            </section>
          );
        })}
      </div>

      {/* over the whole window: a parent of the page has a transform, so fixed would stay inside it */}
      <Portal>
        <Presence when={pack}>
          {() => <PackMode items={toPrepare} onClose={() => setPack(false)} onDone={reload} />}
        </Presence>
        <Presence when={drawer}>
          {() => <NewOrder onClose={closeDrawer} onCreated={reload} />}
        </Presence>
      </Portal>
    </div>
  );
}

function nameOf(name: unknown, lang: string): string {
  if (typeof name === "string") return name;
  const n = (name ?? {}) as Record<string, string>;
  return n[lang] ?? n.fr ?? "";
}

const chip = (on: boolean, small = false) =>
  cn(
    "rounded-full border px-3 font-bold",
    small ? "h-7 text-[12px]" : "h-8 text-[12.5px]",
    on ? "border-text bg-text text-bg" : "border-line bg-transparent text-text",
  );
const btn = (strong: boolean) =>
  cn(
    "h-8 rounded-md border px-3 text-[12.5px] font-bold disabled:opacity-50",
    strong ? "border-red bg-red text-on-red" : "border-line-hi bg-transparent text-text",
  );

/** One order on the board: what it is, for whom, from where, its amount, its next move. */
function Card({
  o,
  column,
  picked,
  onPick,
  busy,
  onAct,
  onDrag,
}: {
  o: BoardItem;
  column: BoardColumn;
  picked: boolean;
  onPick: (on: boolean) => void;
  busy: boolean;
  onAct: (run: () => Promise<unknown>) => Promise<void>;
  /** The card is dragged (its move) or let go (`null`). */
  onDrag: (move: BoardMove | null) => void;
}) {
  const t = useTranslations("orders.board");
  const lang = useLocale();
  const format = useFormatter();
  const book = o.source !== "market";
  // the card's next move: its button, and where it lands when dragged (the button is the
  // keyboard's way to do the same)
  const move = boardMove(column, o);
  const moveLabel = move
    ? t(
        move.action === "delivered"
          ? "card.handOver"
          : move.action === "ship"
            ? "card.ship"
            : "card.confirm",
      )
    : null;
  const moveHint = move ? t("card.dragHint", { col: t(`col.${move.to}.title`) }) : undefined;
  const who = book
    ? t("card.bookBuyer", { tail: o.buyer_phone_tail ?? "•••" })
    : o.buyer?.nickname
      ? `@${o.buyer.nickname}`
      : t("card.buyer");
  const place = o.governorate ? nameOf(o.governorate.name, lang) : (o.city ?? "");
  const line = (() => {
    if (column === "to_confirm")
      return book
        ? { text: t("card.whatsappSent"), tone: "warn" }
        : o.confirm_by
          ? {
              text: t("card.confirmBy", {
                time: format.dateTime(new Date(o.confirm_by), {
                  hour: "2-digit",
                  minute: "2-digit",
                }),
              }),
              tone: "warn",
            }
          : null;
    if (column === "to_prepare")
      return o.parcel_photo
        ? { text: t("card.photoKept"), tone: "ok" }
        : { text: t("card.toHand"), tone: "" };
    if (column === "with_carrier")
      return o.expected_on
        ? {
            text: t("card.expected", {
              day: format.dateTime(new Date(o.expected_on), { weekday: "long" }),
            }),
            tone: "",
          }
        : o.tracking_number
          ? { text: o.tracking_number, tone: "" }
          : null;
    if (column === "awaiting_buyer") return { text: t("card.awaitBuyer"), tone: "" };
    return null;
  })();
  return (
    <article
      className={cn(
        "relative rounded-md border bg-input p-2.5",
        column === "to_confirm"
          ? "border-warn-text/60"
          : column === "to_prepare"
            ? "border-red/50"
            : "border-line",
        move && !busy && "cursor-grab active:cursor-grabbing",
      )}
      draggable={!!move && !busy}
      onDragStart={(e) => {
        if (!move) return;
        e.dataTransfer.setData("text/plain", o.id);
        e.dataTransfer.effectAllowed = "move";
        onDrag(move);
      }}
      onDragEnd={() => onDrag(null)}
      data-testid="store-order-row"
    >
      <div className="flex items-center gap-2">
        <span className="relative size-8 shrink-0 overflow-hidden rounded-sm">
          <ProductPhoto url={o.lines_summary?.photo?.url ?? null} seed={o.id} category={null} />
        </span>
        <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted">
          {o.reference}
        </span>
        {o.has_note ? (
          // the store's private note: a flag only, the text stays inside the order
          <span
            role="img"
            aria-label={t("card.note")}
            title={t("card.note")}
            className="relative z-10 text-muted"
            data-testid="board-note-mark"
          >
            <Icon name="pencil" size={12} />
          </span>
        ) : null}
        <input
          type="checkbox"
          aria-label={t("card.pick", { ref: o.reference })}
          checked={picked}
          onChange={(e) => onPick(e.target.checked)}
          className="relative z-10 size-4"
        />
      </div>
      {/* the whole card opens the order (its ::after covers the card; the controls sit above);
          not draggable itself, so a drag still moves the card */}
      <Link
        href={storeOrderHref(o.id)}
        draggable={false}
        className="mt-1.5 block text-text no-underline after:absolute after:inset-0 after:rounded-md after:content-['']"
      >
        <strong className="block text-[13px] leading-snug">
          {o.lines_summary?.first_name ?? o.reference}
          {(o.lines_summary?.count ?? 1) > 1 ? ` + ${(o.lines_summary?.count ?? 1) - 1}` : ""}
        </strong>
        <span className="block truncate text-[11.5px] text-muted">
          {who}
          {place ? ` · ${place}` : ""}
        </span>
      </Link>
      <div className="mt-2 flex items-center gap-2 border-t border-line2 pt-2">
        <span className="shrink-0 rounded-xs border border-line px-1.5 py-0.5 text-[10.5px] font-bold whitespace-nowrap">
          {book
            ? o.channel
              ? nameOf(o.channel.name, lang)
              : t("source.book")
            : t("source.market")}
        </span>
        <span className="flex-1" />
        <PriceTag amount={formatDinars(o.total, lang)} unit={t("dt")} size="sm" />
      </div>
      {line ? (
        <p
          className={cn(
            "m-0 mt-1.5 text-[11.5px] font-bold",
            line.tone === "warn"
              ? "text-warn-text"
              : line.tone === "ok"
                ? "text-green"
                : "text-muted",
          )}
        >
          {line.text}
        </p>
      ) : null}
      {move ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => onAct(() => storeAction(o.id, move.action))}
          title={moveHint}
          className={cn(btn(false), "relative z-10 mt-2 w-full")}
          data-testid={
            move.action === "delivered"
              ? "board-hand-over"
              : move.action === "ship"
                ? "board-ship"
                : "board-confirm"
          }
        >
          {moveLabel}
        </button>
      ) : null}
      {column === "to_confirm" && book ? (
        <button
          type="button"
          onClick={() =>
            void whatsappAgain(o.id).then(
              (w) => window.open(w.link, "_blank", "noopener"),
              () => undefined,
            )
          }
          className={cn(btn(false), "relative z-10 mt-2 w-full")}
          data-testid="board-whatsapp"
        >
          {t("card.whatsappAgain")}
        </button>
      ) : null}
    </article>
  );
}

/** Terminées: the newest finished orders and how they went, said by both sides (or on its own). */
function Done({ items }: { items: BoardItem[] }) {
  const t = useTranslations("orders.board");
  const lang = useLocale();
  const format = useFormatter();
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0 px-1">
      {items.map((o) => {
        const w = o.went_well;
        const both = w?.buyer === true && w?.store === true;
        const said = w?.buyer != null || w?.store != null;
        return (
          <li key={o.id} className="border-b border-line2 pb-2 text-[12px] last:border-b-0">
            <Link href={storeOrderHref(o.id)} className="text-text no-underline">
              <strong className="block truncate">
                {o.lines_summary?.first_name ?? o.reference}
              </strong>
            </Link>
            <span className="flex justify-between font-mono text-[11px] text-muted">
              <span>{o.reference}</span>
              <span>
                {formatDinars(o.total, lang)} {t("dt")}
              </span>
            </span>
            <span
              className={cn(
                "block text-[11.5px] font-bold",
                both ? "text-green" : said ? "text-muted" : "text-red-text",
              )}
            >
              {both
                ? t("done.both")
                : said
                  ? t("done.one")
                  : w?.auto_on
                    ? t("done.toSay", {
                        day: format.dateTime(new Date(w.auto_on), {
                          day: "2-digit",
                          month: "2-digit",
                        }),
                      })
                    : t("done.toSayNow")}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** "Mode préparation": today's parcels in big; ticked when packed, the photo before shipping
 * (private evidence kept with the order), then the shipments of what is packed. */
function PackMode({
  items,
  onClose,
  onDone,
}: {
  items: BoardItem[];
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("orders.board");
  const b = useTranslations("orders.board");
  const words = { title: b("label.title"), cash: (total: string) => b("label.cash", { total }) };
  const lang = useLocale();
  const [packed, setPacked] = useState<string[]>([]);
  const [shots, setShots] = useState<Record<string, "busy" | "ok" | "failed">>({});
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [shotFor, setShotFor] = useState<string | null>(null);
  // only what a carrier takes is shipped; a pickup or own delivery is handed over from its card
  const toShip = items
    .filter((o) => packed.includes(o.id) && boardMove("to_prepare", o)?.action === "ship")
    .map((o) => o.id);
  const n = toShip.length;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("pack.aria")}
      className="fixed inset-0 z-70 overflow-y-auto bg-bg tl-win"
      data-testid="pack-mode"
    >
      <div className="mx-auto max-w-[880px] px-6 pt-7 pb-16">
        <div className="flex items-center gap-3.5">
          <div className="flex-1">
            <p className="m-0 font-mono text-[10.5px] tracking-[0.14em] text-red-text uppercase">
              {t("pack.k")}
            </p>
            <p className="m-0 mt-1.5 font-display text-[34px] leading-none font-bold">
              {items.length
                ? t("pack.say", { n: packed.length, total: items.length })
                : t("pack.nothing")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-11 rounded-tile border border-line-hi bg-transparent px-4 text-[14px] font-bold text-text"
          >
            {t("pack.close")}
          </button>
        </div>
        <div className="mt-4 h-1.5 overflow-hidden rounded-bar bg-panel2">
          <span
            className="block h-full bg-red motion-safe:transition-[width]"
            style={{ width: `${items.length ? Math.round((n / items.length) * 100) : 0}%` }}
          />
        </div>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic"
          capture="environment"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            const id = shotFor;
            if (!file || !id) return;
            setShots((s) => ({ ...s, [id]: "busy" }));
            try {
              const ev = await uploadEvidence(file, { kind: "other" });
              await setParcelPhoto(id, ev.id);
              setShots((s) => ({ ...s, [id]: "ok" }));
            } catch {
              setShots((s) => ({ ...s, [id]: "failed" }));
            }
          }}
        />
        {items.length === 0 ? (
          <p className="mt-5 rounded-xl border border-dashed border-line-hi px-5 py-11 text-center text-[16px] text-muted">
            {t("pack.empty")}
          </p>
        ) : (
          <div className="mt-5 flex flex-col gap-3">
            {items.map((o) => {
              const on = packed.includes(o.id);
              const shot = o.parcel_photo || shots[o.id] === "ok";
              return (
                <div
                  key={o.id}
                  className={cn(
                    "flex items-center gap-4 rounded-xl border bg-panel p-4",
                    on ? "border-ok-line" : "border-line",
                  )}
                  data-testid="pack-row"
                >
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    aria-label={t("pack.tick", { ref: o.reference })}
                    onClick={() =>
                      setPacked((p) => (on ? p.filter((x) => x !== o.id) : [...p, o.id]))
                    }
                    className={cn(
                      "grid size-12 shrink-0 place-items-center rounded-tile border-2 text-[22px] font-bold",
                      on
                        ? "border-green bg-green text-bg"
                        : "border-line-hi bg-transparent text-text",
                    )}
                  >
                    {on ? "✓" : ""}
                  </button>
                  <span className="relative size-[84px] shrink-0 overflow-hidden rounded-xl">
                    <ProductPhoto
                      url={o.lines_summary?.photo?.url ?? null}
                      seed={o.id}
                      category={null}
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="m-0 font-mono text-[12px] text-faint">{o.reference}</p>
                    <p className="m-0 mt-0.5 font-display text-[24px] leading-tight font-bold">
                      {o.lines_summary?.first_name ?? o.reference}
                    </p>
                    <p className="m-0 mt-0.5 text-[14px] text-muted">
                      {o.governorate ? nameOf(o.governorate.name, lang) : (o.city ?? "")} ·{" "}
                      {t("pack.toCollect", { total: formatDinars(o.total, lang) })}
                    </p>
                  </div>
                  <div className="flex flex-col items-stretch gap-2">
                    <button
                      type="button"
                      disabled={shots[o.id] === "busy"}
                      onClick={() => {
                        setShotFor(o.id);
                        input.current?.click();
                      }}
                      className="h-10 rounded-md border border-line-hi bg-transparent px-3 text-[13.5px] font-bold text-text"
                      data-testid="pack-photo"
                    >
                      {shot
                        ? t("pack.photoKept")
                        : shots[o.id] === "failed"
                          ? t("pack.photoFailed")
                          : t("pack.photo")}
                    </button>
                    <PackRecorder orderId={o.id} reference={o.reference} />
                    <button
                      type="button"
                      onClick={() => printLabels([o], words)}
                      className="h-10 rounded-md border border-line-hi bg-transparent px-3 text-[13.5px] font-bold text-text"
                    >
                      {t("pack.label")}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <span className="flex-1 text-[13.5px] leading-normal text-muted">{t("pack.note")}</span>
          <button
            type="button"
            disabled={busy || n === 0}
            onClick={async () => {
              setBusy(true);
              await Promise.all(toShip.map((id) => storeAction(id, "ship").catch(() => undefined)));
              setBusy(false);
              onDone();
              onClose();
            }}
            className="h-10 rounded-md border-0 bg-red px-4 text-[13.5px] font-bold text-on-red disabled:opacity-50"
            data-testid="pack-ship"
          >
            {t("pack.ship", { n })}
          </button>
        </div>
      </div>
    </div>
  );
}

/** A packing label to print: the reference, what is in the parcel, the city and the cash to collect.
 * No phone and no address here (they are seen inside the order, logged). */
function printLabels(
  orders: BoardItem[],
  words: { title: string; cash: (total: string) => string },
) {
  const w = window.open("", "_blank", "width=420,height=600");
  if (!w) return;
  const doc = w.document;
  doc.title = words.title;
  for (const o of orders) {
    const box = doc.createElement("section");
    box.style.cssText =
      "border:2px solid currentColor;padding:12px;margin:0 0 12px;font:14px sans-serif";
    const lines = [
      o.reference,
      o.lines_summary?.first_name ?? "",
      o.city ?? "",
      words.cash(o.total),
    ];
    for (const text of lines) {
      const p = doc.createElement("p");
      p.style.margin = "4px 0";
      p.textContent = text;
      box.appendChild(p);
    }
    doc.body.appendChild(box);
  }
  w.print();
}

/** "Commande hors Marché" (drawing: the drawer "CARNET"): an order taken on Facebook, Instagram,
 * TikTok or by phone. The store can check the number first (logged), picks the product, and the
 * buyer gets a WhatsApp message to confirm with a word: the order enters the book with its proof. */
function NewOrder({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const t = useTranslations("orders.board");
  const errors = useTranslations("errors.codes");
  const lang = useLocale();
  const [channel, setChannel] = useState<(typeof CHANNELS)[number]>("facebook");
  const [phone, setPhone] = useState("");
  const [checked, setChecked] = useState<"busy" | { report: BuyerReport | null } | "failed" | null>(
    null,
  );
  const [products, setProducts] = useState<{ id: string; name: string; price: string | null }[]>(
    [],
  );
  const [product, setProduct] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // the order just added: its reference and the WhatsApp message exactly as the server wrote it
  const [sent, setSent] = useState<{ reference: string; text: string; link: string } | null>(null);
  useEffect(() => {
    const c = new AbortController();
    myProducts(c.signal).then(
      (rows) => {
        setProducts(rows);
        setProduct((p) => p ?? rows[0]?.id ?? null);
      },
      () => undefined,
    );
    return () => c.abort();
  }, []);
  const chosen = products.find((p) => p.id === product) ?? null;
  const phoneOk = phone.replace(/\D/g, "").length >= 8;
  // What the message will hold (the server writes it when the order is added, with its reference
  // and its link): said as a summary, never as a text that is not the one sent.
  const preview = t("new.preview", {
    product: chosen?.name ?? "…",
    price: chosen?.price ? formatDinars(chosen.price, lang) : "…",
  });
  const again = () => {
    setSent(null);
    setPhone("");
    setChecked(null);
    setError(null);
  };
  return (
    <div className="fixed inset-0 z-70 flex justify-end" data-testid="new-order">
      <WindowBackdrop className="bg-bg/70 backdrop-blur-[6px]" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={t("new.title")}
        className="relative flex h-full w-[min(460px,100vw)] flex-col border-s border-line-hi bg-paper tl-drawer-end"
      >
        <div className="flex items-start gap-3 border-b border-line2 px-5 py-4">
          <div className="flex-1">
            <p className="m-0 font-mono text-[10.5px] tracking-[0.14em] text-warn-text uppercase">
              {t("new.k")}
            </p>
            <p className="m-0 mt-1 font-display text-[22px] font-bold">{t("new.title")}</p>
          </div>
          <button
            type="button"
            aria-label={t("new.close")}
            onClick={onClose}
            className="grid size-8 place-items-center rounded-md border-0 bg-transparent text-muted"
          >
            <Icon name="close" size={14} />
          </button>
        </div>
        {sent ? (
          // Added: said at once, at the top, with the WhatsApp link and the message really sent
          <div className="flex-1 overflow-y-auto px-5 py-4" data-testid="new-order-sent">
            <p className="m-0 flex items-center gap-2 font-display text-[19px] font-bold">
              <Icon name="check" size={18} strokeWidth={2.6} className="text-green" />
              {t("new.sent")}
            </p>
            <p className="m-0 mt-1.5 text-[13.5px] leading-normal text-muted">
              {t("new.sentText", { reference: sent.reference })}
            </p>
            <Button asChild variant="whatsapp" className="mt-3.5 w-full">
              <a href={sent.link} target="_blank" rel="noreferrer" data-testid="new-order-whatsapp">
                {t("new.openWhatsapp")}
              </a>
            </Button>
            <div className="mt-4 rounded-md border border-line bg-input px-3 py-2.5">
              <p className="m-0 font-mono text-[10.5px] tracking-[0.14em] text-muted uppercase">
                {t("new.sentK")}
              </p>
              <p
                className="m-0 mt-1.5 text-[13px] leading-normal [overflow-wrap:anywhere] whitespace-pre-line"
                data-testid="new-order-message"
              >
                {sent.text}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-5 py-4">
            <p className="m-0 text-[13.5px] leading-normal text-muted">{t("new.lead")}</p>
            <p className="m-0 mt-4 font-mono text-[10.5px] tracking-[0.14em] text-muted uppercase">
              {t("new.whereK")}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {CHANNELS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={channel === c}
                  onClick={() => setChannel(c)}
                  className={chip(channel === c, true)}
                >
                  {t(`new.channel.${c}`)}
                </button>
              ))}
            </div>
            <p className="m-0 mt-4 font-mono text-[10.5px] tracking-[0.14em] text-muted uppercase">
              {t("new.phoneK")}
            </p>
            <div className="mt-2 flex gap-2">
              <input
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setChecked(null);
                }}
                inputMode="tel"
                placeholder="+216 •• ••• •••"
                aria-label={t("new.phoneAria")}
                className="h-10 min-w-0 flex-1 rounded-md border border-line bg-input px-3 font-mono text-[14px] text-text"
                data-testid="new-order-phone"
              />
              <button
                type="button"
                disabled={!phoneOk || checked === "busy"}
                onClick={async () => {
                  setChecked("busy");
                  try {
                    const out = await lookupBuyer(phone);
                    setChecked({ report: out.buyer_report ?? null });
                  } catch {
                    setChecked("failed");
                  }
                }}
                className={btn(false)}
              >
                {t("new.check")}
              </button>
            </div>
            {checked && checked !== "busy" ? (
              <div
                className="mt-2 rounded-md border border-line bg-input px-3 py-2.5 text-[13px] leading-normal"
                data-testid="new-order-check"
              >
                {checked === "failed" ? (
                  <p className="m-0 font-bold">{t("new.checkFailed")}</p>
                ) : checked.report?.reported ? (
                  <ReportRows report={checked.report} />
                ) : (
                  <p className="m-0 flex items-center gap-1.5 font-bold">
                    <Icon name="check" size={13} className="text-green" />
                    {t("new.checkClean")}
                  </p>
                )}
                {checked !== "failed" && checked.report ? (
                  <p className="m-0 mt-1 text-muted">
                    {t("new.report.orders", {
                      n: checked.report.orders_delivered_confirmed,
                      stores: checked.report.stores_delivered,
                    })}
                  </p>
                ) : null}
                <p className="m-0 text-muted">{t("new.checkNote")}</p>
                {checked !== "failed" && checked.report ? (
                  <p className="m-0 mt-1 font-mono text-[11px] text-faint">
                    {t("new.report.watermark", { code: checked.report.watermark })}
                  </p>
                ) : null}
              </div>
            ) : null}
            <p className="m-0 mt-4 font-mono text-[10.5px] tracking-[0.14em] text-muted uppercase">
              {t("new.productK")}
            </p>
            <div className="mt-2 flex flex-col gap-1.5">
              {products.slice(0, 8).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={product === p.id}
                  onClick={() => setProduct(p.id)}
                  className={cn(
                    "flex h-11 items-center gap-2.5 rounded-md border px-3 text-start text-[13px] font-bold",
                    product === p.id
                      ? "border-text bg-panel2 text-text"
                      : "border-line bg-transparent text-text",
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <span className="font-mono">
                    {p.price ? `${formatDinars(p.price, lang)} DT` : ""}
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-4 rounded-md border border-line bg-input px-3 py-2.5">
              <p className="m-0 font-mono text-[10.5px] tracking-[0.14em] text-muted uppercase">
                {t("new.previewK")}
              </p>
              <p className="m-0 mt-1.5 text-[13px] leading-normal">{preview}</p>
            </div>
            {error ? (
              <p role="alert" className="m-0 mt-3 text-[13px] text-red-text">
                {error}
              </p>
            ) : null}
          </div>
        )}
        <div className="flex items-center gap-2 border-t border-line2 px-5 py-3">
          {sent ? (
            <>
              <button
                type="button"
                onClick={again}
                className={btn(false)}
                data-testid="new-order-again"
              >
                {t("new.again")}
              </button>
              <span className="flex-1" />
              <button type="button" onClick={onClose} className={btn(false)}>
                {t("new.close")}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={!phoneOk || !chosen || busy}
                onClick={async () => {
                  if (!chosen) return;
                  setBusy(true);
                  setError(null);
                  try {
                    const out = await createBookOrder({
                      buyer_phone: phone,
                      channel_code: channel,
                      items: [{ name: chosen.name, qty: 1, unit_price: chosen.price ?? "0" }],
                    });
                    setSent({
                      reference: out.order.reference,
                      text: out.whatsapp_message,
                      link: out.whatsapp_link,
                    });
                    window.open(out.whatsapp_link, "_blank", "noopener");
                    onCreated();
                  } catch (e) {
                    const code = e instanceof ApiError ? e.code : "";
                    setError(errors.has(code as never) ? errors(code as never) : t("new.failed"));
                  } finally {
                    setBusy(false);
                  }
                }}
                className="h-10 rounded-md border-0 bg-red px-4 text-[13.5px] font-bold text-on-red disabled:opacity-50"
                data-testid="new-order-send"
              >
                {t("new.send")}
              </button>
              <span className="flex-1" />
              {!phoneOk ? (
                <span className="text-[12px] text-faint">{t("new.needPhone")}</span>
              ) : null}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

/** The buyer report's reviewed claims, newest first (Vérifier's rows): the month, the type, where
 * the claim stands, its outcome, whether the buyer answered. Never who reported, never a proof,
 * never a dismissed claim (the API leaves them out). */
function ReportRows({ report }: { report: BuyerReport }) {
  const t = useTranslations("orders.board.new.report");
  const lang = useLocale() as "fr" | "ar" | "en";
  const format = useFormatter();
  const { data: ref } = useReference();
  const typeName = (code: string) =>
    code === "unclassified" ? t("unclassified") : (ref?.names?.claim_types?.[code]?.[lang] ?? code);
  const outcomeName = (code: string) => ref?.names?.claim_outcomes?.[code]?.[lang] ?? code;
  const stateName = (code: string) =>
    (CLAIM_STATES as readonly string[]).includes(code)
      ? t(`status.${code as (typeof CLAIM_STATES)[number]}`)
      : code;
  return (
    <>
      <p className="m-0 font-bold">
        {t("count", { n: report.total, stores: report.distinct_stores })}
      </p>
      <ul
        className="m-0 mt-1.5 list-none p-0"
        aria-label={t("aria")}
        data-testid="new-order-report"
      >
        {report.items.map((it, i) => {
          const extra = reportRowExtras(it);
          return (
            <li
              key={`${it.month}-${i}`}
              className="flex flex-wrap items-baseline gap-x-2 border-b border-line2 py-1.5 text-[12.5px] last:border-b-0"
            >
              <span className="font-mono text-[11.5px] text-muted">
                {format.dateTime(new Date(`${it.month}-01T12:00:00`), {
                  month: "short",
                  year: "numeric",
                })}
              </span>
              <strong>{typeName(it.type)}</strong>
              <span className="text-muted">
                {stateName(it.status)}
                {extra.outcome ? ` · ${t("outcome", { name: outcomeName(extra.outcome) })}` : ""}
              </span>
              {extra.replied !== null ? (
                <span className="ms-auto text-muted">
                  {extra.replied ? t("replied") : t("notReplied")}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}
