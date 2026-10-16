/**
 * One saved thing, on the phone: a row (photo or kind tile, title, line, price, news, note) or a
 * card of the two-column grid (photo with its price tag on top). A tap opens the thing; the
 * "..." button (or a long press) opens its sheet: alert, list, note, share, remove.
 */
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { ProductPhoto } from "@/components/brand";
import { Card, Icon, OutlineChip, Text } from "@/components/ui";
import { apiOrigin } from "@/lib/config";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { useTheme } from "@/theme";

import {
  barsOf,
  isGone,
  itemHref,
  itemTitle,
  lookOf,
  newsOf,
  obj,
  photoOf,
  priceOf,
  str,
  subLine,
  type Any,
  type Layout,
} from "../logic";
import { AlertToggle, KindKicker, NewsChips, PhotoPrice, PriceBars, Ribbon } from "./parts";

export interface SavedItemProps {
  it: Any;
  layout: Layout;
  /** Her lists (the name of the one it is in). */
  lists: Any[];
  /** A grid card's width (two a row). */
  width?: number;
  onMore: (it: Any) => void;
  onAlert: (it: Any) => void;
  /** A saved search's "Alerte nouveautés" on / off. */
  onAlertNew: (it: Any) => void;
  onNote: (it: Any) => void;
}

