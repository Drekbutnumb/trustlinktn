/**
 * "Enregistrés" on the phone (website: frontend/src/features/saved, drawing saved-desktop; build map
 * SAV-1…4): what she saved, of every kind, with what changed since her last visit, her lists and
 * notes, the price alerts; a verified store also gets "Prix à suivre". Only she sees it.
 *
 * Phone touch: one column, pull to refresh, rows by default (or a two-column grid, remembered on
 * this phone), each thing's tools in a sheet ("..." or a long press), "Tout marquer comme vu" as
 * the sticky main action while something is new, the website's link shared from the sheet.
 */
import { router, type Href } from "expo-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { FlatList, Pressable, RefreshControl, useWindowDimensions, View } from "react-native";

import { Button, Card, EmptyState, Icon, Input, Screen, Sheet, Skeleton, Text, Title, useToast } from "@/components/ui";
import { useCounters, useMe } from "@/lib/api";
import { apiOrigin } from "@/lib/config";
import { productHref } from "@/lib/routes";
import { getItem, setItem } from "@/lib/storage";
import { useAppLocale, useLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { createList, markSeen, removeGone, savedItems, updateSaved, watchList, type SavedKind } from "../web/api";
import {
  itemId,
  LAYOUT_KEY,
  list,
  num,
  obj,
  parseLayout,
  sinceOf,
  str,
  swatchesOf,
  watchRows,
  type Any,
  type Layout,
  type WatchRow,
} from "../logic";
import { ItemSheet, useFailToast } from "./ItemSheet";
import { KindTabs, LayoutSwitch, ListsRow, SearchField, SinceStrip, type ListChip } from "./parts";
import { SavedItem } from "./SavedItem";

const GUTTER = 16;
const GAP = 12;

/** The space between two rows of the list. */
function Gap() {
  return <View style={{ height: GAP }} />;
}

export function SavedScreen() {
  const { isSignedIn, loading } = useMe();
  if (isSignedIn) return <Saved />;
  return <SignedOut loading={loading} />;
}

/** The title row: back, "Enregistrés", and what sits at its end. */
function TopBar({ end }: { end?: ReactNode }) {
  const tr = useTranslations("saved");
  const ta = useTranslations("app.saved");
  const { rtl } = useAppLocale();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={ta("back")}
        onPress={() => (router.canGoBack() ? router.back() : router.replace("/profile" as Href))}
        style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", marginStart: -10 }}
      >
        <Icon name={rtl ? "arrowRight" : "arrowLeft"} size={20} />
      </Pressable>
      <Title size={26} style={{ flex: 1 }} accessibilityRole="header" numberOfLines={1}>
        {tr("title")}
      </Title>
      {end}
    </View>
  );
}

function SignedOut({ loading }: { loading: boolean }) {
  const tr = useTranslations("saved");
  const ta = useTranslations("app.saved");
  return (
    <Screen edges={["top", "bottom"]} testID="saved-signed-out">
      <TopBar />
      {loading ? (
        <View style={{ gap: 12 }}>
          <Skeleton height={46} />
          <Skeleton height={110} />
          <Skeleton height={110} />
        </View>
      ) : (
        <EmptyState
          icon="bookmark"
          title={tr("title")}
          text={ta("signInText")}
          action={<Button label={ta("signIn")} onPress={() => router.push("/sign-in" as Href)} />}
        />
      )}
    </Screen>
  );
}

