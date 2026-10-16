import { router, type Href } from "expo-router";
import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { Pressable, ScrollView, View, type TextInput } from "react-native";

import { Button, Icon, Pill, SearchField, Sheet, Text } from "@/components/ui";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { dashboardHref, ROUTES } from "@/lib/routes";
import { useTheme, type ThemeColors } from "@/theme";

import { usePhoneChoice } from "../../hooks";
import {
  columnsOf,
  isFiltered,
  isMonth,
  list,
  monthDate,
  num,
  productIds,
  rowsOf,
  str,
  timelineWord,
  tintTokens,
  type Any,
} from "../../logic";
import { productAlerts, recordStoreViews, storeProducts } from "../../store/api";
import {
  CARD_SIZES,
  PRICE_BANDS,
  PRODUCT_VIEWS,
  PRODUCTS_PAGE,
  SIZE_KEY,
  SORTS,
  VIEW_KEY,
  type CardSize,
  type Layout,
  type ProductView,
  type Sort,
} from "../../store/data";
import { usePages, type ListPage } from "../../store/hooks";
import { bandQuery, byMonth, choiceOf, label } from "../../store/rules";
import { EmptyLine } from "../bits";
import { ProductCard, type CardSize as CardLook } from "../ProductCard";
import { More, Seg } from "./parts";

type ProductsPage = ListPage<Any> & { groups?: Any[] | null; categories?: Any[] };
const VIEW_KEYS = PRODUCT_VIEWS.map((v) => v.key);

/**
 * "Produits" (drawing store-desktop) on the phone: search inside the store, the categories, "En
 * stock", the neutral sorts (a sheet), and four ways to show them, the reader's choice kept on this
 * phone: Grille (two sizes of cards), Fil (by the month they went online), Liste, Lookbook. The
 * "Catalogue" layout adds the price bands under the categories (the website's rail). "Voir plus"
 * goes on; the month line stays under the newest first. Its owner sees "Ajouter un produit" and,
 * under each card, who waits for it, "Modifier" and "Publier".
 */
