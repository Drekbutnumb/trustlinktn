import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";

import { Button, Card, Divider, SectionLabel, Text, useToast } from "@/components/ui";
import { useAppLocale, useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";
import { fontFamily } from "@/theme/fonts";

import { DashboardFrame } from "../frame/DashboardFrame";
import { refreshDashboardCounts } from "../frame/head";
import { useErrorText, useLoad } from "../hooks";
import { cellLabel, digits, productEditorHref, receptionCells } from "../logic";
import { getReleases, getStock, receiveStock, type StockBoard } from "../web/api";
import { LoadBlock } from "./parts";

/**
 * "Ma boutique › Produits › Stock" (drawing dashboard-desktop, products / stock; the website's
 * StockScreen): each product's cells with their stock, the last 14 days' sales, the days left and
 * the waiting list; a reception adds several quantities at once (the waiting list is told). On the
 * phone each cell is a row with its numbers under it and the quantity received at its end.
 */
export function StockScreen() {
  const [round, setRound] = useState(0);
  return (
    <DashboardFrame
      tab="products"
      sub="stock"
      onRefresh={() => setRound((n) => n + 1)}
      testID="stock-screen"
    >
      <Stock round={round} />
    </DashboardFrame>
  );
}

function Stock({ round }: { round: number }) {
  const errorText = useErrorText();
  const s = useLoad((signal) => getStock(signal), String(round));
  if (!s.data)
    return (
      <LoadBlock
        loading={s.loading}
        error={s.error ? errorText(s.error) : null}
        onRetry={() => void s.reload()}
      />
    );
  return (
    <View style={{ gap: 12 }} testID="stock-tab">
      {s.data.products.map((p) => (
        <Reception key={p.product_id} p={p} onDone={() => void s.reload()} />
      ))}
    </View>
  );
}

function Reception({ p, onDone }: { p: StockBoard["products"][number]; onDone: () => void }) {
  const t = useTranslations("dashboard.stock");
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const toast = useToast();
  const errorText = useErrorText();
  const [qty, setQty] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const cells = receptionCells(p.cells, qty);
  return (
    <Card testID="stock-product">
      <View style={{ gap: 10 }}>
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push(productEditorHref(p.product_id) as Href)}
          hitSlop={6}
        >
          <Text weight={700} size={15}>
            {p.name}
          </Text>
        </Pressable>
        <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 2 }}>
          <Text size={12.5} tone="muted">
            {t("total", { n: p.total })}
          </Text>
          <Text size={12.5} tone="muted">
            {t("forecast", { n: p.forecast_14d })}
          </Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text caps size={10.5} tone="muted" style={{ flex: 1 }}>
            {t("col.cell")}
          </Text>
          <Text caps size={10.5} tone="muted">
            {t("col.received")}
          </Text>
        </View>
        {p.cells.map((c, i) => {
          const label = cellLabel(c.options);
          return (
            <View key={i}>
              {i > 0 ? <Divider /> : null}
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 }}
              >
                <View style={{ flex: 1, gap: 3 }}>
                  <Text weight={600} size={14}>
                    {label}
                  </Text>
                  <View
                    style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 10, rowGap: 2 }}
                  >
                    <Fact k={t("col.stock")} v={String(c.stock)} warn={c.stock === 0} />
                    <Fact k={t("col.sold")} v={String(c.sold_14d)} />
                    <Fact k={t("col.days")} v={c.days_left == null ? "—" : String(c.days_left)} />
                    {c.waiting ? <Fact k={t("col.waiting")} v={String(c.waiting)} /> : null}
                  </View>
                </View>
                <TextInput
                  value={qty[i] ?? ""}
                  onChangeText={(v) => setQty({ ...qty, [i]: digits(v) })}
                  keyboardType="number-pad"
                  inputMode="numeric"
                  accessibilityLabel={t("receivedAria", { cell: label })}
                  placeholder="0"
                  placeholderTextColor={theme.colors.faint}
                  selectionColor={theme.colors.red}
                  style={{
                    width: 64,
                    height: 44,
                    borderRadius: theme.radii.md,
                    borderWidth: 1,
                    borderColor: theme.colors.line,
                    backgroundColor: theme.colors.input,
                    color: theme.colors.text,
                    textAlign: "center",
                    fontFamily: fontFamily("mono", 400, rtl),
                    fontSize: 15,
                  }}
                />
              </View>
            </View>
          );
        })}
        <Button
          label={t("receive")}
          size="md"
          block
          disabled={!cells.length || busy}
          loading={busy}
          testID="stock-receive"
          onPress={async () => {
            setBusy(true);
            try {
              await receiveStock(p.product_id, cells);
              setQty({});
              void refreshDashboardCounts();
              onDone();
            } catch (e) {
              toast.show(errorText(e), "error");
            } finally {
              setBusy(false);
            }
          }}
        />
      </View>
    </Card>
  );
}

