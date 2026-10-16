/**
 * The small pieces of the saved page (drawing saved-desktop), on the phone: the kind's bookmark
 * ribbon, the price on the photo, the two price bars, the news chips, the kind tabs, the strip
 * "Depuis votre dernière visite", the lists with their photo stacks and the grid / list switch.
 * The product photo, the search field and the header come from the kit and the brand pieces.
 */
import { useRef } from "react";
import { Pressable, ScrollView, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { ProductPhoto } from "@/components/brand";
import { Icon, Kicker, Label, OutlineChip, Text, tick, type IconName } from "@/components/ui";
import { formatDinars } from "@/lib/money";
import { useAppLocale, useLocale, useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { KINDS } from "../web/data";
import type { SavedKind } from "../web/api";
import {
  barHeight,
  deltaText,
  SINCE_CHIPS,
  type Bars,
  type Layout,
  type NewsTone,
  type Since,
} from "../logic";

/* ---------------------------------------------------------------- ribbon */

/** The kind's bookmark ribbon in the card's top corner (the website's clip-path, drawn). */
export function Ribbon({ color }: { color: keyof ThemeColors }) {
  const t = useTheme();
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: -1, end: 14, zIndex: 2 }}>
      <Svg width={22} height={30} viewBox="0 0 26 36">
        <Path d="M0 0H26V36L13 26.6L0 36Z" fill={t.colors[color]} />
      </Svg>
    </View>
  );
}

/** The kind's mono label with its icon, in the kind's colour ("PRODUIT", "LITIGE"...). */
export function KindKicker({
  icon,
  color,
  label,
}: {
  /** None when a tile beside it already shows the kind's icon. */
  icon?: IconName;
  color: keyof ThemeColors;
  label: string;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingEnd: 30 }}>
      {icon ? <Icon name={icon} size={12} tone={color} /> : null}
      <Kicker tone={color} numberOfLines={1}>
        {label}
      </Kicker>
    </View>
  );
}

/* ---------------------------------------------------------------- price */

/**
 * The saved page's price on the photo (the website's saved card, drawing saved-desktop): paper with
 * an arrow end at the photo's edge. Not the brand PriceTag: the saved page draws its own.
 */
export function PhotoPrice({ price }: { price: string | number }) {
  const t = useTheme();
  const tDt = useTranslations("saved");
  const locale = useLocale();
  const { rtl } = useAppLocale();
  return (
    <View style={{ position: "absolute", start: 0, bottom: 10, flexDirection: "row", height: 30 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "baseline",
          gap: 3,
          paddingStart: 10,
          paddingEnd: 2,
          backgroundColor: t.colors.paper,
          justifyContent: "center",
          paddingTop: 5,
        }}
      >
        <Text face="mono" weight={700} size={15}>
          {formatDinars(price, locale)}
        </Text>
        <Text face="mono" weight={700} size={10.5}>
          {tDt("dt")}
        </Text>
      </View>
      <Svg width={11} height={30} viewBox="0 0 11 30">
        <Path d={rtl ? "M11 0L0 15L11 30Z" : "M0 0L11 15L0 30Z"} fill={t.colors.paper} />
      </Svg>
    </View>
  );
}

/** Her price when she saved it against today's: two bars, the change, "depuis que vous avez enregistré". */
export function PriceBars({ bars, compact = false }: { bars: Bars; compact?: boolean }) {
  const t = useTheme();
  const tr = useTranslations("saved");
  const locale = useLocale();
  const nowTone: keyof ThemeColors =
    bars.delta < 0 ? "green" : bars.delta > 0 ? "warnText" : "text";
  const chipTone: keyof ThemeColors =
    bars.delta < 0 ? "green" : bars.delta > 0 ? "warnText" : "muted";
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ flexDirection: "row", alignItems: "flex-end", gap: 3, height: 22 }}
      >
        {[bars.atSave, bars.now].map((v, i) => (
          <View
            key={i}
            style={{
              width: 7,
              height: `${barHeight(v, bars.top)}%`,
              borderRadius: t.radii.xs,
              backgroundColor: i === 0 ? t.colors.lineHi : t.colors[nowTone],
            }}
          />
        ))}
      </View>
      <OutlineChip tone={chipTone} label={deltaText(bars, (k, v) => tr(k, v), locale)} />
      {compact ? null : (
        <Text size={11.5} tone="faint" numberOfLines={1} style={{ flexShrink: 1 }}>
          {tr("changes.sinceSaved")}
        </Text>
      )}
    </View>
  );
}