export function ProductsTab({
  page,
  q,
  onQ,
  searchRef,
  owner,
  layout,
  refreshKey,
}: {
  page: Any;
  q: string;
  onQ: (q: string) => void;
  searchRef: RefObject<TextInput | null>;
  owner: boolean;
  layout: Layout;
  refreshKey: number;
}) {
  const tStore = useTranslations("store");
  const t = useTranslations("store.products");
  const tv = useTranslations("store.view");
  const tClose = useTranslations("common.actions");
  const locale = useLocale();
  const format = useFormatter();
  const theme = useTheme();
  const slug = str(page.slug);
  const name = str(page.name);
  const [sort, setSort] = useState<Sort>("new");
  const [sorting, setSorting] = useState(false);
  const [category, setCategory] = useState<string | null>(null);
  const [inStock, setInStock] = useState(false);
  const [band, setBand] = useState<string | null>(null);
  const [view, setView] = usePhoneChoice<ProductView>(VIEW_KEY, (s) =>
    choiceOf(s, VIEW_KEYS, "grid"),
  );
  const [size, setSize] = usePhoneChoice<CardSize>(SIZE_KEY, (s) =>
    choiceOf(s, CARD_SIZES, "large"),
  );
  const catalogue = layout === "catalogue";
  // "Fil" is the products by the month they went online: newest first, always
  const order: Sort = view === "time" ? "new" : sort;
  const pages = usePages<Any, ProductsPage>(
    (cursor, signal) =>
      storeProducts(
        slug,
        {
          q,
          category,
          sort: order,
          group: "month",
          in_stock: inStock,
          ...bandQuery(band),
          cursor,
          limit: PRODUCTS_PAGE,
        },
        signal,
      ) as unknown as Promise<ProductsPage>,
    JSON.stringify([slug, q, category, order, inStock, band, refreshKey]),
    { delay: q ? 250 : 0, onPage: (d) => recordStoreViews(productIds(d)) },
  );
  const first = pages.first;
  const items = pages.items;
  const groups = list(first?.groups);
  const cats = list(first?.categories);
  const names = Object.fromEntries(cats.map((c) => [str(c.code), c.name]));
  const filtered = isFiltered(q, category, inStock, band);
  const reset = () => {
    setCategory(null);
    setInStock(false);
    setBand(null);
    onQ("");
  };
  const tools = owner ? (it: Any) => <OwnerProductTools product={it} /> : undefined;
  const monthName = (m: string) =>
    isMonth(m) ? format.dateTime(monthDate(m), { month: "long", year: "numeric" }) : tv("undated");

  const cols = columnsOf(view, size);
  // the lookbook's tall photos in both sizes (as on the website); three a row take the small card
  const look: CardLook = view === "look" ? "look" : cols >= 3 ? "sm" : "md";
  let body;
  if (first && items.length === 0 && !owner) {
    body = (
      <View style={{ gap: 10 }}>
        <EmptyLine text={t(filtered ? "noMatch" : "none")} />
        {filtered ? (
          <Button label={tv("showAll")} variant="outline" size="sm" onPress={reset} />
        ) : null}
      </View>
    );
  } else if (view === "time") {
    body = (
      <View style={{ gap: 20 }} testID="store-products-time">
        {owner ? <AddTile wide /> : null}
        {byMonth(items as { published_at?: string | null }[]).map((g) => {
          const n = num(groups.find((x) => str(x.month) === g.month)?.count) || g.items.length;
          return (
            <View key={g.month} style={{ gap: 10 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Text caps size={10.5} weight={600}>
                  {monthName(g.month)}
                </Text>
                <View style={{ flex: 1, height: 1, backgroundColor: theme.colors.line }} />
                <Text face="mono" size={11} tone="faint">
                  {tv("count", { n })}
                </Text>
              </View>
              <View
                style={{
                  gap: 14,
                  paddingStart: 16,
                  borderStartWidth: 2,
                  borderStartColor: theme.colors.line,
                }}
              >
                {(g.items as Any[]).map((it) => (
                  <TimeItem
                    key={str(it.id)}
                    it={it}
                    names={names}
                    tint={tintTokens(page.tint_code).deep}
                    tools={tools?.(it)}
                  />
                ))}
              </View>
            </View>
          );
        })}
      </View>
    );
  } else if (view === "list") {
    body = (
      <View style={{ gap: 8 }} testID="store-products-list">
        {owner ? <AddTile wide /> : null}
        {items.map((it) => (
          <ProductCard key={str(it.id)} names={names} p={it} size="row" actions={tools?.(it)} />
        ))}
      </View>
    );
  } else {
    // owner: the first tile adds a product (drawing store-desktop, owner view)
    const tiles: (Any | "add")[] = [...(owner ? (["add"] as const) : []), ...items];
    body = (
      <View
        style={{ gap: cols >= 3 ? 8 : 12 }}
        testID={view === "look" ? "store-products-look" : "store-products-grid"}
      >
        {rowsOf(tiles, cols).map((row, i) => (
          <View key={i} style={{ flexDirection: "row", gap: cols >= 3 ? 8 : 12 }}>
            {row.map((it) =>
              it === "add" ? (
                <AddTile key="add" small={cols >= 3} />
              ) : (
                <ProductCard
                  key={str(it.id)}
                  names={names}
                  p={it}
                  size={look}
                  actions={tools?.(it)}
                  style={{ flex: 1 }}
                />
              ),
            )}
            {Array.from({ length: cols - row.length }).map((_, k) => (
              <View key={`pad${k}`} style={{ flex: 1 }} />
            ))}
          </View>
        ))}
      </View>
    );
  }

  return (
    <View style={{ gap: 12 }} testID="store-products">
      <SearchField
        ref={searchRef}
        testID="store-search"
        value={q}
        onChangeText={onQ}
        placeholder={tStore("searchIn", { name })}
        clearLabel={tv("clearQ")}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
        accessibilityLabel={catalogue ? tv("rail.categories") : undefined}
      >
        <Pill label={t("allCategories")} on={!category} onPress={() => setCategory(null)} />
        {cats.map((c) => (
          <Pill
            key={str(c.code)}
            label={label(c.name, locale)}
            count={num(c.count)}
            on={category === str(c.code)}
            onPress={() => setCategory(str(c.code))}
          />
        ))}
      </ScrollView>
      {catalogue ? (
        // the Catalogue's rail on the phone: the price bands under the categories
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, alignItems: "center" }}
          testID="store-rail"
          accessibilityLabel={tv("rail.prices")}
        >
          <Text caps size={10.5} tone="muted">
            {tv("rail.prices")}
          </Text>
          {PRICE_BANDS.map((b) => (
            <Pill
              key={b.key}
              label={tv(`bands.${b.key}`)}
              on={band === b.key}
              onPress={() => setBand(band === b.key ? null : b.key)}
            />
          ))}
        </ScrollView>
      ) : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <Pill
          testID="store-in-stock"
          label={tv("inStock")}
          on={inStock}
          onPress={() => setInStock((x) => !x)}
        />
        {view === "time" ? null : (
          <Button
            variant="outline"
            size="sm"
            icon="sliders"
            iconEnd="chevronDown"
            label={t(`sorts.${sort}`)}
            accessibilityLabel={t("sortAria")}
            haptic={false}
            onPress={() => setSorting(true)}
          />
        )}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <Seg
          testID="store-view"
          label={tv("aria")}
          options={PRODUCT_VIEWS.map((v) => ({
            key: v.key,
            icon: v.icon,
            label: tv(`views.${v.key}`),
          }))}
          value={view}
          onChange={setView}
        />
        {view === "grid" || view === "look" ? (
          <Seg
            testID="store-size"
            label={tv("sizeAria")}
            options={CARD_SIZES.map((k) => ({ key: k, label: tv(`sizes.${k}`) }))}
            value={size}
            onChange={setSize}
          />
        ) : null}
      </View>

      {body}
      <More pagination={pages.pagination} testID="store-products-more" />

      {order === "new" && view !== "time" && groups.length > 1 ? (
        <View
          accessibilityLabel={t("timeline")}
          style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}
        >
          {groups.map((g) => (
            <Text key={str(g.month)} face="mono" size={11.5} tone="muted">
              {format.dateTime(monthDate(str(g.month)), { month: "short", year: "numeric" })} ·{" "}
              {num(g.count)}
            </Text>
          ))}
        </View>
      ) : null}

      <Sheet open={sorting} onClose={() => setSorting(false)} title={t("sortAria")}>
        <View>
          {SORTS.map((s) => (
            <Pressable
              key={s}
              accessibilityRole="radio"
              aria-checked={sort === s}
              onPress={() => {
                setSort(s);
                setSorting(false);
              }}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                minHeight: 50,
                paddingHorizontal: 4,
                borderBottomWidth: 1,
                borderBottomColor: theme.colors.line2,
                backgroundColor: pressed ? theme.colors.panel2 : "transparent",
              })}
            >
              <Text size={15} weight={sort === s ? 700 : 500} style={{ flex: 1 }}>
                {t(`sorts.${s}`)}
              </Text>
              {sort === s ? <Icon name="check" size={17} tone="green" /> : null}
            </Pressable>
          ))}
        </View>
        <Button
          label={tClose("close")}
          variant="subtle"
          block
          onPress={() => setSorting(false)}
          haptic={false}
        />
      </Sheet>
    </View>
  );
}

