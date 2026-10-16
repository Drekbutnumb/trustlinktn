import { router, type Href } from "expo-router";
import { useCallback, useState } from "react";

import { Button, Text, useToast } from "@/components/ui";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { ROUTES } from "@/lib/routes";

import { receipt } from "../web/api";
import { useOnce } from "../web/hooks/useOnce";
import { isKnownStatus, linkFailure, storeLinkHref } from "../web/rules";
import { Failure, Hint, LinkShell, Loading, Notice, Rows, StoreHead, Ticket } from "./parts";

/**
 * `/r/<number>` (api map 3.5, the website's ReceiptScreen): the QR code printed on a receipt.
 * `GET /public/receipts/{number}` answers `valid: false` for an unknown number (not a 404). A real
 * one shows the store (with a way to it), the date, the total, the item count and the order's
 * state; never the buyer.
 */
export function ReceiptScreen({ number }: { number: string }) {
  const t = useTranslations("publicLinks.receipt");
  const common = useTranslations("publicLinks.common");
  const status = useTranslations("publicLinks.status");
  const format = useFormatter();
  const locale = useLocale();
  const toast = useToast();
  const result = useOnce(number, receipt);
  const [refreshing, setRefreshing] = useState(false);
  const { set } = result;

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      set(await receipt(number));
    } catch {
      toast.show(common("failed"), "error");
    } finally {
      setRefreshing(false);
    }
  }, [common, number, set, toast]);

  if (result.status === "loading")
    return (
      <LinkShell eyebrow={t("eyebrow")} icon="clipboard" title={t("eyebrow")} testID="receipt">
        <Loading />
      </LinkShell>
    );
  if (result.status === "failed")
    return (
      <LinkShell eyebrow={t("eyebrow")} icon="clipboard" title={t("eyebrow")} testID="receipt">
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
      <LinkShell
        eyebrow={t("eyebrow")}
        icon="clipboard"
        title={t("invalidTitle")}
        footer={
          <Button
            label={common("checkStore")}
            variant="outline"
            size="lg"
            block
            onPress={() => router.push(ROUTES.check as Href)}
            testID="receipt-check-store"
          />
        }
        testID="receipt"
      >
        <Notice tone="warn" testID="receipt-invalid">
          {t("invalidText")}
        </Notice>
        <Text face="mono" size={12.5} tone="muted" testID="receipt-number">
          {t("number", { number: r.receipt_number })}
        </Text>
      </LinkShell>
    );

  const store = r.store;
  const state = r.order_status ?? null;
  return (
    <LinkShell
      eyebrow={t("eyebrow")}
      icon="clipboard"
      title={t("validTitle", { number: r.receipt_number })}
      lead={t("validLead")}
      onRefresh={() => void refresh()}
      refreshing={refreshing}
      footer={
        <Button
          label={common("seeStore")}
          size="lg"
          block
          iconEnd="arrowRight"
          onPress={() => router.push(storeLinkHref(store) as Href)}
          testID="receipt-store"
        />
      }
      testID="receipt"
    >
      <Ticket label={t("ticketK")} meta={r.receipt_number} testID="receipt-valid">
        <StoreHead store={store} />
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
                <Text face="mono" size={14.5} testID="receipt-total">
                  {r.total ? common("amount", { amount: formatDinars(r.total, locale) }) : "—"}
                </Text>
              ),
            },
            {
              k: t("items"),
              v: r.items === null || r.items === undefined ? "—" : t("itemsN", { n: r.items }),
            },
            {
              k: t("status"),
              v: state ? (isKnownStatus(state) ? status(state) : state) : "—",
              testID: "receipt-status",
            },
          ]}
        />
      </Ticket>
      <Hint>{common("facts")}</Hint>
    </LinkShell>
  );
}
