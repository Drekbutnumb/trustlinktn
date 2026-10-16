import { router, useLocalSearchParams, type Href } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, Share, View } from "react-native";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Button, Divider, Input, Pill, Segmented, Text } from "@/components/ui";
import { webOrigin } from "@/lib/config";
import { useAppLocale, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { productHref, ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { getReference, listProducts, type ProductRow, type Reference } from "../../catalogue/api";
import { DashboardFrame } from "../../frame/DashboardFrame";
import { useErrorText, useIsStore, useLoad } from "../../hooks";
import { stateOf } from "../../logic";
import { LoadBlock, PillRow } from "../parts";
import { ProductEditor } from "./ProductEditor";

const STATUS_FILTERS = ["all", "published", "draft", "sold_out"] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

type Names = { fr: string; ar: string; en: string };

/**
 * "Ma boutique › Produits" (drawing dashboard-desktop, tab products; the website's CatalogueScreen):
 * the catalogue as cards (two by two) or as a table, filters by state and category, a search by
 * name or hashtag, "+ Produit" at the bottom. `?product=new|<id>` opens the product window, here a
 * whole screen.
 */
export function CatalogueScreen() {
  const t = useTranslations("catalogue");
  const lang = useLocale();
  const isStore = useIsStore();
  const errorText = useErrorText();
  const params = useLocalSearchParams<{ product?: string }>();
  const editing = typeof params.product === "string" && params.product ? params.product : null;
  const [status, setStatus] = useState<StatusFilter>("all");
  const [category, setCategory] = useState("");
  const [q, setQ] = useState("");
  const [asked, setAsked] = useState("");
  const [layout, setLayout] = useState<"cards" | "table">("cards");
  const [round, setRound] = useState(0);
  const [more, setMore] = useState<{
    key: string;
    rows: ProductRow[];
    cursor: string | null;
  } | null>(null);
  const key = JSON.stringify([status, category, asked, round]);
  const reference = useLoad((signal) => getReference(signal), "", isStore);
  const page = useLoad(
    (signal) =>
      listProducts(
        {
          status: status === "all" ? undefined : status,
          category: category || undefined,
          q: asked || undefined,
        },
        signal,
      ),
    key,
    isStore,
  );
  // The categories this store sells (from the unfiltered list): the chips show only those.
  const all = useLoad((signal) => listProducts({}, signal), String(round), isStore);
  const used = useMemo(
    () => [...new Set((all.data?.items ?? []).map((r) => r.category_code))],
    [all.data],
  );
  const counts = (page.data?.counts ?? {}) as Record<string, number>;
  const extra = more && more.key === key ? more : null;
  const rows = [...(page.data?.items ?? []), ...(extra?.rows ?? [])];
  const cursor = extra ? extra.cursor : (page.data?.next_cursor ?? null);
  const ref = reference.data;

  const catName = useMemo(() => {
    const map = new Map((ref?.categories ?? []).map((c) => [c.code, c.name as Names]));
    const types = new Map((ref?.types ?? []).map((c) => [c.code, c.name as Names]));
    const pick = (n?: Names) => (n ? (n[lang as keyof Names] ?? n.fr) : "");
    return {
      category: (code: string) => pick(map.get(code)) || code,
      type: (code: string | null | undefined) => (code ? pick(types.get(code)) || code : ""),
    };
  }, [ref, lang]);

  const loadMore = async () => {
    if (!cursor) return;
    const out = await listProducts({
      status: status === "all" ? undefined : status,
      category: category || undefined,
      q: asked || undefined,
      cursor,
    }).catch(() => null);
    if (!out) return;
    setMore({ key, rows: [...(extra?.rows ?? []), ...out.items], cursor: out.next_cursor ?? null });
  };
  const open = (id: string) => router.setParams({ product: id });
  const close = () => {
    router.setParams({ product: undefined });
    setRound((n) => n + 1);
  };

  return (
    <DashboardFrame
      tab="products"
      sub="catalog"
      onRefresh={() => setRound((n) => n + 1)}
      testID="catalogue"
      footer={
        <Button
          label={t("add")}
          icon="plus"
          block
          size="lg"
          testID="new-product"
          onPress={() => open("new")}
        />
      }
    >
      <View style={{ gap: 14 }}>
        <Input
          value={q}
          onChangeText={setQ}
          onSubmitEditing={() => setAsked(q.trim())}
          onBlur={() => setAsked(q.trim())}
          placeholder={t("searchPh")}
          accessibilityLabel={t("searchPh")}
          returnKeyType="search"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <PillRow>
          {STATUS_FILTERS.map((s) => (
            <Pill
              size="lg"
              key={s}
              label={t(`status.${s}`)}
              count={counts[s] ?? 0}
              on={status === s}
              onPress={() => setStatus(s)}
            />
          ))}
        </PillRow>
        <View style={{ gap: 6 }}>
          <Text caps size={10.5} tone="muted">
            {t("categoryK")}
          </Text>
          <PillRow>
            <Pill
              size="sm"
              label={t("allCategories")}
              on={category === ""}
              onPress={() => setCategory("")}
            />
            {(ref?.categories ?? [])
              .filter((c) => used.includes(c.code) || c.code === category)
              .map((c) => (
                <Pill
                  size="sm"
                  key={c.code}
                  label={catName.category(c.code)}
                  on={category === c.code}
                  onPress={() => setCategory(category === c.code ? "" : c.code)}
                />
              ))}
          </PillRow>
        </View>
        <Segmented
          options={(["cards", "table"] as const).map((l) => ({ id: l, label: t(`layout.${l}`) }))}
          value={layout}
          onChange={setLayout}
        />

        {page.loading && !page.data ? (
          <LoadBlock loading error={null} onRetry={() => undefined} />
        ) : page.error && !page.data ? (
          <LoadBlock
            loading={false}
            error={errorText(page.error)}
            onRetry={() => void page.reload()}
          />
        ) : rows.length === 0 ? (
          <Empty onAdd={() => open("new")} />
        ) : layout === "cards" ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {rows.map((r) => (
              <ProductCard key={r.id} row={r} onOpen={open} catName={catName} />
            ))}
          </View>
        ) : (
          <Table rows={rows} onOpen={open} />
        )}
        {cursor ? (
          <Button label={t("more")} variant="secondary" block onPress={() => void loadMore()} />
        ) : null}
      </View>
      {editing && ref ? (
        <ProductEditor
          id={editing}
          reference={ref as Reference}
          onClose={close}
          onCreated={(id) => router.setParams({ product: id })}
        />
      ) : null}
    </DashboardFrame>
  );
}

function Empty({ onAdd }: { onAdd: () => void }) {
  const t = useTranslations("catalogue");
  const theme = useTheme();
  return (
    <View
      testID="catalogue-empty"
      style={{
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: theme.colors.line,
        borderRadius: theme.radii.md,
        padding: 24,
        gap: 6,
        alignItems: "center",
      }}
    >
      <Text weight={700} align="center">
        {t("empty.title")}
      </Text>
      <Text size={13.5} tone="muted" align="center">
        {t("empty.text")}
      </Text>
      <Button label={t("empty.add")} style={{ marginTop: 8 }} onPress={onAdd} />
    </View>
  );
}

/** One product of the catalogue (drawing: photo with its price tag and a state badge, the facts). */
function ProductCard({
  row,
  onOpen,
  catName,
}: {
  row: ProductRow;
  onOpen: (id: string) => void;
  catName: { category: (c: string) => string; type: (c: string | null | undefined) => string };
}) {
  const t = useTranslations("catalogue");
  const lang = useLocale();
  const theme = useTheme();
  const state = stateOf(row);
  const name = row.name || t("untitled");
  return (
    <View
      testID="catalogue-card"
      accessibilityLabel={name}
      style={{
        width: "48.5%",
        flexGrow: 1,
        maxWidth: "50%",
        borderRadius: theme.radii.lg,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.panel,
        overflow: "hidden",
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t("edit")} ${name}`}
        onPress={() => onOpen(row.id)}
      >
        <ProductPhoto
          url={row.photo?.thumb_url ?? row.photo?.url}
          seed={row.id + 0}
          category={null}
          width="100%"
          height={150}
          iconSize={43}
          radius={0}
          dim={state === "soldOut"}
        />
        {state !== "published" ? (
          <View
            style={{
              position: "absolute",
              top: 8,
              end: 8,
              borderRadius: theme.radii.xs,
              backgroundColor: theme.colors.mask,
              opacity: 0.72,
              paddingHorizontal: 7,
              paddingVertical: 2,
            }}
          >
            <Text caps size={10} weight={700} tone="onPhoto">
              {t(`states.${state}`)}
            </Text>
          </View>
        ) : null}
        {row.price ? (
          <View style={{ position: "absolute", bottom: 8, start: 8 }}>
            <PriceTag amount={formatDinars(row.promo_price ?? row.price, lang)} unit={t("dt")} />
          </View>
        ) : null}
      </Pressable>
      <View style={{ padding: 10, gap: 3 }}>
        <Text weight={700} size={14} numberOfLines={1}>
          {name}
        </Text>
        <Text size={12} tone="muted" numberOfLines={1}>
          {catName.category(row.category_code)}
          {row.type_code ? ` · ${catName.type(row.type_code)}` : ""}
        </Text>
        {row.hashtags.length > 0 ? (
          <Text face="mono" size={11.5} tone="warnText" numberOfLines={1}>
            {row.hashtags.map((h) => `#${h}`).join(" ")}
          </Text>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text size={12} tone="muted" style={{ flex: 1 }} numberOfLines={1}>
            {t("stock", { n: row.stock_total })}
          </Text>
          <Text face="mono" size={12} tone="muted">
            {row.completeness} %
          </Text>
        </View>
      </View>
      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: theme.colors.line2,
          flexDirection: "row",
          flexWrap: "wrap",
        }}
      >
        <CardAction label={t("edit")} onPress={() => onOpen(row.id)} />
        {row.status === "published" ? (
          <>
            <CardAction
              label={t("share")}
              onPress={() =>
                void Share.share({
                  message: `${row.name}\n${webOrigin()}${productHref(row.id)}`,
                  url: `${webOrigin()}${productHref(row.id)}`,
                })
              }
            />
            <CardAction
              label={t("shareCommunity")}
              testID="share-community"
              onPress={() => router.push(`${ROUTES.home}?feed=community&share=${row.id}` as Href)}
            />
          </>
        ) : null}
      </View>
    </View>
  );
}

