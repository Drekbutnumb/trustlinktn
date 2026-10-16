/**
 * The Marché's cards on the phone (the website's MarketCard.tsx): the feed card (the photo montage,
 * the store on glass with its tick and level, the name and price on the photo, "Reçu comme sur la
 * photo", the excerpt, a buyer's first words, the main action, the ⋯), the grid card (the same size
 * for every product, the compare toggle), and a tile of "Arrivés récemment".
 */
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Button, Icon, IconButton, Text } from "@/components/ui";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars, totalOf } from "@/lib/money";
import { useTheme } from "@/theme";

import { saveProduct, setAlert, type Card } from "../api";
import { editHref, initials, mainActionOf } from "../logic";
import { isDrop, montage } from "../web/rules";
import type { Labels } from "../web/components/labels";
import { AsPicturedMeter } from "./AsPictured";
import { ColourDot, Glass, Shade, SizeBox, usePriceTag } from "./parts";
import { LevelDot, StoreMark, StoreName, VerifiedTick } from "./StoreLine";

export interface CardProps {
  card: Card;
  labels: Labels;
  signedIn: boolean;
  /** Opens the product (or its thread). */
  onOpen: (id: string, focus?: "thread") => void;
  ago: (at: string) => string;
  /** The ⋯ was tapped: the Marché opens its one menu sheet for this card. */
  onMenu: (card: Card) => void;
  /** This card's product was reported from its menu. */
  reported?: boolean;
  /** "Comparer" (the grid): this card is picked, and the toggle. */
  compare?: { on: boolean; toggle: () => void };
}

/** "Enregistrer" on a card's photo: kept at once, undone when the call fails. */
function SaveOnPhoto({ id, saved }: { id: string; saved: boolean }) {
  const t = useTranslations("market");
  const [on, setOn] = useState(saved);
  return (
    <Glass round={false} style={{ position: "absolute", top: 10, end: 10, gap: 0 }}>
      <IconButton
        icon="bookmark"
        iconSize={20}
        label={on ? t("saved") : t("save")}
        on={on}
        fill={on}
        tone={on ? "red" : "onPhoto"}
        onPress={async () => {
          setOn(!on);
          await saveProduct(id, !on).catch(() => setOn(on));
        }}
      />
    </Glass>
  );
}

/** The card's main action: "Commander", "Me prévenir quand il revient", "Modifier". */
function MainAction({
  card,
  signedIn,
  onOpen,
  compact = false,
}: {
  card: Card;
  signedIn: boolean;
  onOpen: (id: string) => void;
  compact?: boolean;
}) {
  const t = useTranslations("market.cta");
  const [alert, setAlertOn] = useState(card.viewer.alert);
  const action = mainActionOf(card, signedIn);
  const common = {
    testID: "card-main",
    size: compact ? ("sm" as const) : ("md" as const),
    style: { flex: 1, minWidth: 0 },
  };
  if (action === "edit")
    return (
      <Button
        {...common}
        icon="pencil"
        label={t("edit")}
        onPress={() => router.push(editHref(card.id) as Href)}
      />
    );
  if (action === "notify")
    return (
      <Button
        {...common}
        icon="bell"
        variant={alert ? "secondary" : "primary"}
        aria-selected={alert}
        label={alert ? t("notified") : compact ? t("notifyShort") : t("notify")}
        onPress={async () => {
          setAlertOn(!alert);
          await setAlert(card.id, !alert).catch(() => setAlertOn(alert));
        }}
      />
    );
  return (
    <Button
      {...common}
      label={action === "soldOut" ? t("soldOut") : t("order")}
      onPress={() => onOpen(card.id)}
    />
  );
}

/** "@nadia a commandé · reçue le 21/09 : « … »": the first words of someone who received it. */
function FirstWords({ card, onOpen }: { card: Card; onOpen: () => void }) {
  const t = useTranslations("market");
  const format = useFormatter();
  const theme = useTheme();
  const w = card.first_words;
  if (!w) return null;
  const author = `@${w.author.replace(/^@/, "")}`;
  return (
    <Pressable
      testID="first-words"
      accessibilityRole="button"
      onPress={onOpen}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        minHeight: 44,
        marginHorizontal: -8,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: theme.radii.md,
        backgroundColor: pressed ? theme.colors.panel2 : "transparent",
      })}
    >
      <StoreMark name={w.author.replace(/^@/, "")} size={26} />
      <Text size={13} numberOfLines={2} style={{ flex: 1 }}>
        <Text size={13} weight={700}>
          {author}
        </Text>{" "}
        <Text size={13} tone="green">
          {w.received_on
            ? t("firstWordsOn", {
                date: format.dateTime(new Date(`${w.received_on}T12:00:00`), {
                  day: "2-digit",
                  month: "2-digit",
                }),
              })
            : t("firstWords")}
        </Text>{" "}
        <Text size={13} tone="muted">
          « {w.text} »
        </Text>
      </Text>
    </Pressable>
  );
}

