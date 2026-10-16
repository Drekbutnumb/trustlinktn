"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { ApiError } from "@/lib/api";
import { settingsHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { Box, KeptBy, list, num, obj, str, type Any } from "./parts";
import { saveWords, showBusinessPhone, storeReference, type StorePage } from "../../api";
import { DAYS, PICKUP_MODE } from "../../data";
import { deliveryTable, label, replyBars } from "../../rules";

/**
 * "Infos" (drawing store-desktop): on the left, "À propos", "Le magasin" (the address the store
 * declared, its days, copy the address, Maps), "Livraison · depuis …" (every governorate by region:
 * served or not, the fee, the days) and what people ask most; on the right, how it was verified
 * (kept by TrustLinkTN), returns, "Quand elle répond" (the reply time day by day, a fact of its
 * answers) and the contact: its SMS-confirmed business number only, never a person's, and
 * whether a pick-up is possible. Its owner edits "À propos" and the returns in place.
 */
export function InfosTab({
  page,
  owner,
  editing,
  onSaved,
}: {
  page: StorePage;
  owner: boolean;
  editing: boolean;
  onSaved: () => void;
}) {
  const t = useTranslations("store.infos");
  const locale = useLocale();
  const p = page as unknown as Any;
  const [ref, setRef] = useState<Any | null>(null);
  useEffect(() => {
    const c = new AbortController();
    storeReference(c.signal).then(
      (r) => setRef(r as unknown as Any),
      () => undefined,
    );
    return () => c.abort();
  }, []);
  const govName = (code: string) =>
    label(list(ref?.governorates).find((g) => str(g.code) === code)?.name, locale) || code;
  const faq = list(p.faq);
  const returns = obj(p.returns);
  const verification = obj(p.verification);
  const accounts = list(verification.accounts);
  const description = str(p.description);
  const returnsText = label(returns.text, locale);

  return (
    <div
      className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] items-start gap-4 max-[900px]:grid-cols-1"
      data-testid="store-infos"
    >
      <div className="flex min-w-0 flex-col gap-4">
        {editing ? (
          <Box k={t("about")}>
            <Words
              field="description"
              value={description}
              max={2000}
              rows={5}
              aria={t("aboutAria")}
              onSaved={onSaved}
            />
          </Box>
        ) : description ? (
          <Box k={t("about")}>
            <p className="m-0 text-[14.5px] leading-[1.65] whitespace-pre-line">{description}</p>
          </Box>
        ) : null}
        <ShopBox page={p} govName={govName} owner={owner} />
        <DeliveryBox page={p} reference={ref} govName={govName} />
        {faq.length ? (
          <Box k={t("faq")}>
            {faq.map((f, i) => (
              <details key={i} className="border-t border-line2 py-2 first:border-t-0">
                <summary className="cursor-pointer text-[13.5px] font-bold">{str(f.q)}</summary>
                <p className="m-0 mt-1 text-[13.5px] text-muted">{str(f.a)}</p>
              </details>
            ))}
          </Box>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <Box k={t("verification")} extra={<KeptBy />} className="border-line-hi">
          <ul className="m-0 list-none p-0 text-[13.5px]">
            {accounts.map((a) => (
              <li
                key={str(a.url)}
                className="flex items-center gap-2 border-t border-line2 py-1.5 first:border-t-0"
              >
                <Icon name="check" size={13} className="text-green" />
                <a
                  href={str(a.url)}
                  target="_blank"
                  rel="noreferrer"
                  className="font-bold text-text"
                >
                  {str(a.handle) || str(a.url)}
                </a>
              </li>
            ))}
            {verification.kind === "native" ? (
              <li className="flex items-center gap-2 py-1.5">
                <Icon name="check" size={13} className="text-green" />
                {t("nativeProof")}
              </li>
            ) : null}
          </ul>
        </Box>
        {editing ? (
          <Box k={t("returns")}>
            <Words
              field="return_policy_text"
              value={returnsText}
              max={1000}
              rows={3}
              aria={t("returnsAria")}
              onSaved={onSaved}
            />
            {returns.own === true || !returnsText ? null : (
              <p className="m-0 mt-1.5 text-[11.5px] text-faint">{t("returnsReady")}</p>
            )}
          </Box>
        ) : label(returns.name, locale) || returnsText ? (
          <Box k={t("returns")}>
            {label(returns.name, locale) ? (
              <strong className="block text-[14px]">{label(returns.name, locale)}</strong>
            ) : null}
            {returnsText ? (
              <p className="m-0 mt-1 text-[14px] leading-[1.6] text-muted">{returnsText}</p>
            ) : null}
          </Box>
        ) : null}
        <ReplyWeek page={p} />
        <Contact page={p} govName={govName} />
      </div>
    </div>
  );
}

/** One of her texts edited in place: saved when she leaves the box (the community's rules: no
 * number, no label word). */
function Words({
  field,
  value,
  max,
  rows,
  aria,
  onSaved,
}: {
  field: "description" | "return_policy_text" | "tagline";
  value: string;
  max: number;
  rows: number;
  aria: string;
  onSaved: () => void;
}) {
  const t = useTranslations("store.edit");
  const [text, setText] = useState(value);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const save = async () => {
    if (text.trim() === value.trim()) return;
    try {
      await saveWords({ [field]: text.trim() || null });
      setNote({ text: t("saved") });
      onSaved();
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      setNote({
        bad: true,
        text: t(
          code === "phone_number_not_allowed" || code === "accusation_not_allowed"
            ? "badWords"
            : "failed",
        ),
      });
    }
  };
  return (
    <>
      <textarea
        value={text}
        maxLength={max}
        rows={rows}
        onChange={(e) => {
          setText(e.target.value);
          setNote(null);
        }}
        onBlur={() => void save()}
        aria-label={aria}
        className="w-full rounded-md border border-line bg-input px-3 py-2 text-[14px] leading-[1.55] text-text outline-none focus:border-line-hi"
        data-testid={`store-edit-${field}`}
      />
      <p
        className={cn("m-0 mt-1 text-[12px]", note?.bad ? "text-warn-text" : "text-faint")}
        role={note?.bad ? "alert" : "status"}
      >
        {note?.text ?? t("hint", { n: text.length, max })}
      </p>
    </>
  );
}

/** "Le magasin": the address the store declared, its days, copy the address, Maps. */
function ShopBox({
  page,
  govName,
  owner,
}: {
  page: Any;
  govName: (code: string) => string;
  owner: boolean;
}) {
  const t = useTranslations("store.infos.shop");
  const days = useTranslations("store.side.days");
  const locale = useLocale();
  const shop = page.shop ? obj(page.shop) : null;
  const [copied, setCopied] = useState(false);
  const [today] = useState(() => DAYS[(new Date().getDay() + 6) % 7]);
  if (!shop || !str(shop.address))
    return (
      <Box k={t("k")}>
        <p className="m-0 text-[14px] leading-[1.55] text-muted">{t("online")}</p>
      </Box>
    );
  const gov = obj(shop.governorate);
  const hours = obj(obj(shop.hours).days);
  const full = [str(shop.address), label(gov.name, locale) || govName(str(gov.code))]
    .filter(Boolean)
    .join(", ");
  return (
    <Box
      k={t("k")}
      testId="store-shop"
      extra={
        shop.open_now != null ? (
          <span
            className={cn(
              "inline-flex items-center gap-1.5 text-[11.5px] font-bold",
              shop.open_now ? "text-green" : "text-muted",
            )}
          >
            <i className={cn("size-1.5 rounded-full", shop.open_now ? "bg-green" : "bg-line-hi")} />
            {t(shop.open_now ? "open" : "closed")}
          </span>
        ) : null
      }
    >
      <div className="grid grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-4 max-[560px]:grid-cols-1">
        <span className="grid size-[52px] place-items-center rounded-lg bg-panel2 text-(--st-ink)">
          <Icon name="mapPin" size={20} />
        </span>
        <div className="min-w-0">
          <strong className="block text-[15px]">{str(shop.address)}</strong>
          <span className="block text-[13px] text-muted">
            {label(gov.name, locale) || govName(str(gov.code))}
          </span>
          <div className="mt-2.5 grid w-fit grid-cols-7 gap-1" aria-label={t("days")}>
            {DAYS.map((d) => {
              const slots = Array.isArray(hours[d]) ? (hours[d] as string[][]) : [];
              const open = slots.length > 0;
              return (
                <span
                  key={d}
                  title={open ? slots.map((x) => x.join("–")).join(", ") : t("closedDay")}
                  className={cn(
                    "grid h-[26px] w-[34px] place-items-center rounded-sm font-mono text-[11px] font-bold",
                    d === today
                      ? "bg-text text-bg"
                      : open
                        ? "bg-panel2 text-text"
                        : "border border-dashed border-line-hi text-faint line-through",
                  )}
                >
                  {days(d)}
                </span>
              );
            })}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(full);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1800);
            }}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-sm border border-line bg-transparent px-3 text-[12.5px] font-bold text-text hover:bg-panel2"
            data-testid="store-copy-address"
          >
            <Icon name={copied ? "check" : "copy"} size={13} />
            {t(copied ? "copied" : "copy")}
          </button>
          {str(shop.maps_url) ? (
            <a
              href={str(shop.maps_url)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-sm border border-line px-3 text-[12.5px] font-bold text-text no-underline hover:bg-panel2"
            >
              <Icon name="mapPin" size={13} />
              {t("maps")}
            </a>
          ) : null}
        </div>
      </div>
      <p className="m-0 mt-2.5 flex items-center gap-2 text-[11.5px] text-faint">
        <span className="flex-1">{t("declared")}</span>
        {owner ? (
          <Link href={settingsHref("shop")} className="text-[12px] font-bold text-text">
            {t("edit")}
          </Link>
        ) : null}
      </p>
    </Box>
  );
}

