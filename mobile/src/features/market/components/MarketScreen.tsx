/**
 * The Marché on the phone (the website's MarketScreen, drawing home-desktop feed = market): neutral
 * sorts (newest, price, followed stores; never "recommended"), the search that turns words into
 * filters with its answers while typing (a hashtag is a search key), the stores it found, the photo
 * search (and whose photo it is), the filters with their removable chips, "Enregistrer la
 * recherche" / "Me prévenir quand ça arrive", the categories, "Livré à" for the totals, "Arrivés
 * récemment" by date (left out while the list itself is the newest of everything), grid (first) or
 * feed, "Comparer" (three products of the grid, facts side by side), "Voir plus" (never endless),
 * the basket; at the end, my order on its way and a store's "À vous". On the phone the order, "Livré
 * à" and "Filtres" share one row (the order opens a sheet) and "Essayer :" shows only while nothing
 * is listed, so the products come first. A product opens as its own screen and walks this list.
 */
import { router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Keyboard,
  Pressable,
  RefreshControl,
  ScrollView,
  TextInput,
  View,
} from "react-native";

import {
  Button,
  EmptyState,
  Header,
  Icon,
  IconButton,
  Kicker,
  Label,
  Pill,
  Screen,
  ScrollRow,
  Segmented,
  Skeleton,
  Text,
  Title,
  useToast,
} from "@/components/ui";
import { useGuideAnchor } from "@/features/guide";
import { pickFiles, useMe } from "@/lib/api";
import { useAppLocale, useFormatter, useTranslations } from "@/lib/i18n";
import { productHref, storeHref } from "@/lib/routes";
import { useTheme } from "@/theme";
import { fontFamily } from "@/theme/fonts";

