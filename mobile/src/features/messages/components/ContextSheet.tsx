/**
 * The website's context column, as a sheet (drawing `.ms-ctx`): the order slip or the product, the
 * other side's facts, who sees what. A buyer sees the store's tag and facts; a store sees the buyer's
 * record only inside a confirmed order (logged), and the buyer's phone and address masked until
 * "Afficher" (each display logged, and shown to the buyer). A question stays anonymous.
 */
import { router, type Href } from "expo-router";
import { useState, type ReactNode } from "react";
import { Linking, View } from "react-native";

import { PriceTag } from "@/components/brand";
import { Button, Icon, Label, Sheet, Text } from "@/components/ui";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { storeHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { showContact, type ConversationStream } from "../api";
import { STEP_STATUS } from "../data";
import { contactPhone, disputeFrom, orderLinkOf, partySeed, productLinks } from "../logic";
import { RAIL, RULES } from "../web/data";
import { initials, otherName, railOf, stepState } from "../web/rules";
import { Kv, Node, Perf, TintTile, Thumb, VerifiedTag } from "./parts";

type Conv = ConversationStream["conversation"];

export function ContextSheet({
  conv,
  open,
  onClose,
}: {
  conv: Conv;
  open: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("messages");
  const go = (href: string) => {
    onClose();
    router.push(href as Href);
  };
  return (
    <Sheet open={open} onClose={onClose} title={t("ctx.aria")} testID="conversation-context">
      {conv.order ? <OrderSlip conv={conv} go={go} /> : null}
      {!conv.order && conv.product ? <ProductCard conv={conv} go={go} /> : null}
      <Party conv={conv} go={go} />
      <Rules side={conv.side} />
    </Sheet>
  );
}

function Box({
  children,
  testID,
  strong,
}: {
  children: ReactNode;
  testID?: string;
  strong?: boolean;
}) {
  const t = useTheme();
  return (
    <View
      testID={testID}
      style={{
        borderRadius: t.radii.xl,
        borderWidth: 1,
        borderColor: strong ? t.colors.lineHi : t.colors.line,
        backgroundColor: t.colors.bg,
        paddingHorizontal: 16,
        paddingTop: 15,
        paddingBottom: 16,
      }}
    >
      {children}
    </View>
  );
}

function OrderSlip({ conv, go }: { conv: Conv; go: (href: string) => void }) {
  const t = useTranslations("messages");
  const tApp = useTranslations("app.messages");
  const locale = useLocale();
  const format = useFormatter();
  const theme = useTheme();
  const o = conv.order!;
  const store = conv.side === "store";
  const step = railOf(o.status, false);
  const [contact, setContact] = useState<{ phone?: string; address?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const line = o.lines?.[0];
  const options = line ? Object.values(line.options ?? {}).join(" · ") : "";
  const dt = t("dt");
  const at: Record<string, string> = {};
  for (const s of o.steps ?? []) at[s.status] = s.at;
  const reveal = async () => {
    setBusy(true);
    try {
      const [phone, address] = await Promise.all([
        showContact(o.id, "phone"),
        showContact(o.id, "address"),
      ]);
      setContact({
        phone: String((phone as { value?: string }).value ?? ""),
        address: String((address as { value?: string }).value ?? ""),
      });
    } catch {
      setContact(null);
    } finally {
      setBusy(false);
    }
  };
  const place = o.delivery?.city ?? o.delivery?.governorate;
  return (
    <Box strong testID="conversation-order">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Label style={{ flex: 1 }} tone="faint">
          {t("ctx.order")}
        </Label>
        {step >= 0 ? (
          <View
            style={{
              transform: [{ rotate: "3deg" }],
              borderWidth: 2,
              borderColor: theme.colors.stepBlue,
              borderRadius: theme.radii.sm,
              paddingHorizontal: 10,
              paddingTop: 5,
              paddingBottom: 4,
            }}
          >
            <Text
              face="mono"
              size={10.5}
              weight={700}
              tone="stepBlue"
              style={{ letterSpacing: 1, textTransform: "uppercase" }}
            >
              {t(`rail.${RAIL[step]}`)}
            </Text>
          </View>
        ) : null}
      </View>
      <Text face="mono" size={18} weight={600} style={{ marginTop: 6, marginBottom: 8 }} selectable>
        {o.reference}
      </Text>
      <Kv
        k={t("ctx.article")}
        v={`${line?.name ?? "—"}${(o.lines?.length ?? 0) > 1 ? ` + ${(o.lines?.length ?? 1) - 1}` : ""}`}
      />
      <Kv k={t("ctx.option")} v={options || "—"} />
      <Kv k={t("ctx.price")} v={`${formatDinars(o.subtotal, locale)} ${dt}`} />
      <Kv
        k={t("ctx.delivery")}
        v={`${formatDinars(o.fee ?? 0, locale)} ${dt}${place ? ` · ${place}` : ""}`}
      />
      <Kv k={t("ctx.total")} v={`${formatDinars(o.total, locale)} ${dt}`} mono />
      {store && !conv.closed ? (
        <>
          <Perf inset={16} notch="paper" />
          <Label tone="faint">{t("ctx.contactK")}</Label>
          <View style={{ height: 6 }} />
          {/* "+216 23 510 102", grouped like the order page's, left to right in Arabic too */}
          <Kv
            k={t("ctx.phone")}
            v={contactPhone(contact?.phone)}
            mono
            ltr
            testID="conversation-phone"
            hint={contact?.phone ? tApp("call") : undefined}
            onPress={
              contact?.phone
                ? () => void Linking.openURL(`tel:${contact.phone!.replace(/\s/g, "")}`)
                : undefined
            }
          />
          <Kv k={t("ctx.address")} v={contact?.address || "••••••"} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8 }}>
            {contact ? null : (
              <Button
                label={t("ctx.show")}
                variant="outline"
                size="sm"
                icon="eye"
                loading={busy}
                onPress={() => void reveal()}
                testID="conversation-contact"
              />
            )}
            <Text size={11.5} tone="faint" style={{ flex: 1 }}>
              {t(contact ? "ctx.shownNote" : "ctx.showNote")}
            </Text>
          </View>
        </>
      ) : null}
      <Perf inset={16} notch="paper" />
      {RAIL.map((s, i) => {
        const st = stepState(step, i);
        const when = at[STEP_STATUS[s]];
        return (
          <View
            key={s}
            style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 }}
          >
            <Node st={st} size={10} />
            <Text
              size={13}
              weight={st === 1 ? 700 : 400}
              tone={st ? "text" : "faint"}
              style={{ flex: 1 }}
            >
              {t(`rail.${s}`)}
            </Text>
            <Text face="mono" size={11} tone="faint">
              {when
                ? `${format.dateTime(new Date(when), { day: "2-digit", month: "2-digit" })} · ${format.dateTime(new Date(when), { hour: "2-digit", minute: "2-digit" })}`
                : "—"}
            </Text>
          </View>
        );
      })}
      <View style={{ gap: 8, marginTop: 12 }}>
        <Button
          block
          variant={store && o.status === "pending_confirmation" ? "primary" : "outline"}
          label={t(
            store && o.status === "pending_confirmation" ? "ctx.confirmOrder" : "ctx.seeOrder",
          )}
          onPress={() => go(orderLinkOf(conv.side, o.id))}
        />
        <Button
          block
          variant="subtle"
          label={t("composer.openDispute")}
          // from the order's box: the claim window reads this order and fills the claim in
          onPress={() => go(disputeFrom(conv))}
        />
      </View>
    </Box>
  );
}

