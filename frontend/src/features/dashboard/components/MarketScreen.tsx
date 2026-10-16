"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button, Icon } from "@/components/ui";
import { DashboardFrame } from "@/features/shell";
import { Link } from "@/i18n";
import { ApiError } from "@/lib/api";
import { isolate } from "@/lib/bidi";
import { formatDinars, formatNumber } from "@/lib/money";
import { dashboardHref, storeHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  findStores,
  followStore,
  getBench,
  getMarketBoard,
  getWatch,
  unfollowStore,
  type Bench,
  type DirectoryStore,
  type MarketBoard,
  type Watch,
} from "../api";
import { labelEdge, prefillOf } from "../tools";
import { useSub } from "../useSub";
import { StoreGate } from "./StoreGate";

/**
 * "Ma boutique › Marché" (drawing dashboard-desktop, tab market; build map DSH-6, DSH-7): my prices
 * among close products of other stores (public prices only), what buyers search (and what finds
 * nothing), sold-out sizes with a waiting list, the watch on the stores I follow, hashtags. Nothing
 * here changes anyone's place on the Marché (sorting stays neutral).
 */
export function MarketScreen() {
  return (
    <StoreGate>
      <MarketTab />
    </StoreGate>
  );
}

function MarketTab() {
  const { sub, setSub } = useSub("market");
  const [board, setBoard] = useState<MarketBoard | null>(null);
  useEffect(() => {
    const c = new AbortController();
    getMarketBoard(c.signal).then(setBoard, () => undefined);
    return () => c.abort();
  }, []);
  return (
    <DashboardFrame tab="market" sub={sub} onSub={setSub}>
      <div data-testid="market-tab">
        {sub === "watch" ? (
          <WatchBox />
        ) : !board ? null : sub === "demand" ? (
          <Demand board={board} />
        ) : sub === "tags" ? (
          <Tags board={board} />
        ) : (
          <Prices board={board} />
        )}
      </div>
    </DashboardFrame>
  );
}

/** A label on its mark: running inward from an end of the line, or centred (any direction). */
const EDGE_CLASS = {
  start: "start-0",
  end: "end-0",
  center: "left-1/2 -translate-x-1/2",
} as const;

