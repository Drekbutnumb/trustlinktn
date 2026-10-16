"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";

import { Button, Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { formatDinars } from "@/lib/money";
import { ROUTES } from "@/lib/routes";

import { receipt } from "../api";
import { useOnce } from "../hooks/useOnce";
import { isKnownStatus, linkFailure, storeLinkHref, storeName } from "../rules";
import { Failure, Kpi, KpiStrip, LinkShell, Loading, StatusRow, Ticket } from "./parts";

/**
 * `/r/<number>` (api map 3.5): the QR code printed on a receipt. `GET /public/receipts/{number}`
 * answers `valid: false` for an unknown number (not a 404). The answer comes first, as one status
 * row: in TrustLinkTN's register, issued by this store on this date (with a link to the store);
 * then the amount in large figures, the item count and the order's state, never the buyer. An
 * unknown number answers the same way: the number read and what to check.
 */
export function ReceiptScreen({ number }: { number: string }) {
  const t = useTranslations("publicLinks.receipt");
  const common = useTranslations("publicLinks.common");
  const status = useTranslations("publicLinks.status");
  const format = useFormatter();
  const locale = useLocale();
  const result = useOnce(number, receipt);

  if (result.status === "loading")
    return (
      <LinkShell eyebrow={t("eyebrow")} title={t("eyebrow")} testId="receipt">
        <Loading />
      </LinkShell>
    );
  if (result.status === "failed")
    return (
      <LinkShell eyebrow={t("eyebrow")} title={t("eyebrow")} testId="receipt">
        <Failure
          failure={linkFailure(result.error)}
          error={result.error}
          gone={{ title: t("invalidTitle"), text: t("invalidText") }}
          onRetry={result.reload}
        />
      </LinkShell>
    );

  const r = result.data;
  if (!r.valid || !r.store)
    return (
      <LinkShell eyebrow={t("eyebrow")} title={t("invalidTitle")} testId="receipt">
        <section className="rounded-xl border border-line-hi bg-panel px-[18px] py-4">
          <StatusRow
            icon="alert"
            title={<span className="font-mono">{t("number", { number: r.receipt_number })}</span>}
            testId="receipt-invalid"
          >
            {t("invalidText")}
          </StatusRow>
        </section>
        <div>
          <Button asChild variant="outline">
            <Link href={ROUTES.check}>{common("checkStore")}</Link>
          </Button>
        </div>
      </LinkShell>
    );

  const state = r.order_status ?? null;
  return (
    <LinkShell
      eyebrow={t("eyebrow")}
      title={t("validTitle", { number: r.receipt_number })}
      lead={common("facts")}
      testId="receipt"
    >
      <Ticket label={t("ticketK")} meta={r.receipt_number} testId="receipt-valid">
        <StatusRow
          icon="verify"
          title={t("validLead")}
          extra={
            <Button asChild variant="outline" size="sm">
              <Link href={storeLinkHref(r.store)} data-testid="receipt-store">
                {common("seeStore")}
                <Icon name="arrowRight" size={13} strokeWidth={2.4} className="rtl:-scale-x-100" />
              </Link>
            </Button>
          }
        >
          <strong className="font-semibold break-all text-text" data-testid="link-store">
            {storeName(r.store)}
          </strong>
          {r.issued_at ? (
            <>
              {" · "}
              {t("issued")}{" "}
              {format.dateTime(new Date(r.issued_at), {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </>
          ) : null}
        </StatusRow>
        <div className="mt-4">
          <KpiStrip cols={3}>
            <Kpi
              label={t("total")}
              value={
                <span className="font-display" data-testid="receipt-total">
                  {r.total ? common("amount", { amount: formatDinars(r.total, locale) }) : "—"}
                </span>
              }
            />
            <Kpi
              label={t("items")}
              value={r.items === null || r.items === undefined ? "—" : t("itemsN", { n: r.items })}
            />
            <Kpi
              label={t("status")}
              value={
                <span data-testid="receipt-status">
                  {state ? (isKnownStatus(state) ? status(state) : state) : "—"}
                </span>
              }
            />
          </KpiStrip>
        </div>
      </Ticket>
    </LinkShell>
  );
}