function ProductCard({ conv, go }: { conv: Conv; go: (href: string) => void }) {
  const t = useTranslations("messages");
  const locale = useLocale();
  const p = conv.product!;
  // the store's sheet, or the buyer's "Commander" / "Voir le produit" (the phone's product page)
  const links = productLinks(p, conv.side === "store");
  return (
    <Box testID="conversation-product">
      <Label tone="faint">{t("ctx.product")}</Label>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 10 }}>
        <Thumb url={p.photo?.thumb_url} seed={p.id} order={false} size={68} />
        <View style={{ flex: 1, gap: 7 }}>
          <Text size={15} weight={700}>
            {p.name}
          </Text>
          {p.price != null ? (
            <PriceTag amount={formatDinars(p.price, locale)} unit={t("dt")} size="sm" />
          ) : null}
        </View>
      </View>
      <Text size={12.5} tone="muted" style={{ marginTop: 10 }}>
        {t(p.in_stock ? "ctx.inStock" : "ctx.soldOut")}
      </Text>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
        {links.side === "store" ? (
          <Button
            variant="outline"
            label={t("ctx.openSheet")}
            style={{ flex: 1 }}
            block
            onPress={() => go(links.sheet)}
          />
        ) : (
          <>
            {links.order ? (
              <Button
                label={t("ctx.orderIt")}
                style={{ flex: 1 }}
                block
                onPress={() => go(links.order!)}
              />
            ) : null}
            <Button
              variant="outline"
              label={t("ctx.seeProduct")}
              style={{ flex: 1 }}
              block
              testID="conversation-see-product"
              onPress={() => go(links.see)}
            />
          </>
        )}
      </View>
    </Box>
  );
}

