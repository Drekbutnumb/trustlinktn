"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Icon } from "@/components/ui";
import { Link, useFormatter } from "@/i18n";
import { useMe } from "@/lib/api";
import { dashboardHref, disputeHref, orderHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { getTodo, type Todo, type TodoItem } from "../api";
import styles from "../home.module.css";

type Category = "all" | "dispute" | "orders" | "store";

/** Where an item leads (the page where it is done). */
function hrefOf(item: TodoItem): string {
  if (item.claim_id) return disputeHref(item.claim_id);
  if (item.order_id) return orderHref(item.order_id);
  if (item.kind === "orders_to_ship") return dashboardHref("orders");
  if (item.kind === "rating_unanswered" || item.kind === "photo_elsewhere")
    return dashboardHref("products");
  return ROUTES.disputes;
}

/** "2 j 04 h" before a deadline, and how much of the time is left (0…1). */
function clockOf(item: TodoItem, now: number): { d: number; h: number; rest: number } | null {
  if (!item.deadline) return null;
  const end = Date.parse(item.deadline);
  const ms = Math.max(0, end - now);
  const hours = Math.floor(ms / 3_600_000);
  const start = item.started_at ? Date.parse(item.started_at) : end - 10 * 86_400_000;
  const rest = end > start ? Math.min(1, ms / (end - start)) : 0;
  return { d: Math.floor(hours / 24), h: hours % 24, rest };
}

/**
 * "À vous" (drawing "À vous, version 2"): closed, one bar with the most urgent thing, its clock and a
 * dot per other thing; open, the urgent thing with what it answers to, the other things in one line
 * each, and "pour info". Signed-in readers only; nothing pending shows nothing.
 */
export function AVous() {
  const t = useTranslations("home.avous");
  const format = useFormatter();
  const { isSignedIn, me } = useMe();
  const [todo, setTodo] = useState<Todo | null>(null);
  const [open, setOpen] = useState(false);
  const [cat, setCat] = useState<Category>("all");
  const [now] = useState(() => Date.now());

  useEffect(() => {
    if (!isSignedIn) return;
    const controller = new AbortController();
    getTodo(controller.signal).then(setTodo, () => undefined);
    return () => controller.abort();
  }, [isSignedIn]);

  if (!todo || (todo.items.length === 0 && todo.info.length === 0)) return null;
  const [urgent, ...rest] = todo.items;
  const until = (iso: string) =>
    format.dateTime(new Date(iso), {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  const untilShort = (iso: string) =>
    format.dateTime(new Date(iso), { weekday: "short", hour: "2-digit", minute: "2-digit" });
  const clock = urgent ? clockOf(urgent, now) : null;
  const store = me?.verified_store ?? false;
  const shown = rest.filter((r) => cat === "all" || r.category === cat);

  return (
    <section
      aria-labelledby="avous-title"
      className="relative mt-4 overflow-hidden rounded-xl border border-line bg-panel"
      style={{ boxShadow: "inset 3px 0 0 var(--red)" }}
      data-testid="avous"
    >
      {urgent ? (
        <div className="flex flex-wrap items-center gap-3 px-4 py-3">
          <button
            type="button"
            aria-expanded={open}
            aria-controls="avous-rows"
            aria-label={open ? t("close") : t("open")}
            onClick={() => setOpen((o) => !o)}
            className={styles.iconBtn}
          >
            <Icon
              name="chevronDown"
              size={16}
              strokeWidth={2.4}
              className={cn(!open && "-rotate-90 rtl:rotate-90")}
            />
          </button>
          {clock ? <Ring rest={clock.rest} label={t("days", { d: clock.d })} /> : null}
          <Link href={hrefOf(urgent)} className="min-w-0 flex-1 text-text no-underline">
            <span className="block font-mono text-[11px] font-semibold tracking-[0.14em] text-red-text">
              {t("k", { n: todo.counts.all })}
            </span>
            <span id="avous-title" className="block truncate text-[15px] font-bold">
              <ItemTitle item={urgent} short />
              {urgent.deadline ? (
                <span className="font-normal text-muted">
                  {" "}
                  · {t("before", { when: untilShort(urgent.deadline) })}
                </span>
              ) : null}
            </span>
          </Link>
          {rest.length > 0 ? (
            <span
              className="flex items-center gap-1.5 text-[12.5px] font-bold"
              title={rest.map((r) => r.kind).join(" · ")}
            >
              {rest.slice(0, 4).map((r, i) => (
                <span key={i} aria-hidden="true" className="size-[7px] rounded-full bg-red" />
              ))}
              {t("more", { n: rest.length })}
            </span>
          ) : null}
          <Link
            href={hrefOf(urgent)}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-line-hi px-3.5 text-[14px] font-bold text-text no-underline"
          >
            {t(`cta.${urgent.kind}`)}
            <Icon name="arrowRight" size={15} strokeWidth={2.4} />
          </Link>
        </div>
      ) : null}

      {open || !urgent ? (
        <div id="avous-rows" className="border-t border-line2 px-4 pt-3 pb-4">
          {urgent ? (
            <>
              {store ? (
                <div role="group" aria-label={t("catsAria")} className="mb-3 flex flex-wrap gap-2">
                  {(["all", "dispute", "orders", "store"] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={cat === c}
                      onClick={() => setCat(c)}
                      className={cn(styles.pill, "h-7 px-2.5 text-[12.5px]")}
                    >
                      {t(`cats.${c}`)} {todo.counts[c]}
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="rounded-lg border border-line px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-[15px]">
                    <ItemTitle item={urgent} />
                  </strong>
                  <span className={styles.chip}>{t(`cats.${urgent.category}`)}</span>
                </div>
                {urgent.title ? (
                  <div className="mt-0.5 text-[13px] text-muted">« {urgent.title} »</div>
                ) : null}
                {urgent.deadline ? (
                  <div className="mt-1 text-[13px] font-bold text-red-text">
                    {t("before", { when: until(urgent.deadline) })}
                  </div>
                ) : null}
                {urgent.quote ? (
                  <Link
                    href={hrefOf(urgent)}
                    className="mt-2.5 flex flex-col gap-0.5 rounded-md border border-line2 px-3 py-2 text-text no-underline"
                    style={{
                      borderInlineStart: `3px solid ${urgent.quote.side === "claimant" ? "var(--buyer)" : "var(--seller)"}`,
                    }}
                  >
                    <span className="text-[12.5px]">
                      <strong>
                        {urgent.quote.side === "claimant"
                          ? t("buyer")
                          : (urgent.store?.name ?? t("store"))}
                      </strong>{" "}
                      <span className="text-muted">
                        {t("quoteMeta", {
                          date: format.dateTime(new Date(urgent.quote.at), {
                            day: "2-digit",
                            month: "2-digit",
                          }),
                          proofs: urgent.quote.proofs,
                        })}
                      </span>
                    </span>
                    <span className={cn("text-[13.5px]", styles.clamp2)}>
                      « {urgent.quote.text} »
                    </span>
                  </Link>
                ) : null}
              </div>
              {shown.length > 0 ? (
                <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
                  {shown.map((r, i) => (
                    <li
                      key={`${r.kind}-${i}`}
                      className="flex flex-wrap items-center gap-3 rounded-md border border-line px-3.5 py-2.5"
                    >
                      <span className="min-w-0 flex-1">
                        <strong className="block text-[14px]">
                          <ItemTitle item={r} />
                        </strong>
                        <span className="block truncate text-[12.5px] text-muted">
                          {r.title ?? (r.order_reference ? `#${r.order_reference}` : "")}
                          {r.deadline ? ` · ${t("before", { when: untilShort(r.deadline) })}` : ""}
                        </span>
                      </span>
                      <Link
                        href={hrefOf(r)}
                        className={cn(styles.flat, "border border-line text-text no-underline")}
                      >
                        {t(`cta.${r.kind}`)}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 mb-0 text-[13px] text-muted">{t("upToDate")}</p>
              )}
            </>
          ) : null}
          {todo.info.length > 0 ? (
            <div className={cn(urgent && "mt-4")}>
              <div className={styles.k}>{t("infoK")}</div>
              <ul className="m-0 mt-1.5 flex list-none flex-col gap-1 p-0">
                {todo.info.map((inf, i) => (
                  <li key={i}>
                    <Link
                      href={inf.claim_id ? disputeHref(inf.claim_id) : ROUTES.orders}
                      className="text-[13px] text-text no-underline hover:underline"
                    >
                      {/* the case number tells two lines of the same kind apart */}
                      {inf.case_number ? (
                        <>
                          <bdi className="font-mono text-[12px] text-muted">{inf.case_number}</bdi>
                          {" · "}
                        </>
                      ) : null}
                      {t(`info.${inf.kind}`, {
                        reference: inf.order_reference ?? "",
                        state: inf.public_state ?? "verified",
                      })}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
      {clock ? (
        <span
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-[3px] bg-red"
          style={{ width: `${Math.round(clock.rest * 100)}%` }}
        />
      ) : null}
    </section>
  );
}

/** A to-do's words: who or what, from its kind and facts. */
function ItemTitle({ item, short = false }: { item: TodoItem; short?: boolean }) {
  const t = useTranslations("home.avous.title");
  const values = {
    // who the reader answers: the buyer when the quote is the claimant's, else the store
    who: item.quote?.side === "claimant" ? "buyer" : "store",
    store: item.store?.name ?? "",
    n: item.count ?? 0,
    reference: item.order_reference ?? "",
  };
  // The store answers the buyer's claim; the buyer answers the store.
  const key =
    item.kind === "dispute_turn" && values.who === "buyer" ? "dispute_turn_buyer" : item.kind;
  return <>{short ? t(`short.${key}`, values) : t(`long.${key}`, values)}</>;
}

/** The ring that empties with the time left; the days in the middle. */
function Ring({ rest, label }: { rest: number; label: string }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative flex size-11 shrink-0 items-center justify-center">
      <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true" className="-rotate-90">
        <circle cx="22" cy="22" r={r} fill="none" stroke="var(--line)" strokeWidth="3" />
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke="var(--red)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={`${(c * rest).toFixed(1)} ${c.toFixed(1)}`}
        />
      </svg>
      <span className="absolute font-mono text-[11.5px] font-bold">{label}</span>
    </span>
  );
}
