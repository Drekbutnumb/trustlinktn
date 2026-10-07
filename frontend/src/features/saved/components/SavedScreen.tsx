"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Button, Icon, type IconName } from "@/components/ui";
import { AppPage } from "@/features/shell";
import { Link } from "@/i18n";
import { useMe } from "@/lib/api";
import { RequireAuth } from "@/lib/auth/guard";
import { formatDinars } from "@/lib/money";
import { disputeHref, postHref, ROUTES, storeHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  createList,
  markSeen,
  savedItems,
  unsave,
  updateSaved,
  watchList,
  type SavedKind,
  type SavedPage,
  removeGone,
} from "../api";
import { KINDS, KIND_LOOK } from "../data";

type Any = Record<string, unknown>;
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Any) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);
const list = (v: unknown) => (Array.isArray(v) ? (v as Any[]) : []);

/**
 * "Enregistrés" (docs/design/saved-desktop.dc.html; build map SAV-1…4): what she saved, of every
 * kind, with what changed since ("depuis votre dernière visite"), her lists and notes, the price and
 * stock alerts; a store also gets "Prix à suivre". Only she sees it.
 */
export function SavedScreen() {
  const t = useTranslations("saved");
  return (
    <RequireAuth fallback={<AppPage title={t("title")} />}>
      <Saved />
    </RequireAuth>
  );
}