/** One product of "Fil": a dot on the line, what happened and when, then the card. */
function TimeItem({
  it,
  names,
  tint,
  tools,
}: {
  it: Any;
  names: Record<string, unknown>;
  tint: keyof ThemeColors;
  tools?: ReactNode;
}) {
  const tv = useTranslations("store.view");
  const format = useFormatter();
  const theme = useTheme();
  const word = timelineWord(it);
  const at = str(it.published_at);
  return (
    <View style={{ gap: 6 }}>
      <View
        aria-hidden
        style={{
          position: "absolute",
          start: -24,
          top: 3,
          width: 14,
          height: 14,
          borderRadius: 7,
          borderWidth: 2,
          borderColor: theme.colors.bg,
          backgroundColor: theme.colors[tint] ?? theme.colors.lineHi,
        }}
      />
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <Text
          caps
          size={10.5}
          weight={700}
          tone={word === "priceDrop" ? "warnText" : word === "soldOut" ? "faint" : "text"}
        >
          {tv(word)}
        </Text>
        {at ? (
          <Text size={12} tone="muted">
            {format.dateTime(new Date(at), { dateStyle: "medium" })}
          </Text>
        ) : null}
      </View>
      <ProductCard names={names} p={it} size="wide" actions={tools} />
    </View>
  );
}

