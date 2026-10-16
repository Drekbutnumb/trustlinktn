import { router, useLocalSearchParams, type Href } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, Share, View } from "react-native";

import { PriceTag } from "@/components/brand";
import { Button, Card, Divider, Pill, Segmented, Sheet, Text } from "@/components/ui";
import { useGuideAnchor } from "@/features/guide";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { ROUTES, dashboardHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { DashboardFrame } from "../../frame/DashboardFrame";
import { refreshDashboardCounts } from "../../frame/head";
import { useErrorText, useIsStore, useLoad } from "../../hooks";
import {
  activeFilters,
  bulkOf,
  columnTone,
  doneState,
  labelText,
  nameOf,
  pagedRows,
  storeOrderHref,
} from "../../logic";
import {
  confirmMany,
  getBoard,
  listStore,
  packing,
  storeAction,
  type BoardItem,
  type StoreOrderRow,
  type StoreTab,
} from "../../orders/api";
import { BOARD_COLUMNS, type BoardColumn } from "../../orders/data";
import { CheckBox, LoadBlock, PillRow } from "../parts";
import { CardSheet } from "./CardSheet";
import { MovesSheet } from "./MovesSheet";
import { NewOrderSheet } from "./NewOrderSheet";
import { OrderCard } from "./OrderCard";
import { PackMode } from "./PackMode";

type Source = "all" | "market" | "book";

/**
 * "Ma boutique › Commandes" (drawing dashboard-desktop, tab orders; the website's StoreOrdersScreen
 * and StoreOrdersBoard): the board by default, "Tout le carnet" (`?view=list`) for the whole list.
 * `?new=1` opens "Commande hors Marché".
 */
export function StoreOrdersScreen() {
  const params = useLocalSearchParams<{ view?: string }>();
  return params.view === "list" ? <BookList /> : <Board />;
}

/* ---------------------------------------------------------------- the board */

/**
 * The board on the phone: the columns (à confirmer, à préparer, chez le livreur, attend l'acheteur,
 * terminées) become a switch with their numbers, the only strip under the job line; the orders of
 * the Marché and of the order book together. Two chips under it: "Filtres · n" (where the orders
 * came from, the governorate, in a sheet) and "Mode préparation" (packs today's parcels). A card
 * opens its order; its next move (the website's `boardMove`) is its button, or its long-press sheet
 * (the website drags the card to the next column); every other move behind "⋯". Picked cards: the
 * bulk bar at the bottom ("Créer les expéditions" only for what a carrier takes). Under the column:
 * "Vérifier un acheteur" (and "Tout le carnet" under Terminées).
 */
function Board() {
  const t = useTranslations("orders.board");
  const tStore = useTranslations("orders.store");
  const tMarket = useTranslations("market");
  const tApp = useTranslations("app.dashboard");
  const lang = useLocale();
  const theme = useTheme();
  const isStore = useIsStore();
  const errorText = useErrorText();
  const params = useLocalSearchParams<{ new?: string }>();
  // the guide "Premiers pas" lights the board's columns up ("Les commandes, du début à la fin")
  const anchor = useGuideAnchor("board");
  const [source, setSource] = useState<Source>("all");
  const [gov, setGov] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const board = useLoad(
    (signal) =>
      getBoard(
        { source: source === "all" ? undefined : source, governorate: gov ?? undefined },
        signal,
      ),
    JSON.stringify([source, gov, round]),
    isStore,
  );
  const [column, setColumn] = useState<BoardColumn | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [pack, setPack] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const filters = activeFilters(source, gov);
  const [moves, setMoves] = useState<BoardItem | null>(null);
  const [card, setCard] = useState<{ o: BoardItem; column: BoardColumn } | null>(null);
  const reload = () => setRound((n) => n + 1);

  const data = board.data;
  const items = useMemo(() => data?.columns.flatMap((c) => c.items) ?? [], [data]);
  const { sel, canConfirm, canShip } = bulkOf(items, picked);
  const toPrepare = data?.columns.find((c) => c.key === "to_prepare")?.items ?? [];
  const firstBusy = BOARD_COLUMNS.find(
    (k) => (data?.columns.find((c) => c.key === k)?.count ?? 0) > 0,
  );
  const shown: BoardColumn = column ?? firstBusy ?? "to_confirm";
  const col = data?.columns.find((c) => c.key === shown);
  const pick = (id: string, on: boolean) =>
    setPicked((p) => (on ? (p.includes(id) ? p : [...p, id]) : p.filter((x) => x !== id)));

  // every move ends the same way: the picks cleared, the tab numbers and the board read again
  const act = async (run: () => Promise<unknown>) => {
    setBusy(true);
    await run().catch(() => undefined);
    setBusy(false);
    setPicked([]);
    void refreshDashboardCounts();
    reload();
  };
  const cash = (total: string) => t("label.cash", { total: formatDinars(total, lang) });

  const footer = sel.length ? (
    <View style={{ gap: 8 }} testID="board-bulk">
      <Text weight={700} size={13.5}>
        {t("bulk.picked", { n: sel.length })}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Button
          label={t("bulk.confirm", { n: canConfirm.length })}
          size="sm"
          variant="outline"
          disabled={busy || canConfirm.length === 0}
          testID="bulk-confirm"
          onPress={() =>
            void act(() => Promise.all(canConfirm.map((o) => storeAction(o.id, "confirm"))))
          }
        />
        <Button
          label={t("bulk.ship", { n: canShip.length })}
          size="sm"
          variant="outline"
          disabled={busy || canShip.length === 0}
          testID="bulk-ship"
          onPress={() => void act(() => Promise.all(canShip.map((o) => storeAction(o.id, "ship"))))}
        />
        <Button
          label={t("bulk.labels")}
          size="sm"
          icon="share"
          onPress={() =>
            void Share.share({ title: t("label.title"), message: labelText(sel, cash) })
          }
        />
        <Button
          label={t("bulk.none")}
          size="sm"
          variant="ghost"
          haptic={false}
          onPress={() => setPicked([])}
        />
      </View>
    </View>
  ) : null;

  return (
    <DashboardFrame
      tab="orders"
      onRefresh={() => board.reload()}
      footer={footer}
      testID="store-orders"
    >
      <View style={{ gap: 14 }} testID="orders-board">
        <View {...anchor} style={{ gap: 14 }}>
          <Segmented
            testID="board-columns"
            options={BOARD_COLUMNS.map((k) => ({
              id: k,
              label: t(`col.${k}.title`),
              count: data?.columns.find((c) => c.key === k)?.count ?? 0,
            }))}
            value={shown}
            onChange={setColumn}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Pill
              icon="sliders"
              label={filters ? tMarket("filtersN", { n: filters }) : tMarket("filters")}
              onPress={() => setFiltering(true)}
              testID="board-filters"
            />
            <Pill
              icon="box"
              label={t("pack.k")}
              count={toPrepare.length}
              onPress={() => setPack(true)}
              testID="pack-open"
            />
          </View>
        </View>

        {!data ? (
          <LoadBlock
            loading={board.loading}
            error={board.error ? errorText(board.error) : null}
            onRetry={() => void board.reload()}
          />
        ) : (
          <View style={{ gap: 10 }} testID={`board-col-${shown}`}>
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  marginTop: 6,
                  backgroundColor: theme.colors[columnTone(shown)],
                }}
              />
              <View style={{ flex: 1, gap: 2 }}>
                <Text weight={700} size={15}>
                  {t(`col.${shown}.title`)}
                </Text>
                <Text size={12.5} tone="muted">
                  {t(`col.${shown}.sub`)}
                </Text>
              </View>
              <Text face="display" weight={700} size={24} lineHeight={26}>
                {col?.count ?? 0}
              </Text>
            </View>
            {shown === "done" ? (
              <Done items={col?.items ?? []} />
            ) : (col?.items ?? []).length === 0 ? (
              <Text tone="muted" size={13.5} align="center" style={{ paddingVertical: 20 }}>
                {tStore("empty")}
              </Text>
            ) : (
              (col?.items ?? []).map((o) => (
                <OrderCard
                  key={o.id}
                  o={o}
                  column={shown}
                  picked={picked.includes(o.id)}
                  onPick={(on) => pick(o.id, on)}
                  busy={busy}
                  onAct={act}
                  onMore={() => setMoves(o)}
                  onLongPress={() => setCard({ o, column: shown })}
                />
              ))
            )}
            <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 20 }}>
              {shown === "done" ? (
                <BoardLink
                  label={t("allDone")}
                  onPress={() => router.push(`${dashboardHref("orders")}?view=list` as Href)}
                />
              ) : null}
              <BoardLink
                label={t("checkBuyer")}
                onPress={() => router.push(ROUTES.check as Href)}
              />
            </View>
          </View>
        )}

        <Sheet
          open={filtering}
          onClose={() => setFiltering(false)}
          title={tMarket("filters")}
          testID="board-filter-sheet"
          footer={
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button
                label={tMarket("filterPanel.clearAll")}
                variant="outline"
                haptic={false}
                disabled={filters === 0}
                style={{ flex: 1 }}
                testID="board-filters-clear"
                onPress={() => {
                  setSource("all");
                  setGov(null);
                }}
              />
              <Button
                label={tApp("filtersShow")}
                style={{ flex: 1 }}
                testID="board-filters-show"
                onPress={() => setFiltering(false)}
              />
            </View>
          }
        >
          <View style={{ gap: 8 }}>
            <Text caps size={10.5} tone="muted">
              {t("sourceAria")}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {(["all", "market", "book"] as const).map((k) => (
                <Pill
                  key={k}
                  role="radio"
                  label={t(`source.${k}`)}
                  count={data?.sources[k] ?? ""}
                  on={source === k}
                  onPress={() => setSource(k)}
                  testID={`board-source-${k}`}
                />
              ))}
            </View>
          </View>
          {data && data.governorates.length > 0 ? (
            <View style={{ gap: 8 }}>
              <Text caps size={10.5} tone="muted">
                {t("governorate")}
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Pill
                  role="radio"
                  label={t("allGov")}
                  on={gov === null}
                  onPress={() => setGov(null)}
                  testID="board-gov-all"
                />
                {data.governorates.map((g) => (
                  <Pill
                    key={g.code}
                    role="radio"
                    label={nameOf(g.name, lang)}
                    count={g.n}
                    on={gov === g.code}
                    onPress={() => setGov(gov === g.code ? null : g.code)}
                    testID={`board-gov-${g.code}`}
                  />
                ))}
              </View>
            </View>
          ) : null}
        </Sheet>
        <PackMode
          open={pack}
          items={toPrepare}
          onClose={() => setPack(false)}
          onDone={() => void act(() => Promise.resolve())}
        />
        <NewOrderSheet
          open={params.new === "1"}
          onClose={() => router.setParams({ new: undefined })}
          onCreated={reload}
        />
        <MovesSheet order={moves} onClose={() => setMoves(null)} onDone={reload} />
        <CardSheet
          card={card}
          picked={card ? picked.includes(card.o.id) : false}
          busy={busy}
          onClose={() => setCard(null)}
          onMove={(o, move) => void act(() => storeAction(o.id, move.action))}
          onPick={(o, on) => pick(o.id, on)}
        />
      </View>
    </DashboardFrame>
  );
}

