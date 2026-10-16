"use client";

import { Video } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

import { Button, Icon } from "@/components/ui";
import { AppPage } from "@/features/shell";
import { Link } from "@/i18n";
import { useMe } from "@/lib/api";
import { RequireAuth } from "@/lib/auth/guard";
import { ROUTES, dashboardHref, orderHref, storeHref, storeOrderHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  listPurchases,
  patchPurchase,
  removeFile,
  removePurchase,
  type KeptFile,
  type Purchase,
  type Side,
} from "../api";
import { KEEP_TIPS, PURCHASES_PAGE } from "../data";
import { useProofsReference } from "../hooks/useProofsReference";
import { hasRoom, packingAllowed, purchaseName } from "../rules";
import { KeepDialog, type KeepTarget } from "./KeepDialog";
import { FileFacts, FileThumb, useKindName } from "./parts";
import { RecorderDialog } from "./Recorder";

/**
 * "Mes preuves" (`/proofs`; no drawing, built in the look of "Mes commandes"): the purchases of the
 * account with the proofs kept before any problem (the order confirmation, the receipt, the store
 * link and the day, the unboxing video filmed here with the server's time), and for a verified
 * store its orders' packing videos ("Mes envois"). Private; a file joins a claim in one tap.
 */
export function ProofsScreen() {
  const t = useTranslations("proofs");
  return (
    <RequireAuth fallback={<AppPage title={t("title")} narrow />}>
      <Locker />
    </RequireAuth>
  );
}

function Locker() {
  const t = useTranslations("proofs");
  const { me } = useMe();
  const store = !!me?.verified_store;
  // `?side=store` opens "Mes envois" (the guide's "Filmez vos colis") until she picks a tab;
  // a buyer has only her purchases
  const asked: Side = useSearchParams().get("side") === "store" ? "store" : "buyer";
  const [picked, setSide] = useState<Side | null>(null);
  const side: Side = store ? (picked ?? asked) : "buyer";
  const [items, setItems] = useState<Purchase[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [round, setRound] = useState(0);
  const [adding, setAdding] = useState(false);
  const reload = useCallback(() => setRound((n) => n + 1), []);

  useEffect(() => {
    const c = new AbortController();
    listPurchases({ side, limit: PURCHASES_PAGE }, c.signal).then(
      (page) => {
        setItems(page.items);
        setCursor(page.next_cursor);
        setFailed(false);
      },
      () => {
        if (!c.signal.aborted) setFailed(true);
      },
    );
    return () => c.abort();
  }, [side, round]);

  const more = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await listPurchases({ side, cursor, limit: PURCHASES_PAGE });
      setItems((prev) => [
        ...(prev ?? []),
        ...page.items.filter((p) => !(prev ?? []).some((x) => x.id === p.id)),
      ]);
      setCursor(page.next_cursor);
    } finally {
      setLoadingMore(false);
    }
  };

  const replace = (p: Purchase) =>
    setItems((prev) => {
      const list = prev ?? [];
      return list.some((x) => x.id === p.id)
        ? list.map((x) => (x.id === p.id ? p : x))
        : [p, ...list];
    });

  return (
    <AppPage
      title={t("title")}
      titleExtra={
        <span className="text-[12.5px] text-faint" data-testid="proofs-private">
          {t("private")}
        </span>
      }
    >
      <div className="mt-[18px] flex flex-col gap-4" data-testid="proofs">
        <p className="m-0 max-w-[720px] text-[14px] leading-normal text-text-soft">{t("lead")}</p>
        <div className="flex flex-wrap items-center gap-2">
          {store ? (
            <div role="group" aria-label={t("tabsAria")} className="flex gap-1.5">
              {(["buyer", "store"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={side === k}
                  onClick={() => {
                    setSide(k);
                    setItems(null);
                  }}
                  className={cn(
                    "h-9 rounded-full border px-3 text-[13px] font-bold",
                    side === k
                      ? "border-text bg-text text-bg"
                      : "border-line bg-transparent text-text",
                  )}
                >
                  {t(`tabs.${k}`)}
                </button>
              ))}
            </div>
          ) : null}
          <span className="flex-1" />
          {side === "buyer" ? (
            <Button size="sm" onClick={() => setAdding(true)} data-testid="proofs-add">
              <Icon name="plus" size={14} strokeWidth={2.6} />
              {t("add")}
            </Button>
          ) : null}
        </div>

        {failed ? (
          <div className="flex items-center gap-3 text-[13.5px] text-muted" role="alert">
            {t("failed")}
            <Button size="sm" variant="outline" onClick={reload}>
              {t("retry")}
            </Button>
          </div>
        ) : items === null ? null : items.length === 0 ? (
          <Empty side={side} onAdd={() => setAdding(true)} />
        ) : (
          <>
            {/* what "Niveau 1 · 2 · 3" on a file means, once above the list */}
            <p className="m-0 text-[12.5px] leading-normal text-muted" data-testid="proofs-levels">
              {t("levelsNote")}
            </p>
            <ul
              className="m-0 flex list-none flex-col gap-3 p-0"
              data-testid="proofs-list"
              data-guide="proofs"
            >
              {items.map((p) => (
                <li key={p.id}>
                  <PurchaseCard
                    purchase={p}
                    onChanged={replace}
                    onRemoved={() => setItems((prev) => (prev ?? []).filter((x) => x.id !== p.id))}
                    onReload={reload}
                  />
                </li>
              ))}
            </ul>
          </>
        )}
        {cursor ? (
          <Button
            variant="outline"
            className="self-center"
            loading={loadingMore}
            onClick={() => void more()}
            data-testid="proofs-more"
          >
            {t("more")}
          </Button>
        ) : null}
      </div>
      <KeepDialog
        open={adding}
        onOpenChange={setAdding}
        target={{ outside: true }}
        onKept={replace}
      />
    </AppPage>
  );
}