/** "Livraison · depuis …": every governorate by region, served or not, with the store's fees. */
function DeliveryBox({
  page,
  reference,
  govName,
}: {
  page: Any;
  reference: Any | null;
  govName: (code: string) => string;
}) {
  const t = useTranslations("store.infos.delivery");
  const locale = useLocale();
  const delivery = obj(page.delivery);
  const zones = list(delivery.governorates).map((z) => ({
    code: str(z.code),
    fee: (z.fee as number | string | null) ?? null,
    delay_days: typeof z.delay_days === "number" ? z.delay_days : null,
  }));
  const places = list(reference?.governorates).map((g) => ({
    code: str(g.code),
    region: str(g.region),
  }));
  const table = deliveryTable(zones, places);
  const modes = ((delivery.modes as string[] | undefined) ?? []).map(
    (m) => label(list(reference?.delivery_modes).find((x) => str(x.code) === m)?.name, locale) || m,
  );
  const from = str(delivery.ships_from);
  const off = table.flatMap((r) => r.govs.filter((g) => !g.served).map((g) => govName(g.code)));
  return (
    <Box
      k={from ? t("kFrom", { gov: govName(from) }) : t("k")}
      testId="store-delivery"
      extra={
        modes.length ? <span className="text-[12px] text-muted">{modes.join(" · ")}</span> : null
      }
    >
      {zones.length === 0 ? (
        <p className="m-0 text-[13.5px] text-muted">{t("none")}</p>
      ) : (
        <>
          <div className="mt-1">
            {table.map((r) => (
              <div
                key={r.region}
                className="grid grid-cols-[96px_minmax(0,1fr)_64px_84px] items-center gap-3 border-t border-line2 py-2 max-[560px]:grid-cols-[minmax(0,1fr)_auto]"
              >
                <strong className="text-[13.5px]">{t(`regions.${r.region}`)}</strong>
                <span className="flex flex-wrap gap-1 max-[560px]:order-last max-[560px]:col-span-2">
                  {r.govs.map((g) => (
                    <span
                      key={g.code}
                      className={cn(
                        "inline-flex h-6 items-center rounded-xs border px-1.5 text-[11.5px] font-semibold",
                        g.served
                          ? "border-line text-text"
                          : "border-dashed border-line-hi text-faint line-through",
                      )}
                    >
                      {govName(g.code)}
                    </span>
                  ))}
                </span>
                <span className="text-end font-mono text-[12.5px] font-bold">
                  {r.fee ? t("fee", { fee: r.fee }) : "—"}
                </span>
                <span className="text-end text-[12.5px] text-muted">
                  {r.days ? t("days", { days: r.days }) : t("notServed")}
                </span>
              </div>
            ))}
          </div>
          <p className="m-0 mt-2.5 text-[12.5px] leading-normal text-muted">
            {off.length ? `${t("off", { govs: off.join(", ") })} ` : ""}
            {t("note")}
          </p>
        </>
      )}
    </Box>
  );
}

