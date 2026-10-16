import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";

import {
  Button,
  EmptyState,
  Pill,
  Screen,
  SearchField,
  Segmented,
  Skeleton,
  Text,
} from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { paramOf, routeParamsOf, sheetFilters } from "../logic";
import { useDirectory } from "../useDirectory";
import { listCommunities, type DirectoryCard, type DirectoryCommunity } from "../web/api";
import { SEARCH_DELAY_MS, SORTS } from "../web/data";
import { filtersOf, isFiltered, NO_FILTERS, type Filters } from "../web/rules";
import { FiltersSheet } from "./FiltersSheet";
import { DirectorySide } from "./parts";
import { StoreCard } from "./StoreCard";

type Params = Partial<Record<"q" | "platform" | "community" | "sort", string | string[]>>;

/**
 * The directory of verified stores (`/stores`, website `features/directory`): the stores whose
 * owner published a trust card (opt-in), both kinds side by side with their tag ("Vérifiée",
 * "Vérifiée sur TrustLinkTN"), the same rules for both. A search by name or link, the platform and
 * the community in a sheet, three neutral orders (by name, by followers, recent activity: never by
 * claims, never paid, never "recommended"). The filters live in the route (a filtered list is a
 * link). Pull to refresh; "Voir plus" for the next page. People are never listed.
 */
export function DirectoryScreen() {
  const t = useTranslations("directory");
  const tApp = useTranslations("app.directory");
  const theme = useTheme();
  const raw = useLocalSearchParams<Params>();
  const q = paramOf(raw.q);
  const platform = paramOf(raw.platform);
  const community = paramOf(raw.community);
  const sort = paramOf(raw.sort);
  const filters = useMemo(() => {
    const values: Record<string, string | null> = { q, platform, community, sort };
    return filtersOf({ get: (key) => values[key] ?? null });
  }, [q, platform, community, sort]);
  const go = useCallback((next: Filters) => router.setParams(routeParamsOf(next)), []);

  const { list, pages, refreshing, loadMore, refresh, retry } = useDirectory(filters);
  const [communities, setCommunities] = useState<DirectoryCommunity[]>([]);
  const [sheet, setSheet] = useState(false);

  useEffect(() => {
    const c = new AbortController();
    void listCommunities(c.signal).then((found) => {
      if (!c.signal.aborted) setCommunities(found);
    });
    return () => c.abort();
  }, []);

  const filtered = isFiltered(filters);
  const count = sheetFilters(filters);

  const head = (
    <View style={{ gap: 14, paddingBottom: 14 }}>
      <Text size={14} tone="muted" lineHeight={21}>
        {t("intro")}
      </Text>
      <SearchBox filters={filters} onChange={go} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <Pill
          testID="directory-filters"
          icon="sliders"
          label={count ? tApp("filtersN", { n: count }) : tApp("filters")}
          on={count > 0}
          onPress={() => setSheet(true)}
        />
        {filtered ? (
          <Button
            testID="directory-clear-all"
            label={t("filters.clear")}
            variant="ghost"
            size="sm"
            haptic={false}
            onPress={() => go({ ...NO_FILTERS, sort: filters.sort })}
          />
        ) : null}
      </View>
      <View style={{ gap: 6 }}>
        <Segmented
          testID="directory-sort"
          options={SORTS.map((s) => ({ id: s, label: t(`sorts.${s}`) }))}
          value={filters.sort}
          onChange={(s) => go({ ...filters, sort: s })}
        />
        <Text size={12} tone="faint">
          {t("sortNote")}
        </Text>
      </View>
    </View>
  );

  const empty =
    list.status === "loading" ? (
      <View style={{ gap: 12 }} accessibilityLabel={t("loading")}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} height={250} radius={theme.radii.xl} />
        ))}
      </View>
    ) : list.status === "error" ? (
      <EmptyState
        title={t("error")}
        action={
          <Button
            testID="directory-retry"
            label={t("retry")}
            variant="outline"
            size="sm"
            onPress={retry}
          />
        }
      />
    ) : (
      <View testID="directory-empty">
        <EmptyState
          icon="storefront"
          title={filtered ? t("empty.filtered") : t("empty.none")}
          text={t("empty.text")}
          action={
            <View style={{ gap: 8, alignItems: "center" }}>
              {filtered ? (
                <Button
                  label={t("filters.clear")}
                  variant="outline"
                  size="sm"
                  onPress={() => go(NO_FILTERS)}
                />
              ) : null}
              <Button
                label={`${t("empty.check")} ›`}
                variant="ghost"
                size="sm"
                haptic={false}
                onPress={() => router.push(ROUTES.check as Href)}
              />
            </View>
          }
        />
      </View>
    );

  const footer = (
    <View style={{ gap: 12, paddingTop: 14 }}>
      {list.status === "ready" && list.items.length > 0 ? (
        list.next ? (
          <View style={{ gap: 6 }}>
            {list.more === "error" ? (
              <Text size={13} tone="redText" align="center" accessibilityRole="alert">
                {t("moreError")}
              </Text>
            ) : null}
            <Button
              testID="directory-more"
              label={list.more === "error" ? t("retry") : t("more")}
              variant="secondary"
              block
              loading={list.more === "loading"}
              accessibilityLabel={list.more === "loading" ? t("loading") : undefined}
              onPress={() => void loadMore()}
            />
          </View>
        ) : (
          <Text size={13} tone="faint" align="center" testID="directory-end">
            {t("end")}
          </Text>
        )
      ) : null}
      <DirectorySide />
    </View>
  );

  return (
    <Screen
      title={t("title")}
      back
      backLabel={tApp("back")}
      scroll={false}
      edges={["top", "bottom"]}
      contentStyle={{ paddingBottom: 0, gap: 0 }}
      testID="directory-screen"
    >
      <FlatList<DirectoryCard>
        testID="directory"
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 32, gap: 12 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        data={list.status === "ready" ? list.items : []}
        keyExtractor={(c) => c.profile_id}
        renderItem={({ item }) => <StoreCard card={item} page={pages.get(item.profile_id)} />}
        ListHeaderComponent={head}
        ListEmptyComponent={empty}
        ListFooterComponent={footer}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={theme.colors.red}
            colors={[theme.colors.red]}
            progressBackgroundColor={theme.colors.panel2}
          />
        }
      />
      <FiltersSheet
        open={sheet}
        onClose={() => setSheet(false)}
        filters={filters}
        onChange={go}
        communities={communities}
      />
    </Screen>
  );
}

