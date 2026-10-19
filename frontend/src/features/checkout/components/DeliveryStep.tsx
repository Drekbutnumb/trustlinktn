"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { groupGovernorates } from "@/lib/governorates";
import { formatDinars } from "@/lib/money";
import { cn } from "@/lib/utils";

import type { StoreShop } from "../api";
import { NOTE_CHOICES } from "../data";
import { modeKey, modeUsable } from "../flow";
import { hoursGroups, WEEK, type Day } from "../rules";
import { GOV_KEY, INPUT, type CheckoutCtx, type Gov } from "./types";

export function DeliveryStep({
  c,
  govs,
  shop,
}: {
  c: CheckoutCtx;
  govs: Gov[];
  shop: StoreShop | null;
}) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const { form, dispatch, view, name, group, basket } = c;
  const { modes, mode } = view;
  const gov = form.governorate;
  const text = (field: "city" | "address" | "recipient" | "phone2" | "note", value: string) =>
    dispatch({ type: "text", field, value });
  return (
    <div className="flex flex-col gap-3">
      <span className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
        {t("how")}
      </span>
      <div
        className="grid grid-cols-3 gap-2 max-[640px]:grid-cols-1"
        role="radiogroup"
        aria-label={t("how")}
      >
        {modes.map((m) => (
          <button
            key={m.code}
            type="button"
            role="radio"
            aria-checked={mode === m.code}
            disabled={!modeUsable(m, gov)}
            onClick={() => dispatch({ type: "mode", code: m.code })}
            className={cn(
              "rounded-lg border p-3 text-start text-[12.5px] text-text disabled:opacity-50",
              mode === m.code ? "border-text bg-panel2" : "border-line bg-transparent",
            )}
          >
            <strong className="block text-[13.5px]">{t(`modes.${modeKey(m.code)}.title`)}</strong>
            <span className="text-muted">
              {modeUsable(m, gov) ? t(`modes.${modeKey(m.code)}.text`) : t("notDelivered")}
            </span>
            {m.fee !== null ? (
              <strong className="mt-1 block font-mono">
                {formatDinars(m.fee, locale)} {t("dt")}
              </strong>
            ) : null}
          </button>
        ))}
      </div>
      {mode !== "pickup" ? (
        <>
          <span className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
            {t("where")}
          </span>
          <div className="grid grid-cols-2 gap-2 max-[640px]:grid-cols-1">
            <select
              value={gov ?? ""}
              onChange={(e) => {
                dispatch({ type: "governorate", code: e.target.value || null });
                try {
                  window.localStorage.setItem(GOV_KEY, e.target.value);
                } catch {}
              }}
              aria-label={t("governorate")}
              className={INPUT}
              data-testid="checkout-governorate"
            >
              <option value="">{t("governorate")}</option>
              {groupGovernorates(govs).map((g) => (
                <optgroup key={g.key} label={t(`regions.${g.key}`)}>
                  {g.rows.map((r) => (
                    <option key={r.code} value={r.code}>
                      {name(r.name, r.code)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <input
              value={form.city}
              onChange={(e) => text("city", e.target.value)}
              placeholder={t("city")}
              aria-label={t("city")}
              className={INPUT}
              data-testid="checkout-city"
            />
          </div>
          <input
            value={form.address}
            onChange={(e) => text("address", e.target.value)}
            placeholder={t("address")}
            aria-label={t("address")}
            className={INPUT}
            data-testid="checkout-address"
          />
        </>
      ) : (
        <div
          className="flex gap-2.5 rounded-lg border border-line bg-bg p-3 text-[13.5px] leading-[1.5]"
          data-testid="checkout-pickup"
        >
          <Icon name="mapPin" size={16} className="mt-0.5 shrink-0 text-muted" />
          <span className="min-w-0">
            <strong className="block">
              {shop?.address
                ? t("pickup.at", {
                    address: [
                      shop.address,
                      shop.governorate ? name(shop.governorate.name, shop.governorate.code) : "",
                    ]
                      .filter(Boolean)
                      .join(", "),
                  })
                : t("pickup.atShop", { store: group.store.name })}
            </strong>
            <ShopHours hours={shop?.hours ?? null} />
            <span className="block">{t("pickup.ready")}</span>
            {shop?.maps_url ? (
              <a
                href={shop.maps_url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-text"
              >
                {t("pickup.map")}
              </a>
            ) : null}
          </span>
        </div>
      )}
      <span className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
        {t("forWhom")}
      </span>
      <div className="grid grid-cols-2 gap-2 max-[640px]:grid-cols-1">
        <input
          value={form.recipient}
          onChange={(e) => text("recipient", e.target.value)}
          placeholder={mode === "pickup" ? t("pickup.recipient") : t("recipient")}
          aria-label={mode === "pickup" ? t("pickup.recipient") : t("recipient")}
          className={INPUT}
          data-testid="checkout-recipient"
        />
        <input
          value={form.phone2}
          onChange={(e) => text("phone2", e.target.value)}
          placeholder={t("phone2")}
          aria-label={t("phone2")}
          className={INPUT}
          inputMode="tel"
        />
      </div>
      {basket?.phone_masked ? (
        <p className="m-0 flex items-center gap-1.5 text-[12.5px] text-text-soft">
          <Icon name="check" size={12} className="text-green" />{" "}
          {t("phoneGoes", { phone: basket.phone_masked })}
        </p>
      ) : null}
      <span className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
        {t("noteK")}
      </span>
      <div className="flex flex-wrap gap-1.5">
        {NOTE_CHOICES.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={form.note === t(`notes.${k}`)}
            onClick={() => text("note", t(`notes.${k}`))}
            className={cn(
              "h-8 rounded-full border px-3 text-[12.5px] font-bold",
              form.note === t(`notes.${k}`)
                ? "border-text bg-text text-bg"
                : "border-line bg-transparent text-text",
            )}
          >
            {t(`notes.${k}`)}
          </button>
        ))}
      </div>
      <input
        value={form.note}
        onChange={(e) => text("note", e.target.value)}
        placeholder={t("notePh")}
        aria-label={t("noteK")}
        className={INPUT}
      />
    </div>
  );
}

function ShopHours({ hours }: { hours: StoreShop["hours"] }) {
  const t = useTranslations("checkout.pickup");
  const format = useFormatter();
  const dayName = (d: Day) =>
    format.dateTime(new Date(2026, 0, 5 + WEEK.indexOf(d)), { weekday: "short" });
  const groups = hoursGroups((hours?.days ?? {}) as Partial<Record<Day, string[][]>>);
  const parts = groups.map(
    (g) =>
      `${g.from === g.to ? dayName(g.from) : `${dayName(g.from)}–${dayName(g.to)}`} ${g.ranges.join(", ")}`,
  );
  if (hours?.appointment) parts.push(t("appointment"));
  if (parts.length === 0) return null;
  return <span className="block text-muted">{t("hours", { hours: parts.join(" · ") })}</span>;
}