function Party({ conv, go }: { conv: Conv; go: (href: string) => void }) {
  const t = useTranslations("messages");
  const theme = useTheme();
  const store = conv.side === "store";
  const name = otherName(conv.other) ?? t("buyerAnon");
  if (!store) {
    const f = conv.store_facts;
    const kind = conv.other.verification_kind;
    return (
      <Box testID="conversation-party">
        <Label tone="faint">{t("ctx.store")}</Label>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 11, marginTop: 10 }}>
          <TintTile seed={partySeed(conv.other, conv.id)} size={42}>
            <Text face="display" weight={700} size={14} tone="avatarText">
              {initials(name)}
            </Text>
          </TintTile>
          <View style={{ flex: 1 }}>
            <Text size={15} weight={700}>
              {name}
            </Text>
            <Text size={12} tone="muted">
              {t("ctx.onMarket")}
            </Text>
          </View>
        </View>
        {kind ? (
          <View style={{ marginTop: 9 }}>
            <VerifiedTag kind={kind} />
          </View>
        ) : null}
        <View style={{ marginTop: 9 }}>
          <Kv
            k={t("ctx.replies")}
            v={
              f?.reply_hours != null
                ? t("ctx.repliesV", { h: Math.max(1, Math.round(f.reply_hours)) })
                : "—"
            }
          />
          <Kv k={t("ctx.finished")} v={String(f?.orders_finished ?? 0)} />
        </View>
        {conv.other.slug ? (
          <Button
            variant="ghost"
            size="sm"
            label={t("ctx.seePage")}
            iconEnd="chevronRight"
            style={{ marginTop: 6, marginStart: -10 }}
            onPress={() => go(storeHref(conv.other.slug!))}
          />
        ) : null}
      </Box>
    );
  }
  const r = conv.buyer_record;
  return (
    <Box testID="conversation-party">
      <Label tone="faint">{t("ctx.buyer")}</Label>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 11, marginTop: 10 }}>
        <View
          style={{
            width: 42,
            height: 42,
            borderRadius: 21,
            borderWidth: 1,
            borderColor: theme.colors.lineHi,
            backgroundColor: theme.colors.panel2,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text face="display" weight={700} size={15}>
            {initials(name)}
          </Text>
        </View>
        <Text size={15} weight={700} style={{ flex: 1 }}>
          {name}
        </Text>
      </View>
      {r ? (
        <>
          <View style={{ marginTop: 9 }}>
            <Kv k={t("ctx.received")} v={String(r.orders_received ?? 0)} mono />
            <Kv k={t("ctx.returned")} v={String(r.orders_returned ?? 0)} mono />
            <Kv k={t("ctx.notPickedUp")} v={String(r.not_picked_up ?? 0)} mono />
          </View>
          <View
            style={{
              marginTop: 9,
              paddingHorizontal: 9,
              paddingVertical: 6,
              borderRadius: theme.radii.sm,
              borderWidth: 1,
              borderStyle: "dashed",
              borderColor: theme.colors.lineHi,
            }}
          >
            <Text
              face="mono"
              size={10}
              tone="faint"
              style={{ letterSpacing: 0.6, textTransform: "uppercase" }}
            >
              {t("ctx.mark", { ref: conv.order?.reference ?? "" })}
            </Text>
          </View>
        </>
      ) : (
        <View
          style={{
            flexDirection: "row",
            gap: 9,
            marginTop: 10,
            paddingHorizontal: 11,
            paddingVertical: 10,
            borderRadius: theme.radii.tile,
            borderWidth: 1.5,
            borderStyle: "dashed",
            borderColor: theme.colors.lineHi,
          }}
        >
          <View style={{ paddingTop: 1 }}>
            <Icon name="padlock" size={14} tone="muted" />
          </View>
          <Text size={12.5} tone="muted" style={{ flex: 1 }}>
            {t(conv.order ? "ctx.lockOrder" : "ctx.lockAsk")}
          </Text>
        </View>
      )}
    </Box>
  );
}

/** "Qui voit quoi" (drawing: the foot of the context column). */
function Rules({ side }: { side: "buyer" | "store" }) {
  const t = useTranslations("messages");
  return (
    <View style={{ paddingHorizontal: 4, gap: 9 }}>
      <Label tone="faint">{t("rules.k")}</Label>
      {RULES.map((r) => (
        <View key={r.key} style={{ flexDirection: "row", gap: 9 }}>
          <View style={{ paddingTop: 2 }}>
            <Icon name={r.icon} size={13} tone="muted" />
          </View>
          <Text size={12.5} tone="muted" style={{ flex: 1 }}>
            {r.key === "only"
              ? t(side === "store" ? "rules.onlyStore" : "rules.onlyBuyer")
              : t(`rules.${r.key}`)}
          </Text>
        </View>
      ))}
    </View>
  );
}