function Fact({ k, v, warn = false }: { k: string; v: string; warn?: boolean }) {
  return (
    <Text size={12} tone="muted">
      {k}{" "}
      <Text face="mono" size={12} weight={warn ? 700 : 500} tone={warn ? "warnText" : "text"}>
        {v}
      </Text>
    </Text>
  );
}

/** "Ma boutique › Produits › Sorties": scheduled products, and how the last ones started. */
export function ReleasesScreen() {
  const [round, setRound] = useState(0);
  return (
    <DashboardFrame
      tab="products"
      sub="releases"
      onRefresh={() => setRound((n) => n + 1)}
      testID="releases-screen"
    >
      <Releases round={round} />
    </DashboardFrame>
  );
}

function Releases({ round }: { round: number }) {
  const t = useTranslations("dashboard.releases");
  const format = useFormatter();
  const errorText = useErrorText();
  const r = useLoad((signal) => getReleases(signal), String(round));
  if (!r.data)
    return (
      <LoadBlock
        loading={r.loading}
        error={r.error ? errorText(r.error) : null}
        onRetry={() => void r.reload()}
      />
    );
  return (
    <View style={{ gap: 14 }} testID="releases-tab">
      <Card>
        <View style={{ gap: 8 }}>
          <SectionLabel>{t("upcomingK")}</SectionLabel>
          {r.data.upcoming.length === 0 ? (
            <Text size={13.5} tone="muted">
              {t("noneUpcoming")}
            </Text>
          ) : null}
          {r.data.upcoming.map((x, i) => (
            <View key={x.product_id}>
              {i > 0 ? <Divider /> : null}
              <Pressable
                accessibilityRole="link"
                onPress={() => router.push(productEditorHref(x.product_id) as Href)}
                style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}
              >
                <Text size={14} style={{ flex: 1 }} numberOfLines={2}>
                  {x.name}
                </Text>
                <Text face="mono" size={12.5} tone="muted">
                  {format.dateTime(new Date(x.publish_at), {
                    day: "2-digit",
                    month: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </Text>
              </Pressable>
            </View>
          ))}
        </View>
      </Card>
      <Card>
        <View style={{ gap: 8 }}>
          <SectionLabel>{t("recentK")}</SectionLabel>
          {r.data.recent.map((x, i) => (
            <View key={x.product_id}>
              {i > 0 ? <Divider /> : null}
              <Pressable
                accessibilityRole="link"
                onPress={() => router.push(productEditorHref(x.product_id) as Href)}
                style={{ gap: 2, paddingVertical: 8, minHeight: 44 }}
              >
                <Text size={14} weight={600}>
                  {x.name}
                </Text>
                <Text size={12.5} tone="muted">
                  {t("firstWeek", { views: x.views_7d, orders: x.orders_7d, saves: x.saves_7d })}
                </Text>
              </Pressable>
            </View>
          ))}
        </View>
      </Card>
    </View>
  );
}