/* ---------------------------------------------------------------- chips */

const NEWS_TONE: Record<NewsTone, keyof ThemeColors> = {
  green: "green",
  blue: "blue",
  muted: "muted",
};

/** What moved on a saved thing, one chip a fact. */
export function NewsChips({ news }: { news: { tone: NewsTone; text: string }[] }) {
  if (!news.length) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
      {news.map((n) => (
        <OutlineChip key={n.text} label={n.text} tone={NEWS_TONE[n.tone]} dot />
      ))}
    </View>
  );
}

/**
 * An alert on a card, underlined when on (the website's tool button): a product's price alert
 * ("🔔 prix"), a saved search's "Alerte nouveautés".
 */
export function AlertToggle({
  on,
  onPress,
  label,
  a11y,
  testID,
}: {
  on: boolean;
  onPress: () => void;
  label: string;
  /** Its spoken name (a product's: "Me prévenir si le prix baisse"). */
  a11y?: string;
  testID?: string;
}) {
  const t = useTheme();
  const tr = useTranslations("app.saved");
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      aria-checked={on}
      accessibilityLabel={a11y ?? tr("priceAlert")}
      onPress={() => {
        tick();
        onPress();
      }}
      hitSlop={8}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        height: 30,
        paddingHorizontal: 9,
        borderRadius: t.radii.pill,
        borderWidth: 1,
        borderColor: on ? t.colors.lineHi : t.colors.line,
        borderBottomWidth: on ? 2 : 1,
        borderBottomColor: on ? t.colors.stepReview : t.colors.line,
        backgroundColor: pressed ? t.colors.panel2 : "transparent",
      })}
    >
      <Icon name="bell" size={12} tone={on ? "text" : "muted"} />
      <Text size={12} weight={700} tone={on ? "text" : "muted"}>
        {label}
      </Text>
    </Pressable>
  );
}

/* ---------------------------------------------------------------- since the last visit */

