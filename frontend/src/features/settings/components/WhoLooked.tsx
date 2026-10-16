"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Icon } from "@/components/ui";
import { Link, useFormatter } from "@/i18n";
import { profileHref, storeHref } from "@/lib/routes";

import { recordViews, type RecordViews } from "../api";

type View = RecordViews["items"][number];
const WHAT = ["record", "phone", "address", "buyer_report"] as const;

/**
 * "Qui a regardé vos informations" (drawing settings-desktop, privacy): every time a store looked at
 * her record, her number or her address inside an order with her, or checked her number, logged and
 * shown to her (GET /me/record/views), newest first, "Voir plus" for older ones. Only the store's
 * public name: never a person.
 */
export function WhoLooked({ nickname }: { nickname: string | null }) {
  const t = useTranslations("settings.privacy.looked");
  const format = useFormatter();
  const [items, setItems] = useState<View[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    recordViews(null, c.signal).then(
      (r) => {
        setItems(r.items);
        setNext(r.next_cursor);
      },
      () => setItems([]),
    );
    return () => c.abort();
  }, []);
  const more = async () => {
    if (!next) return;
    setBusy(true);
    try {
      const r = await recordViews(next);
      setItems((x) => [...(x ?? []), ...r.items]);
      setNext(r.next_cursor);
    } catch {
      // the button stays: she can try again
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="px-[26px] py-4" aria-labelledby="who-looked" data-testid="settings-looked">
      <div className="flex flex-wrap items-center gap-2">
        <h3
          id="who-looked"
          className="m-0 flex-1 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-text uppercase"
        >
          {t("k")}
        </h3>
        <span className="inline-flex h-6 items-center gap-1.5 rounded-xs border border-line px-2 font-mono text-[10.5px] text-muted">
          <Icon name="padlock" size={11} />
          {t("all")}
        </span>
      </div>
      {items && !items.length ? (
        <p className="m-0 mt-2 text-[12.5px] text-muted">{t("none")}</p>
      ) : null}
      <ul className="m-0 mt-2 list-none p-0">
        {(items ?? []).map((v) => (
          <li
            key={v.id}
            className="flex items-center gap-3 border-t border-line2 py-2.5 first:border-t-0"
            data-testid="looked-row"
          >
            <span className="bg-avatar-bg grid size-[30px] shrink-0 place-items-center rounded-md font-display text-[11px] font-bold text-avatar-text">
              {v.store.name.slice(0, 2).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1 text-[13px]">
              {v.store.slug ? (
                <Link href={storeHref(v.store.slug)} className="font-bold text-text no-underline">
                  {v.store.name}
                </Link>
              ) : (
                <strong>{v.store.name}</strong>
              )}{" "}
              {(WHAT as readonly string[]).includes(v.what) ? t(`what.${v.what}`) : v.what}
            </span>
            <span className="shrink-0 font-mono text-[11px] text-faint">
              {format.dateTime(new Date(v.at), {
                day: "2-digit",
                month: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
              })}
              {v.order_reference ? ` · ${v.order_reference}` : ""}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {next ? (
          <button
            type="button"
            onClick={() => void more()}
            disabled={busy}
            className="inline-flex h-8 items-center rounded-sm border border-line px-3 text-[12.5px] font-bold text-text hover:bg-panel2 disabled:opacity-60"
            data-testid="looked-more"
          >
            {t("more")}
          </button>
        ) : null}
        <span className="flex-1 text-[11.5px] text-muted">{t("sub")}</span>
        {nickname ? (
          <Link href={profileHref(nickname)} className="text-[12.5px] font-bold text-text">
            {t("go")} ›
          </Link>
        ) : null}
      </div>
    </section>
  );
}
