"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

import { CATEGORY_ICONS } from "@/components/brand";
import { TabInk, usePresence } from "@/components/motion";
import { Button, Icon, useDismiss, type IconName } from "@/components/ui";
import { AppPage, useTicketWindow } from "@/features/shell";
import { Link, useRouter, useFormatter } from "@/i18n";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { dashboardHref, ROUTES, scanReportHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { follow, storePage, unfollow, type StorePage, showBusinessPhone } from "../api";
import { LAYOUT_FIRST_NAME, LAYOUT_TABS, type OwnerMode, type Tab } from "../data";
import { label, layoutOf, offersNumberOnClick, shownTab } from "../rules";
import { DisplayPanel } from "./DisplayPanel";
import { FactsRecord } from "./FactsRecord";
import { BioEdit, CoverTools, LogoChange, OwnerModes, PreviewPill } from "./OwnerTools";
import { Showcase } from "./Showcase";
import styles from "./Store.module.css";
import { StoreSide } from "./StoreSide";
import { StoreTabs } from "./StoreTabs";
import { COMPOSE_STORE_HREF } from "./tabs/PostsTab";

type Any = Record<string, unknown>;
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Any) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" ? v : 0);

/**
 * A store's page (docs/design/store-desktop.dc.html; build map SPG-1…6): public, no sign-in. The
 * hero (cover, logo, name, the verified tag of its kind), the facts record kept by TrustLinkTN
 * (the store can never edit it), then the showcase and the tabs, and the side cards. Its owner
 * sees the same page with her three ways to look at it ("Ma vue" with her tools, "Modifier": the
 * cover, the logo and her words in place, "Vue acheteur": what a buyer sees, with "Revenir à ma vue")
 * and "Affichage" (layout, tint, pins, blocks). The layout sets the hero and the first tab:
 * Vitrine (products first), Journal (posts first, like a profile), Catalogue (dense, a rail).
 */
export function StoreScreen({ slug }: { slug: string }) {
  const t = useTranslations("store");
  const [page, setPage] = useState<StorePage | null>(null);
  const [missing, setMissing] = useState(false);
  const [tick, setTick] = useState(0);
  // The page is read once the session is back (a signed-in reader sees "vous et cette boutique").
  const auth = useAuth();
  const ready = !auth.isRestoring;
  const signedIn = auth.isSignedIn;

  useEffect(() => {
    if (!ready) return;
    const c = new AbortController();
    storePage(slug, c.signal).then(setPage, (e: unknown) => {
      if (!c.signal.aborted && e instanceof ApiError) setMissing(true);
    });
    return () => c.abort();
  }, [slug, tick, ready, signedIn]);

  if (missing)
    return (
      <AppPage title={t("title")} narrow>
        <div
          className="rounded-lg border border-dashed border-line p-8 text-center"
          data-testid="store-missing"
        >
          <p className="m-0 font-bold">{t("missing")}</p>
          <Link href={ROUTES.check} className="mt-2 inline-block text-[13.5px] font-bold text-text">
            {t("checkInstead")} ›
          </Link>
        </div>
      </AppPage>
    );
  if (!page) return <AppPage title={t("title")} titleHidden />;
  return <Store page={page} onChanged={() => setTick((n) => n + 1)} />;
}