function Saved() {
  const t = useTranslations("saved");
  const { me } = useMe();
  const isStore = !!me?.verified_store;
  const [kind, setKind] = useState<SavedKind>("all");
  const [listId, setListId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [page, setPage] = useState<SavedPage | null>(null);
  const [tick, setTick] = useState(0);
  const [newList, setNewList] = useState<string | null>(null);

  useEffect(() => {
    const c = new AbortController();
    const timer = window.setTimeout(
      () => savedItems({ kind, list: listId, q }, c.signal).then(setPage, () => undefined),
      q ? 250 : 0,
    );
    return () => {
      window.clearTimeout(timer);
      c.abort();
    };
  }, [kind, listId, q, tick]);
  const reload = () => setTick((n) => n + 1);
  // the page renders after sign-in, in the browser: the remembered layout is read once
  const [layout, setLayout] = useState<"grid" | "list">(() => {
    try {
      return typeof window !== "undefined" &&
        window.localStorage.getItem("tl_saved_layout") === "list"
        ? "list"
        : "grid";
    } catch {
      return "grid";
    }
  });
  const p = (page ?? {}) as Any;
  const items = list(p.items);
  const counts = obj(p.counts);
  const lists = list(p.lists);
  const changed = items.filter((i) => i.unseen === true);
  const drops = changed.filter((i) => num(obj(i.changes).dropped_by) > 0).length;
  const back = changed.filter((i) => obj(i.changes).back_in_stock === true).length;
  const fresh = changed.filter(
    (i) =>
      num(obj(i.changes).new_results) +
        num(obj(i.changes).new_products) +
        num(obj(i.changes).new_posts) +
        num(obj(i.changes).new_turns) >
      0,
  ).length;
  const gone = items.filter((i) => obj(i.changes).sold_out === true).length;

  return (
    <AppPage
      title={t("title")}
      titleExtra={
        <span className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted">
            <Icon name="padlock" size={11} />
            {t("private")}
          </span>
          <label className="flex h-9 w-64 items-center gap-2 rounded-md border border-line bg-panel px-3 max-[700px]:hidden">
            <Icon name="search" size={14} className="text-muted" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("searchPh")}
              aria-label={t("searchPh")}
              className="h-full flex-1 border-0 bg-transparent text-[13px] text-text outline-none"
            />
          </label>
        </span>
      }
    >
      <div className="flex flex-col gap-4" data-testid="saved">
        <section
          className="flex flex-wrap items-center gap-2 rounded-xl border border-line-hi bg-panel px-4 py-3"
          data-testid="since-last-visit"
        >
          <p className="m-0 font-mono text-[10.5px] font-bold tracking-[0.12em] uppercase">
            {t("since.k")}
          </p>
          {[
            { k: "drops", n: drops, dot: "bg-green" },
            { k: "back", n: back, dot: "bg-green" },
            { k: "fresh", n: fresh, dot: "bg-(--step-blue)" },
            { k: "gone", n: gone, dot: "bg-line-hi" },
          ]
            .filter((c) => c.n > 0)
            .map((c) => (
              <span
                key={c.k}
                className="inline-flex h-7 items-center gap-1.5 rounded-full border border-line px-2.5 text-[12px] font-bold"
              >
                <i className={cn("size-1.5 rounded-full", c.dot)} />
                {t(`since.${c.k}` as "since.drops", { n: c.n })}
              </span>
            ))}
          {changed.length ? null : (
            <span className="text-[12.5px] text-muted">{t("since.none")}</span>
          )}
          <span className="flex-1" />
          {gone ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void removeGone().then(reload, () => undefined)}
              data-testid="remove-gone"
            >
              {t("since.removeGone")}
            </Button>
          ) : null}
          {changed.length ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void markSeen().then(reload)}
              data-testid="mark-seen"
            >
              {t("since.markSeen")}
            </Button>
          ) : null}
        </section>

        <div
          role="tablist"
          aria-label={t("tabsAria")}
          className="flex flex-wrap gap-5 border-b border-line"
        >
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={kind === k}
              onClick={() => setKind(k)}
              className={cn(
                "-mb-px border-0 border-b-2 bg-transparent px-0 pb-2.5 text-[14px] font-bold",
                kind === k ? "border-red text-text" : "border-transparent text-muted",
              )}
              data-testid={`saved-tab-${k}`}
            >
              {t(`kinds.${k}`)}{" "}
              <span className="ms-1 font-mono text-[10.5px] text-muted">{num(counts[k])}</span>
            </button>
          ))}
          <span className="flex-1" />
          {/* drawn: "Grille" or a list, one per line (remembered on this device only) */}
          <span
            role="group"
            aria-label={t("layoutAria")}
            className="mb-1.5 inline-flex rounded-md border border-line p-0.5"
          >
            {(["grid", "list"] as const).map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={layout === l}
                onClick={() => {
                  setLayout(l);
                  try {
                    window.localStorage.setItem("tl_saved_layout", l);
                  } catch {
                    /* private window: this visit only */
                  }
                }}
                className={cn(
                  "h-7 rounded-sm border-0 px-2.5 text-[12px] font-bold",
                  layout === l ? "bg-panel2 text-text" : "bg-transparent text-muted",
                )}
                data-testid={`saved-layout-${l}`}
              >
                {t(`layout.${l}`)}
              </button>
            ))}
          </span>
        </div>

        <div className="grid grid-cols-[220px_minmax(0,1fr)] gap-5 max-[900px]:grid-cols-1">
          <aside className="flex flex-col gap-1" aria-label={t("lists.k")}>
            <p className="m-0 mb-1 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {t("lists.k")}
            </p>
            {[
              { id: null as string | null, name: t("lists.all"), count: num(counts.all) },
              ...lists.map((l) => ({ id: str(l.id), name: str(l.name), count: num(l.count) })),
            ].map((l) => (
              <button
                key={l.id ?? "all"}
                type="button"
                aria-pressed={listId === l.id}
                onClick={() => setListId(l.id)}
                className={cn(
                  "flex h-10 items-center gap-2 rounded-tile border px-2.5 text-start text-[13.5px] font-bold",
                  listId === l.id
                    ? "border-line-hi bg-panel text-text"
                    : "border-transparent bg-transparent text-muted",
                )}
              >
                <span className="flex-1 truncate">{l.name}</span>
                <span className="font-mono text-[11px]">{l.count}</span>
              </button>
            ))}
            {newList === null ? (
              <button
                type="button"
                onClick={() => setNewList("")}
                className="mt-1 border-0 bg-transparent p-0 text-start text-[12.5px] font-bold text-text"
              >
                + {t("lists.new")}
              </button>
            ) : (
              <form
                className="mt-1 flex gap-1.5"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newList.trim()) return;
                  await createList(newList.trim()).catch(() => undefined);
                  setNewList(null);
                  reload();
                }}
              >
                <input
                  autoFocus
                  value={newList}
                  onChange={(e) => setNewList(e.target.value)}
                  aria-label={t("lists.new")}
                  className="h-8 min-w-0 flex-1 rounded-md border border-line bg-input px-2 text-[13px] text-text outline-none"
                />
                <Button type="submit" size="sm">
                  {t("lists.add")}
                </Button>
              </form>
            )}
            <p className="m-0 mt-3 border-t border-line pt-3 text-[11.5px] leading-normal text-muted">
              {t("onlyCount")}
            </p>
          </aside>
          <div className="min-w-0">
            {page && items.length === 0 ? (
              <p
                className="m-0 rounded-lg border border-dashed border-line p-6 text-center text-[13.5px] text-muted"
                data-testid="saved-empty"
              >
                {t("empty")}
              </p>
            ) : (
              <ul
                className={cn(
                  "m-0 grid list-none gap-3 p-0",
                  layout === "list"
                    ? "grid-cols-1"
                    : "grid-cols-3 max-[1100px]:grid-cols-2 max-[560px]:grid-cols-1",
                )}
              >
                {items.map((it) => (
                  <li key={str(it.key)}>
                    <SavedCard it={it} lists={lists} onChanged={reload} />
                  </li>
                ))}
              </ul>
            )}
            {isStore ? <Watch /> : null}
          </div>
        </div>
      </div>
    </AppPage>
  );
}