/** A text link under the board's column ("Vérifier un acheteur ›"), a 44 px tap target. */
function BoardLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="link"
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44,
        justifyContent: "center",
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text weight={700} size={13.5}>
        {label} ›
      </Text>
    </Pressable>
  );
}

/** Terminées: the newest finished orders and how they went, said by both sides (or on its own). */
function Done({ items }: { items: BoardItem[] }) {
  const t = useTranslations("orders.board");
  const lang = useLocale();
  const format = useFormatter();
  return (
    <Card padded={false}>
      {items.map((o, i) => {
        const state = doneState(o.went_well);
        return (
          <View key={o.id}>
            {i > 0 ? <Divider /> : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push(storeOrderHref(o.id) as Href)}
              style={{ paddingHorizontal: 14, paddingVertical: 11, gap: 3 }}
            >
              <Text weight={700} size={14} numberOfLines={1}>
                {o.lines_summary?.first_name ?? o.reference}
              </Text>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                <Text face="mono" size={11.5} tone="muted">
                  {o.reference}
                </Text>
                <Text face="mono" size={11.5} tone="muted">
                  {formatDinars(o.total, lang)} {t("dt")}
                </Text>
              </View>
              <Text
                size={12}
                weight={700}
                tone={state === "both" ? "green" : state === "one" ? "muted" : "redText"}
              >
                {state === "toSay" && o.went_well?.auto_on
                  ? t("done.toSay", {
                      day: format.dateTime(new Date(o.went_well.auto_on), {
                        day: "2-digit",
                        month: "2-digit",
                      }),
                    })
                  : t(`done.${state === "toSay" ? "toSayNow" : state}`)}
              </Text>
            </Pressable>
          </View>
        );
      })}
    </Card>
  );
}

