import * as Clipboard from "expo-clipboard";
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, Pressable, View } from "react-native";

import { Icon, OutlineChip, Text, useToast } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { settingsHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { fullAddress, list, num, obj, str, telLink, todayKey, type Any } from "../../logic";
import { showBusinessPhone, storeReference } from "../../store/api";
import { DAYS, PICKUP_MODE } from "../../store/data";
import { deliveryTable, label, replyBars } from "../../store/rules";
import { Box } from "../bits";
import { Words } from "../OwnerTools";
import { FaqRow, KeptBy } from "./parts";

/**
 * "Infos" (drawing store-desktop), one column on the phone: "À propos", "Le magasin" (the address
 * the store declared, its days, copy the address, Maps), "Livraison · depuis …" (every governorate
 * by region: served or not, the fee, the days), what people ask most, how it was verified (kept by
 * TrustLinkTN), returns, "Quand elle répond" (the reply time day by day, a fact of its answers) and
 * the contact: its SMS-confirmed business number only, never a person's, and whether a pick-up is
 * possible. Its owner edits "À propos" and the returns in place ("Modifier").
 */
export function InfosTab({
  page,
  owner,
  editing,
  onSaved,
}: {
  page: Any;
  owner: boolean;
  editing: boolean;
  onSaved: () => void;
}) {
  const t = useTranslations("store.infos");
  const locale = useLocale();
  const [ref, setRef] = useState<Any | null>(null);
  useEffect(() => {
    const c = new AbortController();
    storeReference(c.signal).then(
      (r) => setRef(r as unknown as Any),
      () => undefined,
    );
    return () => c.abort();
  }, []);
  const govName = (code: string) =>
    label(list(ref?.governorates).find((g) => str(g.code) === code)?.name, locale) || code;
  const faq = list(page.faq);
  const returns = obj(page.returns);
  const verification = obj(page.verification);
  const accounts = list(verification.accounts);
  const description = str(page.description);
  const returnsText = label(returns.text, locale);

  return (
    <View style={{ gap: 12 }} testID="store-infos">
      {editing ? (
        <Box label={t("about")}>
          <Words
            field="description"
            value={description}
            max={2000}
            label={t("aboutAria")}
            onSaved={onSaved}
            minHeight={120}
          />
        </Box>
      ) : description ? (
        <Box label={t("about")}>
          <Text size={14} lineHeight={22}>
            {description}
          </Text>
        </Box>
      ) : null}
      <ShopBox page={page} govName={govName} owner={owner} />
      <DeliveryBox page={page} reference={ref} govName={govName} />
      {faq.length ? (
        <Box label={t("faq")}>
          {faq.map((f, i) => (
            <FaqRow key={i} q={str(f.q)} a={str(f.a)} first={i === 0} />
          ))}
        </Box>
      ) : null}
      <Box label={t("verification")} extra={<KeptBy />}>
        {accounts.map((a) => (
          <Pressable
            key={str(a.url)}
            accessibilityRole="link"
            onPress={() => void Linking.openURL(str(a.url))}
            style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 }}
          >
            <Icon name="check" size={13} tone="green" />
            <Text size={13.5} weight={700} style={{ flex: 1 }} numberOfLines={1}>
              {str(a.handle) || str(a.url)}
            </Text>
          </Pressable>
        ))}
        {verification.kind === "native" ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 }}>
            <Icon name="check" size={13} tone="green" />
            <Text size={13.5} style={{ flex: 1 }}>
              {t("nativeProof")}
            </Text>
          </View>
        ) : null}
      </Box>
      {editing ? (
        <Box label={t("returns")}>
          <Words
            field="return_policy_text"
            value={returnsText}
            max={1000}
            label={t("returnsAria")}
            onSaved={onSaved}
          />
          {returns.own === true || !returnsText ? null : (
            <Text size={11.5} tone="faint">
              {t("returnsReady")}
            </Text>
          )}
        </Box>
      ) : label(returns.name, locale) || returnsText ? (
        <Box label={t("returns")}>
          {label(returns.name, locale) ? (
            <Text size={14} weight={700}>
              {label(returns.name, locale)}
            </Text>
          ) : null}
          {returnsText ? (
            <Text size={13.5} tone="muted" lineHeight={21}>
              {returnsText}
            </Text>
          ) : null}
        </Box>
      ) : null}
      <ReplyWeek page={page} />
      <Contact page={page} govName={govName} />
    </View>
  );
}