function SavedCard({ it, lists, onChanged }: { it: Any; lists: Any[]; onChanged: () => void }) {
  const t = useTranslations("saved");
  const locale = useLocale();
  const format = useFormatter();
  const [now] = useState(() => Date.now());
  const type = str(it.type);
  const item = obj(it.item);
  const ch = obj(it.changes);
  const id =
    str(item.id) ||
    str(item.profile_id) ||
    str(item.case_number) ||
    str(it.key).split(":")[1] ||
    "";
  const look = KIND_LOOK[type as keyof typeof KIND_LOOK] ?? {
    icon: "bookmark" as IconName,
    color: "var(--muted)",
  };
  const [note, setNote] = useState<string | null>(null);
  const href =
    type === "product"
      ? `${ROUTES.market}?p=${id}`
      : type === "post"
        ? postHref(id)
        : type === "dispute"
          ? disputeHref(str(item.case_number) || id)
          : type === "store" && str(item.slug)
            ? storeHref(str(item.slug))
            : type === "search"
              ? `${ROUTES.market}?q=${encodeURIComponent(str(obj(item.query).q))}`
              : "#";
  const title =
    str(item.name) ||
    str(item.title) ||
    str(obj(item.title).text) ||
    str(obj(item.query).q) ||
    str(item.case_number);
  // the line under the title: the product's store, or a dispute's number and the store it concerns
  const sub =
    type === "dispute"
      ? [str(item.case_number), str(obj(item.respondent).name)].filter(Boolean).join(" · ")
      : str(obj(item.store).name);
  const photo = obj(list(item.photos)[0] ?? item.photo);
  const price = item.promo_price ?? item.price;
  const dropped = num(ch.dropped_by);
  return (
    <article
      className={cn(
        "relative flex h-full flex-col overflow-hidden rounded-xl border bg-panel",
        it.unseen ? "border-line-hi" : "border-line",
      )}
      data-testid="saved-card"
    >
      <span
        aria-hidden
        className="absolute end-3 top-0 z-10 h-6 w-4 [clip-path:polygon(0_0,100%_0,100%_100%,50%_75%,0_100%)]"
        style={{ background: look.color }}
      />
      {type === "product" ? (
        <Link href={href} className="relative block aspect-[4/3] overflow-hidden">
          <ProductPhoto
            url={str(photo.thumb_url) || str(photo.url) || null}
            seed={id}
            category={str(item.category_code) || null}
            className="size-full"
          />
          {price != null ? (
            <PriceTag
              amount={formatDinars(price as number, locale)}
              unit={t("dt")}
              size="sm"
              className="absolute start-0 bottom-3"
            />
          ) : null}
        </Link>
      ) : null}
      <div className="flex flex-1 flex-col gap-1.5 p-3.5">
        <span
          className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold tracking-[0.12em] uppercase"
          style={{ color: look.color }}
        >
          <Icon name={look.icon} size={11} />
          {t(`kindOne.${type}` as never)}
        </span>
        <Link href={href} className="line-clamp-2 text-[14.5px] font-bold text-text no-underline">
          {title}
        </Link>
        {sub ? <span className="text-[12px] text-muted">{sub}</span> : null}
        <div className="flex flex-wrap gap-1.5">
          {dropped > 0 ? (
            <Fact tone="green">{t("changes.dropped", { n: formatDinars(dropped, locale) })}</Fact>
          ) : null}
          {ch.back_in_stock ? <Fact tone="green">{t("changes.back")}</Fact> : null}
          {ch.sold_out ? <Fact tone="muted">{t("changes.soldOut")}</Fact> : null}
          {num(ch.new_results) ? (
            <Fact tone="blue">{t("changes.newResults", { n: num(ch.new_results) })}</Fact>
          ) : null}
          {num(ch.new_products) ? (
            <Fact tone="blue">{t("changes.newProducts", { n: num(ch.new_products) })}</Fact>
          ) : null}
          {num(ch.new_posts) ? (
            <Fact tone="blue">{t("changes.newPosts", { n: num(ch.new_posts) })}</Fact>
          ) : null}
          {num(ch.new_turns) ? (
            <Fact tone="blue">{t("changes.newTurns", { n: num(ch.new_turns) })}</Fact>
          ) : null}
          {str(obj(ch.state_changed).to) ? <Fact tone="blue">{t("changes.state")}</Fact> : null}
        </div>
        {type === "product" ? (
          <button
            type="button"
            aria-pressed={obj(it).alert_price === true}
            onClick={() =>
              void updateSaved("product", id, { alert_price: !(it.alert_price === true) }).then(
                onChanged,
              )
            }
            className={cn(
              "inline-flex h-7 w-fit items-center gap-1 rounded-full border px-2.5 text-[11.5px] font-bold",
              it.alert_price ? "border-text text-text" : "border-line text-muted",
            )}
            data-testid="alert-price"
          >
            <Icon name="bell" size={11} /> {t("alertPrice")}
          </button>
        ) : null}
        {note !== null ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await updateSaved(type, id, { note: note.trim() || null }).catch(() => undefined);
              setNote(null);
              onChanged();
            }}
          >
            <input
              autoFocus
              value={note}
              maxLength={200}
              onChange={(e) => setNote(e.target.value)}
              aria-label={t("note")}
              className="h-8 w-full rounded-md border border-line bg-input px-2 text-[12.5px] text-text outline-none"
            />
          </form>
        ) : str(it.note) ? (
          <p className="m-0 rounded-md border border-line px-2 py-1 text-[12px] text-muted">
            ✎ {str(it.note)}
          </p>
        ) : null}
        <span className="flex-1" />
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <select
            value={str(it.list_id)}
            onChange={(e) =>
              void updateSaved(type, id, { list_id: e.target.value || null }).then(onChanged)
            }
            aria-label={t("lists.move")}
            className="h-7 max-w-28 rounded-full border border-line bg-transparent px-2 text-[11.5px] font-bold text-text"
          >
            <option value="">{t("lists.none")}</option>
            {lists.map((l) => (
              <option key={str(l.id)} value={str(l.id)}>
                {str(l.name)}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setNote(str(it.note))}
            className="h-7 rounded-full border border-line bg-transparent px-2.5 text-[11.5px] font-bold text-text"
          >
            + {t("note")}
          </button>
          <span className="flex-1" />
          <span className="font-mono text-[10.5px] text-faint">
            {str(it.saved_at) ? format.relativeTime(new Date(str(it.saved_at)), now) : ""}
          </span>
          <button
            type="button"
            aria-label={t("remove")}
            title={t("remove")}
            onClick={() => void unsave(type, id).then(onChanged)}
            className="grid size-7 place-items-center rounded-full border border-line bg-transparent text-muted"
          >
            <Icon name="close" size={11} />
          </button>
        </div>
      </div>
    </article>
  );
}

