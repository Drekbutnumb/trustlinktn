/**
 * The Marché on the phone (the website's MarketScreen, drawing home-desktop feed = market): neutral
 * sorts (newest, price, followed stores; never "recommended"), the search that turns words into
 * filters (a hashtag is a search key), the photo search, "Enregistrer la recherche", the filters,
 * the categories, "Livré à" for the totals, "Arrivés récemment" by date, feed or grid, "Voir plus"
 * (never endless), the basket. A product opens as its own screen.
 */
import { router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, TextInput, View } from "react-native";

import {
  Button,
  EmptyState,
  Header,
  Icon,
  IconButton,
  Label,
  Pill,
  Screen,
  Segmented,
  Skeleton,
  Text,
  Title,
} from "@/components/ui";
import { pickFiles, useMe } from "@/lib/api";
import { useAppLocale, useFormatter, useTranslations } from "@/lib/i18n";
import { productHref } from "@/lib/routes";
import { useTheme } from "@/theme";
import { fontFamily } from "@/theme/fonts";

import {
  getProducts,
  getRecent,
  recordViews,
  saveSearch,
  search,
  searchByPhotoAsset,
  type Card,
  type ListQuery,
} from "../api";
import {
  CATEGORIES_SHOWN,
  LAYOUTS,
  SAMPLES,
  VIEW_HREF,
  VIEWS,
  type Layout,
  type View as HomeView,
} from "../data";
import { useBasketCount, useGovernorate, useMarketReference } from "../hooks";
import { activeFilters, agoOf } from "../logic";
import { chipsOf, SIGNED_IN_SORTS, SORTS, type Sort, type UnderstoodChip } from "../web/rules";
import { BasketSheet } from "./BasketSheet";
import { FeedCard, GridCard, RecentTile } from "./cards";
import { Toggle } from "./parts";
import {
  CategoriesSheet,
  FiltersSheet,
  GovernorateSheet,
  PhotoSourceSheet,
  type Filters,
} from "./sheets";
import { BuyFacts, SideLists } from "./SideLists";

type PhotoState = "busy" | number | "failed" | null;
const NO_FILTERS: Filters = { condition: "", priceMax: "", inStock: false };