function Prices({ board }: { board: MarketBoard }) {
  const t = useTranslations("dashboard.market");
  const locale = useLocale();
  const dt = t("dt");
  const [pick, setPick] = useState<string | null>(null);
  const items = board.prices;
  const p =
    items.find((x) => x.product_id === pick) ?? items.find((x) => x.close.length) ?? items[0];
  if (!p) return <p className="m-0 text-[13px] text-muted">{t("position.none")}</p>;
  const mine = Number(p.price);
  const prices = p.close.map((c) => Number(c.price));
  const median = p.median != null ? Number(p.median) : null;
  const all = [mine, ...prices];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const at = (v: number) => (hi === lo ? 50 : ((v - lo) / (hi - lo)) * 100);
  const pct = median ? Math.round(((mine - median) / median) * 100) : null;
  const stores = new Set(p.close.map((c) => c.store.name)).size;
  return (
    <section className="flex flex-col gap-4" data-testid="market-prices">
      <div role="tablist" aria-label={t("productsAria")} className="flex flex-wrap gap-2">
        {items.map((x) => (
          <button
            key={x.product_id}
            type="button"
            role="tab"
            aria-selected={x.product_id === p.product_id}
            onClick={() => setPick(x.product_id)}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-bold",
              x.product_id === p.product_id
                ? "border-line-hi bg-panel text-text"
                : "border-line text-muted",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "size-2 rounded-full",
                x.position === "above"
                  ? "bg-warn-text"
                  : x.position === "below"
                    ? "bg-green"
                    : "bg-line-hi",
              )}
            />
            {x.name}
          </button>
        ))}
      </div>
      <div className="rounded-xl border border-line bg-panel p-4">
        <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("whereK")}
        </p>
        <p className="m-0 mt-1 font-display text-[22px] font-bold">
          {pct == null
            ? t("position.none")
            : pct > 0
              ? t("above", { n: pct })
              : pct < 0
                ? t("below", { n: -pct })
                : t("atMedian")}
        </p>
        {p.close.length ? (
          <p className="m-0 mt-1 text-[13px] text-muted">
            {t("rangeSay", {
              name: p.name,
              n: p.close.length,
              stores,
              lo: formatDinars(Math.min(...prices), locale),
              hi: formatDinars(Math.max(...prices), locale),
            })}
          </p>
        ) : null}
        {p.close.length ? (
          <div className="relative mt-8 mb-8 h-[2px] bg-line-hi" aria-hidden>
            {p.close.map((c) => (
              <span
                key={c.product_id}
                className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-muted rtl:translate-x-1/2"
                style={{ insetInlineStart: `${at(Number(c.price))}%` }}
                title={`${c.store.name} · ${formatDinars(c.price, locale)} ${dt}`}
              />
            ))}
            {median != null ? (
              <span
                className="absolute -top-4 h-8 w-px bg-text"
                style={{ insetInlineStart: `${at(median)}%` }}
              >
                <span
                  className={cn(
                    "absolute top-9 font-mono text-[10.5px] whitespace-nowrap text-muted",
                    EDGE_CLASS[labelEdge(at(median))],
                  )}
                >
                  {t("medianLabel", { v: formatDinars(median, locale) })}
                </span>
              </span>
            ) : null}
            <span
              className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red rtl:translate-x-1/2"
              style={{ insetInlineStart: `${at(mine)}%` }}
            >
              <span
                className={cn(
                  "absolute -top-6 font-mono text-[10.5px] whitespace-nowrap text-red-text",
                  EDGE_CLASS[labelEdge(at(mine))],
                )}
              >
                {t("you", { v: formatDinars(mine, locale) })}
              </span>
            </span>
          </div>
        ) : null}
        <p className="m-0 text-[12px] text-muted">{t("alertNote")}</p>
      </div>
      <div className="grid grid-cols-2 items-start gap-4 max-[900px]:grid-cols-1">
        {p.close.length ? (
          <section
            className="rounded-xl border border-line bg-panel p-4"
            data-testid="market-closest"
          >
            <p className="m-0 mb-2 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {t("closestK")}
            </p>
            <ul className="m-0 list-none divide-y divide-line2 p-0 text-[13px]">
              {[...p.close]
                .sort((x, y) => Math.abs(Number(x.price) - mine) - Math.abs(Number(y.price) - mine))
                .map((c) => {
                  const d = Math.round((Number(c.price) - mine) * 1000) / 1000;
                  return (
                    <li key={c.product_id} className="flex items-center gap-3 py-2">
                      <span className="min-w-0 flex-1">
                        <strong className="block truncate">{c.name}</strong>
                        {c.store.slug ? (
                          <Link href={storeHref(c.store.slug)} className="text-[12px] text-muted">
                            {c.store.name}
                          </Link>
                        ) : (
                          <span className="text-[12px] text-muted">{c.store.name}</span>
                        )}
                      </span>
                      <span className="text-end">
                        <strong className="block font-mono">
                          {formatDinars(c.price, locale)} {dt}
                        </strong>
                        <span
                          className={cn("text-[11.5px]", d < 0 ? "text-warn-text" : "text-muted")}
                        >
                          {d < 0
                            ? t("cheaper", { v: formatDinars(-d, locale) })
                            : d > 0
                              ? t("dearer", { v: formatDinars(d, locale) })
                              : t("samePrice")}
                        </span>
                      </span>
                    </li>
                  );
                })}
            </ul>
          </section>
        ) : null}
        <BenchBox />
      </div>
    </section>
  );
}

/** "Vous et votre catégorie" (drawn under Les prix): three facts of mine against the category's
 * median, on a range from its low (10th percentile) to its high (90th); the red bar is me. */