function Empty({ side, onAdd }: { side: Side; onAdd: () => void }) {
  const t = useTranslations("proofs.empty");
  return (
    <div
      className="rounded-xl border border-dashed border-line-hi px-5 py-6"
      data-testid="proofs-empty"
      data-guide="proofs"
    >
      <p className="m-0 font-bold">{t("title")}</p>
      {side === "store" ? (
        <>
          <p className="m-0 mt-1 text-[13.5px] text-muted">{t("storeText")}</p>
          <Button asChild size="sm" className="mt-3">
            <Link href={dashboardHref("orders")} data-testid="proofs-to-orders">
              {t("storeCta")}
            </Link>
          </Button>
        </>
      ) : (
        <>
          <p className="m-0 mt-1 text-[13.5px] text-muted">{t("text")}</p>
          <ul className="m-0 mt-2 flex list-none flex-col gap-1.5 p-0 text-[13.5px]">
            {KEEP_TIPS.map((k) => (
              <li key={k} className="flex items-start gap-2">
                <Icon name="check" size={14} strokeWidth={2.6} className="mt-[3px] text-green" />
                {t(`items.${k}`)}
              </li>
            ))}
          </ul>
          <Button size="sm" className="mt-3" onClick={onAdd}>
            {t("cta")}
          </Button>
        </>
      )}
    </div>
  );
}