/** "Depuis votre dernière visite": what moved, and taking off what is no longer for sale. */
export function SinceStrip({
  since,
  onRemoveGone,
  busy,
}: {
  since: Since;
  onRemoveGone: () => void;
  busy: boolean;
}) {
  const t = useTheme();
  const tr = useTranslations("saved");
  const chips = SINCE_CHIPS.filter((c) => since[c.k] > 0);
  return (
    <View
      testID="since-last-visit"
      style={{
        overflow: "hidden",
        gap: 10,
        paddingVertical: 12,
        paddingStart: 16,
        paddingEnd: 12,
        borderRadius: t.radii.lg,
        borderWidth: 1,
        borderColor: t.colors.lineHi,
        backgroundColor: t.colors.panel,
      }}
    >
      {/* the dashed bar of the drawing (".sp-since::before") */}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          start: 0,
          width: 4,
          overflow: "hidden",
          gap: 5,
        }}
      >
        {Array.from({ length: 24 }, (_, i) => (
          <View key={i} style={{ height: 9, backgroundColor: t.colors.stepReview }} />
        ))}
      </View>
      <Text caps size={10.5} weight={700}>
        {tr("since.k")}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        {chips.map((c) => (
          <View
            key={c.k}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              height: 32,
              paddingHorizontal: 12,
              borderRadius: t.radii.pill,
              borderWidth: 1,
              borderColor: t.colors.line,
            }}
          >
            <View
              style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: t.colors[c.dot] }}
            />
            <Text size={12.5} weight={700} tone="muted">
              {tr(`since.${c.k}`, { n: since[c.k] })}
            </Text>
          </View>
        ))}
        {since.changed ? null : (
          <Text size={12.5} tone="muted">
            {tr("since.none")}
          </Text>
        )}
      </View>
      {since.gone ? (
        <Pressable
          testID="remove-gone"
          accessibilityRole="button"
          disabled={busy}
          onPress={onRemoveGone}
          style={({ pressed }) => ({
            alignSelf: "flex-start",
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            minHeight: 44,
            paddingHorizontal: 12,
            borderRadius: t.radii.pill,
            borderWidth: 1,
            borderColor: pressed ? t.colors.lineHi : t.colors.line,
            opacity: busy ? 0.5 : 1,
          })}
        >
          <Icon name="close" size={13} tone="muted" />
          <Text size={12.5} weight={700} tone="muted">
            {tr("since.removeGone")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/* ---------------------------------------------------------------- kind tabs */

/** The kinds of saved things, each with its count, underlined when chosen (the website's tabs). */
export function KindTabs({
  value,
  counts,
  onChange,
}: {
  value: SavedKind;
  counts: Record<string, unknown>;
  onChange: (k: SavedKind) => void;
}) {
  const t = useTheme();
  const tr = useTranslations("saved");
  const scroller = useRef<ScrollView>(null);
  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: t.colors.line, marginHorizontal: -16 }}>
      <ScrollView
        ref={scroller}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 12 }}
        accessibilityRole="tablist"
        accessibilityLabel={tr("tabsAria")}
      >
        {KINDS.map((k) => {
          const on = value === k;
          return (
            <Pressable
              key={k}
              testID={`saved-tab-${k}`}
              accessibilityRole="tab"
              aria-selected={on}
              onPress={() => {
                if (!on) tick();
                onChange(k);
              }}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 7,
                height: 46,
                paddingHorizontal: 11,
              }}
            >
              <Text face="display" weight={700} size={15} tone={on ? "text" : "muted"}>
                {tr(`kinds.${k}`)}
              </Text>
              <View
                style={{
                  height: 18,
                  minWidth: 18,
                  paddingHorizontal: 6,
                  borderRadius: t.radii.pill,
                  backgroundColor: t.colors.panel2,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text face="mono" size={10.5} weight={600} tone="muted" lineHeight={14}>
                  {String(Number(counts[k] ?? 0) || 0)}
                </Text>
              </View>
              {on ? (
                <View
                  style={{
                    position: "absolute",
                    start: 8,
                    end: 8,
                    bottom: -1,
                    height: 3,
                    borderTopLeftRadius: t.radii.bar,
                    borderTopRightRadius: t.radii.bar,
                    backgroundColor: t.colors.stepReview,
                  }}
                />
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/* ---------------------------------------------------------------- lists */

export interface ListChip {
  id: string | null;
  name: string;
  count: number;
  swatches: { seed: string; url: string | null; category: string | null }[];
}

/**
 * "Vos listes": "Tout" and her lists, each with its first products' photos; "+ Nouvelle liste".
 * A list is managed (renamed, deleted) by a long press, or the "…" next to the list chosen.
 */
export function ListsRow({
  chips,
  value,
  onChange,
  onNew,
  onManage,
}: {
  chips: ListChip[];
  value: string | null;
  onChange: (id: string | null) => void;
  onNew: () => void;
  onManage: (list: { id: string; name: string }) => void;
}) {
  const t = useTheme();
  const tr = useTranslations("saved");
  const th = useTranslations("saved.holes.lists");
  return (
    <View style={{ gap: 6 }}>
      <Label>{tr("lists.k")}</Label>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -16 }}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
        accessibilityLabel={tr("lists.k")}
      >
        {chips.map((l) => {
          const on = value === l.id;
          const id = l.id;
          return (
            <View key={id ?? "all"} style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
              <Pressable
                testID={id ? "saved-list" : undefined}
                accessibilityRole="button"
                aria-selected={on}
                accessibilityHint={id ? th("manage", { name: l.name }) : undefined}
                onPress={() => {
                  if (!on) tick();
                  onChange(l.id);
                }}
                onLongPress={id ? () => onManage({ id, name: l.name }) : undefined}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 9,
                  minHeight: 48,
                  paddingStart: 8,
                  paddingEnd: 12,
                  borderRadius: t.radii.strip,
                  borderWidth: 1,
                  borderColor: on ? t.colors.lineHi : t.colors.line,
                  backgroundColor: on ? t.colors.panel2 : pressed ? t.colors.panel : "transparent",
                })}
              >
                <Swatches items={l.swatches} />
                <Text
                  size={14}
                  weight={on ? 700 : 600}
                  tone={on ? "text" : "muted"}
                  numberOfLines={1}
                  style={{ maxWidth: 150 }}
                >
                  {l.name}
                </Text>
                <Text face="mono" size={11} tone="faint">
                  {String(l.count)}
                </Text>
              </Pressable>
              {on && id ? (
                <Pressable
                  testID="saved-list-manage"
                  accessibilityRole="button"
                  accessibilityLabel={th("manage", { name: l.name })}
                  onPress={() => onManage({ id, name: l.name })}
                  style={({ pressed }) => ({
                    width: 44,
                    height: 48,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: t.radii.md,
                    backgroundColor: pressed ? t.colors.panel2 : "transparent",
                  })}
                >
                  <Icon name="more" size={16} tone="muted" />
                </Pressable>
              ) : null}
            </View>
          );
        })}
        <Pressable
          accessibilityRole="button"
          onPress={onNew}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            minHeight: 48,
            paddingHorizontal: 12,
            borderRadius: t.radii.strip,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: t.colors.lineHi,
            backgroundColor: pressed ? t.colors.panel2 : "transparent",
          })}
        >
          <Icon name="plus" size={14} tone="muted" />
          <Text size={13} weight={600} tone="muted">
            {tr("lists.new")}
          </Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

