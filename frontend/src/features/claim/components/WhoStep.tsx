"use client";

import { useTranslations } from "next-intl";

import { Button, Icon } from "@/components/ui";
import { Link } from "@/i18n";
import type { components } from "@/lib/api";
import { disputeHref } from "@/lib/routes";

import type { OpenDispute, TargetIn } from "../api";
import {
  ABOUT_KINDS,
  COMPANY_TARGETS,
  NUMBER_PROVIDERS,
  OPEN_STATUSES,
  type CompanyTarget,
  type NumberProvider,
} from "../data";
import type { About } from "../rules";
import { Pill, Step } from "./parts";

type Carrier = components["schemas"]["CarrierOut"];

/** The confirmed target: what is sent, and how the window names it. */
export interface Target {
  api: TargetIn;
  label: string;
  /** A delivery report: the company (also for one of its agents). */
  carrierCode: string | null;
  /** It came from an order (`?order=`): not typed, so never shown in full. */
  fromOrder: boolean;
}

export interface WhoProps {
  about: About;
  onAbout: (about: About) => void;
  store: boolean;
  provider: NumberProvider;
  onProvider: (provider: NumberProvider) => void;
  companyTarget: CompanyTarget;
  onCompanyTarget: (target: CompanyTarget) => void;
  carrier: string;
  onCarrier: (code: string) => void;
  carriers: Carrier[];
  targetInput: string;
  onTargetInput: (value: string) => void;
  target: Target | null;
  targetName: string | null;
  onConfirm: () => void;
  onChange: () => void;
  notice: { dispute: OpenDispute; duplicate: boolean } | null;
  order: { id: string; reference: string | null } | null;
  orderFailed: boolean;
  related: string | null;
  isPrivate: boolean;
}

