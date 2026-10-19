import * as Clipboard from "expo-clipboard";
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, Pressable, View } from "react-native";

import { Avatar, Button, Card, Icon, IconButton, Text, useToast } from "@/components/ui";
import { type Tier } from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { OFFLINE_KEYS, withOffline } from "@/lib/offline";
import { profileHref, storeHref } from "@/lib/routes";
import { parseTunisianPhone } from "@/lib/scan";
import { tierLook } from "@/lib/tiers";
import { useTheme, type ThemeColors } from "@/theme";

import { CONTACT_FIELDS, RECORD_ROWS, type ContactField } from "../../data";
import { initials, receiptIssuable, tokenKey } from "../../logic";
import { contact, getStoreFacts, type StoreFacts } from "../../orders/api";
import { storeFactLines } from "../../orders/flow";
import { MyReceipt, OrderNote, SideKicker, StoreReceipt } from "../extras";
import { Dot } from "../parts";
import { FactRow } from "./bits";
import type { OrderDeps } from "./types";

export function useStoreFacts(slug: string | null): StoreFacts | null {
  const [got, setGot] = useState<{ slug: string; facts: StoreFacts } | null>(null);
  useEffect(() => {
    if (!slug) return;
    const c = new AbortController();
    withOffline(OFFLINE_KEYS.storeFacts(slug), () => getStoreFacts(slug, c.signal)).then(
      (facts) => setGot({ slug, facts: facts.value }),
      () => undefined,
    );
    return () => c.abort();
  }, [slug]);
  return slug && got?.slug === slug ? got.facts : null;
}

export function copyWith(toast: ReturnType<typeof useToast>, done: string) {
  return async (value: string) => {
    await Clipboard.setStringAsync(value);
    toast.show(done, "success");
  };
}

export function BuyerSide({
  deps,
  buyerName,
  shown,
  onShown,
}: {
  deps: OrderDeps;
  buyerName: string;
  shown: Partial<Record<ContactField, string>>;
  onShown: (field: ContactField, value: string) => void;
}) {
  const t = useTranslations("orders");
  const tApp = useTranslations("app.checkoutOrders");
  const format = useFormatter();
  const copy = copyWith(useToast(), tApp("copied"));
  const { o, busy, act } = deps;
  const buyerProfile = o.buyer?.nickname
    ? `${profileHref(o.buyer.nickname)}?order=${encodeURIComponent(o.id)}`
    : null;
  return (
    <Card testID="buyer-side" style={{ gap: 8 }}>
      <SideKicker>{t("one.buyerK")}</SideKicker>
      <Pressable
        accessibilityRole={buyerProfile ? "link" : undefined}
        disabled={!buyerProfile}
        onPress={() => buyerProfile && router.push(buyerProfile as Href)}
        testID="buyer-profile-link"
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          minHeight: 44,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Avatar name={o.buyer?.nickname ?? "?"} size={34} />
        <Text
          weight={700}
          size={14}
          style={{ flex: 1 }}
          testID={o.buyer?.nickname ? undefined : "buyer-book"}
        >
          {buyerName}
        </Text>
        {buyerProfile ? <Icon name="chevronRight" size={16} tone="faint" /> : null}
      </Pressable>
      {o.buyer_record ? (
        <View>
          {RECORD_ROWS.map((r, i) => (
            <FactRow key={r.key} k={t(`record.${r.key}`)} last={i === RECORD_ROWS.length - 1}>
              {String(o.buyer_record![r.field])}
            </FactRow>
          ))}
        </View>
      ) : (
        <Text size={12.5} tone="muted">
          {t("record.afterConfirm")}
        </Text>
      )}
      <View style={{ marginTop: 8 }}>
        <SideKicker>{t("one.toDeliver")}</SideKicker>
      </View>
      {CONTACT_FIELDS.map((f) => (
        <View
          key={f}
          style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}
        >
          <Icon name={f === "phone" ? "phone" : "mapPin"} size={16} tone="muted" />
          {shown[f] ? (
            <>
              <Text face="mono" size={13} style={{ flex: 1 }} testID={`contact-${f}`} selectable>
                {f === "phone"
                  ? `⁦${parseTunisianPhone(shown[f]!)?.display ?? shown[f]}⁩`
                  : shown[f]}
              </Text>
              {f === "phone" ? (
                <IconButton
                  iconSize={17}
                  tone="muted"
                  icon="phone"
                  label={tApp("call")}
                  onPress={() => void Linking.openURL(`tel:${shown[f]!.replace(/\s+/g, "")}`)}
                />
              ) : null}
              <IconButton
                iconSize={17}
                tone="muted"
                icon="copy"
                label={tApp("copy")}
                onPress={() => void copy(shown[f]!)}
              />
            </>
          ) : (
            <Button
              variant="outline"
              size="sm"
              label={t(`one.show.${f}`)}
              disabled={!o.contact_open || busy}
              onPress={() =>
                void act(async () => {
                  const out = await contact(o.id, f);
                  onShown(f, String((out as { value?: string }).value ?? ""));
                })
              }
            />
          )}
        </View>
      ))}
      <Text size={12} tone="faint">
        {t("one.contactNote")}
      </Text>
      {o.contact_open && o.contact_until ? (
        <Text size={12} tone="faint">
          {tApp("contactUntil", {
            date: format.dateTime(new Date(o.contact_until), {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            }),
          })}
        </Text>
      ) : null}
      {receiptIssuable(o.status) ? (
        <View style={{ marginTop: 10 }}>
          <StoreReceipt orderId={o.id} number={o.receipt_number ?? null} />
        </View>
      ) : null}
      <View style={{ marginTop: 10 }}>
        <OrderNote key={o.id} orderId={o.id} note={o.note ?? null} />
      </View>
    </Card>
  );
}

