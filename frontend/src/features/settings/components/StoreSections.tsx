"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui";
import { StoreIdentityEditor } from "@/features/setup";
import { Link, useFormatter } from "@/i18n";
import { api, unwrap } from "@/lib/api";
import { dashboardHref, ROUTES, storeHref } from "@/lib/routes";

import {
  getStoreSettings,
  pauseStore,
  removeBusinessPhone,
  resumeStore,
  saveStoreSettings,
  type StoreSettings,
} from "../api";
import { Locked, SettingRow, Toggle, useErrorText } from "./parts";
import { StoreAccounts } from "./StoreAccounts";
import { useUndo } from "./undo";

type Switch =
  "show_phone_without_click" | "public_questions" | "daily_summary" | "pickup" | "own_delivery";

/** The store's own settings (ACC-8), loaded once per section, saved switch by switch. */
export function useStoreSettings() {
  const [s, setS] = useState<StoreSettings | null>(null);
  const [tick, setTick] = useState(0);
  const offerUndo = useUndo();
  useEffect(() => {
    const c = new AbortController();
    getStoreSettings(c.signal).then(setS, () => undefined);
    return () => c.abort();
  }, [tick]);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  const flip = useCallback(
    async (k: Switch) => {
      if (!s) return;
      const before = s;
      setS({ ...s, [k]: !s[k] });
      try {
        setS(await saveStoreSettings({ [k]: !before[k] }));
        offerUndo(async () => setS(await saveStoreSettings({ [k]: !!before[k] })));
      } catch {
        setS(before);
      }
    },
    [s, offerUndo],
  );
  return { s, reload, flip };
}

/**
 * "Boutique" (drawing settings-desktop, store view): the business number (the only number shown on
 * its page, changed by an SMS code to the new one), the name (a new name needs a new verification),
 * what it sells, the pause, links to its page and to "Ma boutique".
 */
export function ShopSection() {
  const t = useTranslations("settings.shop");
  const format = useFormatter();
  const locale = useLocale();
  const { s, reload } = useStoreSettings();
  const errorText = useErrorText(t("failed"));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const paused = s?.status === "paused";
  const sells = s?.sells ?? [];
  const [identity, setIdentity] = useState(false);
  return (
    <div className="divide-y divide-line2" data-testid="shop-section">
      <BusinessNumberRow s={s} onChanged={reload} />
      <SettingRow k={t("name.k")} sub={t("name.sub", { name: s?.name ?? "" })}>
        <Locked>{t("name.lock")}</Locked>
      </SettingRow>
      <SettingRow
        k={t("verified.k")}
        sub={t(s?.verification_kind === "native" ? "verified.here" : "verified.social")}
      />
      <StoreAccounts />
      <SettingRow
        k={t("sells.k")}
        sub={sells.length ? sells.map((c) => nameIn(c.name, locale)).join(" · ") : t("sells.none")}
      >
        <Link href={dashboardHref("products")} className="text-[13px] font-bold text-text">
          {t("sells.go")} ›
        </Link>
      </SettingRow>
      <SettingRow
        k={t("pause.k")}
        sub={
          paused
            ? t("pause.on", {
                since: s?.paused_at
                  ? format.dateTime(new Date(s.paused_at), { day: "numeric", month: "short" })
                  : "",
              })
            : t("pause.off")
        }
        testId="pause-row"
      >
        <Toggle
          on={paused}
          label={t("pause.k")}
          disabled={!s || busy || (s.status !== "open" && s.status !== "paused")}
          testId="pause-switch"
          onFlip={async () => {
            setBusy(true);
            setError(null);
            try {
              await (paused ? resumeStore() : pauseStore());
              reload();
            } catch (er) {
              setError(errorText(er));
            } finally {
              setBusy(false);
            }
          }}
        />
      </SettingRow>
      {error ? (
        <p role="alert" className="m-0 px-5 py-2 text-[12.5px] text-warn-text">
          {error}
        </p>
      ) : null}
      <SettingRow k={t("page.k")} sub={t("page.sub")}>
        {s?.slug ? (
          <Link href={storeHref(s.slug)} className="text-[13px] font-bold text-text">
            {t("page.go")} ›
          </Link>
        ) : null}
      </SettingRow>
      <SettingRow k={t("rules.k")} sub={t("rules.sub")}>
        <Link href={ROUTES.dashboard} className="text-[13px] font-bold text-text">
          {t("rules.go")} ›
        </Link>
      </SettingRow>
      <SettingRow k={t("identity.k")} sub={t("identity.sub")}>
        <Button
          size="sm"
          variant="secondary"
          aria-expanded={identity}
          onClick={() => setIdentity((v) => !v)}
          data-testid="identity-open"
        >
          {identity ? t("identity.close") : t("identity.open")}
        </Button>
      </SettingRow>
      {identity ? (
        <div className="px-5 py-4">
          <StoreIdentityEditor />
        </div>
      ) : null}
    </div>
  );
}

