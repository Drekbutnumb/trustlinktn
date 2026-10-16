import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { Share, View } from "react-native";

import { Button, Card, Sheet, Text, useToast } from "@/components/ui";
import { useGuideAnchor } from "@/features/guide";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { orderHref, ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  getBoard,
  getDelivery,
  listCarriers,
  markCameBack,
  markRemitted,
  storeReference,
  type Board,
  type CarrierRow,
} from "../dashboard/api";
import { CASH_COLUMNS, CASH_LATE_DAYS, LATE_DAYS } from "../dashboard/data";
import { csvOf } from "../dashboard/tools";
import {
  carrierLines,
  initials,
  nameOf,
  reportCompanyHref,
  servedZones,
  sortCarriers,
  TRANSIT_SLOW_DAYS,
} from "../logic";
import { Bar, Figures, go, LinkText, ListCard, LoadState, Quiet, RefLink, useLoad } from "./parts";
import { ZonesEditor } from "./ZonesEditor";

type Any = Record<string, unknown>;

/**
 * "Ma boutique › Livraison" (drawing dashboard-desktop, tab delivery; website DeliveryScreen): the
 * carriers and their public numbers, the zones and fees (edited in a sheet), the parcels on the
 * way, the returns ("le colis est revenu"), the money the carriers still hold ("payé" per parcel).
 * The store's own carrier account; no money passes here.
 */
export function DeliveryTab({ sub }: { sub: string | null }) {
  const board = useLoad((signal) => getBoard(signal));
  // the guide "Premiers pas" lights the tab's first section up
  const anchor = useGuideAnchor("delivery");
  return (
    <View {...anchor} testID="delivery-tab">
      {sub === "carriers" ? (
        <Carriers board={board.data} />
      ) : sub === "zones" ? (
        <Zones />
      ) : board.data === null ? (
        <LoadState failed={board.failed} onRetry={() => void board.reload()} />
      ) : sub === "transit" ? (
        <Transit board={board.data} />
      ) : sub === "returns" ? (
        <Returns board={board.data} onDone={board.reload} />
      ) : (
        <Cash board={board.data} onDone={board.reload} />
      )}
    </View>
  );
}

/* ---------------------------------------------------------------- Transporteurs */

/**
 * Each delivery company with its public numbers (all stores' parcels: the delay, the parcels that
 * came back, delivered on the first try), the ones this store uses first.
 */
function Carriers({ board }: { board: Board | null }) {
  const t = useTranslations("dashboard.delivery.carriers");
  const theme = useTheme();
  const rows = useLoad((signal) => listCarriers(signal));
  if (rows.data === null)
    return <LoadState failed={rows.failed} onRetry={() => void rows.reload()} />;
  const mine = new Set((board?.carriers ?? []).map((c) => c.code));
  const sorted = sortCarriers(rows.data, board);
  return (
    <View style={{ gap: 12 }} testID="delivery-carriers">
      {sorted.map((c: CarrierRow) => {
        const used = mine.has(c.code);
        const lines = carrierLines(c.stats);
        return (
          <Card
            key={c.code}
            testID="carrier-card"
            style={used ? { borderColor: theme.colors.lineHi } : undefined}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 11 }}>
              <View
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: theme.radii.tile,
                  backgroundColor: theme.colors.panel2,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text face="display" weight={700} size={15} tone="avatarText">
                  {initials(c.name)}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text weight={700} size={16} numberOfLines={1}>
                  {c.name}
                </Text>
                <Text size={12.5} tone="muted">
                  {used ? t("used") : t("notUsed")}
                </Text>
              </View>
            </View>
            {lines.length ? (
              <View style={{ marginTop: 8 }}>
                {lines.map((l) => (
                  <View
                    key={l.key}
                    style={{
                      borderBottomWidth: 1,
                      borderBottomColor: theme.colors.line2,
                      paddingVertical: 9,
                      gap: 6,
                    }}
                  >
                    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                      <Text size={13.5} tone="muted">
                        {t(l.key)}
                      </Text>
                      <Text size={13.5} weight={700}>
                        {l.key === "delay" ? t("days", { n: l.n }) : `${l.n} %`}
                      </Text>
                    </View>
                    <Bar value={l.bar} tint="muted" height={4} min={false} />
                  </View>
                ))}
              </View>
            ) : (
              <Text size={13} tone="muted" style={{ marginTop: 10 }}>
                {t("notEnough")}
              </Text>
            )}
          </Card>
        );
      })}
      <Text size={12.5} tone="faint">
        {t("note")}
      </Text>
    </View>
  );
}

/* ---------------------------------------------------------------- Zones et frais */