/** "Le magasin": the address the store declared, its days, copy the address, Maps. */
function ShopBox({
  page,
  govName,
  owner,
}: {
  page: Any;
  govName: (code: string) => string;
  owner: boolean;
}) {
  const t = useTranslations("store.infos.shop");
  const days = useTranslations("store.side.days");
  const locale = useLocale();
  const theme = useTheme();
  const toast = useToast();
  const shop = page.shop ? obj(page.shop) : null;
  const [today] = useState(() => todayKey());
  if (!shop || !str(shop.address))
    return (
      <Box label={t("k")}>
        <Text size={14} tone="muted" lineHeight={21}>
          {t("online")}
        </Text>
      </Box>
    );
  const gov = obj(shop.governorate);
  const govText = label(gov.name, locale) || govName(str(gov.code));
  const hours = obj(obj(shop.hours).days);
  const full = fullAddress(str(shop.address), govText);
  const copy = async () => {
    try {
      await Clipboard.setStringAsync(full);
      toast.show(t("copied"), "success");
    } catch {
      toast.show(full);
    }
  };
  const button = {
    flex: 1,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
    height: 44,
    paddingHorizontal: 10,
    borderRadius: theme.radii.sm,
    borderWidth: 1,
    borderColor: theme.colors.line,
  };
  return (
    <Box
      label={t("k")}
      testID="store-shop"
      extra={
        shop.open_now != null ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View
              style={{
                width: 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: shop.open_now ? theme.colors.green : theme.colors.lineHi,
              }}
            />
            <Text size={11.5} weight={700} tone={shop.open_now ? "green" : "muted"}>
              {t(shop.open_now ? "open" : "closed")}
            </Text>
          </View>
        ) : null
      }
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: theme.radii.lg,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: theme.colors.panel2,
          }}
        >
          <Icon name="mapPin" size={20} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text size={15} weight={700}>
            {str(shop.address)}
          </Text>
          <Text size={13} tone="muted">
            {govText}
          </Text>
        </View>
      </View>
      <View accessibilityLabel={t("days")} style={{ flexDirection: "row", gap: 4, marginTop: 4 }}>
        {DAYS.map((d) => {
          const slots = Array.isArray(hours[d]) ? (hours[d] as unknown[]) : [];
          const open = slots.length > 0;
          const on = d === today;
          return (
            <View
              key={d}
              accessibilityLabel={`${days(d)} · ${
                open
                  ? slots
                      .map((x) => (Array.isArray(x) ? x.join("–") : ""))
                      .filter(Boolean)
                      .join(", ")
                  : t("closedDay")
              }`}
              style={{
                flex: 1,
                height: 28,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: theme.radii.sm,
                borderWidth: on || open ? 0 : 1,
                borderStyle: "dashed",
                borderColor: theme.colors.lineHi,
                backgroundColor: on
                  ? theme.colors.text
                  : open
                    ? theme.colors.panel2
                    : "transparent",
              }}
            >
              <Text
                face="mono"
                size={11}
                weight={700}
                tone={on ? "bg" : open ? "text" : "faint"}
                style={on || open ? undefined : { textDecorationLine: "line-through" }}
              >
                {days(d)}
              </Text>
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
        <Pressable
          testID="store-copy-address"
          accessibilityRole="button"
          onPress={() => void copy()}
          style={({ pressed }) => [
            button,
            pressed ? { backgroundColor: theme.colors.panel2 } : null,
          ]}
        >
          <Icon name="copy" size={13} />
          <Text size={12.5} weight={700} numberOfLines={1}>
            {t("copy")}
          </Text>
        </Pressable>
        {str(shop.maps_url) ? (
          <Pressable
            accessibilityRole="link"
            onPress={() => void Linking.openURL(str(shop.maps_url))}
            style={({ pressed }) => [
              button,
              pressed ? { backgroundColor: theme.colors.panel2 } : null,
            ]}
          >
            <Icon name="mapPin" size={13} />
            <Text size={12.5} weight={700} numberOfLines={1}>
              {t("maps")}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text size={11.5} tone="faint" style={{ flex: 1 }}>
          {t("declared")}
        </Text>
        {owner ? (
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push(settingsHref("shop") as Href)}
            hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
          >
            <Text size={12.5} weight={700}>
              {t("edit")}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </Box>
  );
}

/** "Livraison · depuis …": every governorate by region, served or not, with the store's fees. */
function DeliveryBox({
  page,
  reference,
  govName,
}: {
  page: Any;
  reference: Any | null;
  govName: (code: string) => string;
}) {
  const t = useTranslations("store.infos.delivery");
  const locale = useLocale();
  const theme = useTheme();
  const delivery = obj(page.delivery);
  const zones = list(delivery.governorates).map((z) => ({
    code: str(z.code),
    fee: (z.fee as number | string | null) ?? null,
    delay_days: typeof z.delay_days === "number" ? z.delay_days : null,
  }));
  const places = list(reference?.governorates).map((g) => ({
    code: str(g.code),
    region: str(g.region),
  }));
  const table = deliveryTable(zones, places);
  const modes = ((delivery.modes as string[] | undefined) ?? []).map(
    (m) => label(list(reference?.delivery_modes).find((x) => str(x.code) === m)?.name, locale) || m,
  );
  const from = str(delivery.ships_from);
  const off = table.flatMap((r) => r.govs.filter((g) => !g.served).map((g) => govName(g.code)));
  return (
    <Box label={from ? t("kFrom", { gov: govName(from) }) : t("k")} testID="store-delivery">
      {modes.length ? (
        <Text size={12.5} tone="muted">
          {modes.join(" · ")}
        </Text>
      ) : null}
      {zones.length === 0 ? (
        <Text size={13.5} tone="muted">
          {t("none")}
        </Text>
      ) : (
        <>
          {table.map((r) => (
            <View
              key={r.region}
              style={{
                gap: 8,
                paddingTop: 10,
                borderTopWidth: 1,
                borderTopColor: theme.colors.line2,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Text size={13.5} weight={700} style={{ flex: 1 }}>
                  {t(`regions.${r.region}`)}
                </Text>
                <Text face="mono" size={12.5} weight={700}>
                  {r.fee ? t("fee", { fee: r.fee }) : "—"}
                </Text>
                <Text size={12.5} tone="muted">
                  {r.days ? t("days", { days: r.days }) : t("notServed")}
                </Text>
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
                {r.govs.map((g) => (
                  <View
                    key={g.code}
                    style={{
                      height: 26,
                      justifyContent: "center",
                      paddingHorizontal: 7,
                      borderRadius: theme.radii.xs,
                      borderWidth: 1,
                      borderStyle: g.served ? "solid" : "dashed",
                      borderColor: g.served ? theme.colors.line : theme.colors.lineHi,
                    }}
                  >
                    <Text
                      size={11.5}
                      weight={600}
                      tone={g.served ? "text" : "faint"}
                      style={g.served ? undefined : { textDecorationLine: "line-through" }}
                    >
                      {govName(g.code)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ))}
          <Text size={12.5} tone="muted" lineHeight={19}>
            {off.length ? `${t("off", { govs: off.join(", ") })} ` : ""}
            {t("note")}
          </Text>
        </>
      )}
    </Box>
  );
}

/** "Quand elle répond": the reply time day by day (a high bar is a quick answer); tap a day. */
function ReplyWeek({ page }: { page: Any }) {
  const t = useTranslations("store.infos.reply");
  const theme = useTheme();
  const bars = replyBars(page.reply_week as { day: string; hours: number | null }[] | null);
  const hours = obj(page.facts).reply_hours;
  const week = list(page.reply_week);
  const [today] = useState(() => todayKey());
  const [picked, setPicked] = useState<string | null>(null);
  const said = (day: string) => {
    const d = week.find((x) => str(x.day) === day);
    const h = typeof d?.hours === "number" ? d.hours : null;
    return h == null
      ? t("noneThatDay")
      : t("thatDay", { h: h < 1 ? "<1" : Math.round(h), n: num(d?.answers) });
  };
  return (
    <Box
      label={t("k")}
      testID="store-reply-week"
      extra={
        typeof hours === "number" ? (
          <Text size={12} tone="muted">
            {t("average", { h: Math.max(1, Math.round(hours)) })}
          </Text>
        ) : null
      }
    >
      {bars.length ? (
        <>
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, height: 108 }}>
            {bars.map((b) => {
              const day = b.day as (typeof DAYS)[number];
              const on = picked === b.day;
              return (
                <Pressable
                  key={b.day}
                  accessibilityRole="button"
                  aria-selected={on}
                  accessibilityLabel={`${t(`days.${day}`)} · ${said(b.day)}`}
                  onPress={() => setPicked(on ? null : b.day)}
                  style={{ flex: 1, height: "100%", alignItems: "center", gap: 5 }}
                >
                  <View style={{ flex: 1, width: "100%", justifyContent: "flex-end" }}>
                    <View
                      style={{
                        width: "100%",
                        height: `${Math.max(8, Math.round((b.fill ?? 0.08) * 100))}%`,
                        borderRadius: theme.radii.tag,
                        borderWidth: b.fill == null ? 1 : on ? 2 : 0,
                        borderStyle: b.fill == null ? "dashed" : "solid",
                        borderColor: b.fill == null ? theme.colors.lineHi : theme.colors.text,
                        backgroundColor:
                          b.fill == null
                            ? "transparent"
                            : b.day === today
                              ? theme.colors.green
                              : b.fill >= 0.5
                                ? theme.colors.text
                                : theme.colors.lineHi,
                      }}
                    />
                  </View>
                  <Text
                    face="mono"
                    size={10.5}
                    tone={on ? "text" : "muted"}
                    weight={on ? 700 : 400}
                  >
                    {t(`days.${day}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {picked ? (
            <Text size={12.5} weight={700} accessibilityLiveRegion="polite">
              {t(`days.${picked as (typeof DAYS)[number]}`)} · {said(picked)}
            </Text>
          ) : null}
          <Text size={12.5} tone="muted" lineHeight={19}>
            {t("note")}
          </Text>
        </>
      ) : (
        <Text size={13} tone="muted" lineHeight={19}>
          {t("notEnough")}
        </Text>
      )}
    </Box>
  );
}

/** "Contact": the store's SMS-confirmed business number (never a person's), and the pick-up. */
function Contact({ page, govName }: { page: Any; govName: (code: string) => string }) {
  const t = useTranslations("store.infos.contact");
  const locale = useLocale();
  const shown = str(page.business_phone);
  const [phone, setPhone] = useState<string | null | "none">(null);
  const [busy, setBusy] = useState(false);
  const shop = page.shop ? obj(page.shop) : null;
  const pickup = ((obj(page.delivery).modes as string[] | undefined) ?? []).includes(PICKUP_MODE);
  const gov = obj(shop?.governorate);
  const where = shop
    ? fullAddress(str(shop.address), label(gov.name, locale) || govName(str(gov.code)))
    : "";
  const number = shown || (phone && phone !== "none" ? phone : "");
  return (
    <Box label={t("k")} testID="store-contact">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}>
        <Icon name="phone" size={15} tone="muted" />
        {number ? (
          <>
            <Pressable
              accessibilityRole="link"
              onPress={() => void Linking.openURL(telLink(number))}
              hitSlop={{ top: 10, bottom: 10 }}
              style={{ flex: 1 }}
            >
              <Text face="mono" size={13.5} weight={700} style={{ writingDirection: "ltr" }}>
                {number}
              </Text>
            </Pressable>
            <OutlineChip size="sm" label={t("confirmed")} tone="green" border="okLine" />
          </>
        ) : phone === "none" ? (
          <Text size={13.5} tone="muted" style={{ flex: 1 }}>
            {t("noNumber")}
          </Text>
        ) : (
          <Pressable
            testID="store-contact-show"
            accessibilityRole="button"
            disabled={busy}
            onPress={() => {
              setBusy(true);
              showBusinessPhone(str(page.slug)).then(
                (out) => {
                  setPhone(out.phone);
                  setBusy(false);
                },
                () => {
                  setPhone("none");
                  setBusy(false);
                },
              );
            }}
            hitSlop={{ top: 10, bottom: 10 }}
            style={{ flex: 1, opacity: busy ? 0.6 : 1 }}
          >
            <Text size={13.5} weight={700} style={{ textDecorationLine: "underline" }}>
              {t("show")}
            </Text>
          </Pressable>
        )}
      </View>
      {pickup && where ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 40 }}>
          <Icon name="mapPin" size={15} tone="muted" />
          <Text size={13.5} style={{ flex: 1 }}>
            {where}
          </Text>
          <OutlineChip size="sm" label={t("pickup")} tone="muted" />
        </View>
      ) : null}
      <Text size={11.5} tone="faint" lineHeight={17}>
        {t("note")}
      </Text>
    </Box>
  );
}