/** A small flag on a card ("Votre produit", "originales"). */
function Flag({ label, icon, testID }: { label: string; icon?: "image"; testID?: string }) {
  return (
    <Glass style={{ paddingHorizontal: 9, height: 26, gap: 5 }}>
      {icon ? <Icon name={icon} size={12} tone="onPhoto" /> : null}
      <Text testID={testID} size={11.5} weight={700} tone="onPhoto">
        {label}
      </Text>
    </Glass>
  );
}

const FEED_HEIGHT = 320;

/** A card of the feed. */
export function FeedCard({ card, labels, signedIn, onOpen, ago, onMenu, reported }: CardProps) {
  const t = useTranslations("market");
  const price = usePriceTag();
  const locale = useLocale();
  const format = useFormatter();
  const theme = useTheme();
  const m = montage(card.photos, card.photos.length);
  const photos = [m.big, ...m.small].filter((p): p is NonNullable<typeof p> => p !== null);
  const shown = photos.length ? photos : [null];
  const own = card.viewer.is_owner;
  const total = card.delivery?.delivered
    ? totalOf(card.promo_price ?? card.price, card.delivery.fee)
    : null;

  const tile = (p: (typeof shown)[number], i: number, last: boolean) => (
    <Pressable
      key={p?.id ?? "none"}
      testID={i === 0 ? "market-card-open" : undefined}
      accessibilityRole="button"
      accessibilityLabel={
        i === 0 ? t("open", { name: card.name }) : t("photoN", { n: i + 1, name: card.name })
      }
      onPress={() => onOpen(card.id)}
      style={{ flex: 1 }}
    >
      <ProductPhoto
        url={p?.url ?? null}
        seed={card.id + i}
        dim={card.sold_out}
        category={card.category_code}
        style={{ flex: 1 }}
      />
      {last && m.more > 0 ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            start: 0,
            end: 0,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: theme.colors.mask,
            opacity: 0.6,
          }}
        >
          <Text face="display" weight={700} size={22} tone="onPhoto">
            +{m.more}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );

  return (
    <View
      testID="market-card"
      accessibilityLabel={card.name}
      style={{
        overflow: "hidden",
        borderWidth: 1,
        borderColor: theme.colors.line,
        borderRadius: theme.radii.lg,
        backgroundColor: theme.colors.panel,
      }}
    >
      <View
        style={{
          height: FEED_HEIGHT,
          flexDirection: "row",
          gap: 2,
          backgroundColor: theme.colors.line2,
        }}
      >
        <View style={{ flex: shown.length > 1 ? 2 : 1 }}>
          {tile(shown[0], 0, shown.length === 1)}
        </View>
        {shown.length > 1 ? (
          <View style={{ flex: 1, gap: 2 }}>
            {shown.slice(1).map((p, i) => tile(p, i + 1, i + 1 === shown.length - 1))}
          </View>
        ) : null}
        <Shade height={150} />
        {/* the store on glass: its page, its tick, its level; then the card's flags */}
        <View
          style={{
            position: "absolute",
            top: 12,
            start: 12,
            end: signedIn ? 64 : 12,
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 6,
          }}
        >
          <Glass style={{ maxWidth: "100%", padding: 4, paddingEnd: 10, gap: 6 }}>
            <View
              style={{
                width: 24,
                height: 24,
                borderRadius: 12,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: theme.colors.hi,
              }}
            >
              <Text size={10} weight={700} tone="onPhoto">
                {initials(card.store.name)}
              </Text>
            </View>
            <StoreName store={card.store} size={12.5} tone="onPhoto" />
            {card.store.verification_kind ? (
              <VerifiedTick kind={card.store.verification_kind} size={12} tone="onPhoto" />
            ) : null}
            <LevelDot tier={card.store.tier} />
          </Glass>
          {own ? <Flag label={t("cta.own")} /> : null}
          {card.originals ? (
            <Flag label={t("originals")} icon="image" testID="card-originals" />
          ) : null}
        </View>
        {signedIn ? <SaveOnPhoto id={card.id} saved={card.viewer.saved} /> : null}
        <View
          pointerEvents="none"
          style={{ position: "absolute", start: 14, end: 110, bottom: 14 }}
        >
          <Text face="mono" size={11.5} tone="onPhoto" style={{ opacity: 0.85 }} numberOfLines={1}>
            {card.published_at ? ago(card.published_at) : ""} ·{" "}
            {labels.category(card.category_code)}
          </Text>
          <Text
            face="display"
            weight={700}
            size={20}
            tone="onPhoto"
            numberOfLines={2}
            style={{ marginTop: 3 }}
          >
            {card.name}
          </Text>
        </View>
        <PriceTag
          {...price(card.price, card.promo_price)}
          style={{ position: "absolute", end: 14, bottom: 14 }}
        />
      </View>

      <View style={{ paddingHorizontal: 14, paddingTop: 12, gap: 10 }}>
        <AsPicturedMeter data={card.as_pictured} />
        {isDrop(card.price_drop) ? (
          <View
            style={{
              alignSelf: "flex-start",
              borderWidth: 1,
              borderColor: theme.colors.okLine,
              borderRadius: theme.radii.xs,
              paddingHorizontal: 8,
              paddingVertical: 2,
            }}
          >
            <Text face="mono" size={12} tone="green">
              ↓{" "}
              {t("drop", {
                from: formatDinars(card.price_drop.from, locale),
                to: formatDinars(card.price_drop.to, locale),
                date: format.dateTime(new Date(card.price_drop.at), {
                  day: "2-digit",
                  month: "2-digit",
                }),
              })}
            </Text>
          </View>
        ) : null}
        {card.sold_out ? (
          <Text size={13} weight={700} tone="muted">
            {t("soldOut")}
          </Text>
        ) : null}
        {card.excerpt ? (
          <Text
            testID="card-excerpt"
            size={14.5}
            lineHeight={22}
            tone="textSoft"
            numberOfLines={4}
            onPress={() => onOpen(card.id)}
          >
            {card.excerpt}{" "}
            <Text size={13} weight={700} style={{ textDecorationLine: "underline" }}>
              {t("excerptMore")}
            </Text>
          </Text>
        ) : null}
        {card.colours.length + card.sizes.length > 0 ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            {card.colours.map((c) => (
              <View key={c.code} accessible accessibilityLabel={labels.value("colour", c.code)}>
                <ColourDot hex={c.hex} />
              </View>
            ))}
            {card.sizes.map((s) => (
              <SizeBox
                key={`${s.axis}-${s.code}`}
                label={labels.value(s.axis, s.code)}
                out={!s.in_stock}
              />
            ))}
          </View>
        ) : null}
        {total !== null && card.delivery ? (
          <Text face="mono" size={12.5} tone="textSoft" testID="card-total">
            {t("total", {
              price: formatDinars(card.promo_price ?? card.price, locale),
              fee: formatDinars(card.delivery.fee, locale),
              total: formatDinars(total, locale),
            })}
          </Text>
        ) : card.delivery && !card.delivery.delivered ? (
          <Text size={12.5} tone="muted">
            {t("notDelivered")}
          </Text>
        ) : null}
        {reported ? (
          <Text size={12.5} tone="muted" accessibilityRole="alert">
            {t("report.done")}
          </Text>
        ) : null}
        <FirstWords card={card} onOpen={() => onOpen(card.id, "thread")} />
      </View>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          marginTop: 10,
          borderTopWidth: 1,
          borderTopColor: theme.colors.line2,
          paddingHorizontal: 14,
          paddingVertical: 10,
        }}
      >
        <MainAction card={card} signedIn={signedIn} onOpen={onOpen} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${own ? t("askOwn") : t("ask")} · ${t("comments", { n: card.comments })}`}
          onPress={() => onOpen(card.id, "thread")}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            height: 42,
            paddingHorizontal: 12,
            borderWidth: 1,
            borderColor: theme.colors.line,
            borderRadius: theme.radii.md,
            backgroundColor: pressed ? theme.colors.panel2 : "transparent",
          })}
        >
          <Icon name="message" size={15} />
          <Text face="mono" size={13} weight={700}>
            {card.comments}
          </Text>
        </Pressable>
        <IconButton
          testID="card-menu"
          icon="more"
          iconSize={20}
          label={t("menu.aria")}
          onPress={() => onMenu(card)}
        />
      </View>
    </View>
  );
}

/** A card of the grid: the same size for every product, the photo square, the compare toggle on
 * it; "Commander" and the question under it (always shown: a phone has no hover). */
export function GridCard({ card, labels, signedIn, onOpen, onMenu, reported, compare }: CardProps) {
  const t = useTranslations("market");
  const theme = useTheme();
  const locale = useLocale();
  const price = usePriceTag();
  const total = card.delivery?.delivered
    ? totalOf(card.promo_price ?? card.price, card.delivery.fee)
    : null;
  const ap = card.as_pictured;
  const flag = card.viewer.is_owner ? t("cta.own") : card.sold_out ? t("soldOut") : null;
  return (
    <View
      testID="market-card"
      accessibilityLabel={card.name}
      style={{
        flex: 1,
        overflow: "hidden",
        borderWidth: 1,
        borderColor: compare?.on ? theme.colors.text : theme.colors.line,
        borderRadius: theme.radii.lg,
        backgroundColor: theme.colors.panel,
      }}
    >
      <View style={{ aspectRatio: 1 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("open", { name: card.name })}
          onPress={() => onOpen(card.id)}
          style={{ flex: 1 }}
        >
          <ProductPhoto
            url={card.photos[0]?.thumb_url ?? card.photos[0]?.url}
            seed={card.id + 0}
            category={card.category_code}
            dim={card.sold_out}
            style={{ flex: 1 }}
          />
        </Pressable>
        <PriceTag
          {...price(card.price, card.promo_price)}
          size="sm"
          style={{ position: "absolute", end: 8, bottom: 8 }}
        />
        {signedIn ? <SaveOnPhoto id={card.id} saved={card.viewer.saved} /> : null}
        {compare ? (
          <Glass round={false} style={{ position: "absolute", top: 10, start: 10, gap: 0 }}>
            <IconButton
              testID="compare-toggle"
              icon="cycle"
              iconSize={18}
              label={compare.on ? t("compare.untoggle") : t("compare.toggle")}
              on={compare.on}
              tone={compare.on ? "red" : "onPhoto"}
              onPress={compare.toggle}
            />
          </Glass>
        ) : null}
      </View>
      <View style={{ flex: 1, paddingHorizontal: 10, paddingTop: 9, paddingBottom: 10, gap: 5 }}>
        {flag ? (
          <Text size={11} weight={700} tone="muted" caps>
            {flag}
          </Text>
        ) : null}
        <Text weight={700} size={14} numberOfLines={2} lineHeight={18} style={{ minHeight: 36 }}>
          {card.name}
        </Text>
        {total !== null ? (
          <Text face="mono" size={11} tone="muted">
            {t("totalShort", { total: formatDinars(total, locale) })}
          </Text>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <StoreMark name={card.store.name} size={22} square />
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              <StoreName store={card.store} size={12.5} />
              <LevelDot tier={card.store.tier} />
            </View>
            <Text size={11.5} tone="muted" numberOfLines={1}>
              {ap?.available
                ? t("pictured.short", { yes: ap.yes ?? 0, answered: ap.answered ?? 0 })
                : t("pictured.shortNone")}{" "}
              · {labels.category(card.category_code)}
            </Text>
          </View>
          <IconButton
            testID="card-menu"
            icon="more"
            iconSize={18}
            size={36}
            hitSlop={4}
            label={t("menu.aria")}
            onPress={() => onMenu(card)}
          />
        </View>
        {reported ? (
          <Text size={12} tone="muted" accessibilityRole="alert">
            {t("report.doneShort")}
          </Text>
        ) : null}
        <View style={{ flex: 1 }} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <MainAction card={card} signedIn={signedIn} onOpen={onOpen} compact />
          <IconButton
            icon="message"
            iconSize={16}
            size={36}
            hitSlop={4}
            variant="outline"
            label={t("ask")}
            onPress={() => onOpen(card.id, "thread")}
          />
        </View>
      </View>
    </View>
  );
}

/** A tile of "Arrivés récemment": the photo with its price and age, the store, the name. */
export function RecentTile({ card, onOpen, ago }: Pick<CardProps, "card" | "onOpen" | "ago">) {
  const theme = useTheme();
  const price = usePriceTag();
  const locale = useLocale();
  const t = useTranslations("market");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={card.name}
      onPress={() => onOpen(card.id)}
      style={({ pressed }) => ({
        width: 150,
        overflow: "hidden",
        borderWidth: 1,
        borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
        borderRadius: theme.radii.md,
        backgroundColor: theme.colors.panel,
      })}
    >
      <View style={{ height: 104 }}>
        <ProductPhoto
          url={card.photos[0]?.thumb_url ?? card.photos[0]?.url}
          seed={card.id + 0}
          category={card.category_code}
          style={{ flex: 1 }}
        />
        <PriceTag
          {...price(card.price, card.promo_price)}
          size="sm"
          style={{ position: "absolute", end: 6, bottom: 6 }}
        />
        {card.published_at ? (
          <Glass
            style={{
              position: "absolute",
              top: 6,
              start: 6,
              paddingHorizontal: 6,
              paddingVertical: 1,
            }}
          >
            <Text face="mono" size={10.5} tone="onPhoto">
              {ago(card.published_at)}
            </Text>
          </Glass>
        ) : null}
      </View>
      <View style={{ paddingHorizontal: 8, paddingVertical: 6 }}>
        <Text size={12} weight={700} numberOfLines={1}>
          {card.store.name}
        </Text>
        <Text size={12} tone="muted" numberOfLines={1}>
          {card.name} · {formatDinars(card.promo_price ?? card.price, locale)} {t("dt")}
        </Text>
      </View>
    </Pressable>
  );
}
