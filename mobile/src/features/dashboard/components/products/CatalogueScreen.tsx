import { router, useLocalSearchParams, type Href } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, Share, View } from "react-native";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Button, Divider, Icon, Input, Pill, Presence, Segmented, Text } from "@/components/ui";
import { useGuideAnchor } from "@/features/guide";
import { webOrigin } from "@/lib/config";
import { useAppLocale, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { productHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  createProductWith,
  getProduct,
  getReference,
  limitOf,
  listProducts,
  patchProduct,
  pause,
  publish,
  putVariants,
  removeProduct,
  type ProductRow,
  type Reference,
} from "../../catalogue/api";
import {
  BULK_ACTIONS,
  copyOf,
  cutPrice,
  emptyCells,
  planOf,
  PRICE_CUT,
  type BulkAction,
} from "../../catalogue/tools";
import { DashboardFrame } from "../../frame/DashboardFrame";
import { useErrorText, useIsStore, useLoad } from "../../hooks";
import { bulkReport, prefillFromParams, shareInCommunityHref, stateOf, toggled } from "../../logic";
import { CheckBox, LoadBlock, PillRow } from "../parts";
import { OriginalsBlock } from "./OriginalsBlock";
import { ProductActions, type RowActionsHandlers } from "./ProductActions";
import { ProductEditor } from "./ProductEditor";

const STATUS_FILTERS = ["all", "published", "draft", "sold_out"] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

type Names = { fr: string; ar: string; en: string };

/**
 * "Ma boutique › Produits" (drawing dashboard-desktop, tab products; the website's CatalogueScreen):
 * the catalogue as cards (two by two) or as a table, filters by state and category, a search by
 * name or hashtag, "+ Produit" at the bottom. Each product can be ticked: the bottom then holds the
 * bulk bar (Prix −10 %, Publier, Mettre en pause). Its "⋯" opens its actions (Dupliquer, the switch
 * "en vente", Supprimer asked first). Under the list, the store's original photos.
 * `?product=new|<id>` opens the product window, here a whole screen (`&name=&tags=` fill a new one:
 * "Créer ce produit" of the Marché tab).
 */
export function CatalogueScreen() {
  const t = useTranslations("catalogue");
  const tl = useTranslations("catalogue.list");
  const lang = useLocale();
  const isStore = useIsStore();
  const errorText = useErrorText();
  // the guide "Premiers pas" lights the products up (the cards, the table or the empty state)
  const anchor = useGuideAnchor("products");
  const params = useLocalSearchParams<{ product?: string; name?: string; tags?: string }>();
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
  // the bulk bar: the ticked products, what the last action did
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [note, setNote] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [actionsFor, setActionsFor] = useState<ProductRow | null>(null);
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
  const chosen = rows.filter((r) => selected.has(r.id));

  const catName = useMemo(() => {
    const map = new Map((ref?.categories ?? []).map((c) => [c.code, c.name as Names]));
    const types = new Map((ref?.types ?? []).map((c) => [c.code, c.name as Names]));
    const pick = (n?: Names) => (n ? (n[lang as keyof Names] ?? n.fr) : "");
    return {
      category: (code: string) => pick(map.get(code)) || code,
      type: (code: string | null | undefined) => (code ? pick(types.get(code)) || code : ""),
    };
  }, [ref, lang]);

  const prefill = useMemo(
    () => prefillFromParams(editing, params.name, params.tags),
    [editing, params.name, params.tags],
  );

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
  const reload = () => setRound((n) => n + 1);
  const open = (id: string) => router.setParams({ product: id, name: undefined, tags: undefined });
  const close = () => {
    router.setParams({ product: undefined, name: undefined, tags: undefined });
    reload();
  };

  /** One bulk action over the ticked products, one call each (the existing routes). */
  const runBulk = async (action: BulkAction) => {
    const plan = planOf(action, chosen);
    setWorking(true);
    setNote(null);
    let done = 0;
    for (const step of plan) {
      const row = rows.find((r) => r.id === step.id);
      try {
        if (step.move === "price" && row?.price)
          await patchProduct(step.id, { price: cutPrice(row.price, PRICE_CUT) });
        else if (step.move === "publish") await publish(step.id, null);
        else if (step.move === "resume") await pause(step.id, false);
        else if (step.move === "pause") await pause(step.id, true);
        done += 1;
      } catch {
        // counted below: the sheet is not complete, or its state does not allow it
      }
    }
    const report = bulkReport(done, chosen.length);
    setNote(
      [
        report.done ? tl("bulkDone", { n: report.done }) : "",
        report.failed ? tl("bulkFailed", { n: report.failed }) : "",
      ]
        .filter(Boolean)
        .join(" "),
    );
    setSelected(new Set());
    setWorking(false);
    reload();
  };

  const handlers: RowActionsHandlers = {
    onOpen: open,
    /** "Dupliquer": a draft with the same fields, options and hashtags (no photo, stock at 0). */
    onDuplicate: async (id) => {
      setNote(null);
      try {
        const p = await getProduct(id);
        const name = tl("copyName", { name: p.name || t("untitled") });
        const copy = await createProductWith(
          copyOf(p, name, ref ? limitOf(ref as Reference, "name_max", 120) : 120),
        );
        if (p.variants.length) await putVariants(copy.id, emptyCells(p));
        open(copy.id);
      } catch {
        setNote(tl("failed"));
      }
    },
    onRemove: async (id) => {
      setNote(null);
      try {
        await removeProduct(id);
        setSelected((s) => {
          const next = new Set(s);
          next.delete(id);
          return next;
        });
        reload();
      } catch {
        setNote(tl("failed"));
      }
    },
    /** The switch "en vente": a published product pauses, a paused one goes back on sale. */
    onFlip: async (row) => {
      setNote(null);
      try {
        await pause(row.id, row.status === "published");
        reload();
      } catch {
        setNote(tl("failed"));
      }
    },
  };
  const toggle = (id: string) => setSelected((s) => toggled(s, id));

  const footer = chosen.length ? (
    <View style={{ gap: 8 }} testID="catalogue-bulk" accessibilityLabel={tl("bulkAria")}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text weight={700} size={14} style={{ flex: 1 }}>
          {tl("selected", { n: chosen.length })}
        </Text>
        <Button
          label={tl("clear")}
          variant="ghost"
          size="sm"
          haptic={false}
          disabled={working}
          onPress={() => setSelected(new Set())}
        />
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {BULK_ACTIONS.map((a) => (
          <Button
            key={a}
            label={tl(`bulk.${a}`)}
            size="md"
            variant={a === "publish" ? "primary" : "secondary"}
            style={{ flexGrow: 1 }}
            disabled={working || planOf(a, chosen).length === 0}
            loading={working && a === "publish"}
            testID={`bulk-${a}`}
            onPress={() => void runBulk(a)}
          />
        ))}
      </View>
    </View>
  ) : (
    <Button
      label={t("add")}
      icon="plus"
      block
      size="lg"
      testID="new-product"
      onPress={() => open("new")}
    />
  );

  return (
    <DashboardFrame
      tab="products"
      sub="catalog"
      onRefresh={reload}
      testID="catalogue"
      footer={footer}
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
        {note ? (
          <Text size={13} tone="muted" accessibilityLiveRegion="polite" testID="catalogue-note">
            {note}
          </Text>
        ) : null}

        {page.loading && !page.data ? (
          <LoadBlock loading error={null} onRetry={() => undefined} />
        ) : page.error && !page.data ? (
          <LoadBlock
            loading={false}
            error={errorText(page.error)}
            onRetry={() => void page.reload()}
          />
        ) : rows.length === 0 ? (
          <View {...anchor}>
            <Empty onAdd={() => open("new")} />
          </View>
        ) : layout === "cards" ? (
          <View {...anchor} style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {rows.map((r) => (
              <ProductCard
                key={r.id}
                row={r}
                onOpen={open}
                catName={catName}
                selected={selected.has(r.id)}
                onToggle={toggle}
                onMore={setActionsFor}
              />
            ))}
          </View>
        ) : (
          <View {...anchor}>
            <Table
              rows={rows}
              onOpen={open}
              selected={selected}
              onToggle={toggle}
              onMore={setActionsFor}
            />
          </View>
        )}
        {cursor ? (
          <Button label={t("more")} variant="secondary" block onPress={() => void loadMore()} />
        ) : null}
        {isStore ? <OriginalsBlock round={round} /> : null}
      </View>
      <ProductActions row={actionsFor} onClose={() => setActionsFor(null)} handlers={handlers} />
      {/* the editor rises over the screen, and goes down before it goes */}
      <Presence open={!!(editing && ref)}>
        {editing && ref ? (
          <ProductEditor
            id={editing}
            reference={ref as Reference}
            onClose={close}
            onCreated={(id) => router.setParams({ product: id, name: undefined, tags: undefined })}
            prefill={prefill}
          />
        ) : null}
      </Presence>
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

/** One product of the catalogue (drawing: photo with its tick, price tag and state badge, the facts). */
function ProductCard({
  row,
  onOpen,
  catName,
  selected,
  onToggle,
  onMore,
}: {
  row: ProductRow;
  onOpen: (id: string) => void;
  catName: { category: (c: string) => string; type: (c: string | null | undefined) => string };
  selected: boolean;
  onToggle: (id: string) => void;
  onMore: (row: ProductRow) => void;
}) {
  const t = useTranslations("catalogue");
  const tl = useTranslations("catalogue.list");
  const tApp = useTranslations("app.dashboard");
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
        borderColor: selected ? theme.colors.text : theme.colors.line,
        backgroundColor: theme.colors.panel,
        overflow: "hidden",
      }}
    >
      <View>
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
        {/* the tick of the bulk bar, drawn on the photo's corner */}
        <View
          style={{
            position: "absolute",
            top: 8,
            start: 8,
            borderRadius: theme.radii.xs,
            backgroundColor: selected ? "transparent" : theme.colors.mask,
          }}
        >
          <CheckBox
            on={selected}
            onChange={() => onToggle(row.id)}
            label={tl("select", { name })}
            size={24}
            testID="catalogue-tick"
          />
        </View>
      </View>
      <View style={{ padding: 10, gap: 3 }}>
        <Text weight={700} size={14} numberOfLines={1}>
          {name}
        </Text>
        <Text size={12} tone="muted" numberOfLines={1}>
          {catName.category(row.category_code)}
          {row.type_code ? ` · ${catName.type(row.type_code)}` : ""}
        </Text>
        {row.hashtags.length > 0 ? (
          <Text face="mono" size={11.5} tone="muted" numberOfLines={1}>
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
          alignItems: "flex-start",
        }}
      >
        {/* the card's links wrap; its "⋯" stays at the end of the first line */}
        <View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap" }}>
          <CardAction label={t("edit")} onPress={() => onOpen(row.id)} />
          {row.status === "published" ? (
            <>
              <CardAction
                label={t("share")}
                onPress={() =>
                  void Share.share({
                    message: `${row.name}\n${webOrigin()}${productHref(row.id)}`,
                    url: `${webOrigin()}${productHref(row.id)}`,
                  }).catch(() => undefined)
                }
              />
              <CardAction
                label={t("shareCommunity")}
                testID="share-community"
                onPress={() => router.push(shareInCommunityHref(row.id) as Href)}
              />
            </>
          ) : null}
        </View>
        <MoreButton label={`${tApp("more")} · ${name}`} onPress={() => onMore(row)} />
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
        minHeight: 44,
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

/** The "⋯" of a product: its actions in a sheet. */
function MoreButton({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      testID="product-more"
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: pressed ? theme.colors.panel2 : "transparent",
      })}
    >
      <Icon name="more" size={18} tone="muted" />
    </Pressable>
  );
}