function Zones() {
  const t = useTranslations("dashboard.delivery.zones");
  const locale = useLocale();
  const [editing, setEditing] = useState(false);
  const d = useLoad((signal) => getDelivery(signal) as Promise<Any>);
  const ref = useLoad((signal) => storeReference(signal) as Promise<Any>, locale);
  const names: Record<string, string> = Object.fromEntries(
    (((ref.data?.governorates as Any[] | undefined) ?? []) as Any[]).map((g) => [
      String(g.code),
      nameOf(g.name, locale),
    ]),
  );
  if (d.data === null) return <LoadState failed={d.failed} onRetry={() => void d.reload()} />;
  const zones = servedZones(d.data.zones as Any[] | undefined);
  const lead =
    zones.length || d.data.flat_fee == null
      ? t("lead", { n: zones.length })
      : // one fee for the whole country (a fee plan, no zone by zone)
        t("flat", {
          fee: formatDinars(d.data.flat_fee as string, locale),
          south: formatDinars((d.data.south_fee ?? d.data.flat_fee) as string, locale),
        });
  return (
    <View style={{ gap: 12 }} testID="delivery-zones">
      <Text size={14} tone="muted">
        {lead}
      </Text>
      <Button
        label={t("edit")}
        icon="pencil"
        variant="outline"
        onPress={() => setEditing(true)}
        testID="zones-edit"
      />
      {zones.length ? (
        <ListCard>
          {zones.map((z) => (
            <View
              key={String(z.governorate)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                paddingHorizontal: 14,
                minHeight: 48,
              }}
            >
              <Text weight={700} size={14} numberOfLines={1} style={{ flex: 1 }}>
                {names[String(z.governorate)] ?? String(z.governorate)}
              </Text>
              <Text face="mono" size={13}>
                {z.fee != null ? `${formatDinars(z.fee as string, locale)} ${t("dt")}` : "—"}
              </Text>
              <Text face="mono" size={12} tone="muted" style={{ minWidth: 56, textAlign: "auto" }}>
                {z.delay_days != null ? t("days", { n: Number(z.delay_days) }) : ""}
              </Text>
            </View>
          ))}
        </ListCard>
      ) : null}
      <Sheet
        open={editing}
        onClose={() => {
          setEditing(false);
          void d.reload();
        }}
        title={t("edit")}
        footer={
          <Button
            label={t("editClose")}
            variant="secondary"
            block
            onPress={() => {
              setEditing(false);
              void d.reload();
            }}
          />
        }
      >
        {editing ? <ZonesEditor /> : null}
      </Sheet>
    </View>
  );
}

/* ---------------------------------------------------------------- En route */

