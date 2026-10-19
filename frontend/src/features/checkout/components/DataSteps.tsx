"use client";

import { useLocale, useTranslations } from "next-intl";

import { PriceTag } from "@/components/brand";
import { Icon } from "@/components/ui";
import { formatDinars } from "@/lib/money";

import { NEVER_SEES, RULES, SEES } from "../data";
import { modeKey } from "../flow";
import type { CheckoutCtx } from "./types";

export function DataStep({ c }: { c: CheckoutCtx }) {
  const t = useTranslations("checkout");
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 max-[640px]:grid-cols-1">
        <div className="rounded-lg border border-line p-3">
          <p className="m-0 mb-2 font-mono text-[11px] tracking-[0.12em] text-green uppercase">
            {t("sees.k")}
          </p>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[12.5px]">
            {SEES.map((k) => (
              <li key={k} className="flex gap-1.5">
                <Icon name="check" size={12} className="mt-0.5 text-green" />
                <span>
                  <strong>{t(`sees.${k}.b`)}</strong>{" "}
                  <span className="text-muted">{t(`sees.${k}.text`)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-line p-3">
          <p className="m-0 mb-2 font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
            {t("never.k")}
          </p>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[12.5px] text-muted">
            {NEVER_SEES.map((k) => (
              <li key={k} className="flex gap-1.5">
                <Icon name="close" size={12} className="mt-0.5" />
                {t(`never.${k}`)}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p className="m-0 text-[12.5px] text-muted">{t("dataNote")}</p>
      <label className="flex items-center gap-2 rounded-lg border border-line p-3 text-[13.5px] font-bold">
        <input
          type="checkbox"
          checked={c.form.consent}
          onChange={(e) => c.dispatch({ type: "consent", on: e.target.checked })}
          data-testid="checkout-consent"
        />
        {t("consent", { store: c.group.store.name })}
      </label>
    </div>
  );
}

export function ConfirmStep({ c }: { c: CheckoutCtx }) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const { form, view, group, basket, dayWord, summaryOf } = c;
  const { mode, fee, total } = view;
  return (
    <div className="flex flex-col gap-3">
      <dl className="m-0 grid grid-cols-[minmax(0,1fr)_auto] gap-y-1.5 rounded-lg border border-line p-3 text-[13px]">
        <dt className="text-muted">{t("recap.products")}</dt>
        <dd className="m-0 text-end font-bold">{summaryOf("product")}</dd>
        <dt className="text-muted">{t("recap.delivery")}</dt>
        <dd className="m-0 text-end font-bold">
          {mode ? t(`modes.${modeKey(mode)}.title`) : "—"}
          {fee !== null ? ` · ${formatDinars(fee, locale)} ${t("dt")}` : ""}
        </dd>
        <dt className="text-muted">{t("recap.arrives")}</dt>
        <dd className="m-0 text-end font-bold">{dayWord}</dd>
        <dt className="text-muted">{t("recap.at")}</dt>
        <dd className="m-0 text-end font-bold">
          {[form.recipient, form.city].filter(Boolean).join(" · ")}
        </dd>
        <dt className="pt-2 font-bold">{t("recap.toCourier")}</dt>
        <dd className="m-0 pt-2 text-end">
          <PriceTag
            amount={total !== null ? formatDinars(total, locale) : "—"}
            unit={t("dt")}
            size="sm"
          />
        </dd>
      </dl>
      <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0 text-[12px] max-[640px]:grid-cols-1">
        {RULES.map((k) => (
          <li key={k}>
            <strong className="block">{t(`rules.${k}.b`, { store: group.store.name })}</strong>
            <span className="text-muted">{t(`rules.${k}.text`, { store: group.store.name })}</span>
          </li>
        ))}
      </ul>
      <div className="rounded-lg border border-warn-text/50 p-3 text-[12.5px]">
        <p className="m-0 font-mono text-[11px] tracking-[0.12em] text-warn-text uppercase">
          {t("missed.k")}
        </p>
        <p className="m-0 mt-1 font-display text-[16px] font-bold">{t("missed.title")}</p>
        <ol className="m-0 mt-2 flex flex-col gap-1 ps-5">
          <li>
            <strong>{t("missed.call.b")}</strong>{" "}
            <span className="text-muted">{t("missed.call.text")}</span>
          </li>
          <li>
            <strong>{t("missed.nobody.b")}</strong>{" "}
            <span className="text-muted">{t("missed.nobody.text")}</span>
          </li>
        </ol>
        <p className="m-0 mt-2 text-muted">{t("missed.free")}</p>
        <label className="mt-3 flex items-center gap-2 font-bold">
          <input
            type="checkbox"
            checked={form.commitment}
            onChange={(e) => c.dispatch({ type: "commitment", on: e.target.checked })}
            data-testid="checkout-commitment"
          />
          {t("commitment", { day: dayWord, phone: basket?.phone_masked ?? "" })}
        </label>
      </div>
    </div>
  );
}
