"use client";

import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { ProductPhoto } from "@/components/brand";
import { Button, Icon, toast, type IconName } from "@/components/ui";
import { AppPage } from "@/features/shell";
import { Link, usePathname, useRouter, useFormatter } from "@/i18n";
import { useMe } from "@/lib/api";
import { RequireAuth } from "@/lib/auth/guard";
import { isolate } from "@/lib/bidi";
import { formatDinars } from "@/lib/money";
import { dashboardHref, disputeHref, postHref, ROUTES, storeHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  createList,
  deleteList,
  markSeen,
  renameList,
  saveAgain,
  savedItems,
  saveSearchAgain,
  savesWeek,
  unsave,
  updateSaved,
  updateSearch,
  watchList,
  type SavedKind,
  type SavedPage,
  removeGone,
} from "../api";
import {
  KINDS,
  KIND_LOOK,
  LIST_NAME_MAX,
  PAGE_MAX,
  PAGE_SIZE,
  SEARCH_NAME_MAX,
  UNDO_MS,
  kindOf,
} from "../data";

type Any = Record<string, unknown>;
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Any) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);
const list = (v: unknown) => (Array.isArray(v) ? (v as Any[]) : []);

/** The drawing's small label (".dp-k"): mono, spaced capitals. */
const KICKER = "font-mono text-[10.5px] font-semibold tracking-[0.12em] uppercase";
/** The drawing's ghost chip (".hm-chip"), 22 px in a card's foot. */
const CHIP =
  "inline-flex h-[22px] items-center gap-1 rounded-xs border border-line bg-transparent px-2 text-[11px] font-bold whitespace-nowrap text-muted";