export function MarketScreen() {
  const t = useTranslations("market");
  const views = useTranslations("market.views");
  const app = useTranslations("app.market");
  const common = useTranslations("common.actions");
  const format = useFormatter();
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const params = useLocalSearchParams<{ q?: string }>();
  const { me } = useMe();
  const signedIn = me !== null;
  const ref = useMarketReference();
  const { labels } = ref;
  const { gov, pick, sync } = useGovernorate(signedIn);
  const basket = useBasketCount(signedIn, gov);
  const refreshBasket = basket.refresh;

  const [now, setNow] = useState(() => Date.now());
  const [sort, setSort] = useState<Sort>("newest");
  const [category, setCategory] = useState("");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [layout, setLayout] = useState<Layout>("feed");
  // A hashtag tapped on a product arrives as ?q=<hashtag>.
  const [q, setQ] = useState(() => (typeof params.q === "string" ? params.q : ""));
  const [asked, setAsked] = useState(() => (typeof params.q === "string" ? params.q : ""));
  const [chips, setChips] = useState<UnderstoodChip[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [photo, setPhoto] = useState<PhotoState>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState("");
  const [failedKey, setFailedKey] = useState("");
  const [recent, setRecent] = useState<Card[]>([]);
  const [round, setRound] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  // the search last saved from here ("Enregistrer la recherche"), so its button shows it is done
  const [savedAsked, setSavedAsked] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"filters" | "gov" | "cats" | "photo" | "basket" | null>(null);

  // A new ?q= (a hashtag tapped on a product while the Marché stays open) runs that search.
  const paramQ = typeof params.q === "string" ? params.q : "";
  const [seenQ, setSeenQ] = useState(paramQ);
  if (paramQ !== seenQ) {
    setSeenQ(paramQ);
    if (paramQ) {
      setQ(paramQ);
      setAsked(paramQ);
    }
  }

  // Back from a product: its "Livré à" and its basket may have changed.
  useFocusEffect(
    useCallback(() => {
      sync();
      refreshBasket();
    }, [sync, refreshBasket]),
  );

  const query: ListQuery = useMemo(
    () => ({
      sort,
      category: category || undefined,
      condition: filters.condition || undefined,
      in_stock: filters.inStock || undefined,
      price_max: filters.priceMax ? Number(filters.priceMax) : undefined,
      governorate: gov || undefined,
    }),
    [sort, category, filters, gov],
  );
  const key = JSON.stringify([query, asked]);

  useEffect(() => {
    const c = new AbortController();
    const run = asked
      ? search(asked, query, c.signal).then((out) => {
          setChips(chipsOf(out.understood));
          return out.products;
        })
      : getProducts(query, c.signal);
    run.then(
      (page) => {
        setPhoto(null);
        setCards(page.items);
        setCursor(page.next_cursor ?? null);
        setLoadedKey(key);
        setFailedKey("");
        setRefreshing(false);
        recordViews({
          place: asked ? "market_search" : "market_feed",
          product_ids: page.items.map((card) => card.id),
          governorate: query.governorate ?? null,
        });
      },
      () => {
        if (c.signal.aborted) return;
        setLoadedKey(key);
        setFailedKey(key);
        setRefreshing(false);
      },
    );
    return () => c.abort();
  }, [query, asked, key, round]);

  useEffect(() => {
    const c = new AbortController();
    getRecent(gov || null, c.signal).then(
      (r) => setRecent(r.items),
      () => undefined,
    );
    return () => c.abort();
  }, [gov, round]);

  const more = async () => {
    if (!cursor || moreBusy) return;
    setMoreBusy(true);
    const page = asked
      ? (await search(asked, { ...query, cursor }).catch(() => null))?.products
      : await getProducts({ ...query, cursor }).catch(() => null);
    setMoreBusy(false);
    if (!page) return;
    setCards((prev) => [...prev, ...page.items]);
    setCursor(page.next_cursor ?? null);
  };

  const refresh = () => {
    setRefreshing(true);
    setNow(Date.now());
    setRound((n) => n + 1);
    refreshBasket();
    ref.reload();
  };

  const openProduct = useCallback((id: string, focus?: "thread") => {
    router.push(`${productHref(id)}${focus ? "?focus=thread" : ""}` as Href);
  }, []);

  const ago = useCallback(
    (at: string) => {
      const a = agoOf(at, now);
      return a
        ? t(`ago.${a.unit}`, { n: a.n })
        : format.dateTime(new Date(at), { day: "numeric", month: "short" });
    },
    [now, t, format],
  );

  const submit = (text = q) => {
    const next = text.trim();
    setAsked(next);
    if (!next) setChips([]);
  };

  const clearSearch = () => {
    setQ("");
    setAsked("");
    setChips([]);
  };

  const showAll = () => {
    setCategory("");
    setFilters(NO_FILTERS);
    clearSearch();
  };

  const searchPhoto = async (source: "camera" | "library") => {
    // a sheet closing while the picker opens is refused on iOS: let it close first
    await new Promise((r) => setTimeout(r, 350));
    const picked = await pickFiles({ camera: source === "camera" }).catch(() => []);
    const asset = picked[0];
    if (!asset) return;
    setPhoto("busy");
    try {
      const out = await searchByPhotoAsset(asset);
      setCards(out.items.map((m) => m.product));
      setCursor(null);
      setLoadedKey(key);
      setFailedKey("");
      setPhoto(out.items.length);
    } catch {
      setPhoto("failed");
    }
  };

  const viewSwitch = (
    <Segmented
      testID="market-views"
      options={VIEWS.map((v) => ({ id: v, label: views(v) }))}
      value={"market" as HomeView}
      onChange={(v: HomeView) => {
        if (v !== "market") router.dismissTo(VIEW_HREF[v] as Href);
      }}
    />
  );

  // Four categories in sight, the others in "Toutes les catégories"; a chosen one stays in sight.
  const allCategories = ref.categories;
  const categories = allCategories.filter((c, i) => i < CATEGORIES_SHOWN || c.code === category);
  const filterCount = activeFilters(filters);
  const ready = loadedKey === key;
  const failed = failedKey === key && photo === null;
  const data = ready && !failed ? cards : [];

  const header = (
    <View style={{ gap: 14, paddingBottom: 4 }}>
      <Header
        back
        backLabel={app("back")}
        fallback="/home"
        title={t("pageTitle")}
        titleSize={22}
        end={
          signedIn ? (
            <IconButton
              icon="bag"
              iconSize={20}
              label={t("basketButton")}
              count={basket.count}
              testID="basket-button"
              onPress={() => setSheet("basket")}
            />
          ) : null
        }
      />
      {viewSwitch}

      {/* the search of the Marché: words become filters; a hashtag is a search key */}
      <View
        accessibilityRole="search"
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingStart: 12,
          paddingEnd: 6,
          paddingVertical: 6,
          borderWidth: 1,
          borderColor: theme.colors.lineHi,
          borderRadius: theme.radii.lg,
          backgroundColor: theme.colors.panel,
        }}
      >
        <Icon name="search" size={16} tone="muted" />
        <TextInput
          testID="market-search"
          value={q}
          onChangeText={setQ}
          placeholder={SAMPLES[0]}
          placeholderTextColor={theme.colors.faint}
          selectionColor={theme.colors.red}
          accessibilityLabel={t("searchAria")}
          returnKeyType="search"
          autoCorrect={false}
          onSubmitEditing={() => submit()}
          style={{
            flex: 1,
            minWidth: 0,
            height: 40,
            color: theme.colors.text,
            fontFamily: fontFamily("mono", 400, rtl),
            fontSize: 15,
            textAlign: rtl ? "right" : "left",
          }}
        />
        <IconButton
          icon="image"
          iconSize={20}
          label={t("photo.aria")}
          testID="market-photo"
          disabled={photo === "busy"}
          onPress={() => setSheet("photo")}
        />
        <Button
          label={t("search")}
          variant="secondary"
          size="sm"
          disabled={!q.trim() && !asked}
          onPress={() => submit()}
        />
      </View>
      {photo !== null ? (
        <View
          testID="photo-results"
          style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}
        >
          <Icon name="image" size={14} tone="muted" />
          <Text size={13} style={{ flexShrink: 1 }}>
            {photo === "busy"
              ? t("photo.busy")
              : photo === "failed"
                ? t("photo.failed")
                : t("photo.found", { n: photo })}
          </Text>
          {photo !== "busy" ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => {
                setPhoto(null);
                setLoadedKey("");
                setRound((n) => n + 1);
              }}
            >
              <Text size={13} weight={700} style={{ textDecorationLine: "underline" }}>
                {t("photo.clear")}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* what the search understood (removable as a whole), or examples to try */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ alignItems: "center", gap: 6 }}
      >
        {chips.length > 0 ? (
          <>
            <Text size={12.5} tone="muted">
              {t("understood")}
            </Text>
            {chips.map((c) => (
              <View
                key={`${c.kind}-${c.value}`}
                testID="understood-chip"
                style={{
                  height: 32,
                  justifyContent: "center",
                  paddingHorizontal: 11,
                  borderWidth: 1,
                  borderColor: theme.colors.line,
                  borderRadius: theme.radii.pill,
                }}
              >
                <Text size={12.5} weight={700}>
                  {c.kind === "hashtag"
                    ? `#${c.value}`
                    : t(`chips.${c.kind}`, {
                        value: c.kind === "category" ? labels.category(c.value) : c.value,
                      })}
                </Text>
              </View>
            ))}
            <Pill label={t("clear")} icon="close" onPress={clearSearch} />
            {signedIn && asked ? (
              <Pill
                testID="save-search"
                icon="bookmark"
                label={savedAsked === asked ? t("searchSaved") : t("saveSearch")}
                on={savedAsked === asked}
                onPress={() => {
                  if (savedAsked === asked) return;
                  void saveSearch({
                    q: asked,
                    category: query.category,
                    price_max: query.price_max,
                    governorate: query.governorate,
                  }).then(
                    () => setSavedAsked(asked),
                    () => undefined,
                  );
                }}
              />
            ) : null}
          </>
        ) : (
          <>
            <Text size={12.5} tone="muted">
              {t("try")}
            </Text>
            {SAMPLES.map((s) => (
              <Pill
                key={s}
                label={s}
                mono
                onPress={() => {
                  setQ(s);
                  submit(s);
                }}
              />
            ))}
          </>
        )}
      </ScrollView>

      {/* neutral sorts only: newest, price, the stores I follow; never "recommended" */}
      <View accessibilityLabel={t("sortAria")}>
        <Segmented
          testID="market-sorts"
          options={SORTS.filter((s) => signedIn || !SIGNED_IN_SORTS.includes(s)).map((s) => ({
            id: s,
            label: t(`sorts.${s}`),
          }))}
          value={sort}
          onChange={(s: Sort) => setSort(s)}
        />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        <Pill label={t("all")} on={category === ""} onPress={() => setCategory("")} />
        {categories.map((c) => (
          <Pill
            key={c.code}
            label={labels.category(c.code)}
            on={category === c.code}
            onPress={() => setCategory(category === c.code ? "" : c.code)}
          />
        ))}
        {allCategories.length > CATEGORIES_SHOWN ? (
          <Pill
            icon="grid"
            label={t("allCategories", { n: allCategories.length })}
            onPress={() => setSheet("cats")}
          />
        ) : null}
      </ScrollView>

      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <Pill
          testID="market-governorate"
          icon="mapPin"
          label={`${t("deliveredTo")} : ${gov ? ref.govName(gov) : t("pickGov")}`}
          onPress={() => setSheet("gov")}
        />
        <Pill
          testID="market-filters-button"
          icon="sliders"
          label={t("filters")}
          badge={filterCount}
          on={filterCount > 0}
          onPress={() => setSheet("filters")}
        />
      </View>

      {recent.length > 0 && photo === null ? (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
            <Label accessibilityRole="header">{t("recent")}</Label>
            <View style={{ flex: 1 }} />
            <Text size={12} tone="muted">
              {t("recentNote")}
            </Text>
          </View>
          <FlatList
            horizontal
            data={recent}
            keyExtractor={(r) => r.id}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 10 }}
            renderItem={({ item }) => <RecentTile card={item} onOpen={openProduct} ago={ago} />}
          />
        </View>
      ) : null}

      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Title size={18} accessibilityRole="header">
            {asked ? t("titleSearch") : t(`title.${sort}`)}
          </Title>
          {ready ? (
            <Text face="mono" size={12} tone="muted">
              {t("count", { n: cards.length })}
            </Text>
          ) : null}
        </View>
        <Toggle
          label={t("layoutAria")}
          options={LAYOUTS.map((l) => ({ id: l, label: t(`layout.${l}`) }))}
          value={layout}
          onChange={(l: Layout) => setLayout(l)}
        />
      </View>
    </View>
  );

  const empty = !ready ? (
    <View style={{ gap: 12 }}>
      <Skeleton height={320} radius={theme.radii.lg} />
      <Skeleton height={320} radius={theme.radii.lg} />
    </View>
  ) : failed ? (
    <EmptyState
      icon="alert"
      title={app("loadFailed")}
      action={
        <Button
          label={common("retry")}
          variant="secondary"
          onPress={() => setRound((n) => n + 1)}
        />
      }
    />
  ) : (
    <View testID="market-empty">
      <EmptyState
        icon="search"
        title={t("empty.title")}
        text={t("empty.text")}
        action={<Button label={t("empty.all")} variant="secondary" onPress={showAll} />}
      />
    </View>
  );

  const footer = (
    <View style={{ gap: 22, paddingTop: 8 }}>
      {cursor && ready ? (
        <Button
          label={t("more")}
          variant="secondary"
          block
          loading={moreBusy}
          onPress={() => void more()}
          testID="market-more"
        />
      ) : null}
      {signedIn ? <SideLists onOpen={openProduct} round={round} /> : null}
      <BuyFacts />
    </View>
  );

  return (
    <Screen
      scroll={false}
      testID="market"
      contentStyle={{ paddingHorizontal: 0, paddingBottom: 0, gap: 0 }}
    >
      <FlatList
        key={layout}
        data={data}
        numColumns={layout === "grid" ? 2 : 1}
        keyExtractor={(c) => c.id}
        columnWrapperStyle={layout === "grid" ? { gap: 10 } : undefined}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingBottom: 36,
          gap: layout === "feed" ? 16 : 10,
        }}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={footer}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={theme.colors.red}
            colors={[theme.colors.red]}
            progressBackgroundColor={theme.colors.panel2}
          />
        }
        renderItem={({ item }) =>
          layout === "feed" ? (
            <FeedCard
              card={item}
              labels={labels}
              signedIn={signedIn}
              onOpen={openProduct}
              ago={ago}
            />
          ) : (
            <GridCard
              card={item}
              labels={labels}
              signedIn={signedIn}
              onOpen={openProduct}
              ago={ago}
            />
          )
        }
      />

      <FiltersSheet
        open={sheet === "filters"}
        onClose={() => setSheet(null)}
        value={filters}
        onChange={setFilters}
        labels={labels}
      />
      <GovernorateSheet
        open={sheet === "gov"}
        onClose={() => setSheet(null)}
        governorates={ref.governorates}
        value={gov}
        govName={ref.govName}
        onPick={(code) => void pick(code)}
      />
      <CategoriesSheet
        open={sheet === "cats"}
        onClose={() => setSheet(null)}
        categories={allCategories}
        value={category}
        labels={labels}
        onPick={setCategory}
      />
      <PhotoSourceSheet
        open={sheet === "photo"}
        onClose={() => setSheet(null)}
        onPick={(s) => void searchPhoto(s)}
      />
      {signedIn ? (
        <BasketSheet
          open={sheet === "basket"}
          onClose={() => setSheet(null)}
          governorate={gov || null}
          labels={labels}
          onChange={basket.setCount}
        />
      ) : null}
    </Screen>
  );
}