/** Part 1 · "Qui": a store, a number or a wallet, a delivery company (or one of its agents), a buyer. */
export function WhoStep(p: WhoProps) {
  const t = useTranslations("claim");
  const noteKey = p.about === "company" && p.companyTarget === "agent" ? "agent" : p.about;
  const typed = p.about !== "company" || p.companyTarget === "agent";
  const placeholder =
    p.about === "company"
      ? t("who.placeholder.agent")
      : p.about === "number" && p.provider !== "phone"
        ? t("who.placeholder.wallet")
        : t(`who.placeholder.${p.about}`);
  const canConfirm =
    p.about === "company"
      ? !!p.carrier && (p.companyTarget === "company" || !!p.targetInput.trim())
      : !!p.targetInput.trim();

  return (
    <Step
      n={1}
      guide="claim-window"
      title={t("who.title")}
      done={p.target !== null}
      summary={p.targetName ?? undefined}
    >
      <div role="group" aria-label={t("who.aboutAria")} className="flex flex-wrap gap-2">
        {ABOUT_KINDS.filter((k) => !k.storeOnly || p.store).map((k) => (
          <Pill key={k.about} on={p.about === k.about} onClick={() => p.onAbout(k.about)}>
            <Icon name={k.icon} size={15} strokeWidth={2.1} />
            {t(`who.about.${k.about}`)}
          </Pill>
        ))}
      </div>

      {p.target?.fromOrder ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-muted">
          <span>{t("who.fromOrderTarget")}</span>
          <Button size="sm" variant="subtle" onClick={p.onChange}>
            {t("who.change")}
          </Button>
        </div>
      ) : (
        <form
          className="mt-3 flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (canConfirm) p.onConfirm();
          }}
        >
          {p.about === "company" && p.store ? (
            <div role="group" aria-label={t("who.companyTargetAria")} className="flex gap-1.5">
              {COMPANY_TARGETS.map((c) => (
                <Pill key={c} small on={p.companyTarget === c} onClick={() => p.onCompanyTarget(c)}>
                  {t(`who.companyTarget.${c}`)}
                </Pill>
              ))}
            </div>
          ) : null}
          {p.about === "number" ? (
            <div role="group" aria-label={t("who.providerAria")} className="flex gap-1.5">
              {NUMBER_PROVIDERS.map((v) => (
                <Pill
                  key={v}
                  small
                  on={p.provider === v}
                  onClick={() => p.onProvider(v)}
                  testId={`provider-${v}`}
                >
                  {t(`who.provider.${v}`)}
                </Pill>
              ))}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {p.about === "company" ? (
              <select
                id="cl-carrier"
                value={p.carrier}
                onChange={(e) => p.onCarrier(e.target.value)}
                aria-label={t("who.company")}
                className="h-11 min-w-0 flex-1 rounded-md border border-line bg-input px-3 text-[14px] text-text"
              >
                <option value="">{t("who.pickCompany")}</option>
                {p.carriers.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : null}
            {typed ? (
              <input
                id="cl-target"
                value={p.targetInput}
                onChange={(e) => p.onTargetInput(e.target.value)}
                placeholder={placeholder}
                aria-label={placeholder}
                inputMode={p.about === "store" ? "url" : "tel"}
                className="h-11 min-w-0 flex-1 rounded-md border border-line bg-input px-3 font-mono text-[14px] text-text"
              />
            ) : null}
            <Button type="submit" variant="secondary" disabled={!canConfirm}>
              {t("who.confirm")}
            </Button>
          </div>
        </form>
      )}

      {p.target ? (
        <div
          className="mt-3 flex tl-up items-center gap-2.5 rounded-lg border border-line2 bg-input px-2.5 py-2"
          data-testid="claim-target"
        >
          <span
            aria-hidden
            className="grid size-8 shrink-0 place-items-center rounded-md bg-avatar text-avatar-text"
          >
            <Icon
              name={ABOUT_KINDS.find((k) => k.about === p.about)?.icon ?? "storefront"}
              size={15}
              strokeWidth={2.1}
            />
          </span>
          <span className="min-w-0 flex-1">
            <strong className="block truncate text-[14px]">{p.targetName}</strong>
            <span className="block text-[12px] text-muted">{t(`who.fact.${noteKey}`)}</span>
          </span>
          <Icon name="check" size={16} strokeWidth={3} className="text-green" />
        </div>
      ) : null}

      <p className="mt-2 mb-0 flex items-start gap-2 text-[12.5px] leading-[1.5] text-muted">
        {p.isPrivate ? (
          <Icon name="lock" size={14} strokeWidth={2.2} className="mt-0.5 shrink-0" />
        ) : null}
        <span>{t(`who.note.${noteKey}`)}</span>
      </p>

      {p.order ? (
        <p
          className="mt-2 mb-0 flex items-start gap-2 text-[13px] leading-[1.5]"
          data-testid="claim-order"
        >
          <Icon name="parcel" size={15} strokeWidth={2.2} className="mt-0.5 shrink-0 text-muted" />
          <span>
            {p.order.reference
              ? t("who.fromOrder", { ref: p.order.reference })
              : t("who.fromOrderNoRef")}
          </span>
        </p>
      ) : null}
      {p.orderFailed ? (
        <p className="mt-2 mb-0 text-[12.5px] text-warn-text" role="status">
          {t("who.orderFailed")}
        </p>
      ) : null}
      {p.related ? (
        <p className="mt-2 mb-0 flex flex-wrap items-center gap-2 text-[13px] text-muted">
          <Icon name="chain" size={14} strokeWidth={2.2} />
          {t("who.related")}
          <Link href={disputeHref(p.related)} className="font-bold text-text">
            {t("who.relatedOpen")}
          </Link>
        </p>
      ) : null}

      {p.notice ? <OpenNotice {...p.notice} /> : null}
    </Step>
  );
}

/** "Vous avez déjà un litige ouvert avec eux": said, never blocked; a real double said louder. */
function OpenNotice({ dispute, duplicate }: { dispute: OpenDispute; duplicate: boolean }) {
  const t = useTranslations("claim.who");
  const status = (OPEN_STATUSES as readonly string[]).includes(dispute.status)
    ? t(`openStatus.${dispute.status as (typeof OPEN_STATUSES)[number]}`)
    : t("openStatus.other");
  return (
    <div
      className="mt-3 flex tl-up flex-wrap items-start gap-2.5 rounded-lg border border-line-hi px-3 py-2.5"
      style={{
        boxShadow: `inset 3px 0 0 var(${duplicate ? "--red" : "--warn-text"})`,
      }}
      data-testid="open-notice"
      role={duplicate ? "alert" : "status"}
    >
      <Icon
        name={duplicate ? "alert" : "info"}
        size={16}
        strokeWidth={2.3}
        className={duplicate ? "mt-0.5 shrink-0 text-red-text" : "mt-0.5 shrink-0 text-warn-text"}
      />
      <div className="min-w-0 flex-1 text-[13.5px] leading-[1.5]">
        <strong>{duplicate ? t("openDuplicateTitle") : t("openTitle")}</strong>
        <div className="text-muted">
          {dispute.case_number
            ? t("openLineCase", { title: dispute.title, status, case: dispute.case_number })
            : t("openLine", { title: dispute.title, status })}{" "}
          {duplicate ? t("openDuplicate") : t("openAdvice")}
        </div>
      </div>
      <Link
        href={disputeHref(dispute.claim_id)}
        className="inline-flex h-8 shrink-0 items-center rounded-md border border-line px-2.5 text-[13px] font-bold text-text no-underline hover:bg-panel2"
        data-testid="open-notice-link"
      >
        {t("openLink")}
      </Link>
    </div>
  );
}