/** The drawing's tool button (".sp-tool"). */
const TOOL =
  "inline-flex h-[30px] items-center gap-1.5 rounded-pill border bg-transparent px-[9px] text-[12px] font-bold whitespace-nowrap";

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
  const th = useTranslations("saved.holes");
  const { me } = useMe();
  const isStore = !!me?.verified_store;
  // the open tab is in the address (`?kind=search` from the Marché), so a link can open it
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const kind = kindOf(params.get("kind"));
  const setKind = (k: SavedKind) =>
    router.replace(k === "all" ? pathname : `${pathname}?kind=${k}`, { scroll: false });
  const [listId, setListId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [page, setPage] = useState<SavedPage | null>(null);
  // the cards shown: the first page, then each "Voir plus" (kind, list and words kept)
  const [items, setItems] = useState<Any[]>([]);
  /** The filters the items on screen were asked with (another tab: they are filtered until it answers). */
  const [itemsKey, setItemsKey] = useState("");
  const [next, setNext] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  // the unfiltered page, kept for the lists' little photo stacks
  const [everything, setEverything] = useState<Any[]>([]);
  const [tick, setTick] = useState(0);
  const [newList, setNewList] = useState<string | null>(null);
  // after a change, the same filters bring back as many cards as were shown (up to the API's most)
  const shown = useRef({ key: "", count: 0 });

  useEffect(() => {
    const c = new AbortController();
    const whole = kind === "all" && !listId && !q;
    const key = `${kind}|${listId ?? ""}|${q}`;
    const keep = shown.current.key === key ? shown.current.count : 0;
    const limit = Math.min(PAGE_MAX, Math.max(PAGE_SIZE, keep));
    const timer = window.setTimeout(
      () =>
        savedItems({ kind, list: listId, q, limit }, c.signal).then(
          (r) => {
            const got = list((r as Any).items);
            shown.current = { key, count: got.length };
            setPage(r);
            setItems(got);
            setItemsKey(key);
            setNext(str((r as Any).next_cursor) || null);
            if (whole) setEverything(got);
          },
          () => undefined,
        ),
      q ? 250 : 0,
    );
    return () => {
      window.clearTimeout(timer);
      c.abort();
    };
  }, [kind, listId, q, tick]);
  // the lists' thumbnails come from the whole list: another tab, a list or a search loads it too
  useEffect(() => {
    if (kind === "all" && !listId && !q) return;
    const c = new AbortController();
    savedItems({ kind: "all", list: null, q: "", limit: PAGE_MAX }, c.signal).then(
      (r) => setEverything(list((r as Any).items)),
      () => undefined,
    );
    return () => c.abort();
  }, [kind, listId, q, tick]);
  // a tab or a list picked: until its own page answers, the cards already here that belong to it
  // (never the other kinds' cards as if they were this tab's)
  const visible =
    itemsKey === `${kind}|${listId ?? ""}|${q}`
      ? items
      : items.filter(
          (i) => (kind === "all" || str(i.type) === kind) && (!listId || str(i.list_id) === listId),
        );
  const reload = () => setTick((n) => n + 1);
  const loadMore = async () => {
    if (!next) return;
    setLoadingMore(true);
    try {
      const r = await savedItems({ kind, list: listId, q, cursor: next });
      const got = list((r as Any).items);
      shown.current = { ...shown.current, count: items.length + got.length };
      setItems((x) => [...x, ...got]);
      setNext(str((r as Any).next_cursor) || null);
    } catch {
      // the button stays: she can try again
    } finally {
      setLoadingMore(false);
    }
  };
  const remove = useRemove(reload);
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
        num(obj(i.changes).new_comments) +
        num(obj(i.changes).new_turns) >
      0,
  ).length;
  const gone = items.filter((i) => obj(i.changes).sold_out === true).length;
  // the photos shown on a list's row: its first three saved products
  const swatchesOf = (id: string | null) =>
    everything
      .filter((i) => i.type === "product" && (id === null || str(i.list_id) === id))
      .slice(0, 3)
      .map((i) => {
        const it = obj(i.item);
        const ph = obj(list(it.photos)[0] ?? it.photo);
        return { seed: str(it.id), url: str(ph.thumb_url) || str(ph.url) || null };
      });

  return (
    <AppPage
      title={t("title")}
      titleExtra={
        <span className="flex flex-wrap items-center gap-3">
          <span className="inline-flex h-5 items-center gap-[5px] rounded-xs border border-line px-[7px] font-mono text-[9.5px] font-semibold tracking-[0.06em] whitespace-nowrap text-faint">
            <Icon name="padlock" size={11} />
            {t("private")}
          </span>
          <label className="flex h-10 w-[280px] items-center gap-[9px] rounded-tile border border-line bg-input px-3 text-muted focus-within:border-line-hi max-[700px]:hidden">
            <Icon name="search" size={14} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("searchPh")}
              aria-label={t("searchPh")}
              className="h-full min-w-0 flex-1 border-0 bg-transparent text-[14px] text-text outline-none"
            />
          </label>
        </span>
      }
    >
      <div className="flex flex-col" data-testid="saved">
        {isStore ? <AtYourStore /> : null}
        <section
          className="relative flex flex-wrap items-center gap-2 overflow-hidden rounded-lg border border-line-hi bg-panel px-4 py-3"
          data-testid="since-last-visit"
        >
          <span
            aria-hidden
            className="absolute inset-y-0 start-0 w-1 bg-[repeating-linear-gradient(180deg,var(--step-review)_0_9px,transparent_9px_14px)]"
          />
          <p className={cn(KICKER, "m-0 me-1 font-bold text-text")}>{t("since.k")}</p>
          {[
            { k: "drops", n: drops, dot: "bg-green" },
            { k: "back", n: back, dot: "bg-green" },
            { k: "fresh", n: fresh, dot: "bg-blue" },
            { k: "gone", n: gone, dot: "bg-faint" },
          ]
            .filter((c) => c.n > 0)
            .map((c) => (
              <span
                key={c.k}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line px-3 text-[12.5px] font-bold whitespace-nowrap text-muted"
              >
                <i className={cn("size-[7px] rounded-full", c.dot)} />
                {t(`since.${c.k}` as "since.drops", { n: c.n })}
              </span>
            ))}
          {changed.length ? null : (
            <span className="text-[12.5px] text-muted">{t("since.none")}</span>
          )}
          <span className="flex-1" />
          {gone ? (
            <button
              type="button"
              onClick={() => void removeGone().then(reload, () => undefined)}
              className={cn(
                TOOL,
                "h-8 border-line text-muted hover:border-line-hi hover:text-text",
              )}
              data-testid="remove-gone"
            >
              {t("since.removeGone")}
            </button>
          ) : null}
          {changed.length ? (
            <button
              type="button"
              onClick={() => void markSeen().then(reload)}
              className={cn(
                TOOL,
                "h-8 border-line text-muted hover:border-line-hi hover:text-text",
              )}
              data-testid="mark-seen"
            >
              {t("since.markSeen")}
            </button>
          ) : null}
        </section>

        <div className="mt-3.5 flex items-end gap-0.5 border-b border-line pt-2">
          <div
            role="tablist"
            aria-label={t("tabsAria")}
            className="flex min-w-0 flex-wrap items-end gap-0.5"
          >
            {KINDS.map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={kind === k}
                onClick={() => {
                  if (k !== kind) setKind(k);
                }}
                className={cn(
                  "relative inline-flex h-[46px] items-center gap-[7px] border-0 bg-transparent px-[13px] font-display text-[15.5px] font-bold whitespace-nowrap hover:text-text",
                  kind === k ? "text-text" : "text-muted",
                )}
                data-testid={`saved-tab-${k}`}
              >
                {t(`kinds.${k}`)}
                <span className="inline-flex h-[18px] items-center rounded-pill bg-panel2 px-1.5 font-mono text-[10.5px] font-semibold text-muted">
                  {num(counts[k])}
                </span>
                {kind === k ? (
                  <span
                    aria-hidden
                    className="absolute inset-x-2.5 -bottom-px h-[3px] rounded-t-bar bg-step-review"
                  />
                ) : null}
              </button>
            ))}
          </div>
          <span className="flex-1" />
          {/* drawn: "Grille" or one per line (remembered on this device only) */}
          <span
            role="group"
            aria-label={t("layoutAria")}
            className="mb-[7px] inline-flex gap-0.5 rounded-tile border border-line bg-input p-[3px]"
          >
            {(["grid", "list"] as const).map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={layout === l}
                aria-label={t(`layout.${l}`)}
                title={t(`layout.${l}`)}
                onClick={() => {
                  setLayout(l);
                  try {
                    window.localStorage.setItem("tl_saved_layout", l);
                  } catch {
                    /* private window: this visit only */
                  }
                }}
                className={cn(
                  "inline-flex h-[30px] items-center gap-1.5 rounded-pill border-0 px-[11px] text-[12.5px] font-bold",
                  layout === l
                    ? "bg-paper text-text ring-1 ring-line ring-inset"
                    : "bg-transparent text-muted hover:text-text",
                )}
                data-testid={`saved-layout-${l}`}
              >
                {l === "grid" ? (
                  <Icon name="grid" size={14} strokeWidth={2.1} aria-hidden />
                ) : (
                  <Icon name="list" size={14} />
                )}
                {layout === l ? t(`layout.${l}`) : null}
              </button>
            ))}
          </span>
        </div>

        <div className="mt-[18px] grid grid-cols-[214px_minmax(0,1fr)] items-start gap-6 max-[900px]:grid-cols-1">
          <aside className="flex flex-col gap-1" aria-label={t("lists.k")}>
            <p className={cn(KICKER, "m-0 mx-2.5 mb-1.5 text-faint")}>{t("lists.k")}</p>
            {[
              { id: null as string | null, name: t("lists.all"), count: num(counts.all) },
              ...lists.map((l) => ({ id: str(l.id), name: str(l.name), count: num(l.count) })),
            ].map((l) => {
              const sw = swatchesOf(l.id);
              return (
                <ListRow
                  key={l.id ?? "all"}
                  id={l.id}
                  name={l.name}
                  onChanged={reload}
                  onDeleted={() => {
                    if (listId === l.id) setListId(null);
                    reload();
                  }}
                >
                  <button
                    type="button"
                    aria-pressed={listId === l.id}
                    onClick={() => setListId(l.id)}
                    className={cn(
                      "grid min-w-0 flex-1 grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-strip border-0 bg-transparent px-2.5 py-2 text-start text-[14px] hover:text-text",
                      listId === l.id
                        ? "font-bold text-text ring-1 ring-line-hi ring-inset"
                        : "font-semibold text-muted",
                    )}
                  >
                    <span aria-hidden className="relative h-8 w-11">
                      {sw.map((s, i) => (
                        <span
                          key={s.seed}
                          className="absolute top-0 h-8 w-6 overflow-hidden rounded-xs ring-2 ring-bg"
                          style={{ insetInlineStart: i * 10, zIndex: 3 - i }}
                        >
                          <ProductPhoto url={s.url} seed={s.seed} className="size-full" />
                        </span>
                      ))}
                    </span>
                    <span className="line-clamp-2 break-words" title={l.name}>
                      {l.name}
                    </span>
                    <span className="font-mono text-[11px] font-normal text-faint">{l.count}</span>
                  </button>
                </ListRow>
              );
            })}
            {newList === null ? (
              <button
                type="button"
                onClick={() => setNewList("")}
                className="ms-0.5 mt-1 inline-flex h-[30px] w-fit items-center rounded-sm border-0 bg-transparent px-2.5 text-start text-[13px] font-semibold text-muted hover:bg-panel2 hover:text-text"
              >
                + {t("lists.new")}
              </button>
            ) : (
              <form
                className="mx-1.5 mt-1 flex gap-1.5"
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
            <p className="m-0 mx-2 mt-3 border-t border-dashed border-line-hi pt-3 text-[12px] leading-normal text-faint">
              {t("onlyCount")}
            </p>
          </aside>
          <div className="min-w-0" data-guide="saved">
            {page && visible.length === 0 ? (
              <p
                className="m-0 rounded-lg border border-dashed border-line p-6 text-center text-[13.5px] text-muted"
                data-testid="saved-empty"
              >
                {t("empty")}
              </p>
            ) : (
              <ul
                className={cn(
                  "m-0 grid list-none items-start gap-3.5 p-0",
                  layout === "list"
                    ? "grid-cols-1"
                    : "grid-cols-3 max-[1100px]:grid-cols-2 max-[560px]:grid-cols-1",
                )}
              >
                {visible.map((it) => (
                  <li key={str(it.key)}>
                    <SavedCard it={it} lists={lists} onChanged={reload} onRemove={remove} />
                  </li>
                ))}
              </ul>
            )}
            {next ? (
              <div className="mt-4 flex justify-center">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={loadingMore}
                  onClick={() => void loadMore()}
                  data-testid="saved-more"
                >
                  {th("more")}
                </Button>
              </div>
            ) : null}
            {isStore ? <Watch /> : null}
          </div>
        </div>
      </div>
    </AppPage>
  );
}