import {
  followStore,
  getProducts,
  getRecent,
  recordViews,
  saveSearch,
  search,
  searchByPhotoAsset,
  type Card,
  type SearchOut,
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
import { agoOf, canSaveSearch, listQueryOf, savedQueryOf } from "../logic";
import { setWalk, WALK_PARAM, WALK_VALUE } from "../walk";
import {
  activeChips,
  chipsOf,
  NO_FILTERS,
  SIGNED_IN_SORTS,
  SORTS,
  toggleCompare,
  type FilterState,
  type Sort,
  type UnderstoodChip,
} from "../web/rules";
import { BasketSheet } from "./BasketSheet";
import { CardMenuSheet } from "./CardMenu";
import { FeedCard, GridCard, RecentTile } from "./cards";
import { CompareSheet, CompareTray } from "./Compare";
import { ActiveFilters, FiltersSheet } from "./Filters";
import { BasketButton, PickChip, Toggle } from "./parts";
import { SearchPanel } from "./SearchPanel";
import { OrderBox, StoreTodoBox } from "./SideBoxes";
import { CategoriesSheet, GovernorateSheet, PhotoSourceSheet, SortSheet } from "./sheets";
import { BuyFacts, SideLists } from "./SideLists";
import { StoreMark } from "./StoreLine";

type PhotoState =
  { state: "busy" } | { state: "failed" } | { state: "done"; n: number; best: Card | null };
type SheetName = "filters" | "gov" | "cats" | "photo" | "basket" | "compare" | "sort";

export function MarketScreen() {
  const t = useTranslations("market");
  const views = useTranslations("market.views");
  const app = useTranslations("app.market");
  const common = useTranslations("common.actions");
  const format = useFormatter();
  const theme = useTheme();
  const toast = useToast();
  const { rtl } = useAppLocale();
  const params = useLocalSearchParams<{ q?: string }>();
  const { me } = useMe();
  // the guide "Premiers pas" lights the neutral sorts up ("Le Marché")
  const anchor = useGuideAnchor("market");
  const signedIn = me !== null;
  const market = useMarketReference();
  const { labels } = market;
  const { gov, pick, sync } = useGovernorate(signedIn);
  const basket = useBasketCount(signedIn, gov);
  const refreshBasket = basket.refresh;
  const input = useRef<TextInput>(null);

  const [now, setNow] = useState(() => Date.now());
  const [sort, setSort] = useState<Sort>("newest");
  const [category, setCategory] = useState("");
  const [filters, setFilters] = useState<FilterState>(NO_FILTERS);
  // the grid first: four products in sight on a phone (the feed is one tap away)
  const [layout, setLayout] = useState<Layout>("grid");
  // A hashtag tapped on a product arrives as ?q=<hashtag>.
  const [q, setQ] = useState(() => (typeof params.q === "string" ? params.q : ""));
  const [asked, setAsked] = useState(() => (typeof params.q === "string" ? params.q : ""));
  const [focused, setFocused] = useState(false);
  const [chips, setChips] = useState<UnderstoodChip[]>([]);
  const [stores, setStores] = useState<SearchOut["stores"]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  // "Chercher avec une photo": the results replace the list until the next search or filter
  const [photo, setPhoto] = useState<PhotoState | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState("");
  const [failedKey, setFailedKey] = useState("");
  const [recent, setRecent] = useState<Card[]>([]);
  const [round, setRound] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  // the search last saved from here ("Enregistrer la recherche", "Me prévenir quand ça arrive")
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [menuFor, setMenuFor] = useState<Card | null>(null);
  const [follows, setFollows] = useState<Record<string, boolean>>({});
  const [reported, setReported] = useState<string[]>([]);
  const [compare, setCompare] = useState<Card[]>([]);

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

  const query = useMemo(
    () => listQueryOf({ sort, category, filters, gov }),
    [sort, category, filters, gov],
  );
  const key = JSON.stringify([query, asked]);

  useEffect(() => {
    const c = new AbortController();
    const run = asked
      ? search(asked, query, c.signal).then((out) => {
          setChips(chipsOf(out.understood));
          setStores(out.stores);
          return out.products;
        })
      : getProducts(query, c.signal).then((page) => {
          setStores([]);
          return page;
        });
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
    market.reload();
  };

  const letGo = useCallback(() => {
    setFocused(false);
    input.current?.blur();
    Keyboard.dismiss();
  }, []);

  /** A product of the Marché: its screen walks the list shown here (‹ ›, a swipe). */
  const openProduct = useCallback(
    (id: string, focus?: "thread") => {
      letGo();
      setWalk(cards.map((c) => c.id));
      router.push(
        `${productHref(id)}?${WALK_PARAM}=${WALK_VALUE}${focus ? "&focus=thread" : ""}` as Href,
      );
    },
    [cards, letGo],
  );

  const ago = useCallback(
    (at: string) => {
      const a = agoOf(at, now);
      return a
        ? t(`ago.${a.unit}`, { n: a.n })
        : format.dateTime(new Date(at), { day: "numeric", month: "short" });
    },
    [now, t, format],
  );

  const run = (text: string) => {
    const next = text.trim();
    setQ(text);
    setAsked(next);
    if (!next) {
      setChips([]);
      setStores([]);
    }
    letGo();
  };

  const clearSearch = () => {
    setQ("");
    setAsked("");
    setChips([]);
    setStores([]);
  };

  /** A category: the rows of another category (type, options, sheet lines) do not apply any more. */
  const pickCategory = (code: string) => {
    setCategory(code);
    setFilters((f) => ({ ...f, type: "", options: [], facts: [] }));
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
    setPhoto({ state: "busy" });
    try {
      const out = await searchByPhotoAsset(asset);
      setCards(out.items.map((m) => m.product));
      setCursor(null);
      setStores([]);
      setLoadedKey(key);
      setFailedKey("");
      setPhoto({ state: "done", n: out.items.length, best: out.items[0]?.product ?? null });
    } catch {
      setPhoto({ state: "failed" });
    }
  };

  const nFilters = activeChips(filters).length;
  const canSave = canSaveSearch(signedIn, asked, category, nFilters);
  const saveThis = async () => {
    const stamp = key;
    await saveSearch(savedQueryOf(query, asked)).then(
      () => setSavedKey(stamp),
      () => undefined,
    );
  };

  const follow = async (storeId: string, on: boolean) => {
    setFollows((f) => ({ ...f, [storeId]: on }));
    await followStore(storeId, on).catch(() => setFollows((f) => ({ ...f, [storeId]: !on })));
  };

  const toggleCompared = (card: Card) => {
    const next = toggleCompare(
      compare.map((c) => c.id),
      card.id,
    );
    if (next.full) {
      toast.show(t("compare.full"), "info");
      return;
    }
    setCompare(
      next.ids
        .map((id) => compare.find((c) => c.id === id) ?? (id === card.id ? card : null))
        .filter((c): c is Card => c !== null),
    );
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
  const allCategories = market.categories;
  const categories = allCategories.filter((c, i) => i < CATEGORIES_SHOWN || c.code === category);
  const ready = loadedKey === key;
  const failed = failedKey === key && photo === null;
  const data = ready && !failed ? cards : [];
  const shopTags = chips.filter((c) => c.kind === "hashtag").map((c) => `#${c.value}`);
  const foundStores = stores.filter((s) => s.slug);
  const comparing = layout === "grid" && compare.length > 0;
  // "Essayer :" helps while nothing is listed; once products are there, they come first
  const tryExamples = ready && data.length === 0 && !focused;
  // "Arrivés récemment" repeats the list itself when it is the newest of everything, unfiltered
  const recentInList = sort === "newest" && !asked && !category && nFilters === 0;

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
            <BasketButton
              label={t("basketButton")}
              count={basket.count}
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
          borderColor: focused ? theme.colors.text : theme.colors.lineHi,
          borderRadius: theme.radii.lg,
          backgroundColor: theme.colors.panel,
        }}
      >
        <Icon name="search" size={16} tone="muted" />
        <TextInput
          ref={input}
          testID="market-search"
          value={q}
          onChangeText={(s) => {
            setQ(s);
            setFocused(true);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          placeholder={t(`samples.${SAMPLES[0]}`)}
          placeholderTextColor={theme.colors.faint}
          selectionColor={theme.colors.red}
          accessibilityLabel={t("searchAria")}
          returnKeyType="search"
          autoCorrect={false}
          onSubmitEditing={() => run(q)}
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
          disabled={photo?.state === "busy"}
          onPress={() => {
            letGo();
            setSheet("photo");
          }}
        />
        <Button
          label={t("search")}
          variant="secondary"
          size="sm"
          disabled={!q.trim() && !asked}
          onPress={() => run(q)}
        />
      </View>
      {focused ? (
        <SearchPanel
          q={q}
          query={query}
          signedIn={signedIn}
          labels={labels}
          onPick={(words) => run(words)}
          onOpen={(id) => openProduct(id)}
          onLeave={letGo}
        />
      ) : null}
      {photo !== null ? (
        <View
          testID="photo-results"
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            gap: 10,
            borderWidth: 1,
            borderColor: theme.colors.lineHi,
            borderRadius: theme.radii.lg,
            backgroundColor: theme.colors.panel,
            paddingHorizontal: 12,
            paddingVertical: 10,
          }}
        >
          <View style={{ paddingTop: 2 }}>
            <Icon name="image" size={15} tone="muted" />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text size={13} weight={700}>
              {photo.state === "busy"
                ? t("photo.busy")
                : photo.state === "failed"
                  ? t("photo.failed")
                  : t("photo.found", { n: photo.n })}
            </Text>
            {photo.state === "done" && photo.best ? (
              <Text size={12.5} tone="muted" testID="photo-owner">
                {photo.best.originals
                  ? t("photo.original", { store: photo.best.store.name })
                  : t("photo.same", { store: photo.best.store.name })}
              </Text>
            ) : null}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
              {photo.state === "done" && photo.best?.store.slug ? (
                <Pressable
                  accessibilityRole="link"
                  hitSlop={{ top: 12, bottom: 12 }}
                  onPress={() => router.push(storeHref(photo.best?.store.slug ?? "") as Href)}
                >
                  <Text size={13} weight={700} style={{ textDecorationLine: "underline" }}>
                    {t("photo.where")}
                  </Text>
                </Pressable>
              ) : null}
              {photo.state !== "busy" ? (
                <Pressable
                  accessibilityRole="button"
                  hitSlop={{ top: 12, bottom: 12 }}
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
          </View>
        </View>
      ) : null}

      {/* what the search understood (removable as a whole), or examples to try while nothing is
          listed (once products are there, they come first) */}
      {chips.length > 0 || tryExamples ? (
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
            </>
          ) : (
            <>
              <Text size={12.5} tone="muted">
                {t("try")}
              </Text>
              {SAMPLES.map((k) => {
                // the reader's own language's example ("فستان كتان…" on /ar)
                const s = t(`samples.${k}`);
                return <Pill key={k} label={s} mono onPress={() => run(s)} />;
              })}
            </>
          )}
        </ScrollView>
      ) : null}

      {/* one row: the order (neutral sorts only: newest, price, the stores I follow; never
          "recommended"), "Livré à", "Filtres", "Enregistrer la recherche" */}
      <View {...anchor}>
        <ScrollRow gap={8}>
          <PickChip
            testID="market-sorts"
            label={t(`sorts.${sort}`)}
            a11y={`${t("sortAria")} : ${t(`sorts.${sort}`)}`}
            onPress={() => setSheet("sort")}
          />
          <Pill
            testID="market-governorate"
            icon="mapPin"
            label={gov ? market.govName(gov) : t("deliveredTo")}
            accessibilityLabel={`${t("deliveredTo")} : ${gov ? market.govName(gov) : t("pickGov")}`}
            onPress={() => setSheet("gov")}
          />
          <Pill
            testID="filters-button"
            icon="sliders"
            label={nFilters ? t("filtersN", { n: nFilters }) : t("filters")}
            on={nFilters > 0}
            onPress={() => setSheet("filters")}
          />
          {canSave && (asked || nFilters > 0) ? (
            <Pill
              testID="save-search"
              icon="bookmark"
              label={savedKey === key ? t("searchSaved") : t("saveSearch")}
              on={savedKey === key}
              disabled={savedKey === key}
              onPress={() => void saveThis()}
            />
          ) : null}
        </ScrollRow>
      </View>

      <ScrollRow gap={6}>
        <Pill label={t("all")} on={category === ""} onPress={() => pickCategory("")} />
        {categories.map((c) => (
          <Pill
            key={c.code}
            label={labels.category(c.code)}
            on={category === c.code}
            onPress={() => pickCategory(category === c.code ? "" : c.code)}
          />
        ))}
        {allCategories.length > CATEGORIES_SHOWN ? (
          <Pill
            icon="grid"
            label={t("allCategories", { n: allCategories.length })}
            onPress={() => setSheet("cats")}
          />
        ) : null}
      </ScrollRow>

      <ActiveFilters value={filters} onChange={setFilters} market={market} />

      {foundStores.length > 0 ? (
        <View
          testID="search-stores"
          style={{
            gap: 8,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: theme.colors.lineHi,
            borderRadius: theme.radii.lg,
            paddingHorizontal: 12,
            paddingVertical: 10,
          }}
        >
          <Kicker tone="muted">
            {shopTags.length ? t("storesWith", { tags: shopTags.join(" ") }) : t("storesRow")}
          </Kicker>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
          >
            {foundStores.map((s) => (
              <Pressable
                key={s.profile_id}
                accessibilityRole="link"
                onPress={() => router.push(storeHref(s.slug as string) as Href)}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  height: 44,
                  paddingStart: 6,
                  paddingEnd: 12,
                  borderWidth: 1,
                  borderColor: theme.colors.line,
                  borderRadius: theme.radii.pill,
                  backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                })}
              >
                <StoreMark name={s.name} size={30} />
                <Text size={13.5} weight={700}>
                  {s.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {recent.length > 0 && photo === null && !recentInList ? (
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
        action={
          <View style={{ gap: 8, alignItems: "center" }}>
            <Button label={t("empty.all")} variant="secondary" onPress={showAll} />
            {canSave ? (
              <Button
                testID="empty-alert"
                icon="bell"
                variant="secondary"
                aria-selected={savedKey === key}
                disabled={savedKey === key}
                label={savedKey === key ? t("empty.alertOn") : t("empty.alert")}
                onPress={() => void saveThis()}
              />
            ) : null}
          </View>
        }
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
      {signedIn ? (
        <View style={{ gap: 12 }}>
          {me?.verified_store ? <StoreTodoBox round={round} /> : null}
          <OrderBox round={round} />
        </View>
      ) : null}
      {signedIn ? <SideLists onOpen={openProduct} round={round} /> : null}
      <BuyFacts />
    </View>
  );

  return (
    <Screen
      scroll={false}
      testID="market"
      footer={
        comparing ? (
          <CompareTray
            cards={compare}
            onRemove={(id) => setCompare((list) => list.filter((c) => c.id !== id))}
            onClear={() => setCompare([])}
            onOpen={() => setSheet("compare")}
          />
        ) : undefined
      }
      contentStyle={{ paddingHorizontal: 0, paddingBottom: 0, gap: 0 }}
    >
      <FlatList
        key={layout}
        data={data}
        numColumns={layout === "grid" ? 2 : 1}
        keyExtractor={(c) => c.id}
        columnWrapperStyle={layout === "grid" ? { gap: 16 } : undefined}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingBottom: 36,
          gap: 16,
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
              onMenu={setMenuFor}
              reported={reported.includes(item.id)}
            />
          ) : (
            <GridCard
              card={item}
              labels={labels}
              signedIn={signedIn}
              onOpen={openProduct}
              ago={ago}
              onMenu={setMenuFor}
              reported={reported.includes(item.id)}
              compare={{
                on: compare.some((c) => c.id === item.id),
                toggle: () => toggleCompared(item),
              }}
            />
          )
        }
      />

      <FiltersSheet
        open={sheet === "filters"}
        onClose={() => setSheet(null)}
        value={filters}
        onChange={setFilters}
        category={category}
        market={market}
        hasGovernorate={!!gov}
      />
      <GovernorateSheet
        open={sheet === "gov"}
        onClose={() => setSheet(null)}
        governorates={market.governorates}
        value={gov}
        govName={market.govName}
        onPick={(code) => void pick(code)}
      />
      <SortSheet
        open={sheet === "sort"}
        onClose={() => setSheet(null)}
        sorts={SORTS.filter((s) => signedIn || !SIGNED_IN_SORTS.includes(s))}
        value={sort}
        onPick={(s: Sort) => setSort(s)}
      />
      <CategoriesSheet
        open={sheet === "cats"}
        onClose={() => setSheet(null)}
        categories={allCategories}
        value={category}
        labels={labels}
        onPick={pickCategory}
      />
      <PhotoSourceSheet
        open={sheet === "photo"}
        onClose={() => setSheet(null)}
        onPick={(s) => void searchPhoto(s)}
      />
      <CompareSheet
        open={sheet === "compare" && compare.length > 1}
        cards={compare}
        labels={labels}
        onClose={() => setSheet(null)}
        onOpen={(id) => {
          setSheet(null);
          openProduct(id);
        }}
      />
      <CardMenuSheet
        card={menuFor}
        signedIn={signedIn}
        follows={menuFor ? (follows[menuFor.store.profile_id] ?? false) : false}
        onFollow={(id, on) => void follow(id, on)}
        onReported={(id) => setReported((list) => (list.includes(id) ? list : [...list, id]))}
        onClose={() => setMenuFor(null)}
      />
      {signedIn ? (
        <BasketSheet
          open={sheet === "basket"}
          onClose={() => setSheet(null)}
          governorate={gov || null}
          labels={labels}
          onChange={basket.setCount}
          onOpenProduct={(id) => openProduct(id)}
        />
      ) : null}
    </Screen>
  );
}
