"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useState, type CSSProperties } from "react";

import { CATEGORY_ICONS } from "@/components/brand";
import { Button, Icon } from "@/components/ui";
import { AppPage } from "@/features/shell";
import { Link, useRouter } from "@/i18n";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { follow, storePage, unfollow, type StorePage, showBusinessPhone } from "../api";
import { TABS, type Tab } from "../data";
import { label } from "../rules";
import { DisplayPanel } from "./DisplayPanel";
import { FactsRecord } from "./FactsRecord";
import { Showcase } from "./Showcase";
import styles from "./Store.module.css";
import { StoreSide } from "./StoreSide";
import { StoreTabs } from "./StoreTabs";

type Any = Record<string, unknown>;
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Any) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" ? v : 0);

/**
 * A store's page (docs/design/store-desktop.dc.html; build map SPG-1…6): public, no sign-in. The
 * hero (cover, logo, name, the verified tag of its kind), the facts record kept by TrustLinkTN
 * (the store can never edit it), then the showcase and the tabs, and the side cards. Its owner
 * sees the same page with "Affichage" (layout, tint, pins, blocks).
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
  const [tab, setTab] = useState<Tab>("showcase");
  const [q, setQ] = useState("");
  const [display, setDisplay] = useState(false);
  const [follows, setFollows] = useState(viewer.follows === true);
  const [notify, setNotify] = useState(viewer.notify_products === true);
  const [copied, setCopied] = useState(false);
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
          <span className="font-mono text-[12.5px] text-muted max-[700px]:hidden">
            trustlinktn.tn/<strong className="text-text">{str(p.slug)}</strong>
          </span>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(window.location.href.split("?")[0] ?? "");
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1800);
            }}
            className="border-0 bg-transparent p-0 text-[12.5px] font-bold text-muted hover:text-text max-[700px]:hidden"
          >
            {t(copied ? "copied" : "copyLink")}
          </button>
          {isOwner ? (
            <Button
              variant="secondary"
              size="sm"
              aria-pressed={display}
              onClick={() => setDisplay((d) => !d)}
              data-testid="store-display-toggle"
            >
              <Icon name="sliders" size={14} /> {t("display.button")}
            </Button>
          ) : null}
        </span>
      }
    >
      <div
        className="flex flex-col gap-5"
        style={
          { "--st": `var(--tint-${tint}-deep)`, "--st-hi": `var(--tint-${tint})` } as CSSProperties
        }
        data-testid="store-page"
      >
        {display && isOwner ? <DisplayPanel page={page} onSaved={onChanged} /> : null}

        <section aria-label={name}>
          <div className={styles.cover}>
            {str(obj(p.cover).url) ? (
              // eslint-disable-next-line @next/next/no-img-element -- a signed storage URL
              <img src={str(obj(p.cover).url)} alt="" className="size-full object-cover" />
            ) : (
              // no cover yet: the line icons of what it sells, as drawn
              <span
                aria-hidden
                className="absolute inset-0 flex items-center justify-center gap-[12%] text-text opacity-25"
              >
                {((p.categories as Any[] | undefined) ?? []).slice(0, 3).map((c) => (
                  <Icon
                    key={str(c.code)}
                    name={CATEGORY_ICONS[str(c.code)] ?? "tag"}
                    size={96}
                    strokeWidth={0.9}
                  />
                ))}
              </span>
            )}
            {facts.reply_hours != null ? (
              <span className={styles.coverChip}>
                <i className="size-2 rounded-full bg-green" />
                {t("repliesIn", { h: Math.max(1, Math.round(num(facts.reply_hours))) })}
              </span>
            ) : null}
          </div>
          <div className={styles.id}>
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
            <div className="min-w-0 pt-[64px] max-[820px]:pt-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="m-0 font-display text-[32px] font-bold tracking-[-0.02em]">
                  {name}
                </h1>
                <span
                  className="inline-flex h-7 items-center gap-1.5 rounded-full border border-line px-2.5 text-[12px] font-bold"
                  data-testid="store-verified"
                >
                  <Icon name="shieldCheck" size={13} className="text-red-text" />
                  {t(native ? "verifiedNative" : "verified")}
                  {!native && accounts.length ? (
                    <span className="font-mono text-[10.5px] font-normal text-muted">
                      {accounts.map((a) => plat(str(a.platform), "short")).join(" · ")}
                    </span>
                  ) : null}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-1.5 font-mono text-[12px] text-muted">
                <span>@{str(p.slug)}</span>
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
              {str(p.tagline) || str(p.description) ? (
                <p className="m-0 mt-2.5 max-w-[620px] text-[14.5px] leading-relaxed">
                  {str(p.tagline) || str(p.description)}
                </p>
              ) : null}
              {((p.hashtags as string[] | undefined) ?? []).length ? (
                <p className="m-0 mt-2 flex flex-wrap gap-2 font-mono text-[12.5px] font-bold text-(--st-hi)">
                  {(p.hashtags as string[]).map((h) => (
                    <Link
                      key={h}
                      href={`${ROUTES.market}?q=${encodeURIComponent(h.startsWith("#") ? h : `#${h}`)}`}
                      className="text-inherit no-underline hover:underline"
                    >
                      {h.startsWith("#") ? h : `#${h}`}
                    </Link>
                  ))}
                </p>
              ) : null}
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {label(obj(p.type).name, locale) ? (
                  <Chip icon="storefront">{label(obj(p.type).name, locale)}</Chip>
                ) : null}
                {((p.categories as Any[] | undefined) ?? []).map((c) => (
                  <Chip key={str(c.code)} icon="tag">
                    {label(c.name, locale)}
                  </Chip>
                ))}
                {accounts.map((a) => (
                  <a
                    key={str(a.url)}
                    href={str(a.url)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-line px-2.5 text-[12px] font-bold text-text no-underline"
                  >
                    <Icon name="link" size={12} />
                    {plat(str(a.platform), "name")} ✓
                  </a>
                ))}
                {!str(p.business_phone) && !isOwner ? <NumberChip slug={str(p.slug)} /> : null}
              </div>
            </div>
            <div className="flex flex-col items-end gap-3 pt-14 max-[820px]:items-start max-[820px]:pt-1.5">
              <div className="flex gap-5">
                {(["followers", "products", "posts"] as const).map((k) => (
                  <div key={k} className="text-center">
                    <strong className="block font-display text-[22px]">{num(counts[k])}</strong>
                    <span className="text-[11.5px] text-muted">{t(`counts.${k}`)}</span>
                  </div>
                ))}
              </div>
              {isOwner ? null : (
                <div className="flex items-center gap-2">
                  <Button
                    onClick={() => void toggleFollow()}
                    aria-pressed={follows}
                    data-testid="store-follow"
                  >
                    {t(follows ? "following" : "follow")}
                  </Button>
                  {viewer.signed_in ? (
                    <button
                      type="button"
                      aria-pressed={notify}
                      aria-label={t("notify")}
                      title={t("notify")}
                      onClick={() => void toggleNotify()}
                      className={cn(
                        "grid size-10 place-items-center rounded-md border bg-transparent",
                        notify ? "border-text text-text" : "border-line text-muted",
                      )}
                      data-testid="store-notify"
                    >
                      <Icon name="bell" size={15} />
                    </button>
                  ) : null}
                </div>
              )}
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

        <div className="sticky top-0 z-20 -mx-1 flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-line bg-bg px-1 pt-2">
          <div role="tablist" aria-label={t("tabsAria")} className="flex flex-wrap gap-5">
            {TABS.map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={cn(
                  "-mb-px border-0 border-b-2 bg-transparent px-0 pb-2.5 text-[14px] font-bold",
                  tab === k ? "border-(--st-hi) text-text" : "border-transparent text-muted",
                )}
                data-testid={`store-tab-${k}`}
              >
                {t(`tabs.${k}`)}
                {k !== "showcase" && k !== "infos" ? (
                  <span className="ms-1.5 font-mono text-[10.5px] text-muted">
                    {num(counts[k === "buyers" ? "reviews" : k])}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
          <span className="flex-1" />
          <label className="mb-2 flex h-9 min-w-56 items-center gap-2 rounded-md border border-line bg-panel px-3">
            <Icon name="search" size={14} className="text-muted" />
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                if (e.target.value) setTab("products");
              }}
              placeholder={t("searchIn", { name })}
              aria-label={t("searchIn", { name })}
              className="h-full flex-1 border-0 bg-transparent text-[13.5px] text-text outline-none"
              data-testid="store-search"
            />
          </label>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_336px] gap-6 max-[1180px]:grid-cols-1">
          <div className="min-w-0">
            {tab === "showcase" ? (
              <Showcase
                page={page}
                onAll={() => setTab("products")}
                onPosts={() => setTab("posts")}
              />
            ) : (
              <StoreTabs tab={tab} page={page} q={q} owner={isOwner} />
            )}
          </div>
          <StoreSide page={page} onInfos={() => setTab("infos")} />
        </div>
      </div>
    </AppPage>
  );
}

function Chip({ icon, children }: { icon: "storefront" | "tag"; children: React.ReactNode }) {
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-line px-2.5 text-[12px] font-bold">
      <Icon name={icon} size={12} />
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
      className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-line px-2.5 font-mono text-[12px] font-bold text-text no-underline"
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
      className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-line bg-transparent px-2.5 text-[12px] font-bold text-text"
      data-testid="store-show-phone"
    >
      <Icon name="phone" size={12} />
      {t("show")}
    </button>
  );
}