/** "Numéro professionnel": shown on its page; a new one is confirmed by an SMS code sent to it. */
function BusinessNumberRow({ s, onChanged }: { s: StoreSettings | null; onChanged: () => void }) {
  const t = useTranslations("settings.shop.number");
  const errorText = useErrorText(t("failed"));
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const tr = useTranslations("settings.shop.numberRemove");
  const profileId = s?.profile_id ?? null;
  const remove = async () => {
    if (!profileId) return;
    setError(null);
    try {
      await removeBusinessPhone(profileId);
      setRemoving(false);
      onChanged();
    } catch (er) {
      setError(errorText(er));
    }
  };
  const submit = async () => {
    if (!profileId) return;
    setError(null);
    const path = { params: { path: { profile_id: profileId } } };
    try {
      if (!sent) {
        await unwrap(
          api.POST("/api/v1/stores/{profile_id}/business-phone/start", {
            ...path,
            body: { phone: phone.trim() },
          }),
        );
        setSent(true);
      } else {
        await unwrap(
          api.POST("/api/v1/stores/{profile_id}/business-phone/verify", {
            ...path,
            body: { phone: phone.trim(), code: code.trim() },
          }),
        );
        setOpen(false);
        setSent(false);
        setPhone("");
        setCode("");
        onChanged();
      }
    } catch (er) {
      setError(errorText(er));
    }
  };
  return (
    <div>
      <SettingRow k={t("k")} sub={t("sub")} testId="business-number">
        <span className="font-mono text-[13px]" dir={s?.business_phone ? "ltr" : undefined}>
          {s?.business_phone ?? t("none")}
        </span>
        <Button variant="secondary" size="sm" onClick={() => setOpen(!open)} aria-expanded={open}>
          {t("change")}
        </Button>
        {s?.business_phone ? (
          <Button
            variant="subtle"
            size="sm"
            aria-expanded={removing}
            onClick={() => {
              setOpen(false);
              setRemoving((v) => !v);
            }}
            data-testid="business-number-remove"
          >
            {tr("go")}
          </Button>
        ) : null}
      </SettingRow>
      {removing && s?.business_phone ? (
        <div
          className="flex flex-wrap items-center gap-2 bg-input px-5 py-3"
          role="group"
          aria-label={tr("go")}
          data-testid="business-number-confirm"
        >
          <span className="min-w-56 flex-1 text-[12.5px] leading-normal">
            {tr("confirm", { phone: s.business_phone })}
          </span>
          <Button size="sm" onClick={() => void remove()} data-testid="business-number-remove-yes">
            {tr("yes")}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setRemoving(false)}>
            {tr("no")}
          </Button>
          {error ? (
            <span role="alert" className="basis-full text-[12.5px] text-warn-text">
              {error}
            </span>
          ) : null}
        </div>
      ) : null}
      {open ? (
        <form
          className="flex flex-wrap items-end gap-2 bg-input px-5 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label className="flex flex-col gap-1 text-[12px] font-bold">
            {t("new")}
            <input
              type="tel"
              value={phone}
              disabled={sent}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+216 71 555 000"
              className="h-9 w-48 rounded-md border border-line bg-panel px-3 font-mono text-[13px] font-normal text-text"
            />
          </label>
          {sent ? (
            <label className="flex flex-col gap-1 text-[12px] font-bold">
              {t("code")}
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="h-9 w-32 rounded-md border border-line bg-panel px-3 font-mono text-[14px] font-normal tracking-[0.3em] text-text"
              />
            </label>
          ) : null}
          <Button type="submit" size="sm" disabled={sent ? !code.trim() : !phone.trim()}>
            {sent ? t("confirm") : t("send")}
          </Button>
          <span className="basis-full text-[12px] text-muted">{t("hint")}</span>
          {error ? (
            <span role="alert" className="basis-full text-[12.5px] text-warn-text">
              {error}
            </span>
          ) : null}
        </form>
      ) : null}
    </div>
  );
}