/** Drawing store-desktop, owner view: a tile adds a product (the product window in Ma boutique). */
function AddTile({ wide, small }: { wide?: boolean; small?: boolean }) {
  const t = useTranslations("store.products");
  const theme = useTheme();
  return (
    <Pressable
      testID="store-add-product"
      accessibilityRole="link"
      onPress={() => router.push(`${dashboardHref("products")}?product=new` as Href)}
      style={({ pressed }) => ({
        flex: wide ? undefined : 1,
        minHeight: wide ? 120 : small ? 160 : 220,
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        padding: small ? 8 : 14,
        borderRadius: theme.radii.lg,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: theme.colors.lineHi,
        backgroundColor: pressed ? theme.colors.panel2 : "transparent",
      })}
    >
      <View
        style={{
          width: small ? 38 : 46,
          height: small ? 38 : 46,
          borderRadius: theme.radii.strip,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: theme.colors.panel2,
        }}
      >
        <Icon name="plus" size={20} strokeWidth={2.4} />
      </View>
      <Text size={small ? 12.5 : 14} weight={700} align="center">
        {t("add")}
      </Text>
      {small ? null : (
        <Text size={12} tone="muted" align="center">
          {t("addSub")}
        </Text>
      )}
    </Pressable>
  );
}

/**
 * Under each of the owner's cards (drawing store-desktop, owner view): how many buyers wait for
 * it to come back ("Me prévenir quand il revient": a count, never who), "Modifier" (its product
 * window in Ma boutique) and "Publier" (the store's post, in a category community).
 */
function OwnerProductTools({ product }: { product: Any }) {
  const t = useTranslations("store.owner");
  const theme = useTheme();
  const id = str(product.id);
  const [waiting, setWaiting] = useState<number | null>(null);
  useEffect(() => {
    const c = new AbortController();
    productAlerts(id, c.signal).then(
      (r) => setWaiting(r.total),
      () => undefined,
    );
    return () => c.abort();
  }, [id]);
  const tool = (icon: "pencil" | "share", text: string, href: string) => (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push(href as Href)}
      hitSlop={6}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        height: 34,
        paddingHorizontal: 9,
        borderRadius: theme.radii.sm,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: pressed ? theme.colors.panel2 : "transparent",
      })}
    >
      <Icon name={icon} size={12} />
      <Text size={11.5} weight={700} numberOfLines={1}>
        {text}
      </Text>
    </Pressable>
  );
  return (
    <>
      {waiting ? (
        <View
          testID="store-product-waiting"
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            height: 28,
            paddingHorizontal: 8,
            borderRadius: theme.radii.sm,
            borderWidth: 1,
            borderColor: theme.colors.warnText,
          }}
        >
          <Icon name="bell" size={12} tone="warnText" />
          <Text size={11.5} weight={700} tone="warnText" numberOfLines={1}>
            {t("waiting", { n: waiting })}
          </Text>
        </View>
      ) : null}
      {tool("pencil", t("edit"), `${dashboardHref("products")}?product=${encodeURIComponent(id)}`)}
      {tool(
        "share",
        t("publish"),
        `${ROUTES.home}?feed=community&compose=store&product=${encodeURIComponent(id)}`,
      )}
    </>
  );
}