function Store({ page, onChanged }: { page: StorePage; onChanged: () => void }) {
  const t = useTranslations("store");
  const format = useFormatter();
  const router = useRouter();
  const locale = useLocale();
  const p = page as unknown as Any;
  const viewer = obj(p.viewer);
  const isOwner = viewer.is_owner === true;
  const [mode, setMode] = useState<OwnerMode>("mine");
  const ownTools = isOwner && mode !== "buyer";
  const editing = isOwner && mode === "edit";
  const layout = layoutOf(str(p.layout_code));
  const [picked, setTab] = useState<Tab | null>(null);
  const tab = shownTab(picked, layout);
  const { openTicket } = useTicketWindow();
  const [q, setQ] = useState("");
  const [display, setDisplay] = useState(false);
  const [follows, setFollows] = useState(viewer.follows === true);
  const [notify, setNotify] = useState(viewer.notify_products === true);
  const [copied, setCopied] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeMenu = useCallback(() => setMenu(false), []);
  useDismiss(menu, closeMenu, menuRef);
  const menuLayer = usePresence(menu);
  // "/" jumps to the search inside the store, as drawn (not while typing elsewhere)
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (
        e.key !== "/" ||
        /input|textarea|select/i.test(el?.tagName ?? "") ||
        el?.isContentEditable
      )
        return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const copyLink = () => {
    void navigator.clipboard?.writeText(window.location.href.split("?")[0] ?? "");
    setCopied(true);
    setMenu(false);
    window.setTimeout(() => setCopied(false), 1800);
  };
  const tint = str(p.tint_code) || "sable";
  const verification = obj(p.verification);
  const native = verification.kind === "native";
  const counts = obj(p.counts);
  const facts = obj(p.facts);
  const name = str(p.name);
  const since = str(obj(p.facts).since) || str(verification.verified_at);
  const shop = obj(p.shop);
  const accounts = (verification.accounts as Any[] | undefined) ?? [];
  // A platform's words (lookup codes from the API; an unknown one shows its code).
  const plat = (code: string, form: "short" | "name") =>
    t.has(`platforms.${code}.${form}` as never) ? t(`platforms.${code}.${form}` as never) : code;

  const toggleFollow = async () => {
    if (!viewer.signed_in) return router.push(ROUTES.signIn);
    const next = !follows;
    setFollows(next);
    try {
      if (next) await follow(str(p.profile_id));
      else await unfollow(str(p.profile_id));
    } catch {
      setFollows(!next);
    }
  };
  const toggleNotify = async () => {
    const next = !notify;
    setNotify(next);
    try {
      await follow(str(p.profile_id), next);
      setFollows(true);
    } catch {
      setNotify(!next);
    }
  };

  return (
    <AppPage
      title={name}
      titleHidden
      titleLead={
        <button
          type="button"
          onClick={() => router.back()}
          aria-label={t("back")}
          className="grid size-10 shrink-0 place-items-center rounded-tile border border-line bg-transparent text-text"
        >
          <Icon name="arrowLeft" size={17} />
        </button>
      }
      titleExtra={
        <span className="flex flex-wrap items-center gap-3">
          {/* the owner's tools need the room: her address stays one click away ("copier le lien") */}
          <span
            className={cn(
              "font-mono text-[12.5px] text-muted max-[700px]:hidden",
              isOwner && "hidden",
            )}
          >
            trustlinktn.tn/<strong className="text-text">{str(p.slug)}</strong>
          </span>
          <button
            type="button"
            onClick={copyLink}
            className="border-0 bg-transparent p-0 text-[12.5px] font-bold text-muted hover:text-text max-[700px]:hidden"
          >
            {t(copied ? "copied" : "copyLink")}
          </button>
          {isOwner ? (
            <>
              <OwnerModes
                mode={mode}
                onMode={(m) => {
                  setMode(m);
                  if (m === "buyer") setDisplay(false);
                }}
              />
              <Button
                variant="secondary"
                size="sm"
                aria-pressed={display && mode !== "buyer"}
                onClick={() => {
                  if (mode === "buyer") setMode("mine");
                  setDisplay((d) => (mode === "buyer" ? true : !d));
                }}
                data-testid="store-display-toggle"
              >
                <Icon name="sliders" size={14} /> {t("display.button")}
              </Button>
              <Link
                href={dashboardHref("today")}
                className="text-[12.5px] font-bold whitespace-nowrap text-text"
              >
                {t("owner.dashboard")}
              </Link>
            </>
          ) : null}
        </span>
      }
    >
      <div
        className="flex flex-col gap-5"
        style={
          {
            "--st": `var(--tint-${tint}-deep)`,
            "--st-hi": `var(--tint-${tint})`,
            "--st-ink": `var(--tint-${tint}-ink)`,
          } as CSSProperties
        }
        data-testid="store-page"
      >
        {display && ownTools ? (
          <DisplayPanel
            page={page}
            onSaved={onChanged}
            onPreview={() => {
              setDisplay(false);
              setMode("buyer");
            }}
          />
        ) : null}
        {isOwner && mode === "buyer" ? <PreviewPill onBack={() => setMode("mine")} /> : null}

        <section
          aria-label={name}
          className={cn(
            layout === "journal" && styles.journal,
            layout === "catalogue" && styles.catalogue,
          )}
          data-layout={layout}
        >
          <div className={styles.cover}>
            <span aria-hidden className={styles.coverDots} />
            {str(obj(p.cover).url) ? (
              // eslint-disable-next-line @next/next/no-img-element -- a signed storage URL
              <img src={str(obj(p.cover).url)} alt="" className="size-full object-cover" />
            ) : (
              // no cover yet: the line drawings of what it puts forward, on the right, as drawn
              <span aria-hidden className={styles.coverArt}>
                {coverArt(p).map((icon, i) => (
                  <Icon
                    key={i}
                    name={icon}
                    size={ART[i]!.size}
                    strokeWidth={1}
                    style={{ opacity: ART[i]!.opacity, transform: `rotate(${ART[i]!.turn}deg)` }}
                  />
                ))}
              </span>
            )}
            <span aria-hidden className={styles.coverShade} />
            {editing ? <CoverTools hasCover={!!str(obj(p.cover).url)} onSaved={onChanged} /> : null}
            {facts.reply_hours != null && !editing ? (
              <span className={styles.coverChip}>
                <i className="size-2 rounded-full bg-green" />
                {t("repliesIn", { h: Math.max(1, Math.round(num(facts.reply_hours))) })}
              </span>
            ) : null}
          </div>
          <div className={styles.id}>
            <div className={styles.logoWrap}>
              <div className={styles.logo}>
                {str(obj(p.logo).url) ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a signed storage URL
                  <img
                    src={str(obj(p.logo).thumb_url) || str(obj(p.logo).url)}
                    alt=""
                    className="size-full object-cover"
                  />
                ) : (
                  name
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((w) => w[0])
                    .join("")
                    .toUpperCase()
                )}
              </div>
              {editing ? <LogoChange onSaved={onChanged} /> : null}
            </div>
            <div className={cn(styles.who, "min-w-0 pt-[58px] max-[820px]:pt-1.5")}>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="m-0 font-display text-[36px] leading-[1.05] font-bold tracking-[-0.025em]">
                  {name}
                </h1>
                <span
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 rounded-full ps-2 pe-2.5 text-[12.5px] font-bold",
                    native
                      ? "border-[1.5px] border-dashed border-line-hi"
                      : "border border-line-hi bg-panel2",
                  )}
                  data-testid="store-verified"
                >
                  <Icon
                    name={native ? "rings" : "shieldCheck"}
                    size={14}
                    strokeWidth={2.4}
                    className={native ? "text-text" : "text-red-text"}
                  />
                  {t(native ? "verifiedNative" : "verified")}
                  {!native && accounts.length ? (
                    <span className="font-mono text-[10.5px] font-semibold text-muted">
                      {accounts.map((a) => plat(str(a.platform), "short")).join(" · ")}
                    </span>
                  ) : null}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-[7px] font-mono text-[12px] text-faint">
                <span dir="ltr">@{str(p.slug)}</span>
                {label(obj(shop.governorate).name, locale) ? (
                  <>
                    <span>·</span>
                    <span>{label(obj(shop.governorate).name, locale)}</span>
                  </>
                ) : null}
                {since ? (
                  <>
                    <span>·</span>
                    <span>
                      {t("since", {
                        date: format.dateTime(new Date(since), { month: "long", year: "numeric" }),
                      })}
                    </span>
                  </>
                ) : null}
              </div>
            </div>
            <div
              className={cn(
                styles.acts,
                "flex flex-col items-end gap-3 pt-[60px] max-[820px]:items-start max-[820px]:pt-1.5",
              )}
            >
              <div className="flex gap-[22px]">
                {(["followers", "products", "posts"] as const).map((k) => (
                  <div key={k} className="text-end">
                    <strong className="block font-display text-[22px] font-bold tracking-[-0.01em]">
                      {format.number(num(counts[k]))}
                    </strong>
                    <span className="block text-[12px] text-muted">{t(`counts.${k}`)}</span>
                  </div>
                ))}
              </div>
              <div ref={menuRef} className="relative flex items-center gap-2">
                {ownTools ? (
                  <>
                    <Link
                      href={`${dashboardHref("products")}?product=new`}
                      className="inline-flex h-[42px] items-center gap-[7px] rounded-tile bg-red px-4 font-display text-[14.5px] font-bold text-on-red no-underline"
                      data-testid="store-owner-add"
                    >
                      <Icon name="plus" size={15} strokeWidth={2.6} />
                      {t("owner.product")}
                    </Link>
                    <Link
                      href={COMPOSE_STORE_HREF}
                      className="inline-flex h-[42px] items-center gap-[7px] rounded-tile border border-line-hi px-3.5 text-[14px] font-bold text-text no-underline hover:bg-panel2"
                      data-testid="store-owner-write"
                    >
                      <Icon name="pencil" size={14} />
                      {t("owner.write")}
                    </Link>
                  </>
                ) : isOwner ? (
                  // her page as a buyer sees it: the button is there, she cannot follow herself
                  <Button
                    variant="primary"
                    disabled
                    className="h-[42px] rounded-tile px-[22px] font-display text-[15px] font-bold"
                  >
                    {t("follow")}
                  </Button>
                ) : (
                  <>
                    <Button
                      variant={follows ? "outline" : "primary"}
                      onClick={() => void toggleFollow()}
                      aria-pressed={follows}
                      className="h-[42px] rounded-tile px-[22px] font-display text-[15px] font-bold"
                      data-testid="store-follow"
                    >
                      {t(follows ? "following" : "follow")}
                    </Button>
                    {viewer.signed_in && follows ? (
                      <button
                        type="button"
                        aria-pressed={notify}
                        aria-label={t("notify")}
                        title={t("notify")}
                        onClick={() => void toggleNotify()}
                        className={cn(
                          "grid size-[42px] place-items-center rounded-tile border text-text",
                          notify ? "border-text bg-panel2" : "border-line-hi bg-transparent",
                        )}
                        data-testid="store-notify"
                      >
                        <Icon name="bell" size={16} strokeWidth={2.1} />
                      </button>
                    ) : null}
                  </>
                )}
                <button
                  type="button"
                  onClick={copyLink}
                  aria-label={t("share")}
                  title={t("shareTitle")}
                  className={ROUND}
                >
                  <Icon name={copied ? "check" : "share"} size={16} strokeWidth={2.1} />
                </button>
                <button
                  type="button"
                  onClick={() => setMenu((m) => !m)}
                  aria-expanded={menu}
                  aria-label={t("more")}
                  className={ROUND}
                >
                  <Icon name="more" size={16} strokeWidth={2.6} />
                </button>
                {menuLayer.mounted ? (
                  <div
                    {...menuLayer.props}
                    className="absolute end-0 top-[46px] z-40 w-[250px] tl-popover tl-origin-top-end rounded-strip border border-line-hi bg-bg p-1.5 shadow-lg"
                  >
                    {accounts[0] ? (
                      <Link href={scanReportHref(str(accounts[0].url))} className={MENU_ROW}>
                        <Icon name="verify" size={15} strokeWidth={2.1} />
                        {t("menu.check")}
                      </Link>
                    ) : null}
                    <Link href={`${ROUTES.newClaim}?about=store`} className={MENU_ROW}>
                      <Icon name="claims" size={15} strokeWidth={2.1} />
                      {t("menu.claim")}
                    </Link>
                    {isOwner ? null : (
                      // a ticket (not a dispute): the page, its words or its pictures
                      <button
                        type="button"
                        onClick={() => {
                          setMenu(false);
                          if (!viewer.signed_in) return router.push(ROUTES.signIn);
                          openTicket({
                            subject: "store",
                            targetType: "store",
                            targetId: str(p.profile_id),
                            targetLabel: name,
                          });
                        }}
                        className={cn(MENU_ROW, "w-full border-0 bg-transparent text-start")}
                        data-testid="store-report"
                      >
                        <Icon name="flag" size={15} strokeWidth={2.1} />
                        {t("menu.report")}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMenu(false);
                        setTab("products");
                      }}
                      className={cn(MENU_ROW, "w-full border-0 bg-transparent text-start")}
                    >
                      <Icon name="tag" size={15} strokeWidth={2.1} />
                      {t("menu.products")}
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
            <div className={styles.more}>
              {editing ? (
                <BioEdit value={str(p.tagline)} onSaved={onChanged} />
              ) : str(p.tagline) || str(p.description) ? (
                <p
                  className="m-0 max-w-[680px] text-[15px] leading-[1.55] [overflow-wrap:anywhere] text-muted"
                  dir="auto"
                >
                  {str(p.tagline) || str(p.description)}
                </p>
              ) : null}
              {((p.hashtags as string[] | undefined) ?? []).length ? (
                <p className="m-0 mt-2 flex flex-wrap gap-3 font-mono text-[13px] font-semibold text-(--st-ink)">
                  {(p.hashtags as string[]).map((h) => (
                    <Link
                      key={h}
                      href={`${ROUTES.market}?q=${encodeURIComponent(h.startsWith("#") ? h : `#${h}`)}`}
                      className="text-inherit no-underline hover:underline"
                      dir="ltr"
                    >
                      {h.startsWith("#") ? h : `#${h}`}
                    </Link>
                  ))}
                </p>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-1.5">
                {label(obj(p.type).name, locale) ? (
                  <Chip icon="storefront">{label(obj(p.type).name, locale)}</Chip>
                ) : null}
                {((p.categories as Any[] | undefined) ?? []).map((c) => (
                  <Chip key={str(c.code)} icon="tag" muted>
                    {label(c.name, locale)}
                  </Chip>
                ))}
                {accounts.map((a) => (
                  <a
                    key={str(a.url)}
                    href={str(a.url)}
                    target="_blank"
                    rel="noreferrer"
                    className={cn(CHIP, "text-text no-underline")}
                  >
                    <Icon name="link" size={12} strokeWidth={2.1} />
                    {plat(str(a.platform), "name")} ✓
                  </a>
                ))}
                {offersNumberOnClick(p, isOwner) ? <NumberChip slug={str(p.slug)} /> : null}
              </div>
            </div>
          </div>
        </section>

        {viewer.preview === true ? (
          // the owner of a store in preparation sees its page before anyone else (open question 41)
          <p
            className="m-0 flex flex-wrap items-center gap-2 rounded-lg border border-line-hi bg-panel px-4 py-2.5 text-[13px]"
            data-testid="store-preview"
          >
            <Icon name="eye" size={14} />
            <strong>{t("preview.k")}</strong>
            <span className="text-muted">{t("preview.text")}</span>
            <span className="flex-1" />
            <Link href={ROUTES.setup} className="font-bold text-text">
              {t("preview.go")} ›
            </Link>
          </p>
        ) : null}
        {p.status === "paused" || p.status === "closed" ? (
          // a paused store keeps its products (nobody can order); a closed one keeps its facts,
          // reviews and disputes, never its shop (ACC-8)
          <p
            className="m-0 flex items-center gap-2 rounded-lg border border-warn-text/50 bg-warn-bg px-4 py-2.5 text-[13px] font-bold text-warn-text"
            data-testid="store-state"
          >
            <Icon name="clock" size={14} />
            {t(p.status === "paused" ? "state.paused" : "state.closed")}
          </p>
        ) : null}

        <FactsRecord facts={facts} />

        <div className="sticky top-0 z-20 -mx-1 flex flex-wrap items-end gap-x-5 gap-y-2 border-b border-line bg-bg px-1 pt-2">
          <div
            role="tablist"
            aria-label={t("tabsAria")}
            className="relative flex flex-wrap items-end gap-0.5"
          >
            {LAYOUT_TABS[layout].map((k) => {
              const n =
                k === "showcase" || k === "infos" ? 0 : num(counts[k === "buyers" ? "reviews" : k]);
              return (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={tab === k}
                  onClick={() => setTab(k)}
                  className={cn(
                    "relative inline-flex h-[46px] items-center gap-[7px] border-0 bg-transparent px-[13px] font-display text-[15.5px] font-bold hover:text-text",
                    tab === k ? "text-text" : "text-muted",
                  )}
                  data-testid={`store-tab-${k}`}
                >
                  {LAYOUT_FIRST_NAME[layout] === k
                    ? t(`layoutTab.${layout as "journal" | "catalogue"}`)
                    : t(`tabs.${k}`)}
                  {n > 0 ? (
                    <span className="inline-flex h-[18px] items-center rounded-pill bg-panel2 px-1.5 font-mono text-[10.5px] font-semibold text-muted">
                      {n}
                    </span>
                  ) : null}
                </button>
              );
            })}
            <TabInk className="h-[3px] rounded-t-bar bg-(--st)" inset={10} drop={1} />
          </div>
          <span className="flex-1" />
          <label className="mb-[3px] flex h-10 min-w-60 items-center gap-[9px] rounded-tile border border-line bg-input px-3 text-muted focus-within:border-line-hi">
            <Icon name="search" size={14} strokeWidth={2.1} />
            <input
              ref={searchRef}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                if (e.target.value) setTab("products");
              }}
              placeholder={t("searchIn", { name })}
              aria-label={t("searchIn", { name })}
              className="h-full min-w-0 flex-1 border-0 bg-transparent text-[14px] text-text outline-none"
              data-testid="store-search"
            />
            {q ? null : (
              <kbd
                aria-hidden
                className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-tag border border-line-hi px-1 font-mono text-[10.5px] text-faint"
              >
                /
              </kbd>
            )}
          </label>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_296px] gap-[26px] max-[1180px]:grid-cols-1">
          <div className="min-w-0">
            {tab === "showcase" ? (
              <Showcase
                page={page}
                onAll={() => setTab("products")}
                onPosts={() => setTab("posts")}
              />
            ) : (
              <StoreTabs
                tab={tab}
                page={page}
                q={q}
                owner={ownTools}
                editing={editing}
                layout={layout}
                onClearQ={() => setQ("")}
                onSaved={onChanged}
              />
            )}
          </div>
          <StoreSide page={page} onInfos={() => setTab("infos")} />
        </div>
      </div>
    </AppPage>
  );
}