function CardAction({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => ({
        minHeight: 40,
        paddingHorizontal: 10,
        justifyContent: "center",
        backgroundColor: pressed ? theme.colors.panel2 : "transparent",
      })}
    >
      <Text size={12.5} weight={700} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** "Tableau": one line per product with its state, price, stock and how complete its sheet is. */
function Table({ rows, onOpen }: { rows: ProductRow[]; onOpen: (id: string) => void }) {
  const t = useTranslations("catalogue");
  const lang = useLocale();
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const end = rtl ? "left" : "right";
  return (
    <View
      style={{
        borderWidth: 1,
        borderColor: theme.colors.line,
        borderRadius: theme.radii.lg,
        backgroundColor: theme.colors.panel,
      }}
    >
      <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 12, paddingVertical: 8 }}>
        <Text caps size={10} tone="muted" style={{ flex: 1 }}>
          {t("table.name")}
        </Text>
        <Text caps size={10} tone="muted" style={{ width: 70 }} align={end}>
          {t("table.price")}
        </Text>
        <Text caps size={10} tone="muted" style={{ width: 44 }} align={end}>
          {t("table.stock")}
        </Text>
        <Text caps size={10} tone="muted" style={{ width: 44 }} align={end}>
          {t("table.complete")}
        </Text>
      </View>
      {rows.map((r) => (
        <View key={r.id}>
          <Divider />
          <Pressable
            accessibilityRole="button"
            onPress={() => onOpen(r.id)}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 12,
              paddingVertical: 10,
              minHeight: 52,
              backgroundColor: pressed ? theme.colors.panel2 : "transparent",
            })}
          >
            <View style={{ flex: 1, gap: 1 }}>
              <Text weight={700} size={13.5} numberOfLines={1}>
                {r.name || t("untitled")}
              </Text>
              <Text size={12} tone="muted">
                {t(`states.${stateOf(r)}`)}
              </Text>
            </View>
            <Text face="mono" size={12.5} style={{ width: 70 }} align={end} numberOfLines={1}>
              {r.price ? `${formatDinars(r.promo_price ?? r.price, lang)}` : "—"}
            </Text>
            <Text face="mono" size={12.5} style={{ width: 44 }} align={end}>
              {r.stock_total}
            </Text>
            <Text face="mono" size={12.5} style={{ width: 44 }} align={end}>
              {r.completeness}%
            </Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}