/* ---------------------------------------------------------------- "Tout le carnet" */

const TABS: readonly StoreTab[] = ["all", "to_do", "on_the_way", "done"];

/** The next pages of one tab, kept for the key they were read with (a new tab or a reload starts
 * again from the first page). */
interface More {
  key: string;
  items: StoreOrderRow[];
  cursor: string | null;
}

/**
 * "Tout le carnet" (`?view=list`, the website's list): the counts, the cash the carriers will
 * collect, the tabs, bulk confirmation and the packing list; one order opens its page. A page ends
 * with "Voir plus" while the API gives a `next_cursor` (never endless).
 */
function BookList() {
  const t = useTranslations("orders.store");
  const lang = useLocale();
  const theme = useTheme();
  const isStore = useIsStore();
  const errorText = useErrorText();
  const [tab, setTab] = useState<StoreTab>("to_do");
  const [round, setRound] = useState(0);
  const key = `${tab}|${round}`;
  const data = useLoad((signal) => listStore({ tab }, signal), key, isStore);
  const [more, setMore] = useState<More | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [pack, setPack] = useState<Awaited<ReturnType<typeof packing>> | null>(null);
  const [busy, setBusy] = useState(false);
  const extra = more?.key === key ? more : null;
  const cursor = extra ? extra.cursor : (data.data?.next_cursor ?? null);
  const rows = pagedRows(data.data?.items ?? [], extra?.items ?? []);
  const toConfirm = rows.filter((o) => o.next_action === "confirm").map((o) => o.id);

  // "Voir plus": the next page of the same tab, after the ones already read
  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await listStore({ tab, cursor });
      setMore({ key, items: [...(extra?.items ?? []), ...page.items], cursor: page.next_cursor });
    } catch {
      // the button stays: one more press tries again
    } finally {
      setLoadingMore(false);
    }
  };

  const footer =
    toConfirm.length > 0 ? (
      <Button
        label={t("confirmPicked", { n: picked.length })}
        block
        disabled={picked.length === 0 || busy}
        loading={busy}
        onPress={async () => {
          setBusy(true);
          await confirmMany(picked).catch(() => undefined);
          setBusy(false);
          setPicked([]);
          void refreshDashboardCounts();
          setRound((n) => n + 1);
        }}
      />
    ) : null;

  return (
    <DashboardFrame
      tab="orders"
      onRefresh={() => {
        // pulled: the first page again
        setMore(null);
        return data.reload();
      }}
      footer={footer}
      testID="store-orders"
    >
      <View style={{ gap: 14 }}>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            borderWidth: 1,
            borderColor: theme.colors.line,
            borderRadius: theme.radii.tile,
            backgroundColor: theme.colors.panel,
            overflow: "hidden",
          }}
        >
          {(["to_do", "on_the_way", "done", "all"] as const).map((k, i) => (
            <View
              key={k}
              style={{
                width: "50%",
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderColor: theme.colors.line,
                borderEndWidth: i % 2 === 0 ? 1 : 0,
                borderTopWidth: i >= 2 ? 1 : 0,
              }}
            >
              <Text caps size={10.5} tone="muted">
                {t(`tabs.${k}`)}
              </Text>
              <Text face="display" weight={700} size={22}>
                {data.data?.counts?.[k] ?? 0}
              </Text>
            </View>
          ))}
        </View>
        <Text size={13}>
          {t("toCollect")}{" "}
          <Text face="mono" weight={700} size={13}>
            {formatDinars(data.data?.to_collect ?? 0, lang)} {t("dt")}
          </Text>
          <Text size={13} tone="muted">
            {" "}
            · {t("toCollectNote")}
          </Text>
        </Text>
        <PillRow>
          {TABS.map((k) => (
            <Pill
              size="lg"
              key={k}
              label={t(`tabs.${k}`)}
              on={tab === k}
              onPress={() => setTab(k)}
              testID={`store-orders-tab-${k}`}
            />
          ))}
        </PillRow>
        <Button
          label={t("packing")}
          variant="secondary"
          icon="box"
          onPress={async () => setPack(await packing().catch(() => null))}
        />
        {pack ? (
          <Card testID="packing">
            <View style={{ gap: 6 }}>
              <Text caps size={10.5} tone="muted">
                {t("packingK")}
              </Text>
              {(pack.items ?? []).map((p, i) => (
                <View key={i}>
                  {i > 0 ? <Divider /> : null}
                  <View style={{ paddingVertical: 6, gap: 2 }}>
                    <Text size={13.5}>
                      {p.quantity} × {p.name}{" "}
                      <Text size={13} tone="muted">
                        {Object.values(p.options ?? {}).join(", ")}
                      </Text>
                    </Text>
                    <Text face="mono" size={12} tone="muted">
                      {(p.orders ?? []).join(", ")}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </Card>
        ) : null}

        {!data.data ? (
          <LoadBlock
            loading={data.loading}
            error={data.error ? errorText(data.error) : null}
            onRetry={() => void data.reload()}
          />
        ) : rows.length === 0 ? (
          <View
            testID="store-orders-empty"
            style={{
              borderWidth: 1,
              borderStyle: "dashed",
              borderColor: theme.colors.line,
              borderRadius: theme.radii.md,
              padding: 24,
            }}
          >
            <Text tone="muted" align="center">
              {t("empty")}
            </Text>
          </View>
        ) : (
          rows.map((o) => (
            <View
              key={o.id}
              testID="store-order-row"
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                paddingStart: 14,
                borderRadius: theme.radii.md,
                borderWidth: 1,
                borderColor: theme.colors.line,
                backgroundColor: theme.colors.panel,
              }}
            >
              {o.next_action === "confirm" ? (
                <CheckBox
                  on={picked.includes(o.id)}
                  label={t("pick", { ref: o.reference })}
                  onChange={(on) =>
                    setPicked((p) => (on ? [...p, o.id] : p.filter((x) => x !== o.id)))
                  }
                />
              ) : null}
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push(storeOrderHref(o.id) as Href)}
                style={({ pressed }) => ({
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  paddingVertical: 14,
                  paddingEnd: 14,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text face="mono" size={11} tone="muted" numberOfLines={1}>
                    {o.reference} · {o.source === "market" ? t("sourceMarket") : t("sourceBook")}
                    {o.buyer?.nickname ? ` · @${o.buyer.nickname}` : ""}
                  </Text>
                  <Text weight={700} size={14} numberOfLines={1}>
                    {o.lines_summary?.first_name ?? o.reference}
                    {(o.lines_summary?.count ?? 1) > 1
                      ? ` + ${(o.lines_summary?.count ?? 1) - 1}`
                      : ""}
                  </Text>
                  <Text size={12.5} tone="muted">
                    {nameOf(o.status_name, lang) || o.status}
                  </Text>
                  {o.next_action ? (
                    <View
                      style={{
                        alignSelf: "flex-start",
                        marginTop: 4,
                        borderWidth: 1,
                        borderColor: theme.colors.redLine,
                        borderRadius: theme.radii.xs,
                        paddingHorizontal: 7,
                        paddingVertical: 2,
                      }}
                    >
                      <Text size={11.5} weight={700} tone="redText">
                        {t(`next.${o.next_action as "confirm"}`)}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <PriceTag amount={formatDinars(o.total, lang)} unit={t("dt")} />
              </Pressable>
            </View>
          ))
        )}
        {data.data && rows.length > 0 && cursor && !data.loading ? (
          <Button
            label={t("more")}
            variant="outline"
            block
            loading={loadingMore}
            disabled={loadingMore}
            haptic={false}
            testID="store-orders-more"
            onPress={() => void loadMore()}
          />
        ) : null}
      </View>
    </DashboardFrame>
  );
}