/**
 * "Vente et livraison" (store): pick-up at the shop and its own delivery nearby (delivery modes);
 * the carrier, zones, delay and ready replies are set in "Ma boutique".
 */
export function SellingSection() {
  const t = useTranslations("settings.selling");
  const { s, flip } = useStoreSettings();
  return (
    <div className="divide-y divide-line2" data-testid="selling-section">
      {(["pickup", "own_delivery"] as const).map((k) => (
        <SettingRow key={k} k={t(`${k}.k`)} sub={t(`${k}.sub`)}>
          <Toggle
            on={!!s?.[k]}
            label={t(`${k}.k`)}
            disabled={!s}
            onFlip={() => void flip(k)}
            testId={`switch-${k}`}
          />
        </SettingRow>
      ))}
      <SettingRow k={t("dashboard.k")} sub={t("dashboard.sub")}>
        <Link href={dashboardHref("settings")} className="text-[13px] font-bold text-text">
          {t("dashboard.go")} ›
        </Link>
      </SettingRow>
    </div>
  );
}

/** A store's privacy lines: its number without a click, public questions, what never hides. */
export function StorePrivacyRows({
  s,
  onFlip,
}: {
  s: StoreSettings | null;
  onFlip: (k: Switch) => void;
}) {
  const t = useTranslations("settings.privacy.store");
  return (
    <>
      {(["show_phone_without_click", "public_questions"] as const).map((k) => {
        // the number without a click needs a business number first (it can always be turned off)
        const noNumber = k === "show_phone_without_click" && !!s && !s.business_phone && !s[k];
        return (
          <SettingRow
            key={k}
            k={t(`${k}.k`)}
            sub={noNumber ? t("show_phone_without_click.noNumber") : t(`${k}.sub`)}
          >
            <Toggle
              on={!!s?.[k]}
              label={t(`${k}.k`)}
              disabled={!s || noNumber}
              onFlip={() => onFlip(k)}
              testId={`switch-${k}`}
            />
          </SettingRow>
        );
      })}
      <SettingRow k={t("facts.k")} sub={t("facts.sub")}>
        <Locked>{t("facts.lock")}</Locked>
      </SettingRow>
      <SettingRow k={t("followers.k")} sub={t("followers.sub")}>
        <Locked>{t("followers.lock")}</Locked>
      </SettingRow>
    </>
  );
}

/** "Un résumé chaque matin" (store, Notifications): at 8 h, orders to confirm, questions, low stock. */
export function DailySummaryRow() {
  const t = useTranslations("settings.notifications.daily");
  const { s, flip } = useStoreSettings();
  return (
    <SettingRow k={t("k")} sub={t("sub")} testId="daily-summary">
      <Toggle
        on={!!s?.daily_summary}
        label={t("k")}
        disabled={!s}
        onFlip={() => void flip("daily_summary")}
      />
    </SettingRow>
  );
}

/** A name given in the three languages: this locale's, else the French one. */
function nameIn(name: unknown, locale: string): string {
  if (typeof name === "string") return name;
  const n = (name ?? {}) as Record<string, string | undefined>;
  return n[locale] ?? n.fr ?? "";
}
