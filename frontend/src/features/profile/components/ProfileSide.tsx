"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { Icon } from "@/components/ui";
import { Link, useRouter } from "@/i18n";
import { orderHref, ROUTES, storeHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { replayTour, saveProfile, type MyProfile, type RecordView } from "../api";
import { HOME_TOUR, MATRIX, SHORTCUTS, type Eye } from "../data";

/**
 * The profile's side (drawing profile-desktop): for her, "Qui voit quoi" with her two switches,
 * "Qui a regardé" (every store that saw her record, her phone or her address, and why: the whole
 * list, a page at a time), and her shortcuts with "Relancer la visite" of the home; for a store inside an order, that order and "Un problème avec cette commande ?".
 */
export function ProfileSide({
  eye,
  isMe,
  mine,
  onSaved,
  views,
  viewsMore = false,
  onMoreViews,
  storeOrder,
}: {
  eye: Eye;
  isMe: boolean;
  mine: MyProfile | null;
  onSaved: (m: MyProfile) => void;
  views: RecordView[];
  /** More of "Qui a regardé" to read (`next_cursor`). */
  viewsMore?: boolean;
  onMoreViews?: () => Promise<void>;
  storeOrder: { id: string; reference: string; status: string } | null;
}) {
  const t = useTranslations("profile.side");
  const format = useFormatter();
  const sw = ((mine as { switches?: Record<string, boolean> } | null)?.switches ?? {}) as {
    show_finished_orders?: boolean;
    show_governorate?: boolean;
  };
  const [busy, setBusy] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [tour, setTour] = useState<"idle" | "busy" | "failed">("idle");
  const router = useRouter();
  const flip = async (key: "show_finished_orders" | "show_governorate") => {
    setBusy(true);
    try {
      onSaved(await saveProfile({ switches: { [key]: !sw[key] } }));
    } finally {
      setBusy(false);
    }
  };

  if (storeOrder)
    return (
      <aside className="flex flex-col gap-3.5" data-testid="profile-side">
        <section className="rounded-xl border border-line bg-panel px-[17px] py-[15px]">
          <p className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase">
            {t("yourOrder")}
          </p>
          <strong className="mt-1.5 block font-mono text-[15px]">{storeOrder.reference}</strong>
          <Link
            href={`${orderHref(storeOrder.id)}?as=store`}
            className="mt-3 inline-flex h-9 items-center rounded-sm border border-line px-3 text-[13px] font-bold text-text no-underline"
          >
            {t("seeOrder")}
          </Link>
        </section>
        <section className="rounded-xl border border-line bg-panel px-[17px] py-[15px]">
          <p className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase">
            {t("problemK")}
          </p>
          <p className="m-0 mt-1.5 text-[13px] text-muted">{t("problemText")}</p>
          <Link
            href={`${ROUTES.newClaim}?about=buyer`}
            className="mt-2.5 inline-block text-[13px] font-bold text-text"
          >
            {t("reportWithProof")} ›
          </Link>
        </section>
      </aside>
    );

  if (!isMe) return <aside />;

  return (
    <aside className="flex flex-col gap-3.5" data-testid="profile-side">
      <section className="rounded-xl border border-line bg-panel px-[17px] py-[15px]">
        <div className="flex items-center gap-2">
          <p className="m-0 flex-1 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-(--stx) uppercase">
            {t("whoK")}
          </p>
          <span className="text-[11px] text-faint">{t("whoSub")}</span>
        </div>
        <div className="mt-2.5 grid grid-cols-[minmax(0,1fr)_38px_38px_38px] items-center gap-x-0.5">
          <span />
          {(["public", "store", "you"] as const).map((h) => (
            <span
              key={h}
              className="pb-1.5 text-center font-mono text-[9px] tracking-[0.08em] text-faint uppercase"
            >
              {t(`cols.${h}`)}
            </span>
          ))}
          {MATRIX.map((m) => {
            const pub = m.pub === "switch" ? !!sw.show_finished_orders : m.pub;
            return [
              <span
                key={`${m.key}-k`}
                className="border-t border-line2 py-[7px] text-[12.5px] leading-[1.35]"
              >
                {t(`matrix.${m.key}` as "matrix.profile")}
              </span>,
              ...[pub, m.store, true].map((on, i) => (
                <span
                  key={`${m.key}-${i}`}
                  className="flex justify-center border-t border-line2 py-[7px]"
                >
                  <i
                    className={cn(
                      "size-[9px] rounded-full",
                      on ? "bg-green" : "border-[1.5px] border-line-hi",
                    )}
                  />
                </span>
              )),
            ];
          })}
        </div>
        <p className="m-0 mt-2 text-[11.5px] leading-[1.45] text-faint">{t("matrixNote")}</p>
        {(["show_finished_orders", "show_governorate"] as const).map((k) => (
          <div
            key={k}
            className="mt-2.5 flex items-center gap-2.5 border-t border-dashed border-line-hi pt-2.5"
          >
            <span className="flex-1">
              <strong className="block text-[13px]">{t(`switches.${k}.k`)}</strong>
              <span className="block text-[12px] leading-[1.4] text-muted">
                {t(`switches.${k}.sub`)}
              </span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={!!sw[k]}
              aria-label={t(`switches.${k}.k`)}
              disabled={busy || !mine}
              onClick={() => void flip(k)}
              className={cn(
                "relative h-[22px] w-[38px] shrink-0 rounded-full border motion-safe:transition-colors motion-safe:duration-normal",
                sw[k] ? "border-text bg-text" : "border-line-hi bg-input",
              )}
              data-testid={`switch-${k}`}
            >
              <span
                className={cn(
                  "absolute top-[2px] size-4 rounded-full motion-safe:transition-[inset-inline-start] motion-safe:duration-normal",
                  sw[k] ? "start-[18px] bg-bg" : "start-[2px] bg-muted",
                )}
              />
            </button>
          </div>
        ))}
      </section>

      {eye === "me" ? (
        <section
          className="rounded-xl border border-line bg-panel px-[17px] py-[15px]"
          data-testid="who-looked"
        >
          <div className="flex items-center gap-2">
            <p className="m-0 flex-1 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase">
              {t("lookedK")}
            </p>
            <span className="inline-flex h-5 items-center gap-[5px] rounded-xs border border-line px-[7px] font-mono text-[9.5px] font-semibold tracking-[0.06em] whitespace-nowrap text-faint">
              <Icon name="padlock" size={10} />
              {t("lookedAll")}
            </span>
          </div>
          {views.length === 0 ? (
            <p className="m-0 mt-2 text-[12.5px] text-muted">{t("lookedNone")}</p>
          ) : (
            <ul className="m-0 mt-2 list-none p-0">
              {views.map((v, i) => {
                const store =
                  (v as { store?: { name?: string; slug?: string | null } }).store ?? {};
                return (
                  <li
                    key={i}
                    className="flex items-start gap-2.5 border-t border-line2 py-2 first:border-t-0"
                  >
                    <span className="bg-avatar-bg grid size-[30px] shrink-0 place-items-center rounded-md font-display text-[11px] font-bold text-avatar-text">
                      {(store.name ?? "?").slice(0, 2).toUpperCase()}
                    </span>
                    <span className="min-w-0 text-[12.5px]">
                      {store.slug ? (
                        <Link
                          href={storeHref(store.slug)}
                          className="font-bold text-text no-underline"
                        >
                          {store.name}
                        </Link>
                      ) : (
                        <strong>{store.name}</strong>
                      )}{" "}
                      {t(
                        `why.${(v as { what?: string; why?: string }).what ?? (v as { why?: string }).why ?? "record"}` as "why.order",
                      )}
                      <span className="block font-mono text-[10.5px] text-faint">
                        {format.dateTime(new Date((v as { at: string }).at), {
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                        {(v as { order_reference?: string | null }).order_reference
                          ? ` · ${(v as { order_reference?: string | null }).order_reference}`
                          : ""}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {viewsMore && onMoreViews ? (
            <button
              type="button"
              disabled={moreBusy}
              onClick={() => {
                setMoreBusy(true);
                void onMoreViews().finally(() => setMoreBusy(false));
              }}
              className="mt-1 border-0 bg-transparent p-0 text-[12.5px] font-bold text-text disabled:opacity-60"
              data-testid="who-looked-more"
            >
              {t(moreBusy ? "lookedLoading" : "lookedMore")} ›
            </button>
          ) : null}
          <p className="m-0 mt-2 text-[11.5px] text-muted">{t("lookedNote")}</p>
        </section>
      ) : null}

      <section className="rounded-xl border border-line bg-panel px-[17px] py-[15px]">
        <p className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase">
          {t("shortsK")}
        </p>
        {SHORTCUTS.map((s) => (
          <Link
            key={s.key}
            href={
              s.key === "orders"
                ? ROUTES.orders
                : s.key === "disputes"
                  ? ROUTES.disputes
                  : s.key === "saved"
                    ? ROUTES.saved
                    : ROUTES.market
            }
            className="-mx-2.5 grid grid-cols-[34px_minmax(0,1fr)] items-center gap-2.5 rounded-tile px-2.5 py-[9px] text-text no-underline hover:bg-panel2"
          >
            <span className="grid size-[34px] place-items-center rounded-md bg-panel2">
              <Icon name={s.icon} size={15} />
            </span>
            <span className="text-[13.5px] font-bold">{t(`shorts.${s.key}`)}</span>
          </Link>
        ))}
        {/* the home's tour (home-desktop: "vous pouvez la relancer depuis le profil") */}
        <button
          type="button"
          disabled={tour === "busy"}
          onClick={() => {
            setTour("busy");
            replayTour(HOME_TOUR).then(
              () => router.push(ROUTES.home),
              () => setTour("failed"),
            );
          }}
          className="-mx-2.5 grid w-[calc(100%+20px)] grid-cols-[34px_minmax(0,1fr)] items-center gap-2.5 rounded-tile border-0 bg-transparent px-2.5 py-[9px] text-start text-text hover:bg-panel2 disabled:opacity-60"
          data-testid="replay-tour"
        >
          <span className="grid size-[34px] place-items-center rounded-md bg-panel2">
            <Icon name="reset" size={15} />
          </span>
          <span className="min-w-0">
            <span className="block text-[13.5px] font-bold">{t("tour.k")}</span>
            <span
              className={cn(
                "block text-[11.5px]",
                tour === "failed" ? "text-red-text" : "text-muted",
              )}
              role={tour === "failed" ? "alert" : undefined}
            >
              {t(tour === "failed" ? "tour.failed" : "tour.sub")}
            </span>
          </span>
        </button>
      </section>
    </aside>
  );
}