export function StoreSide({
  deps,
  facts,
  tierLabel,
}: {
  deps: OrderDeps;
  facts: StoreFacts | null;
  tierLabel: string | null;
}) {
  const t = useTranslations("orders");
  const format = useFormatter();
  const theme = useTheme();
  const { o } = deps;
  return (
    <>
      <Card testID="store-side" style={{ gap: 8 }}>
        <SideKicker>{t("one.storeK")}</SideKicker>
        <Pressable
          accessibilityRole={o.store?.slug ? "link" : undefined}
          disabled={!o.store?.slug}
          onPress={() => o.store?.slug && router.push(storeHref(o.store.slug) as Href)}
          style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}
        >
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: theme.radii.tile,
              backgroundColor: theme.colors.panel2,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text face="display" weight={700} size={11.5} tone="text">
              {initials(o.store?.name ?? "")}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text weight={700} size={14} numberOfLines={1}>
              {o.store?.name}
            </Text>
            {facts ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Dot
                  size={7}
                  color={
                    theme.colors[
                      tokenKey(tierLook(facts.evidence_state as Tier).color) as keyof ThemeColors
                    ]
                  }
                />
                <Text size={12.5} tone="muted">
                  {tierLabel}
                </Text>
              </View>
            ) : null}
          </View>
          {o.store?.slug ? <Icon name="chevronRight" size={16} tone="faint" /> : null}
        </Pressable>
        {facts ? <StoreFactsLines facts={facts} /> : null}
      </Card>
      {o.receipt_number ? (
        <Card style={{ gap: 8 }}>
          <MyReceipt orderId={o.id} number={o.receipt_number} store={o.store?.name ?? ""} />
        </Card>
      ) : null}
      <Card testID="my-data" style={{ gap: 8 }}>
        <SideKicker>{t("one.myDataK")}</SideKicker>
        {CONTACT_FIELDS.map((f) => (
          <View key={f} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Icon name={f === "phone" ? "phone" : "mapPin"} size={15} tone="muted" />
            <Text face="mono" size={12.5}>
              {f === "phone"
                ? t("one.yourPhone")
                : o.delivery?.city
                  ? t("one.yourAddressIn", { city: o.delivery.city })
                  : t("one.yourAddress")}
            </Text>
          </View>
        ))}
        <Text size={12} tone="faint">
          {t("one.myDataText", { store: o.store?.name ?? "" })}
        </Text>
        {(o.contact_views ?? []).length > 0 ? (
          <View style={{ gap: 4 }} testID="contact-views">
            {(o.contact_views ?? []).map((v, i) => (
              <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Icon name="eye" size={12} tone="faint" />
                <Text size={12} tone="faint">
                  {t(`one.viewed.${v.field}`)} ·{" "}
                  {format.dateTime(new Date(v.at), {
                    weekday: "short",
                    day: "2-digit",
                    month: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </Card>
    </>
  );
}

function StoreFactsLines({ facts }: { facts: StoreFacts }) {
  const t = useTranslations("orders.one.facts");
  const lines = storeFactLines(facts);
  const rows: [string, string][] = [
    [t("finished"), String(lines.finished)],
    [
      t("reply"),
      lines.reply.unit === "none" ? t("none") : t(lines.reply.unit, { n: lines.reply.n }),
    ],
    [
      t("pictured"),
      lines.pictured
        ? t("outOf", { yes: lines.pictured.yes, n: lines.pictured.answered })
        : t("none"),
    ],
  ];
  return (
    <View testID="store-facts">
      {rows.map(([k, v], i) => (
        <FactRow key={k} k={k} last={i === rows.length - 1}>
          {v}
        </FactRow>
      ))}
    </View>
  );
}