function Saved() {
  const t = useTheme();
  const tr = useTranslations("saved");
  const ta = useTranslations("app.saved");
  const tErr = useTranslations("errors.generic");
  const tActions = useTranslations("common.actions");
  const locale = useLocale();
  const toast = useToast();
  const fail = useFailToast();
  const { me } = useMe();
  const { reload: reloadCounters } = useCounters();
  const { width } = useWindowDimensions();
  const isStore = me?.verified_store === true;

  const [kind, setKind] = useState<SavedKind>("all");
  const [listId, setListId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [page, setPage] = useState<Any | null>(null);
  // the unfiltered page, kept for the lists' little photo stacks
  const [everything, setEverything] = useState<Any[]>([]);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [layout, setLayoutState] = useState<Layout>(() => parseLayout(getItem(LAYOUT_KEY)));
  const [sheetKey, setSheetKey] = useState<string | null>(null);
  const [newList, setNewList] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [watch, setWatch] = useState<WatchRow[]>([]);

  useEffect(() => {
    const c = new AbortController();
    const whole = kind === "all" && !listId && !q;
    const timer = setTimeout(
      () =>
        savedItems({ kind, list: listId, q }, c.signal)
          .then(
            (r) => {
              const res = r as unknown as Any;
              setPage(res);
              setFailed(false);
              if (whole) setEverything(list(res.items));
            },
            () => {
              if (!c.signal.aborted) setFailed(true);
            },
          )
          .finally(() => setRefreshing(false)),
      q ? 250 : 0,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [kind, listId, q, tick]);

  useEffect(() => {
    if (!isStore) return;
    const c = new AbortController();
    watchList(c.signal).then(
      (r) => setWatch(watchRows(r, locale)),
      () => setWatch([]),
    );
    return () => c.abort();
  }, [isStore, locale, tick]);

  const reload = () => {
    setTick((n) => n + 1);
    void reloadCounters().catch(() => undefined);
  };

  const items = useMemo(() => list(page?.items), [page]);
  const counts = obj(page?.counts);
  const lists = useMemo(() => list(page?.lists), [page]);
  const since = useMemo(() => sinceOf(items), [items]);
  const sheetItem = sheetKey ? (items.find((i) => str(i.key) === sheetKey) ?? null) : null;
  const origin = apiOrigin();
  const chips: ListChip[] = [
    { id: null, name: tr("lists.all"), count: num(counts.all), swatches: swatchesOf(everything, null, origin) },
    ...lists.map((l) => ({
      id: str(l.id),
      name: str(l.name),
      count: num(l.count),
      swatches: swatchesOf(everything, str(l.id), origin),
    })),
  ];

  const setLayout = (l: Layout) => {
    setLayoutState(l);
    setItem(LAYOUT_KEY, l);
  };

  async function act(what: string, call: () => Promise<unknown>, after?: (r: unknown) => void) {
    if (busy) return;
    setBusy(what);
    try {
      const r = await call();
      after?.(r);
      reload();
    } catch (error) {
      fail(error);
    } finally {
      setBusy(null);
    }
  }

  const tileWidth = Math.floor((Math.min(width, 640) - GUTTER * 2 - GAP) / 2);
  const grid = layout === "grid";

  const header = (
    <View style={{ gap: 14, paddingBottom: 14 }}>
      <TopBar end={<LayoutSwitch value={layout} onChange={setLayout} />} />
      <View
        style={{
          alignSelf: "flex-start",
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
          height: 22,
          paddingHorizontal: 7,
          marginTop: -8,
          borderRadius: t.radii.xs,
          borderWidth: 1,
          borderColor: t.colors.line,
        }}
      >
        <Icon name="padlock" size={11} tone="faint" />
        <Text face="mono" size={10} weight={600} tone="faint">
          {tr("private")}
        </Text>
      </View>
      <SearchField value={q} onChange={setQ} />
      <SinceStrip
        since={since}
        busy={busy === "gone"}
        onRemoveGone={() =>
          void act("gone", removeGone, (r) => toast.show(ta("goneRemoved", { n: num(obj(r).removed) }), "success"))
        }
      />
      <KindTabs value={kind} counts={counts} onChange={setKind} />
      <ListsRow chips={chips} value={listId} onChange={setListId} onNew={() => setNewList("")} />
    </View>
  );

  const empty = failed ? (
    <EmptyState
      icon="alert"
      title={tErr("title")}
      text={tErr("text")}
      action={<Button label={tActions("retry")} variant="outline" onPress={reload} />}
    />
  ) : !page ? (
    <View style={{ gap: GAP }}>
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} height={112} radius={t.radii.xl} />
      ))}
    </View>
  ) : (
    <View
      testID="saved-empty"
      style={{
        padding: 24,
        borderRadius: t.radii.lg,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: t.colors.line,
      }}
    >
      <Text size={13.5} tone="muted" align="center">
        {tr("empty")}
      </Text>
    </View>
  );

  const footer = (
    <View style={{ gap: 18, paddingTop: 18 }}>
      {isStore && watch.length ? <Watch rows={watch} /> : null}
      <Text
        size={12}
        tone="faint"
        style={{ paddingTop: 12, borderTopWidth: 1, borderStyle: "dashed", borderTopColor: t.colors.lineHi }}
      >
        {tr("onlyCount")}
      </Text>
    </View>
  );

  return (
    <Screen
      scroll={false}
      edges={["top", "bottom"]}
      contentStyle={{ paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, gap: 0 }}
      testID="saved"
      footer={
        since.changed ? (
          <Button
            testID="mark-seen"
            label={tr("since.markSeen")}
            icon="check"
            variant="secondary"
            size="lg"
            block
            loading={busy === "seen"}
            onPress={() => void act("seen", () => markSeen())}
          />
        ) : undefined
      }
    >
      <FlatList
        key={layout}
        data={items}
        keyExtractor={(i) => str(i.key)}
        numColumns={grid ? 2 : 1}
        columnWrapperStyle={grid ? { gap: GAP } : undefined}
        ItemSeparatorComponent={Gap}
        contentContainerStyle={{ paddingHorizontal: GUTTER, paddingTop: 8, paddingBottom: 28 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={footer}
        renderItem={({ item }) => (
          <SavedItem
            it={item}
            layout={layout}
            lists={lists}
            width={grid ? tileWidth : undefined}
            onMore={(it) => setSheetKey(str(it.key))}
            onNote={(it) => setSheetKey(str(it.key))}
            onAlert={(it) =>
              void act("alert", () => updateSaved("product", itemId(it), { alert_price: !(it.alert_price === true) }))
            }
          />
        )}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              reload();
            }}
            tintColor={t.colors.red}
            colors={[t.colors.red]}
            progressBackgroundColor={t.colors.panel2}
          />
        }
      />

      <ItemSheet
        it={sheetItem}
        lists={lists}
        onClose={() => setSheetKey(null)}
        onChanged={reload}
        onRemoved={() => {
          setSheetKey(null);
          toast.show(ta("removed"), "success");
          reload();
        }}
      />

      <Sheet
        open={newList !== null}
        onClose={() => setNewList(null)}
        title={tr("lists.new")}
        footer={
          <Button
            label={tr("lists.add")}
            block
            size="lg"
            disabled={!newList?.trim()}
            loading={busy === "newList"}
            onPress={() => {
              const name = (newList ?? "").trim();
              if (!name) return;
              void act("newList", () => createList(name), () => setNewList(null));
            }}
          />
        }
      >
        <Input
          autoFocus
          value={newList ?? ""}
          onChangeText={setNewList}
          placeholder={tr("lists.new")}
          accessibilityLabel={tr("lists.new")}
          maxLength={60}
        />
      </Sheet>
    </Screen>
  );
}

/** "Prix à suivre" (a verified store): other stores' products it saved, their price over time, its nearest own. */
function Watch({ rows }: { rows: WatchRow[] }) {
  const t = useTheme();
  const tr = useTranslations("saved.watch");
  return (
    <View style={{ gap: 8 }} testID="price-watch">
      <Text caps size={10.5} tone="muted">
        {tr("k")}
      </Text>
      {rows.map((r) => (
        <Card key={r.id} onPress={() => router.push(productHref(r.id) as Href)} style={{ gap: 4, borderRadius: t.radii.lg }}>
          <Text size={14} weight={700} numberOfLines={1}>
            {r.name}
          </Text>
          <Text size={12.5} tone="muted" numberOfLines={1}>
            {r.store}
          </Text>
          <Text face="mono" size={12.5} tone="muted">
            {`${r.history} ${tr("dt")}`}
          </Text>
          {r.own ? (
            <Text size={12.5}>
              {`${tr("yours")} `}
              <Text size={12.5} weight={700}>
                {r.own.name}
              </Text>
              {` · ${r.own.price} ${tr("dt")}`}
            </Text>
          ) : null}
        </Card>
      ))}
    </View>
  );
}