/** "Tableau": one line per product with its tick, state, price, stock, how complete it is, its "⋯". */
function Table({
  rows,
  onOpen,
  selected,
  onToggle,
  onMore,
}: {
  rows: ProductRow[];
  onOpen: (id: string) => void;
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onMore: (row: ProductRow) => void;
}) {
  const t = useTranslations("catalogue");
  const tl = useTranslations("catalogue.list");
  const tApp = useTranslations("app.dashboard");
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
      <View
        style={{
          flexDirection: "row",
          gap: 8,
          paddingStart: 46,
          paddingEnd: 52,
          paddingVertical: 8,
        }}
      >
        <Text caps size={10} tone="muted" style={{ flex: 1 }}>
          {t("table.name")}
        </Text>
        <Text caps size={10} tone="muted" style={{ width: 62 }} align={end}>
          {t("table.price")}
        </Text>
        <Text caps size={10} tone="muted" style={{ width: 40 }} align={end}>
          {t("table.stock")}
        </Text>
      </View>
      {rows.map((r) => {
        const name = r.name || t("untitled");
        return (
          <View key={r.id} testID="catalogue-row">
            <Divider />
            <View style={{ flexDirection: "row", alignItems: "center", paddingStart: 12 }}>
              <CheckBox
                on={selected.has(r.id)}
                onChange={() => onToggle(r.id)}
                label={tl("select", { name })}
                testID="catalogue-tick"
              />
              <Pressable
                accessibilityRole="button"
                onPress={() => onOpen(r.id)}
                style={({ pressed }) => ({
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  paddingStart: 12,
                  paddingVertical: 10,
                  minHeight: 52,
                  backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                })}
              >
                <View style={{ flex: 1, gap: 1 }}>
                  <Text weight={700} size={13.5} numberOfLines={1}>
                    {name}
                  </Text>
                  <Text size={12} tone="muted" numberOfLines={1}>
                    {t(`states.${stateOf(r)}`)} · {r.completeness} %
                  </Text>
                </View>
                <Text face="mono" size={12.5} style={{ width: 62 }} align={end} numberOfLines={1}>
                  {r.price ? `${formatDinars(r.promo_price ?? r.price, lang)}` : "—"}
                </Text>
                <Text face="mono" size={12.5} style={{ width: 40 }} align={end}>
                  {r.stock_total}
                </Text>
              </Pressable>
              <MoreButton label={`${tApp("more")} · ${name}`} onPress={() => onMore(r)} />
            </View>
          </View>
        );
      })}
    </View>
  );
}