function PurchaseCard({
  purchase: p,
  onChanged,
  onRemoved,
  onReload,
}: {
  purchase: Purchase;
  onChanged: (p: Purchase) => void;
  onRemoved: () => void;
  onReload: () => void;
}) {
  const t = useTranslations("proofs.card");
  const format = useFormatter();
  const kindName = useKindName();
  const ref = useProofsReference();
  const [keep, setKeep] = useState<KeepTarget | null>(null);
  const [filming, setFilming] = useState(false);
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(p.note ?? "");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const storeSide = p.side === "store";
  const day = p.purchased_on
    ? format.dateTime(new Date(`${p.purchased_on}T12:00:00`), {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : null;
  const room = hasRoom(p);
  const canFilm =
    room &&
    (!storeSide ||
      (p.order ? packingAllowed(p.order.status, ref?.packing_order_states ?? []) : false));
  const source = p.order ? (p.order.source === "market" ? "market" : "book") : "outside";
  const orderLink = p.order
    ? storeSide
      ? storeOrderHref(p.order.id)
      : orderHref(p.order.id)
    : null;
  const disputeLink = p.order
    ? `${ROUTES.newClaim}?about=${storeSide ? "buyer" : "store"}&order=${p.order.id}&proofs=${p.id}`
    : `${ROUTES.newClaim}?about=store&proofs=${p.id}`;
  const hasUsable = p.files.some((f) => f.usable);

  const act = async (run: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await run();
    } catch {
      setError(t("failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <article
      className="rounded-xl border border-line bg-panel p-4"
      data-testid="proof-purchase"
      data-side={p.side}
    >
      <header className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase">
            {t(`source.${source}`)}
            {p.order && !storeSide ? ` · ${p.order.reference}` : ""}
          </p>
          {/* a store's card is one of its shipments, never "its" purchase from itself */}
          <h2 className="m-0 mt-1 truncate font-display text-[19px] font-bold">
            {storeSide
              ? p.label ||
                (p.order ? t("shipment", { reference: p.order.reference }) : t("unnamed"))
              : purchaseName(p) || t("unnamed")}
          </h2>
          <p className="m-0 mt-0.5 flex flex-wrap gap-x-3 text-[13px] text-muted">
            {day ? <span>{t(storeSide ? "ordered" : "on", { date: day })}</span> : null}
            {p.label && p.store && !storeSide ? <span>{p.store.name}</span> : null}
            <span>{t("files", { n: p.files.length, max: p.files_max })}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-bold">
          {orderLink ? (
            <Link href={orderLink} className="text-text hover:underline">
              {t("openOrder")} ›
            </Link>
          ) : null}
          {p.store?.slug && !storeSide ? (
            <Link href={storeHref(p.store.slug)} className="text-text hover:underline">
              {t("openStore")} ›
            </Link>
          ) : null}
        </div>
      </header>

      {editing ? (
        <div className="mt-3 flex flex-col gap-2">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={ref?.note_max_chars ?? 1000}
            rows={2}
            aria-label={t("note")}
            placeholder={t("notePlaceholder")}
            className="w-full rounded-md border border-line bg-input px-3 py-2 text-[14px] text-text"
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              loading={busy}
              onClick={() =>
                void act(async () => {
                  onChanged(await patchPurchase(p.id, { note: note.trim() || null }));
                  setEditing(false);
                })
              }
            >
              {t("saveNote")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              {t("cancel")}
            </Button>
          </div>
        </div>
      ) : p.note ? (
        <p className="m-0 mt-3 rounded-md border border-line2 bg-input px-3 py-2 text-[13.5px] whitespace-pre-line">
          <span className="sr-only">{t("note")} : </span>
          {p.note}
        </p>
      ) : null}

      {p.files.length ? (
        <ul className="m-0 mt-3 grid list-none grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-2.5 p-0">
          {p.files.map((f) => (
            <li key={f.id}>
              <FileTile
                file={f}
                name={kindName(f.evidence.kind)}
                onRemove={() => void act(async () => onChanged(await removeFile(p.id, f.id)))}
              />
            </li>
          ))}
        </ul>
      ) : null}

      {error ? (
        <p role="alert" className="m-0 mt-2 text-[13px] text-red-text">
          {error}
        </p>
      ) : null}

      <footer className="mt-3 flex flex-wrap items-center gap-2 border-t border-line2 pt-3">
        {room ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setKeep({ purchaseId: p.id })}
            data-testid="proof-add-files"
          >
            <Icon name="plus" size={13} strokeWidth={2.6} />
            {t("addFiles")}
          </Button>
        ) : (
          <span className="text-[12.5px] text-muted">{t("full", { max: p.files_max })}</span>
        )}
        {canFilm ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setFilming(true)}
            data-testid="proof-film"
          >
            <Video size={14} strokeWidth={2.2} aria-hidden="true" />
            {t(storeSide ? "filmPacking" : "filmUnboxing")}
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" onClick={() => setEditing((e) => !e)}>
          {t(p.note ? "editNote" : "addNote")}
        </Button>
        <span className="flex-1" />
        {hasUsable ? (
          <Link
            href={disputeLink}
            className="text-[13px] font-bold text-text hover:underline"
            data-testid="proof-dispute"
          >
            {t("dispute")} ›
          </Link>
        ) : null}
        {confirming ? (
          <span className="flex items-center gap-2 text-[12.5px]" role="group">
            {t("removeConfirm")}
            <Button
              size="sm"
              variant="secondary"
              loading={busy}
              onClick={() =>
                void act(async () => {
                  await removePurchase(p.id);
                  onRemoved();
                })
              }
              data-testid="proof-remove-yes"
            >
              {t("removeYes")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
              {t("cancel")}
            </Button>
          </span>
        ) : (
          <Button
            size="sm"
            variant="subtle"
            onClick={() => setConfirming(true)}
            data-testid="proof-remove"
          >
            {t("remove")}
          </Button>
        )}
      </footer>

      {keep ? (
        <KeepDialog
          open
          onOpenChange={(o) => (o ? null : setKeep(null))}
          target={keep}
          onKept={onChanged}
        />
      ) : null}
      <RecorderDialog
        open={filming}
        onOpenChange={setFilming}
        target={{
          purpose: storeSide ? "packing" : "unboxing",
          purchaseId: storeSide ? null : p.id,
          orderId: storeSide ? (p.order?.id ?? null) : null,
        }}
        onDone={(done) => {
          onChanged(done.purchase);
          onReload();
        }}
      />
    </article>
  );
}

function FileTile({
  file,
  name,
  onRemove,
}: {
  file: KeptFile;
  name: string;
  onRemove: () => void;
}) {
  const t = useTranslations("proofs.file");
  return (
    <div
      className="flex h-full flex-col overflow-hidden rounded-lg border border-line bg-panel"
      data-testid="proof-file"
    >
      <div className="relative">
        {file.view_url ? (
          <a
            href={file.view_url}
            target="_blank"
            rel="noreferrer"
            aria-label={t("openAria", { name })}
            className="block"
          >
            <FileThumb file={file} className="h-[96px] w-full" />
          </a>
        ) : (
          <FileThumb file={file} className="h-[96px] w-full" />
        )}
        <button
          type="button"
          onClick={onRemove}
          aria-label={t("removeAria", { name })}
          title={t("remove")}
          className="absolute end-1.5 top-1.5 grid size-[22px] place-items-center rounded-xs bg-black/75 text-on-photo"
          data-testid="proof-file-remove"
        >
          <Icon name="close" size={11} strokeWidth={3} />
        </button>
      </div>
      <div className="flex flex-1 flex-col gap-1 px-2.5 pt-1.5 pb-2.5">
        <span className="truncate text-[12.5px] font-bold" title={name}>
          {name}
        </span>
        <FileFacts file={file} />
      </div>
    </div>
  );
}