/** Up to three product photos stacked (or one empty block), like the website's list rows. */
function Swatches({ items }: { items: ListChip["swatches"] }) {
  const t = useTheme();
  const ring = { borderWidth: 2, borderColor: t.colors.bg, borderRadius: t.radii.xs } as const;
  return (
    <View style={{ width: items.length ? 26 + (items.length - 1) * 10 : 26, height: 32 }}>
      {items.length ? (
        items.map((s, i) => (
          <View
            key={`${s.seed}-${i}`}
            style={{
              position: "absolute",
              top: 0,
              start: i * 10,
              zIndex: 3 - i,
              ...ring,
              overflow: "hidden",
            }}
          >
            <ProductPhoto
              url={s.url}
              seed={s.seed}
              category={s.category}
              iconSize={26}
              style={{ width: 22, height: 28 }}
            />
          </View>
        ))
      ) : (
        <View
          style={{
            position: "absolute",
            top: 0,
            start: 0,
            width: 26,
            height: 32,
            backgroundColor: t.colors.panel2,
            ...ring,
          }}
        />
      )}
    </View>
  );
}

/* ---------------------------------------------------------------- search, layout */

/** "Grille" or one per line, remembered on this phone. */
export function LayoutSwitch({
  value,
  onChange,
}: {
  value: Layout;
  onChange: (l: Layout) => void;
}) {
  const t = useTheme();
  const tr = useTranslations("saved");
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={tr("layoutAria")}
      style={{
        flexDirection: "row",
        gap: 2,
        padding: 3,
        borderRadius: t.radii.tile,
        borderWidth: 1,
        borderColor: t.colors.line,
        backgroundColor: t.colors.input,
      }}
    >
      {(["grid", "list"] as const).map((l) => {
        const on = value === l;
        return (
          <Pressable
            key={l}
            testID={`saved-layout-${l}`}
            accessibilityRole="radio"
            aria-selected={on}
            accessibilityLabel={tr(`layout.${l}`)}
            onPress={() => {
              if (!on) tick();
              onChange(l);
            }}
            // 44 wide; 38 tall inside the group's 3 px padding, which the hit slop covers (44)
            hitSlop={{ top: 3, bottom: 3 }}
            style={{
              width: 44,
              height: 38,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: t.radii.md,
              borderWidth: on ? 1 : 0,
              borderColor: t.colors.line,
              backgroundColor: on ? t.colors.paper : "transparent",
            }}
          >
            <Icon name={l === "grid" ? "grid" : "list"} size={16} tone={on ? "text" : "muted"} />
          </Pressable>
        );
      })}
    </View>
  );
}