/**
 * The search box: the list follows it a little after typing stops (`SEARCH_DELAY_MS`); the route
 * changed by itself ("Effacer les filtres", a link) puts its words back in the box, and the box's
 * own change arriving never overwrites what is being typed meanwhile (the website's FilterBar).
 */
function SearchBox({ filters, onChange }: { filters: Filters; onChange: (f: Filters) => void }) {
  const t = useTranslations("directory.filters");
  const tApp = useTranslations("app.directory");
  const [q, setQ] = useState(filters.q);
  // the route's search as last seen here, and what the box sent that has not arrived yet
  const [seen, setSeen] = useState(filters.q);
  const [pending, setPending] = useState<string | null>(null);
  if (seen !== filters.q) {
    setSeen(filters.q);
    if (filters.q === pending) setPending(null);
    else setQ(filters.q);
  }

  useEffect(() => {
    if (q.trim() === filters.q.trim()) return;
    const timer = setTimeout(() => {
      setPending(q.trim());
      onChange({ ...filters, q });
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [q, filters, onChange]);

  return (
    <SearchField
      testID="directory-search"
      value={q}
      onChangeText={setQ}
      placeholder={t("search")}
      clearLabel={tApp("clear")}
      accessibilityLabel={t("searchLabel")}
      maxLength={128}
      autoCapitalize="none"
    />
  );
}
