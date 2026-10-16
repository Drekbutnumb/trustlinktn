"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";

import { Button, Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { formatDinars } from "@/lib/money";
import { ROUTES } from "@/lib/routes";

import { receipt } from "../api";
import { useOnce } from "../hooks/useOnce";
import { isKnownStatus, linkFailure, storeLinkHref } from "../rules";
import { Failure, LinkShell, Loading, Notice, Rows, StoreHead, Ticket } from "./parts";

/**
 * `/r/<number>` (api map 3.5): the QR code printed on a receipt. `GET /public/receipts/{number}`
 * answers `valid: false` for an unknown number (not a 404). A real one shows the store (with a
 * link to it), the date, the total, the item count and the order's state; never the buyer.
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
      <LinkShell eyebrow={t("eyebrow")} icon="clipboard" title={t("eyebrow")} testId="receipt">
        <Loading />
      </LinkShell>
    );
  if (result.status === "failed")
    return (
      <LinkShell eyebrow={t("eyebrow")} icon="clipboard" title={t("eyebrow")} testId="receipt">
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
      <LinkShell eyebrow={t("eyebrow")} icon="clipboard" title={t("invalidTitle")} testId="receipt">
        <Notice tone="warn" testId="receipt-invalid">
          {t("invalidText")}
        </Notice>
        <p className="m-0 font-mono text-[12.5px] text-muted">
          {t("number", { number: r.receipt_number })}
        </p>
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
      icon="clipboard"
      title={t("validTitle", { number: r.receipt_number })}
      lead={t("validLead")}
      testId="receipt"
    >
      <Ticket label={t("ticketK")} meta={r.receipt_number} testId="receipt-valid">
        <StoreHead
          store={r.store}
          extra={
            <Button asChild variant="outline" size="sm">
              <Link href={storeLinkHref(r.store)} data-testid="receipt-store">
                {common("seeStore")}
                <Icon name="arrowRight" size={13} strokeWidth={2.4} className="rtl:-scale-x-100" />
              </Link>
            </Button>
          }
        />
        <div className="mt-4 border-t border-line2 pt-4">
          <Rows
            rows={[
              {
                k: t("issued"),
                v: r.issued_at
                  ? format.dateTime(new Date(r.issued_at), {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })
                  : "—",
              },
              {
                k: t("total"),
                v: (
                  <span className="font-mono" data-testid="receipt-total">
                    {r.total ? common("amount", { amount: formatDinars(r.total, locale) }) : "—"}
                  </span>
                ),
              },
              {
                k: t("items"),
                v: r.items === null || r.items === undefined ? "—" : t("itemsN", { n: r.items }),
              },
              {
                k: t("status"),
                v: state ? (isKnownStatus(state) ? status(state) : state) : "—",
                testId: "receipt-status",
              },
            ]}
          />
        </div>
      </Ticket>
      <p className="m-0 text-[13px] text-muted">{common("facts")}</p>
    </LinkShell>
  );
}