function Transit({ board }: { board: Board }) {
  const t = useTranslations("dashboard.delivery.transit");
  const locale = useLocale();
  const rows = board.transit;
  if (rows.length === 0) return <Quiet>{t("none")}</Quiet>;
  return (
    <ListCard testID="delivery-transit">
      {rows.map((r) => (
        <View key={r.order_id} style={{ paddingHorizontal: 14, paddingVertical: 10, gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <RefLink reference={r.reference} onPress={() => go(orderHref(r.order_id))} />
            <View style={{ flex: 1 }} />
            <Text
              face="mono"
              size={12.5}
              weight={r.days >= TRANSIT_SLOW_DAYS ? 700 : 400}
              tone={r.days >= TRANSIT_SLOW_DAYS ? "redText" : "muted"}
            >
              {t("days", { n: r.days })}
            </Text>
          </View>
          <Text size={13.5} tone="muted">
            {[r.carrier?.name ?? t("noCarrier"), nameOf(r.governorate?.name, locale)]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          {r.days >= LATE_DAYS ? <ReportCompany orderId={r.order_id} /> : null}
        </View>
      ))}
    </ListCard>
  );
}

/** "Signaler cette société": the claim window about the delivery company of this order. */
function ReportCompany({ orderId }: { orderId: string }) {
  const t = useTranslations("dashboard.delivery.report");
  return (
    <LinkText
      label={t("company")}
      tone="muted"
      icon="flag"
      testID="report-company"
      onPress={() => go(reportCompanyHref(ROUTES.newClaim, orderId))}
    />
  );
}

/* ---------------------------------------------------------------- Retours */

function Returns({ board, onDone }: { board: Board; onDone: () => Promise<void> }) {
  const t = useTranslations("dashboard.delivery.returns");
  const tApp = useTranslations("app.dashboardB");
  const locale = useLocale();
  const format = useFormatter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const rows = board.returns;
  if (rows.length === 0) return <Quiet>{t("none")}</Quiet>;
  return (
    <ListCard testID="delivery-returns">
      {rows.map((r) => (
        <View key={r.order_id} style={{ paddingHorizontal: 14, paddingVertical: 10, gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <RefLink reference={r.reference} onPress={() => go(orderHref(r.order_id))} />
            <Text size={13.5} tone="muted" numberOfLines={1} style={{ flex: 1 }}>
              {nameOf(r.governorate?.name, locale)}
            </Text>
          </View>
          <ReportCompany orderId={r.order_id} />
          {r.came_back ? (
            <Text size={13} weight={700} tone="green">
              {t("back", {
                date: r.return_received_at
                  ? format.dateTime(new Date(r.return_received_at), {
                      day: "numeric",
                      month: "short",
                    })
                  : "",
              })}
            </Text>
          ) : (
            <Button
              label={t("cameBack")}
              icon="returns"
              variant="secondary"
              size="md"
              loading={busy === r.order_id}
              testID="came-back"
              onPress={async () => {
                setBusy(r.order_id);
                try {
                  await markCameBack(r.order_id);
                  toast.show(tApp("backDone"), "success");
                  await onDone();
                } catch {
                  toast.show(tApp("actionFailed"), "error");
                } finally {
                  setBusy(null);
                }
              }}
            />
          )}
        </View>
      ))}
    </ListCard>
  );
}

/* ---------------------------------------------------------------- L'argent */

function Cash({ board, onDone }: { board: Board; onDone: () => Promise<void> }) {
  const t = useTranslations("dashboard.delivery.cash");
  const te = useTranslations("dashboard.delivery.export");
  const tApp = useTranslations("app.dashboardB");
  const locale = useLocale();
  const format = useFormatter();
  const theme = useTheme();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const cash = board.cash;
  const money = (v: unknown) => `${formatDinars(v as string, locale)} ${t("dt")}`;
  /** "Exporter la liste": the parcels whose cash is waiting, as loaded, as a CSV in the share
   * sheet (to save in Files, or send); the clipboard when there is no share sheet. */
  const exportList = async () => {
    const rows = cash.orders.map((o) => [
      o.reference,
      o.carrier?.name ?? "",
      String(o.amount),
      o.delivered_at
        ? format.dateTime(new Date(o.delivered_at), {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
          })
        : "",
      o.days,
    ]);
    const text = csvOf(
      CASH_COLUMNS.map((c) => te(`columns.${c}`)),
      rows,
    );
    try {
      const out = await Share.share({ title: te("file"), message: text });
      if (out.action === Share.dismissedAction) return;
    } catch {
      await Clipboard.setStringAsync(text).catch(() => undefined);
    }
    toast.show(te("done"), "success");
  };
  return (
    <View style={{ gap: 14 }} testID="delivery-cash">
      <Figures
        items={(["waiting", "waiting_over", "paid_back_30_days"] as const).map((k) => ({
          k: t(k),
          v: money(cash[k] ?? 0),
          tone: k === "waiting_over" && Number(cash[k] ?? 0) > 0 ? "redText" : "text",
        }))}
      />
      {board.carriers.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {board.carriers.map((c) => (
            <View
              key={c.code}
              style={{
                borderWidth: 1,
                borderColor: theme.colors.line,
                backgroundColor: theme.colors.panel,
                borderRadius: theme.radii.md,
                paddingHorizontal: 12,
                paddingVertical: 8,
              }}
            >
              <Text size={13}>
                <Text size={13} weight={700}>
                  {c.name}
                </Text>
                {" · "}
                {t("carrierLine", { n: c.in_transit, waiting: money(c.cash_waiting) })}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {cash.orders.length ? (
        <Button
          label={te("go")}
          icon="share"
          variant="secondary"
          style={{ alignSelf: "flex-end" }}
          testID="cash-export"
          onPress={() => void exportList()}
        />
      ) : null}
      {cash.orders.length ? (
        <ListCard>
          {cash.orders.map((o) => (
            <View key={o.order_id} style={{ paddingHorizontal: 14, paddingVertical: 10, gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <RefLink reference={o.reference} onPress={() => go(orderHref(o.order_id))} />
                <Text size={13} tone="muted" numberOfLines={1} style={{ flex: 1 }}>
                  {o.carrier?.name ?? ""}
                </Text>
                <Text face="mono" weight={700} size={14}>
                  {money(o.amount)}
                </Text>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Text
                  size={12.5}
                  weight={o.days > CASH_LATE_DAYS ? 700 : 400}
                  tone={o.days > CASH_LATE_DAYS ? "redText" : "muted"}
                  style={{ flex: 1 }}
                >
                  {t("since", { n: o.days })}
                </Text>
                <Button
                  label={t("paid")}
                  icon="check"
                  variant="secondary"
                  loading={busy === o.order_id}
                  testID="remitted"
                  onPress={async () => {
                    setBusy(o.order_id);
                    try {
                      await markRemitted(o.order_id);
                      toast.show(tApp("paidDone"), "success");
                      await onDone();
                    } catch {
                      toast.show(tApp("actionFailed"), "error");
                    } finally {
                      setBusy(null);
                    }
                  }}
                />
              </View>
            </View>
          ))}
        </ListCard>
      ) : null}
      <Text size={12.5} tone="muted">
        {t("note")}
      </Text>
    </View>
  );
}