/** The cover's three line drawings (drawing store-desktop `.sp-art`): sizes, strength and turn. */
const ART = [
  { size: 150, opacity: 0.55, turn: -8 },
  { size: 200, opacity: 0.9, turn: 0 },
  { size: 130, opacity: 0.5, turn: 7 },
] as const;

/** What the cover shows without a photo: the kinds of its pinned products, else its categories. */
function coverArt(p: Any): IconName[] {
  const pinned = ((obj(p.showcase).pinned as Any[] | undefined) ?? []).map((x) =>
    str(x.category_code),
  );
  const cats = ((p.categories as Any[] | undefined) ?? []).map((c) => str(c.code));
  const codes = (pinned.length ? pinned : cats).filter(Boolean).slice(0, 3);
  return codes.map((c) => CATEGORY_ICONS[c] ?? "tag");
}

/** The hero's square buttons (share, more), as drawn: 42 px, 12 px corners. */
const ROUND =
  "grid size-[42px] place-items-center rounded-tile border border-line-hi bg-transparent text-text hover:bg-panel2";
const MENU_ROW =
  "flex h-[38px] items-center gap-[9px] rounded-pill px-2.5 text-[13.5px] font-semibold text-text no-underline hover:bg-panel2";
const CHIP =
  "inline-flex h-7 items-center gap-[5px] rounded-xs border border-line px-2 text-[12.5px] font-bold whitespace-nowrap";