function SavedCard({
  it,
  lists,
  onChanged,
  onRemove,
}: {
  it: Any;
  lists: Any[];
  onChanged: () => void;
  onRemove: (it: Any, type: string, id: string) => void;
}) {
  const t = useTranslations("saved");
  const th = useTranslations("saved.holes");
  const [rename, setRename] = useState<string | null>(null);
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
  const [picking, setPicking] = useState(false);
  const query = obj(item.query);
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
              ? `${ROUTES.market}?q=${encodeURIComponent(str(query.q))}`
              : "#";
  const title =
    str(item.name) ||
    str(item.title) ||
    str(obj(item.title).text) ||
    str(query.q) ||
    str(item.case_number);
  // the line under the title, as drawn: the product's store and sizes, a post's author and
  // community, the store a dispute concerns and its public state, a search's filters
  const state = str(item.public_state);
  const sub = (
    type === "product"
      ? [
          str(obj(item.store).name),
          list(item.sizes)
            .filter((s) => s.in_stock !== false)
            .map((s) => str(s.code).toUpperCase())
            .join(", "),
        ]
      : type === "post"
        ? [
            t("sub.post", {
              // a Latin @handle or name keeps its order inside an Arabic line
              author: isolate(
                str(obj(item.author).display_name) || str(obj(item.author).name) || "",
                locale,
              ),
              community: isolate(str(obj(item.community).name), locale),
            }),
          ]
        : type === "dispute"
          ? [
              str(obj(item.respondent).name)
                ? t("sub.dispute", { name: isolate(str(obj(item.respondent).name), locale) })
                : str(item.case_number),
              state === "verified"
                ? t("sub.verified")
                : state === "final_review"
                  ? t("sub.finalReview")
                  : state === "unverified"
                    ? t("sub.unverified")
                    : "",
            ]
          : type === "search"
            ? [
                query.price_min != null
                  ? t("sub.min", { n: formatDinars(query.price_min as string, locale) })
                  : "",
                query.price_max != null
                  ? t("sub.max", { n: formatDinars(query.price_max as string, locale) })
                  : "",
                item.last_count != null ? t("sub.count", { n: num(item.last_count) }) : "",
              ]
            : type === "store"
              ? [
                  str(item.verification_kind) === "native"
                    ? t("sub.storeNative")
                    : str(item.verification_kind)
                      ? t("sub.storeSocial")
                      : "",
                ]
              : []
  )
    .filter(Boolean)
    .join(" · ");
  const photo = obj(list(item.photos)[0] ?? item.photo);
  const price = item.promo_price ?? item.price;
  // her price when she saved it against today's: two bars, the change, as drawn
  const atSave = num(ch.price_at_save);
  const nowPrice = num(ch.price_now);
  const hasBars = type === "product" && atSave > 0 && nowPrice > 0 && !ch.sold_out;
  const delta = nowPrice - atSave;
  const top = Math.max(atSave, nowPrice, 1);
  const myList = lists.find((l) => str(l.id) === str(it.list_id));
  const news: { tone: "green" | "blue" | "muted"; text: string }[] = [
    ch.back_in_stock ? { tone: "green" as const, text: t("changes.back") } : null,
    ch.sold_out ? { tone: "muted" as const, text: t("changes.soldOut") } : null,
    num(ch.new_results)
      ? { tone: "blue" as const, text: t("changes.newResults", { n: num(ch.new_results) }) }
      : null,
    num(ch.new_products)
      ? { tone: "blue" as const, text: t("changes.newProducts", { n: num(ch.new_products) }) }
      : null,
    num(ch.new_posts)
      ? { tone: "blue" as const, text: t("changes.newPosts", { n: num(ch.new_posts) }) }
      : null,
    num(ch.new_comments)
      ? { tone: "blue" as const, text: t("changes.newComments", { n: num(ch.new_comments) }) }
      : null,
    num(ch.new_turns)
      ? { tone: "blue" as const, text: t("changes.newTurns", { n: num(ch.new_turns) }) }
      : null,
    str(obj(ch.state_changed).to) ? { tone: "blue" as const, text: t("changes.state") } : null,
  ].filter((n) => n !== null);
  return (
    <article
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-xl border bg-panel hover:border-line-hi motion-safe:transition-colors",
        it.unseen ? "border-line-hi" : "border-line",
      )}
      data-testid="saved-card"
    >
      {/* the ribbon is the bookmark: a click takes it out of her saved things */}
      <button
        type="button"
        aria-label={t("remove")}
        title={t("remove")}
        onClick={() => onRemove(it, type, id)}
        className="absolute end-3.5 -top-px z-10 h-9 w-[26px] border-0 p-0 [clip-path:polygon(0_0,100%_0,100%_100%,50%_74%,0_100%)] hover:h-7 motion-safe:transition-[height]"
        style={{ background: look.color }}
      />
      {type === "product" ? (
        <Link href={href} className="relative block aspect-[16/11] overflow-hidden">
          <ProductPhoto
            url={str(photo.thumb_url) || str(photo.url) || null}
            seed={id}
            category={str(item.category_code) || null}
            className="size-full"
          />
          {price != null ? (
            <span className="absolute start-0 bottom-3 inline-flex h-[34px] items-center gap-1 bg-paper ps-3 pe-[22px] font-mono font-bold text-text [clip-path:polygon(0_0,calc(100%-12px)_0,100%_50%,calc(100%-12px)_100%,0_100%)] rtl:[clip-path:polygon(12px_0,100%_0,100%_100%,12px_100%,0_50%)]">
              <span className="text-[17px]">{formatDinars(price as number, locale)}</span>
              <span className="text-[11px]">{t("dt")}</span>
            </span>
          ) : null}
        </Link>
      ) : null}
      <div className="flex flex-col gap-[5px] px-3.5 pt-[13px] pb-3">
        <span
          className={cn(KICKER, "inline-flex items-center gap-[7px] pe-[30px]")}
          style={{ color: look.color }}
        >
          <Icon name={look.icon} size={12} />
          {t(`kindOne.${type}` as never)}
        </span>
        {type === "search" ? (
          <Link
            href={href}
            className="flex items-center gap-[9px] rounded-tile bg-input px-3 py-[11px] font-mono text-[13px] font-semibold text-text no-underline"
          >
            <Icon name="search" size={14} />
            <span className="truncate">{title}</span>
          </Link>
        ) : (
          <Link
            href={href}
            className="line-clamp-2 font-display text-[16px] leading-tight font-bold tracking-[-0.01em] text-text no-underline"
          >
            {title}
          </Link>
        )}
        {sub ? <span className="text-[12.5px] leading-[1.45] text-muted">{sub}</span> : null}
        {hasBars ? (
          <div className="mt-[3px] flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span aria-hidden className="flex h-[22px] items-end gap-[3px]">
              {[atSave, nowPrice].map((v, i) => (
                <span
                  key={i}
                  className={cn(
                    "w-[7px] rounded-xs",
                    i === 0
                      ? "bg-line-hi"
                      : delta < 0
                        ? "bg-green"
                        : delta > 0
                          ? "bg-warn-text"
                          : "bg-text",
                  )}
                  style={{ height: `${Math.max(22, Math.round((v / top) * 100))}%` }}
                />
              ))}
            </span>
            <span
              className={cn(
                CHIP,
                "h-6 text-[11.5px]",
                delta < 0 ? "text-green" : delta > 0 ? "text-warn-text" : "text-muted",
              )}
            >
              {delta < 0
                ? t("changes.dropped", { n: formatDinars(-delta, locale) })
                : delta > 0
                  ? t("changes.up", { n: formatDinars(delta, locale) })
                  : t("changes.same")}
            </span>
            <span className="text-[11.5px] leading-[1.35] text-faint">
              {t("changes.sinceSaved")}
            </span>
          </div>
        ) : null}
        {news.map((n) => (
          <span
            key={n.text}
            className={cn(
              CHIP,
              "mt-0.5 h-6 w-fit max-w-full text-[11.5px] whitespace-normal",
              n.tone === "green"
                ? "text-green"
                : n.tone === "blue"
                  ? "text-step-blue"
                  : "text-muted",
            )}
          >
            <i aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />
            {n.text}
          </span>
        ))}
        {type === "product" && !ch.sold_out ? (
          <div className="mt-[3px] flex flex-wrap gap-1.5">
            <button
              type="button"
              aria-pressed={it.alert_price === true}
              onClick={() =>
                void updateSaved("product", id, { alert_price: !(it.alert_price === true) }).then(
                  onChanged,
                )
              }
              className={cn(
                TOOL,
                it.alert_price
                  ? "border-b-2 border-step-review text-text"
                  : "border-line text-muted hover:border-line-hi hover:text-text",
              )}
              data-testid="alert-price"
            >
              <Icon name="bell" size={11} /> {t("alertPrice")}
            </button>
          </div>
        ) : null}
        {type === "search" && it.available !== false ? (
          <div className="mt-[3px] flex flex-wrap gap-1.5">
            {/* "alerte nouveautés": told once a day at most when it has new results */}
            <button
              type="button"
              aria-pressed={it.alert_new === true}
              onClick={() =>
                void updateSearch(id, { alert_new: !(it.alert_new === true) }).then(
                  onChanged,
                  () => undefined,
                )
              }
              className={cn(
                TOOL,
                it.alert_new
                  ? "border-b-2 border-step-review text-text"
                  : "border-line text-muted hover:border-line-hi hover:text-text",
              )}
              data-testid="alert-new"
            >
              <Icon name="bell" size={11} /> {th("alertNew")}
            </button>
            <button
              type="button"
              aria-expanded={rename !== null}
              onClick={() => setRename(rename === null ? str(item.name) || title : null)}
              className={cn(TOOL, "border-line text-muted hover:border-line-hi hover:text-text")}
              data-testid="search-rename"
            >
              <Icon name="pencil" size={11} /> {th("rename")}
            </button>
          </div>
        ) : null}
        {rename !== null ? (
          <form
            className="mt-[3px] flex gap-1.5"
            onSubmit={async (e) => {
              e.preventDefault();
              await updateSearch(id, { name: rename.trim() || null }).catch(() => undefined);
              setRename(null);
              onChanged();
            }}
          >
            <input
              autoFocus
              value={rename}
              maxLength={SEARCH_NAME_MAX}
              onChange={(e) => setRename(e.target.value)}
              aria-label={th("renameLabel")}
              className="h-8 min-w-0 flex-1 rounded-md border border-line bg-input px-2 text-[13px] text-text outline-none"
            />
            <button type="submit" className={cn(TOOL, "border-line text-muted")}>
              {t("ok")}
            </button>
          </form>
        ) : null}
        {note !== null ? (
          <form
            className="mt-[3px] flex gap-1.5"
            onSubmit={async (e) => {
              e.preventDefault();
              const value = note.trim() || null;
              await (
                type === "search"
                  ? updateSearch(id, { note: value })
                  : updateSaved(type, id, { note: value })
              ).catch(() => undefined);
              setNote(null);
              onChanged();
            }}
          >
            <input
              autoFocus
              value={note}
              maxLength={200}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t("notePh")}
              aria-label={t("note")}
              className="h-8 min-w-0 flex-1 rounded-md border border-line bg-input px-2 text-[13px] text-text outline-none"
            />
            <button type="submit" className={cn(TOOL, "border-line text-muted")}>
              {t("ok")}
            </button>
          </form>
        ) : str(it.note) ? (
          <button
            type="button"
            onClick={() => setNote(str(it.note))}
            className="mt-[3px] flex w-full items-center gap-[7px] rounded-md border border-dashed border-line-hi bg-transparent px-[9px] py-[7px] text-start text-[12.5px] leading-[1.4] text-muted hover:border-text hover:text-text"
          >
            <Icon name="pencil" size={12} />
            <span className="min-w-0 flex-1" dir="auto">
              {str(it.note)}
            </span>
          </button>
        ) : null}
        <div className="mt-1.5 flex items-center gap-2 border-t border-dashed border-line-hi pt-[9px]">
          <span className="flex min-w-0 flex-1 flex-wrap gap-[5px]">
            {myList ? <span className={CHIP}>{str(myList.name)}</span> : null}
            {/* a saved search is never in a list (the API keeps searches apart) */}
            {type !== "search" ? (
              <button
                type="button"
                aria-expanded={picking}
                title={t("lists.move")}
                onClick={() => setPicking((v) => !v)}
                className={cn(CHIP, "text-text hover:border-line-hi hover:bg-panel2")}
              >
                {t("lists.none")}
              </button>
            ) : null}
            {note === null && !str(it.note) && type !== "store" ? (
              <button
                type="button"
                onClick={() => setNote("")}
                className={cn(CHIP, "text-text hover:border-line-hi hover:bg-panel2")}
              >
                + {t("note")}
              </button>
            ) : null}
          </span>
          <span className="font-mono text-[10.5px] whitespace-nowrap text-faint">
            {str(it.saved_at)
              ? format.relativeTime(new Date(str(it.saved_at)), { now, style: "short" })
              : ""}
          </span>
        </div>
        {picking && lists.length ? (
          <div className="flex flex-wrap gap-[5px]" aria-label={t("lists.move")} role="group">
            {lists.map((l) => {
              const on = str(l.id) === str(it.list_id);
              return (
                <button
                  key={str(l.id)}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setPicking(false);
                    void updateSaved(type, id, { list_id: on ? null : str(l.id) }).then(onChanged);
                  }}
                  className={cn(
                    "inline-flex h-7 items-center rounded-full border px-2.5 text-[12px] font-bold whitespace-nowrap",
                    on
                      ? "border-text bg-text text-bg"
                      : "border-line bg-transparent text-muted hover:border-line-hi hover:text-text",
                  )}
                >
                  {str(l.name)}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    </article>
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

/**
 * Taking something off (the ribbon): it goes at once, and "Annuler" stays five seconds (drawing
 * saved-desktop): the thing is saved again through its own path (a store and a dispute are followed
 * again), with its note and its list; a saved search comes back with its words, name and alert.
 */
function useRemove(onChanged: () => void): (it: Any, type: string, id: string) => void {
  const t = useTranslations("saved.holes.undo");
  return (it, type, id) => {
    void unsave(type, id).then(
      () => {
        onChanged();
        toast({
          id: "saved-undo",
          title: t("removed"),
          duration: UNDO_MS,
          action: {
            label: t("go"),
            onClick: () =>
              void restore(it, type, id).then(onChanged, () => toast.error(t("failed"))),
          },
        });
      },
      () => toast.error(t("removeFailed")),
    );
  };
}

async function restore(it: Any, type: string, id: string): Promise<void> {
  const note = str(it.note) || null;
  if (type === "search") {
    const item = obj(it.item);
    const again = (await saveSearchAgain({
      query: obj(item.query),
      name: str(item.name) || null,
      alert_new: it.alert_new !== false,
    })) as Any;
    if (note && str(again.id)) await updateSearch(str(again.id), { note });
    return;
  }
  await saveAgain(type, id);
  const body: { note?: string | null; list_id?: string | null; alert_price?: boolean } = {};
  if (note) body.note = note;
  if (str(it.list_id)) body.list_id = str(it.list_id);
  if (type === "product" && it.alert_price === true) body.alert_price = true;
  if (Object.keys(body).length) await updateSaved(type, id, body);
}

/**
 * One list in the column of lists: picking it filters the page; "…" renames it or deletes it (what
 * was in it goes back to no list: nothing saved is lost). "Tout" has no menu.
 */
function ListRow({
  id,
  name,
  onChanged,
  onDeleted,
  children,
}: {
  id: string | null;
  name: string;
  onChanged: () => void;
  onDeleted: () => void;
  children: React.ReactNode;
}) {
  const t = useTranslations("saved.holes.lists");
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(name);
  const [sure, setSure] = useState(false);
  const [error, setError] = useState(false);
  if (id === null) return <>{children}</>;
  return (
    <div data-testid="saved-list">
      <div className="flex items-center gap-0.5">
        {children}
        <button
          type="button"
          aria-expanded={open}
          aria-label={t("manage", { name })}
          title={t("manage", { name })}
          onClick={() => {
            setOpen((v) => !v);
            setDraft(name);
            setSure(false);
            setError(false);
          }}
          className="grid size-8 shrink-0 place-items-center rounded-sm border-0 bg-transparent text-muted hover:bg-panel2 hover:text-text"
          data-testid="saved-list-manage"
        >
          <Icon name="more" size={14} />
        </button>
      </div>
      {open ? (
        <div className="mx-1.5 mt-1 mb-1.5 flex flex-col gap-1.5 rounded-md border border-line bg-input p-2">
          <form
            className="flex gap-1.5"
            onSubmit={async (e) => {
              e.preventDefault();
              const v = draft.trim();
              if (!v || v === name) return;
              setError(false);
              try {
                await renameList(id, v);
                setOpen(false);
                onChanged();
              } catch {
                setError(true);
              }
            }}
          >
            <input
              value={draft}
              maxLength={LIST_NAME_MAX}
              onChange={(e) => setDraft(e.target.value)}
              aria-label={t("renameLabel")}
              className="h-8 min-w-0 flex-1 rounded-md border border-line bg-panel px-2 text-[13px] text-text outline-none"
              data-testid="saved-list-name"
            />
            <Button type="submit" size="sm" disabled={!draft.trim() || draft.trim() === name}>
              {t("rename")}
            </Button>
          </form>
          {sure ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="basis-full text-[12px] leading-normal text-muted">
                {t("deleteNote")}
              </span>
              <Button
                size="sm"
                onClick={async () => {
                  setError(false);
                  try {
                    await deleteList(id);
                    setOpen(false);
                    onDeleted();
                  } catch {
                    setError(true);
                  }
                }}
                data-testid="saved-list-delete-yes"
              >
                {t("deleteYes")}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setSure(false)}>
                {t("keep")}
              </Button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setSure(true)}
              className="inline-flex h-8 w-fit items-center rounded-sm border-0 bg-transparent px-1.5 text-[12.5px] font-bold text-warn-text hover:bg-panel2"
              data-testid="saved-list-delete"
            >
              {t("delete")}
            </button>
          )}
          {error ? (
            <span role="alert" className="text-[12px] text-warn-text">
              {t("failed")}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * "CHEZ VOUS" (a verified store; drawing saved-desktop): how many times its own products were saved
 * this week, the change from the week before, and the way to "Ma boutique › Analyse". Counts only,
 * never who saved.
 */
function AtYourStore() {
  const t = useTranslations("saved.holes.home");
  const [week, setWeek] = useState<{ saves: number; before: number } | null>(null);
  useEffect(() => {
    const c = new AbortController();
    savesWeek(c.signal).then(
      (r) => setWeek({ saves: r.saves, before: r.saves_previous_week ?? 0 }),
      () => setWeek(null),
    );
    return () => c.abort();
  }, []);
  if (!week) return null;
  const change = week.saves - week.before;
  return (
    <Link
      href={`${dashboardHref("analysis")}?sub=reach`}
      className="relative mb-4 flex flex-wrap items-center gap-2 overflow-hidden rounded-lg border border-line-hi bg-panel px-4 py-3 text-text no-underline hover:border-faint"
      data-testid="saved-at-your-store"
    >
      <span
        aria-hidden
        className="absolute inset-y-0 start-0 w-1 bg-[repeating-linear-gradient(180deg,var(--step-review)_0_9px,transparent_9px_14px)]"
      />
      <span className={cn(KICKER, "me-1 font-bold text-text")}>{t("k")}</span>
      <span className="font-display text-[18px] font-bold">{t("count", { n: week.saves })}</span>
      <span
        className={cn(
          CHIP,
          "h-6 text-[11.5px]",
          change > 0 ? "text-green" : change < 0 ? "text-warn-text" : "text-muted",
        )}
        title={t("vs")}
      >
        {change > 0 ? t("up", { n: change }) : change < 0 ? t("down", { n: -change }) : t("same")}
        <span className="sr-only"> {t("vs")}</span>
      </span>
      <span className="flex-1" />
      <span className="text-[12.5px] text-muted">{t("never")}</span>
      <span className="text-[13px] font-bold">{t("go")} ›</span>
    </Link>
  );
}