function BenchBox() {
  const t = useTranslations("dashboard.market.bench");
  const locale = useLocale();
  const [bench, setBench] = useState<Bench | null>(null);
  useEffect(() => {
    const c = new AbortController();
    getBench(c.signal).then(setBench, () => undefined);
    return () => c.abort();
  }, []);
  if (!bench) return null;
  const show = (v: number | null | undefined, unit: string) => {
    if (v == null) return "—";
    if (unit === "minutes")
      return v < 60 ? t("min", { n: Math.round(v) }) : t("hours", { n: Math.round(v / 60) });
    if (unit === "days") return t("days", { n: formatNumber(v, locale) });
    return t("pct", { n: Math.round(v) });
  };
  return (
    <section className="rounded-xl border border-line bg-panel p-4" data-testid="market-bench">
      <p className="m-0 mb-1 flex items-center gap-2.5 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
        <span aria-hidden className="size-[7px] rounded-full bg-(--tint)" />
        {t("k")}
      </p>
      {bench.rows.map((r) => {
        const lo = r.low ?? 0;
        const hi = r.high ?? 0;
        const span = hi - lo || 1;
        const at = (v: number) => Math.min(96, Math.max(4, ((v - lo) / span) * 100));
        const gap =
          r.unit === "percent" && r.mine != null && r.median != null
            ? Math.round(Math.abs(r.mine - r.median))
            : 0;
        return (
          <div key={r.key} className="border-b border-line2 py-2.5 last:border-b-0">
            <div className="flex justify-between gap-2.5 text-[13px]">
              <strong>{t(`rows.${r.key}` as "rows.reply_time")}</strong>
              <span className="text-muted">
                <strong className="text-red-text">{t("you", { v: show(r.mine, r.unit) })}</strong> ·{" "}
                {r.under_five ? t("fewStores") : t("category", { v: show(r.median, r.unit) })}
              </span>
            </div>
            {!r.under_five && r.median != null && r.mine != null ? (
              <div className="relative mt-1.5 h-4" aria-hidden>
                <span className="absolute inset-x-0 top-1 h-2 rounded-bar bg-[repeating-linear-gradient(90deg,var(--line-hi)_0_4px,transparent_4px_8px)]" />
                <span
                  className="absolute top-[3px] h-2.5 w-0.5 -translate-x-1/2 rounded-bar bg-muted"
                  style={{ insetInlineStart: `${at(r.median)}%` }}
                />
                <span
                  className="absolute top-0 h-4 w-[3px] -translate-x-1/2 rounded-bar bg-red"
                  style={{ insetInlineStart: `${at(r.mine)}%` }}
                />
              </div>
            ) : null}
            {r.better != null && !r.under_five ? (
              <p className={cn("m-0 mt-1 text-[12px]", r.better ? "text-green" : "text-warn-text")}>
                {r.better
                  ? t(`say.${r.key}.better` as "say.reply_time.better")
                  : t(`say.${r.key}.worse` as "say.reply_time.worse", { n: gap })}
              </p>
            ) : null}
          </div>
        );
      })}
      <p className="m-0 mt-2 text-[11.5px] text-muted">{t("note", { n: bench.stores })}</p>
    </section>
  );
}

function Demand({ board }: { board: MarketBoard }) {
  const t = useTranslations("dashboard.market");
  const locale = useLocale();
  const d = board.demand;
  return (
    <section className="grid grid-cols-2 gap-4 max-[900px]:grid-cols-1" data-testid="market-demand">
      <List title={t("searchesK")} rows={d.searches.map((s) => ({ k: s.q, v: String(s.n) }))} />
      <EmptySearches rows={d.empty} />
      <List
        title={t("soldOutK")}
        rows={d.sold_out.map((s) => ({
          k: `${s.name} · ${Object.values(s.options).join(" / ")}`,
          v: t("waiting", { n: s.waiting }),
          href: `${dashboardHref("stock")}`,
        }))}
      />
      <List
        title={t("savesK")}
        rows={d.saves.map((s) => ({ k: nameOf(s.category.name, locale), v: String(s.n) }))}
      />
    </section>
  );
}

/** "Ce qui ne trouve rien" (drawn: "Cherché, mais introuvable"): each search with "Créer ce
 * produit", which opens the product window with the search's words as a draft. */