/** "Quand elle répond": the reply time day by day (a high bar is a quick answer). */
function ReplyWeek({ page }: { page: Any }) {
  const t = useTranslations("store.infos.reply");
  const bars = replyBars(page.reply_week as { day: string; hours: number | null }[] | null);
  const hours = obj(page.facts).reply_hours;
  const week = list(page.reply_week);
  const [today] = useState(() => DAYS[(new Date().getDay() + 6) % 7]);
  return (
    <Box
      k={t("k")}
      testId="store-reply-week"
      extra={
        typeof hours === "number" ? (
          <span className="text-[12px] text-muted">
            {t("average", { h: Math.max(1, Math.round(hours)) })}
          </span>
        ) : null
      }
    >
      {bars.length ? (
        <>
          <div className="mt-1 grid h-[92px] grid-cols-7 items-end gap-2" role="list">
            {bars.map((b) => {
              const day = week.find((d) => str(d.day) === b.day);
              const h = typeof day?.hours === "number" ? day.hours : null;
              return (
                <div
                  key={b.day}
                  role="listitem"
                  className="flex h-full flex-col items-center justify-end gap-[5px]"
                  title={
                    h == null
                      ? t("noneThatDay")
                      : t("thatDay", { h: h < 1 ? "<1" : Math.round(h), n: num(day?.answers) })
                  }
                >
                  <span
                    className={cn(
                      "w-full rounded-tag",
                      b.fill == null
                        ? "border border-dashed border-line-hi"
                        : b.day === today
                          ? "bg-green"
                          : b.fill >= 0.5
                            ? "bg-text"
                            : "bg-line-hi",
                    )}
                    style={{ height: `${Math.max(8, Math.round((b.fill ?? 0.08) * 100))}%` }}
                  />
                  <span className="font-mono text-[10.5px] text-muted">
                    {t(`days.${b.day as (typeof DAYS)[number]}`)}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="m-0 mt-2.5 text-[12.5px] leading-normal text-muted">{t("note")}</p>
        </>
      ) : (
        <p className="m-0 text-[13px] leading-normal text-muted">{t("notEnough")}</p>
      )}
    </Box>
  );
}

/** "Contact": the store's SMS-confirmed business number (never a person's), and the pick-up. */
function Contact({ page, govName }: { page: Any; govName: (code: string) => string }) {
  const t = useTranslations("store.infos.contact");
  const locale = useLocale();
  const shown = str(page.business_phone);
  const [phone, setPhone] = useState<string | null | "none">(null);
  const shop = page.shop ? obj(page.shop) : null;
  const pickup = ((obj(page.delivery).modes as string[] | undefined) ?? []).includes(PICKUP_MODE);
  const gov = obj(shop?.governorate);
  const where = shop
    ? [str(shop.address), label(gov.name, locale) || govName(str(gov.code))]
        .filter(Boolean)
        .join(", ")
    : "";
  const number = shown || (phone && phone !== "none" ? phone : "");
  return (
    <Box k={t("k")} testId="store-contact">
      <div className="flex items-center gap-2.5 text-[13.5px]">
        <Icon name="phone" size={15} className="text-muted" />
        {number ? (
          <>
            <a
              href={`tel:${number.replace(/\s+/g, "")}`}
              className="flex-1 font-mono text-[13px] font-bold text-text no-underline"
              dir="ltr"
            >
              {number}
            </a>
            <span className="inline-flex h-6 items-center rounded-xs border border-ok-line px-2 text-[11px] font-bold text-green">
              {t("confirmed")}
            </span>
          </>
        ) : phone === "none" ? (
          <span className="flex-1 text-muted">{t("noNumber")}</span>
        ) : (
          <button
            type="button"
            onClick={() =>
              void showBusinessPhone(str(page.slug)).then(
                (out) => setPhone(out.phone),
                () => setPhone("none"),
              )
            }
            className="flex-1 border-0 bg-transparent p-0 text-start text-[13.5px] font-bold text-text underline underline-offset-2"
            data-testid="store-contact-show"
          >
            {t("show")}
          </button>
        )}
      </div>
      {pickup && where ? (
        <div className="mt-2.5 flex items-center gap-2.5 text-[13.5px]">
          <Icon name="mapPin" size={15} className="text-muted" />
          <span className="min-w-0 flex-1">{where}</span>
          <span className="inline-flex h-6 items-center rounded-xs border border-line px-2 text-[11px] font-bold text-muted">
            {t("pickup")}
          </span>
        </div>
      ) : null}
      <p className="m-0 mt-2.5 text-[11.5px] leading-[1.45] text-faint">{t("note")}</p>
    </Box>
  );
}