function Fact({ tone, children }: { tone: "green" | "blue" | "muted"; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex min-h-6 items-center rounded-sm border px-1.5 py-0.5 text-[11px] font-bold",
        tone === "green"
          ? "border-green text-green"
          : tone === "blue"
            ? "border-(--step-blue) text-(--step-blue)"
            : "border-line text-muted",
      )}
    >
      {children}
    </span>
  );
}

/** "Prix à suivre" (a store): other stores' products it saved, their price over time, its nearest own. */
function Watch() {
  const t = useTranslations("saved.watch");
  const locale = useLocale();
  const [rows, setRows] = useState<Any[] | null>(null);
  useEffect(() => {
    const c = new AbortController();
    watchList(c.signal).then(
      (r) => setRows(list((r as Any).items)),
      () => setRows([]),
    );
    return () => c.abort();
  }, []);
  if (!rows || !rows.length) return null;
  return (
    <section className="mt-6" data-testid="price-watch">
      <p className="m-0 mb-2 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
        {t("k")}
      </p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {rows.map((r) => {
          const prod = obj(r.product);
          const hist = list(r.price_history);
          const own = obj(r.nearest_own);
          return (
            <li
              key={str(prod.id)}
              className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-panel px-3 py-2.5"
            >
              <span className="min-w-40 flex-1">
                <strong className="block truncate text-[13.5px]">{str(prod.name)}</strong>
                <span className="text-[12px] text-muted">{str(obj(prod.store).name)}</span>
              </span>
              <span className="font-mono text-[12px] text-muted">
                {hist.map((h) => formatDinars(h.price as string, locale)).join(" → ")} {t("dt")}
              </span>
              {str(own.name) ? (
                <span className="basis-full text-[12px]">
                  {t("yours")} <strong>{str(own.name)}</strong> ·{" "}
                  {formatDinars(own.price as string, locale)} {t("dt")}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