function EmptySearches({ rows }: { rows: MarketBoard["demand"]["empty"] }) {
  const t = useTranslations("dashboard.market");
  return (
    <section className="rounded-xl border border-line bg-panel p-4" data-testid="market-empty">
      <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
        {t("emptyK")}
      </p>
      <p className="m-0 mt-1 text-[12px] text-muted">{t("emptyNote")}</p>
      <ul className="m-0 mt-2 list-none p-0 text-[13px]">
        {rows.map((r) => {
          const fill = prefillOf(r.q);
          const href = `${dashboardHref("products")}?product=new&name=${encodeURIComponent(
            fill.name,
          )}&tags=${encodeURIComponent(fill.hashtags.join(","))}`;
          return (
            <li key={r.q} className="flex items-center gap-2 border-b border-line2 py-1.5">
              <span className="min-w-0 flex-1 truncate">{r.q}</span>
              <span className="shrink-0 font-mono text-[12px] text-muted">
                {t("searchesN", { n: r.n })}
              </span>
              <Link
                href={href}
                className="shrink-0 rounded-md border border-line px-2 py-1 text-[12px] font-bold text-text no-underline"
                data-testid="create-from-search"
              >
                {t("createProduct")}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Tags({ board }: { board: MarketBoard }) {
  const t = useTranslations("dashboard.market");
  return (
    <section data-testid="market-tags">
      <table className="w-full border-collapse rounded-xl border border-line bg-panel text-[13px]">
        <thead>
          <tr className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            <th className="p-2.5 text-start font-normal">{t("col.tag")}</th>
            <th className="p-2.5 text-end font-normal">{t("col.mine")}</th>
            <th className="p-2.5 text-end font-normal">{t("col.market")}</th>
            <th className="p-2.5 text-end font-normal">{t("col.trend")}</th>
          </tr>
        </thead>
        <tbody>
          {board.tags.map((x) => (
            <tr key={x.tag} className="border-t border-line2">
              <td className="p-2.5 font-bold">#{x.tag}</td>
              <td className="p-2.5 text-end font-mono">{x.mine}</td>
              <td className="p-2.5 text-end font-mono">{x.market}</td>
              <td
                className={cn(
                  "p-2.5 text-end font-mono",
                  (x.trend.percent ?? 0) > 0
                    ? "text-green"
                    : (x.trend.percent ?? 0) < 0
                      ? "text-warn-text"
                      : "text-muted",
                )}
              >
                {x.trend.searches}
                {x.trend.percent == null
                  ? ""
                  : ` (${x.trend.percent > 0 ? "+" : ""}${x.trend.percent} %)`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="m-0 mt-2 text-[12px] text-muted">{t("tagsNote")}</p>
    </section>
  );
}

function WatchBox() {
  const t = useTranslations("dashboard.market");
  const format = useFormatter();
  const locale = useLocale();
  // each event's age is counted from now, as on Aujourd'hui (not from the newest event)
  const [now] = useState(() => Date.now());
  const [w, setW] = useState<Watch | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    getWatch(c.signal).then(setW, () => undefined);
    return () => c.abort();
  }, [round]);
  if (!w) return null;
  return (
    <section
      className="grid grid-cols-[minmax(0,1fr)_280px] gap-4 max-[900px]:grid-cols-1"
      data-testid="market-watch"
    >
      <ul className="m-0 list-none divide-y divide-line2 overflow-hidden rounded-xl border border-line bg-panel p-0">
        {w.events.length === 0 ? (
          <li className="p-4 text-[13px] text-muted">{t("watchNone")}</li>
        ) : null}
        {w.events.map((e, i) => (
          <li
            key={`${e.product.id}-${e.at}-${i}`}
            className="flex flex-wrap items-center gap-2 px-4 py-3 text-[13px]"
          >
            <strong>
              <bdi>{e.store.name}</bdi>
            </strong>
            <span className="text-muted">
              {t(`event.${e.kind}`, {
                product: isolate(e.product.name, locale),
                from: e.from != null ? formatDinars(e.from, locale) : "",
                to: e.to != null ? formatDinars(e.to, locale) : "",
              })}
            </span>
            {e.close_to.length ? (
              <span className="rounded-full border border-warn-text px-2 py-0.5 text-[11px] font-bold text-warn-text">
                {t("closeToMine")}
              </span>
            ) : null}
            <span className="flex-1" />
            <span className="font-mono text-[11px] text-muted">
              {format.relativeTime(new Date(e.at), now)}
            </span>
          </li>
        ))}
      </ul>
      <section className="rounded-xl border border-line bg-panel p-4">
        <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("followedK")}
        </p>
        <ul className="m-0 mt-2 list-none p-0 text-[13px]" data-testid="watch-followed">
          {w.stores.map((s) => (
            <li key={s.profile_id} className="flex items-center gap-2 border-b border-line2 py-1.5">
              <span className="min-w-0 flex-1 truncate">
                {s.slug ? (
                  <Link href={storeHref(s.slug)} className="font-bold text-text">
                    {s.name}
                  </Link>
                ) : (
                  s.name
                )}
              </span>
              <button
                type="button"
                title={t("watch.unfollow", { name: s.name })}
                aria-label={t("watch.unfollow", { name: s.name })}
                onClick={() =>
                  void unfollowStore(s.profile_id).then(
                    () => setRound((n) => n + 1),
                    () => undefined,
                  )
                }
                className="grid size-6 shrink-0 place-items-center rounded-full border-0 bg-transparent p-0 text-muted hover:text-text"
                data-testid="watch-unfollow"
              >
                <Icon name="close" size={11} />
              </button>
            </li>
          ))}
        </ul>
        <FollowSearch
          following={new Set(w.stores.map((s) => s.profile_id))}
          onFollowed={() => setRound((n) => n + 1)}
        />
        <p className="m-0 mt-2 text-[12px] text-muted">{t("followNote")}</p>
      </section>
    </section>
  );
}

/** "Suivre une boutique": a verified store found by its name or link (the opt-in directory), then
 * followed; its products then show in the watch. Never a person, never ranked. */
function FollowSearch({
  following,
  onFollowed,
}: {
  following: Set<string>;
  onFollowed: () => void;
}) {
  const t = useTranslations("dashboard.market.watch");
  const errors = useTranslations("errors.codes");
  const [q, setQ] = useState("");
  const [found, setFound] = useState<DirectoryStore[] | null>(null);
  const [say, setSay] = useState<string | null>(null);
  const search = async () => {
    const text = q.trim();
    setSay(null);
    if (text.length < 2) return;
    const page = await findStores(text).catch(() => null);
    setFound(page ? page.items.filter((s) => s.verified && !s.viewer.is_owner) : []);
  };
  const follow = async (s: DirectoryStore) => {
    setSay(null);
    try {
      await followStore(s.profile_id);
      setFound((list) => (list ?? []).filter((x) => x.profile_id !== s.profile_id));
      onFollowed();
    } catch (e) {
      setSay(
        e instanceof ApiError && errors.has(e.code as never)
          ? errors(e.code as never)
          : t("failed"),
      );
    }
  };
  return (
    <div className="mt-3" data-testid="watch-follow">
      <p className="m-0 mb-1.5 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
        {t("followK")}
      </p>
      <form
        role="search"
        className="flex gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("searchPh")}
          aria-label={t("searchPh")}
          className="h-9 min-w-0 flex-1 rounded-md border border-line bg-input px-2.5 text-[13px] text-text"
          data-testid="watch-search"
        />
        <Button type="submit" size="sm" variant="secondary" className="h-9">
          {t("find")}
        </Button>
      </form>
      {found && found.length === 0 ? (
        <p className="m-0 mt-1.5 text-[12px] text-muted">{t("none")}</p>
      ) : null}
      {found && found.length ? (
        <ul className="m-0 mt-1.5 list-none p-0 text-[13px]">
          {found.map((s) => (
            <li key={s.profile_id} className="flex items-center gap-2 border-b border-line2 py-1.5">
              <span className="min-w-0 flex-1 truncate font-bold">{s.display_name}</span>
              {following.has(s.profile_id) || s.viewer.following ? (
                <span className="text-[12px] text-muted">{t("following")}</span>
              ) : (
                <Button size="sm" onClick={() => void follow(s)} data-testid="watch-follow-store">
                  {t("follow")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {say ? (
        <p role="alert" className="m-0 mt-1.5 text-[12px] text-red-text">
          {say}
        </p>
      ) : null}
    </div>
  );
}

function List({
  title,
  note,
  rows,
}: {
  title: string;
  note?: string;
  rows: { k: string; v: string; href?: string }[];
}) {
  return (
    <section className="rounded-xl border border-line bg-panel p-4">
      <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">{title}</p>
      {note ? <p className="m-0 mt-1 text-[12px] text-muted">{note}</p> : null}
      <ul className="m-0 mt-2 list-none p-0 text-[13px]">
        {rows.map((r) => (
          <li key={r.k} className="flex justify-between gap-2 border-b border-line2 py-1.5">
            {r.href ? (
              <Link href={r.href} className="min-w-0 truncate text-text">
                {r.k}
              </Link>
            ) : (
              <span className="min-w-0 truncate">{r.k}</span>
            )}
            <strong className="shrink-0 font-mono">{r.v}</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}

function nameOf(name: unknown, locale: string): string {
  if (typeof name === "string") return name;
  const n = (name ?? {}) as Record<string, string | undefined>;
  return n[locale] ?? n.fr ?? "";
}
