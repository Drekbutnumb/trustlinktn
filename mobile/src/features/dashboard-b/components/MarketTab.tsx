import { useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { Circle, Line, Rect } from "react-native-svg";

import { Button, Card, Icon, Input, Text } from "@/components/ui";
import { newProductHref } from "@/features/dashboard";
import { ApiError } from "@/lib/api";
import { useAppLocale, useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { dashboardHref, ROUTES, storeHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  findStores,
  followStore,
  getBench,
  getMarketBoard,
  getWatch,
  unfollowStore,
  type DirectoryStore,
  type MarketBoard,
} from "../dashboard/api";
import { prefillOf } from "../dashboard/tools";
import {
  benchGap,
  benchPlaces,
  nameOf,
  pickPriceItem,
  positionTone,
  pricePosition,
  trendText,
  trendTone,
  type BenchRow,
} from "../logic";
import { CardHead, go, ListCard, LoadState, Pills, Quiet, useLoad, useWidth } from "./parts";

const TINT = "stepBlue" as const;

/**
 * "Ma boutique › Marché" (drawing dashboard-desktop, tab market; website MarketScreen): my prices
 * among close products of other stores (public prices only), what buyers search (and what finds
 * nothing), sold-out sizes with a waiting list, the watch on the stores I follow, hashtags.
 * Nothing here changes anyone's place on the Marché (sorting stays neutral).
 */
export function MarketTab({ sub }: { sub: string | null }) {
  const loaded = useLoad((signal) => getMarketBoard(signal));
  const board = loaded.data;
  if (sub === "watch") return <WatchBox />;
  if (!board) return <LoadState failed={loaded.failed} onRetry={() => void loaded.reload()} />;
  return (
    <View testID="market-tab">
      {sub === "demand" ? (
        <Demand board={board} />
      ) : sub === "tags" ? (
        <Tags board={board} />
      ) : (
        <Prices board={board} />
      )}
    </View>
  );
}

/* ---------------------------------------------------------------- Les prix */

function Prices({ board }: { board: MarketBoard }) {
  const t = useTranslations("dashboard.market");
  const locale = useLocale();
  const theme = useTheme();
  const dt = t("dt");
  const [pick, setPick] = useState<string | null>(null);
  const items = board.prices;
  const p = pickPriceItem(items, pick);
  if (!p) return <Quiet>{t("position.none")}</Quiet>;
  const pos = pricePosition(p);
  return (
    <View style={{ gap: 14 }} testID="market-prices">
      <View accessibilityLabel={t("productsAria")}>
        <Pills
          options={items.map((x) => ({
            id: x.product_id,
            label: x.name,
            dot: positionTone(x.position),
          }))}
          value={p.product_id}
          onChange={setPick}
        />
      </View>
      <Card>
        <Text caps size={10.5} tone="muted">
          {t("whereK")}
        </Text>
        <Text face="display" weight={700} size={21} lineHeight={26} style={{ marginTop: 4 }}>
          {pos.gap == null
            ? t("position.none")
            : pos.gap > 0
              ? t("above", { n: pos.gap })
              : pos.gap < 0
                ? t("below", { n: -pos.gap })
                : t("atMedian")}
        </Text>
        {p.close.length ? (
          <>
            <Text size={13.5} tone="muted" style={{ marginTop: 4 }}>
              {t("rangeSay", {
                name: p.name,
                n: p.close.length,
                stores: pos.stores,
                lo: formatDinars(pos.lo, locale),
                hi: formatDinars(pos.hi, locale),
              })}
            </Text>
            <PriceRange
              close={p.close.map((c) => Number(c.price))}
              at={pos.at}
              mine={pos.mine}
              median={pos.median}
              mineLabel={t("you", { v: formatDinars(pos.mine, locale) })}
              medianLabel={
                pos.median != null
                  ? t("medianLabel", { v: formatDinars(pos.median, locale) })
                  : null
              }
            />
          </>
        ) : null}
        <Text size={12.5} tone="muted" style={{ marginTop: 6 }}>
          {t("alertNote")}
        </Text>
      </Card>
      {p.close.length ? (
        <Card testID="market-closest">
          <Text caps size={10.5} tone="muted" style={{ marginBottom: 4 }}>
            {t("closestK")}
          </Text>
          {pos.closest.map((c, i) => (
            <View
              key={c.product_id}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                paddingVertical: 9,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: theme.colors.line2,
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text size={14} weight={700} numberOfLines={1}>
                  {c.name}
                </Text>
                {c.store.slug ? (
                  <Pressable
                    accessibilityRole="link"
                    hitSlop={8}
                    onPress={() => go(storeHref(c.store.slug!))}
                  >
                    <Text size={12.5} tone="muted" style={{ textDecorationLine: "underline" }}>
                      {c.store.name}
                    </Text>
                  </Pressable>
                ) : (
                  <Text size={12.5} tone="muted">
                    {c.store.name}
                  </Text>
                )}
              </View>
              <View style={{ alignItems: "flex-end", gap: 2 }}>
                <Text face="mono" weight={700} size={13.5}>
                  {formatDinars(c.price, locale)} {dt}
                </Text>
                <Text
                  size={12}
                  weight={c.diff < 0 ? 700 : 400}
                  tone={c.diff < 0 ? "text" : "muted"}
                >
                  {c.diff < 0
                    ? t("cheaper", { v: formatDinars(-c.diff, locale) })
                    : c.diff > 0
                      ? t("dearer", { v: formatDinars(c.diff, locale) })
                      : t("samePrice")}
                </Text>
              </View>
            </View>
          ))}
        </Card>
      ) : null}
      <BenchBox />
    </View>
  );
}

/** The line of close prices: a dot per close product, the median's tick, my red dot. */
function PriceRange({
  close,
  at,
  mine,
  median,
  mineLabel,
  medianLabel,
}: {
  close: number[];
  at: (v: number) => number;
  mine: number;
  median: number | null;
  mineLabel: string;
  medianLabel: string | null;
}) {
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const [w, onLayout] = useWidth();
  const pad = 10;
  // x from the start side (prices grow towards the end, as the website's inset-inline-start)
  const x = (v: number) => pad + (at(v) / 100) * (w - 2 * pad);
  const sx = (v: number) => (rtl ? w - x(v) : x(v));
  const H = 44;
  const y = 22;
  /** A label beside its mark, kept inside the line (towards the middle). */
  const near = (v: number) =>
    at(v) <= 50 ? { start: Math.max(0, x(v) - 8) } : { end: Math.max(0, w - x(v) - 8) };
  return (
    <View
      style={{ marginTop: 14 }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View onLayout={onLayout} style={{ height: 18 }}>
        {w ? (
          <Text
            face="mono"
            size={11}
            tone="redText"
            style={{ position: "absolute", top: 0, ...near(mine) }}
          >
            {mineLabel}
          </Text>
        ) : null}
      </View>
      <View style={{ height: H }}>
        {w ? (
          <Svg width={w} height={H}>
            <Rect x={pad} y={y - 1} width={w - 2 * pad} height={2} fill={theme.colors.lineHi} />
            {close.map((v, i) => (
              <Circle key={i} cx={sx(v)} cy={y} r={5} fill={theme.colors.muted} />
            ))}
            {median != null ? (
              <Line
                x1={sx(median)}
                x2={sx(median)}
                y1={y - 16}
                y2={y + 16}
                stroke={theme.colors.text}
                strokeWidth={1}
              />
            ) : null}
            <Circle cx={sx(mine)} cy={y} r={7} fill={theme.colors.red} />
          </Svg>
        ) : null}
      </View>
      <View style={{ height: 18 }}>
        {w && medianLabel && median != null ? (
          <Text
            face="mono"
            size={11}
            tone="muted"
            style={{ position: "absolute", top: 0, ...near(median) }}
          >
            {medianLabel}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** "Vous et votre catégorie": three facts of mine against the category's median, the red bar is me. */
function BenchBox() {
  const t = useTranslations("dashboard.market.bench");
  const locale = useLocale();
  const theme = useTheme();
  const bench = useLoad((signal) => getBench(signal));
  if (!bench.data) return null;
  const show = (v: number | null | undefined, unit: string) => {
    if (v == null) return "—";
    if (unit === "minutes")
      return v < 60 ? t("min", { n: Math.round(v) }) : t("hours", { n: Math.round(v / 60) });
    if (unit === "days")
      return t("days", {
        n: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(v),
      });
    return t("pct", { n: Math.round(v) });
  };
  return (
    <Card testID="market-bench">
      <CardHead tint={TINT}>{t("k")}</CardHead>
      {(bench.data.rows as BenchRow[]).map((r, i, all) => {
        const places = benchPlaces(r);
        return (
          <View
            key={r.key}
            style={{
              paddingVertical: 10,
              gap: 6,
              borderBottomWidth: i < all.length - 1 ? 1 : 0,
              borderBottomColor: theme.colors.line2,
            }}
          >
            <Text size={14} weight={700}>
              {t(`rows.${r.key}` as "rows.reply_time")}
            </Text>
            <Text size={13} tone="muted">
              <Text size={13} weight={700} tone="redText">
                {t("you", { v: show(r.mine, r.unit) })}
              </Text>
              {" · "}
              {r.under_five ? t("fewStores") : t("category", { v: show(r.median, r.unit) })}
            </Text>
            {places ? (
              <View style={{ height: 16, justifyContent: "center" }}>
                <View
                  style={{
                    height: 8,
                    borderRadius: theme.radii.bar,
                    borderWidth: 1,
                    borderStyle: "dashed",
                    borderColor: theme.colors.lineHi,
                  }}
                />
                <View
                  style={{
                    position: "absolute",
                    start: `${places.median}%`,
                    top: 3,
                    width: 2,
                    height: 10,
                    marginStart: -1,
                    borderRadius: 1,
                    backgroundColor: theme.colors.muted,
                  }}
                />
                <View
                  style={{
                    position: "absolute",
                    start: `${places.mine}%`,
                    top: 0,
                    width: 3,
                    height: 16,
                    marginStart: -1.5,
                    borderRadius: 1.5,
                    backgroundColor: theme.colors.red,
                  }}
                />
              </View>
            ) : null}
            {r.better != null && !r.under_five ? (
              <Text size={12.5} weight={r.better ? 400 : 700} tone={r.better ? "muted" : "text"}>
                {r.better
                  ? t(`say.${r.key}.better` as "say.reply_time.better")
                  : t(`say.${r.key}.worse` as "say.as_pictured.worse", { n: benchGap(r) })}
              </Text>
            ) : null}
          </View>
        );
      })}
      <Text size={12} tone="muted" style={{ marginTop: 6 }}>
        {t("note", { n: bench.data.stores })}
      </Text>
    </Card>
  );
}

/* ---------------------------------------------------------------- La demande */

function Demand({ board }: { board: MarketBoard }) {
  const t = useTranslations("dashboard.market");
  const locale = useLocale();
  const d = board.demand;
  return (
    <View style={{ gap: 14 }} testID="market-demand">
      <List title={t("searchesK")} rows={d.searches.map((s) => ({ k: s.q, v: String(s.n) }))} />
      <EmptySearches rows={d.empty} />
      <List
        title={t("soldOutK")}
        rows={d.sold_out.map((s) => ({
          k: `${s.name} · ${Object.values(s.options).join(" / ")}`,
          v: t("waiting", { n: s.waiting }),
          href: dashboardHref("stock"),
        }))}
      />
      <List
        title={t("savesK")}
        rows={d.saves.map((s) => ({ k: nameOf(s.category.name, locale), v: String(s.n) }))}
      />
    </View>
  );
}

/** "Ce qui ne trouve rien" (drawn: "Cherché, mais introuvable"): each search with "Créer ce
 * produit", which opens the product window with the search's words as a draft. */
function EmptySearches({ rows }: { rows: MarketBoard["demand"]["empty"] }) {
  const t = useTranslations("dashboard.market");
  const theme = useTheme();
  return (
    <Card testID="market-empty">
      <Text caps size={10.5} tone="muted">
        {t("emptyK")}
      </Text>
      <Text size={12.5} tone="muted" style={{ marginTop: 3 }}>
        {t("emptyNote")}
      </Text>
      <View style={{ marginTop: 6 }}>
        {rows.length === 0 ? (
          <Text size={13.5} tone="muted" style={{ paddingVertical: 6 }}>
            —
          </Text>
        ) : null}
        {rows.map((r) => (
          <View
            key={r.q}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              minHeight: 52,
              paddingVertical: 4,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.line2,
            }}
          >
            <View style={{ flex: 1, gap: 1 }}>
              <Text size={14} numberOfLines={2}>
                {r.q}
              </Text>
              <Text face="mono" size={12} tone="muted">
                {t("searchesN", { n: r.n })}
              </Text>
            </View>
            <Button
              label={t("createProduct")}
              size="sm"
              variant="secondary"
              haptic={false}
              testID="create-from-search"
              onPress={() => go(newProductHref(prefillOf(r.q)))}
            />
          </View>
        ))}
      </View>
    </Card>
  );
}

function List({
  title,
  note,
  rows,
}: {
  title: string;
  note?: string;
  rows: { k: string; v: string; href?: string }[];
}) {
  const theme = useTheme();
  return (
    <Card>
      <Text caps size={10.5} tone="muted">
        {title}
      </Text>
      {note ? (
        <Text size={12.5} tone="muted" style={{ marginTop: 3 }}>
          {note}
        </Text>
      ) : null}
      <View style={{ marginTop: 6 }}>
        {rows.length === 0 ? (
          <Text size={13.5} tone="muted" style={{ paddingVertical: 6 }}>
            —
          </Text>
        ) : null}
        {rows.map((r, i) => {
          const body = (
            <>
              <Text
                size={14}
                numberOfLines={2}
                style={{ flex: 1, textDecorationLine: r.href ? "underline" : "none" }}
              >
                {r.k}
              </Text>
              <Text face="mono" size={13.5} weight={700}>
                {r.v}
              </Text>
            </>
          );
          const style = {
            flexDirection: "row" as const,
            alignItems: "center" as const,
            gap: 10,
            minHeight: 44,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.line2,
          };
          return r.href ? (
            <Pressable
              key={`${r.k}-${i}`}
              accessibilityRole="link"
              onPress={() => go(r.href!)}
              style={style}
            >
              {body}
            </Pressable>
          ) : (
            <View key={`${r.k}-${i}`} style={style}>
              {body}
            </View>
          );
        })}
      </View>
    </Card>
  );
}

/* ---------------------------------------------------------------- Hashtags */

function Tags({ board }: { board: MarketBoard }) {
  const t = useTranslations("dashboard.market");
  const tApp = useTranslations("app.dashboardB");
  const theme = useTheme();
  return (
    <View style={{ gap: 10 }} testID="market-tags">
      <Card padded={false}>
        <View style={{ flexDirection: "row", paddingHorizontal: 14, paddingVertical: 10, gap: 8 }}>
          <Text caps size={10} tone="muted" style={{ flex: 1 }}>
            {t("col.tag")}
          </Text>
          <Text caps size={10} tone="muted" style={{ width: 56, textAlign: "center" }}>
            {t("col.mine")}
          </Text>
          <Text caps size={10} tone="muted" style={{ width: 56, textAlign: "center" }}>
            {t("col.market")}
          </Text>
        </View>
        {board.tags.map((x) => (
          <Pressable
            key={x.tag}
            accessibilityRole="link"
            accessibilityLabel={tApp("searchTag", { tag: x.tag })}
            onPress={() => go(`${ROUTES.market}?q=${encodeURIComponent(`#${x.tag}`)}`)}
            style={({ pressed }) => ({
              paddingHorizontal: 14,
              paddingVertical: 10,
              gap: 3,
              borderTopWidth: 1,
              borderTopColor: theme.colors.line2,
              backgroundColor: pressed ? theme.colors.panel2 : "transparent",
            })}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text size={14} weight={700} numberOfLines={1} style={{ flex: 1 }}>
                #{x.tag}
              </Text>
              <Text face="mono" size={13.5} style={{ width: 56, textAlign: "center" }}>
                {x.mine}
              </Text>
              <Text face="mono" size={13.5} style={{ width: 56, textAlign: "center" }}>
                {x.market}
              </Text>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text size={12} tone="muted">
                {t("col.trend")}
              </Text>
              <Text face="mono" size={12.5} tone={trendTone(x.trend.percent)}>
                {`${x.trend.searches}${trendText(x.trend.percent)}`}
              </Text>
              <View style={{ flex: 1 }} />
              <Icon name="search" size={14} tone="faint" />
            </View>
          </Pressable>
        ))}
      </Card>
      <Text size={12.5} tone="muted">
        {t("tagsNote")}
      </Text>
    </View>
  );
}

/* ---------------------------------------------------------------- Veille */

function WatchBox() {
  const t = useTranslations("dashboard.market");
  const format = useFormatter();
  const locale = useLocale();
  const theme = useTheme();
  const w = useLoad((signal) => getWatch(signal));
  if (!w.data) return <LoadState failed={w.failed} onRetry={() => void w.reload()} />;
  const events = w.data.events;
  return (
    <View style={{ gap: 14 }} testID="market-watch">
      {events.length === 0 ? (
        <Card>
          <Quiet>{t("watchNone")}</Quiet>
        </Card>
      ) : (
        <ListCard>
          {events.map((e, i) => (
            <View
              key={`${e.product.id}-${e.at}-${i}`}
              style={{ paddingHorizontal: 14, paddingVertical: 11, gap: 4 }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text size={14} weight={700} numberOfLines={1} style={{ flex: 1 }}>
                  {e.store.name}
                </Text>
                <Text face="mono" size={11} tone="muted">
                  {format.relativeTime(new Date(e.at), new Date(events[0]?.at ?? e.at))}
                </Text>
              </View>
              <Text size={13.5} tone="muted">
                {t(`event.${e.kind}`, {
                  product: e.product.name,
                  from: e.from != null ? formatDinars(e.from, locale) : "",
                  to: e.to != null ? formatDinars(e.to, locale) : "",
                })}
              </Text>
              {e.close_to.length ? (
                <View
                  style={{
                    alignSelf: "flex-start",
                    borderWidth: 1,
                    borderColor: theme.colors.lineHi,
                    borderRadius: 12,
                    paddingHorizontal: 8,
                    paddingVertical: 2,
                  }}
                >
                  <Text size={11} weight={700}>
                    {t("closeToMine")}
                  </Text>
                </View>
              ) : null}
            </View>
          ))}
        </ListCard>
      )}
      <Card>
        <Text caps size={10.5} tone="muted">
          {t("followedK")}
        </Text>
        <View style={{ marginTop: 4 }} testID="watch-followed">
          {w.data.stores.map((s) => (
            <View
              key={s.profile_id}
              style={{
                minHeight: 44,
                flexDirection: "row",
                alignItems: "center",
                borderBottomWidth: 1,
                borderBottomColor: theme.colors.line2,
              }}
            >
              {s.slug ? (
                <Pressable
                  accessibilityRole="link"
                  onPress={() => go(storeHref(s.slug!))}
                  style={{ flex: 1, minHeight: 44, justifyContent: "center" }}
                >
                  <Text size={14} weight={700} numberOfLines={1}>
                    {s.name}
                  </Text>
                </Pressable>
              ) : (
                <Text size={14} numberOfLines={1} style={{ flex: 1 }}>
                  {s.name}
                </Text>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("watch.unfollow", { name: s.name })}
                testID="watch-unfollow"
                onPress={() =>
                  void unfollowStore(s.profile_id).then(
                    () => w.reload(),
                    () => undefined,
                  )
                }
                style={({ pressed }) => ({
                  width: 44,
                  height: 44,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                  borderRadius: theme.radii.md,
                })}
              >
                <Icon name="close" size={13} tone="muted" />
              </Pressable>
            </View>
          ))}
        </View>
        <FollowSearch
          following={new Set(w.data.stores.map((s) => s.profile_id))}
          onFollowed={() => void w.reload()}
        />
        <Text size={12.5} tone="muted" style={{ marginTop: 8 }}>
          {t("followNote")}
        </Text>
      </Card>
    </View>
  );
}

/** "Suivre une boutique": a verified store found by its name or link (the opt-in directory), then
 * followed; its products then show in the watch. Never a person, never ranked. */
function FollowSearch({
  following,
  onFollowed,
}: {
  following: ReadonlySet<string>;
  onFollowed: () => void;
}) {
  const t = useTranslations("dashboard.market.watch");
  const errors = useTranslations("errors.codes");
  const theme = useTheme();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<DirectoryStore[] | null>(null);
  const [say, setSay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const search = async () => {
    const text = q.trim();
    setSay(null);
    if (text.length < 2) return;
    setBusy(true);
    const page = await findStores(text).catch(() => null);
    setBusy(false);
    setFound(page ? page.items.filter((s) => s.verified && !s.viewer.is_owner) : []);
  };
  const follow = async (s: DirectoryStore) => {
    setSay(null);
    try {
      await followStore(s.profile_id);
      setFound((list) => (list ?? []).filter((x) => x.profile_id !== s.profile_id));
      onFollowed();
    } catch (e) {
      setSay(
        e instanceof ApiError && errors.has(e.code as never)
          ? errors(e.code as never)
          : t("failed"),
      );
    }
  };
  return (
    <View style={{ marginTop: 14, gap: 8 }} testID="watch-follow">
      <Text caps size={10.5} tone="muted">
        {t("followK")}
      </Text>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
        <View style={{ flex: 1 }}>
          <Input
            value={q}
            onChangeText={setQ}
            onSubmitEditing={() => void search()}
            placeholder={t("searchPh")}
            accessibilityLabel={t("searchPh")}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            testID="watch-search"
          />
        </View>
        <Button
          label={t("find")}
          variant="secondary"
          size="lg"
          loading={busy}
          disabled={busy || q.trim().length < 2}
          onPress={() => void search()}
        />
      </View>
      {found && found.length === 0 ? (
        <Text size={12.5} tone="muted">
          {t("none")}
        </Text>
      ) : null}
      {found?.map((s) => (
        <View
          key={s.profile_id}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            minHeight: 48,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.line2,
          }}
        >
          <Text size={14} weight={700} numberOfLines={1} style={{ flex: 1 }}>
            {s.display_name}
          </Text>
          {following.has(s.profile_id) || s.viewer.following ? (
            <Text size={12.5} tone="muted">
              {t("following")}
            </Text>
          ) : (
            <Button
              label={t("follow")}
              size="sm"
              testID="watch-follow-store"
              onPress={() => void follow(s)}
            />
          )}
        </View>
      ))}
      {say ? (
        <Text size={12.5} tone="redText" accessibilityRole="alert">
          {say}
        </Text>
      ) : null}
    </View>
  );
}