export function SavedItem({
  it,
  layout,
  lists,
  width,
  onMore,
  onAlert,
  onAlertNew,
  onNote,
}: SavedItemProps) {
  const t = useTheme();
  const tr = useTranslations("saved");
  const th = useTranslations("saved.holes");
  const ta = useTranslations("app.saved");
  const tCommon = useTranslations("common.product");
  const locale = useLocale();
  const format = useFormatter();
  const [now] = useState(() => Date.now());

  const type = str(it.type);
  const item = obj(it.item);
  const look = lookOf(type);
  const href = itemHref(it);
  const gone = isGone(it);
  const missing = it.item == null;
  const title =
    itemTitle(it) || (missing ? (type === "product" ? tCommon("gone") : ta("unavailable")) : "");
  const sub = subLine(it, (k, v) => tr(k, v), locale);
  const news = newsOf(it, (k, v) => tr(k, v));
  const bars = barsOf(it);
  const price = type === "product" ? priceOf(it) : null;
  const photo = type === "product" && !missing ? photoOf(item, apiOrigin()) : null;
  const myList = lists.find((l) => str(l.id) && str(l.id) === str(it.list_id));
  const note = str(it.note);
  const savedAt = str(it.saved_at);
  const grid = layout === "grid";

  const open = () => {
    if (href) router.push(href as Href);
  };

  const titleView =
    type === "search" && !missing ? (
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: 10,
          paddingVertical: 9,
          borderRadius: t.radii.tile,
          backgroundColor: t.colors.input,
        }}
      >
        <Icon name="search" size={13} tone="muted" />
        <Text face="mono" size={13} weight={600} numberOfLines={1} style={{ flex: 1 }}>
          {title}
        </Text>
      </View>
    ) : (
      <Text
        face="display"
        size={grid ? 15 : 16}
        weight={700}
        numberOfLines={2}
        tone={missing ? "muted" : "text"}
        lineHeight={grid ? 19 : 20}
      >
        {title}
      </Text>
    );

  const body = (
    <View style={{ flex: 1, gap: 5, minWidth: 0 }}>
      <KindKicker
        icon={grid || type === "product" ? look.icon : undefined}
        color={look.color}
        label={tr(`kindOne.${type}`)}
      />
      {titleView}
      {sub ? (
        <Text size={12.5} tone="muted" numberOfLines={2}>
          {sub}
        </Text>
      ) : null}
      {!grid && price != null ? (
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
          <Text face="mono" weight={700} size={15} tone={gone ? "muted" : "text"}>
            {formatDinars(price, locale)}
          </Text>
          <Text face="mono" weight={700} size={10.5} tone="muted">
            {tr("dt")}
          </Text>
        </View>
      ) : null}
      {bars ? <PriceBars bars={bars} compact={grid} /> : null}
      <NewsChips news={news} />
      {note ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={ta("editNote")}
          onPress={() => onNote(it)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "flex-start",
            gap: 7,
            marginTop: 2,
            paddingHorizontal: 9,
            paddingVertical: 7,
            borderRadius: t.radii.md,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: pressed ? t.colors.text : t.colors.lineHi,
          })}
        >
          <View style={{ paddingTop: 3 }}>
            <Icon name="pencil" size={12} tone="muted" />
          </View>
          <Text size={12.5} tone="muted" style={{ flex: 1 }}>
            {note}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );

  const foot = (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        marginHorizontal: 12,
        paddingTop: 4,
        paddingBottom: 4,
        borderTopWidth: 1,
        borderStyle: "dashed",
        borderTopColor: t.colors.lineHi,
      }}
    >
      <View
        style={{
          flex: 1,
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 6,
          minWidth: 0,
        }}
      >
        {myList ? <OutlineChip label={str(myList.name)} /> : null}
        {type === "product" && !gone && !missing ? (
          <AlertToggle
            on={it.alert_price === true}
            onPress={() => onAlert(it)}
            label={tr("alertPrice")}
          />
        ) : null}
        {type === "search" && !missing && it.available !== false ? (
          // "alerte nouveautés": told once a day at most when it has new results
          <AlertToggle
            on={it.alert_new === true}
            onPress={() => onAlertNew(it)}
            label={th("alertNew")}
            a11y={th("alertNew")}
            testID="alert-new"
          />
        ) : null}
        {savedAt ? (
          <Text face="mono" size={10.5} tone="faint" numberOfLines={1}>
            {format.relativeTime(new Date(savedAt), { now, style: "short" })}
          </Text>
        ) : null}
      </View>
      <Pressable
        testID="saved-more"
        accessibilityRole="button"
        accessibilityLabel={ta("more")}
        onPress={() => onMore(it)}
        style={({ pressed }) => ({
          width: 44,
          height: 44,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: t.radii.md,
          backgroundColor: pressed ? t.colors.panel2 : "transparent",
        })}
      >
        <Icon name="more" size={18} tone="muted" />
      </Pressable>
    </View>
  );

  const cardStyle = {
    borderColor: it.unseen ? t.colors.lineHi : t.colors.line,
    borderRadius: t.radii.xl,
    ...(width ? { width } : null),
  };

  if (grid) {
    return (
      <Card padded={false} style={cardStyle} testID="saved-card">
        <Pressable
          accessibilityRole={href ? "link" : undefined}
          accessibilityLabel={title}
          onPress={open}
          onLongPress={() => onMore(it)}
          disabled={!href}
          // a card stretched to its row's height keeps its foot at the bottom
          style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.9 : 1 })}
        >
          {type === "product" ? (
            <View style={{ aspectRatio: 16 / 11 }}>
              <ProductPhoto
                url={photo}
                seed={str(item.id) || str(it.key)}
                category={str(item.category_code) || null}
                dim={gone}
                iconSize={26}
                style={{ width: "100%", height: "100%" }}
              />
              {price != null ? <PhotoPrice price={price} /> : null}
            </View>
          ) : null}
          <View style={{ paddingHorizontal: 12, paddingTop: 12, paddingBottom: 8 }}>{body}</View>
        </Pressable>
        {foot}
        <Ribbon color={look.color} />
      </Card>
    );
  }

  return (
    <Card padded={false} style={cardStyle} testID="saved-card">
      <Pressable
        accessibilityRole={href ? "link" : undefined}
        accessibilityLabel={title}
        onPress={open}
        onLongPress={() => onMore(it)}
        disabled={!href}
        style={({ pressed }) => ({
          flexDirection: "row",
          gap: 12,
          paddingHorizontal: 12,
          paddingTop: 12,
          paddingBottom: 8,
          backgroundColor: pressed ? t.colors.panel2 : "transparent",
        })}
      >
        {type === "product" ? (
          <ProductPhoto
            url={photo}
            seed={str(item.id) || str(it.key)}
            category={str(item.category_code) || null}
            dim={gone}
            iconSize={26}
            style={{ width: 68, height: 68, borderRadius: t.radii.tile }}
          />
        ) : (
          <View
            style={{
              width: 68,
              height: 68,
              borderRadius: t.radii.tile,
              borderWidth: 1,
              borderColor: t.colors.line,
              backgroundColor: t.colors.panel2,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name={look.icon} size={24} tone={look.color} />
          </View>
        )}
        {body}
      </Pressable>
      {foot}
      <Ribbon color={look.color} />
    </Card>
  );
}