function Chip({
  icon,
  muted,
  children,
}: {
  icon: "storefront" | "tag";
  muted?: boolean;
  children: React.ReactNode;
}) {
  return (
    <span className={cn(CHIP, muted ? "text-muted" : "text-text")}>
      <Icon name={icon} size={12} strokeWidth={2.1} />
      {children}
    </span>
  );
}

/** "Afficher le numéro" among the chips (drawing store-desktop): the store's business number on a
 * click, logged and rate-limited; never a person's number. Nothing shows when it has none. */
function NumberChip({ slug }: { slug: string }) {
  const t = useTranslations("store.side.number");
  const [phone, setPhone] = useState<string | null | "none">(null);
  if (phone === "none") return null;
  return phone ? (
    <a
      href={`tel:${phone.replace(/\s+/g, "")}`}
      className={cn(CHIP, "font-mono text-text no-underline")}
      dir="ltr"
      data-testid="store-business-phone"
    >
      <Icon name="phone" size={12} />
      {phone}
    </a>
  ) : (
    <button
      type="button"
      onClick={() =>
        void showBusinessPhone(slug).then(
          (out) => setPhone(out.phone),
          () => setPhone("none"),
        )
      }
      className={cn(CHIP, "bg-transparent text-text")}
      data-testid="store-show-phone"
    >
      <Icon name="phone" size={12} />
      {t("show")}
    </button>
  );
}
