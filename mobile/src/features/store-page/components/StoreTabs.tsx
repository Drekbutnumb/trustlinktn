import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useEffect, useState, type RefObject } from "react";
import { Linking, Pressable, ScrollView, TextInput, View } from "react-native";

import {
  Button,
  Icon,
  OutlineChip,
  Pill,
  SearchField,
  Segmented,
  Sheet,
  Text,
} from "@/components/ui";
import { apiOrigin } from "@/lib/config";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { dashboardHref, disputeHref, postHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { absUrl, list, monthDate, num, obj, productIds, str, type Any } from "../logic";
import {
  markUseful,
  recordStoreViews,
  storeDisputes,
  storePosts,
  storeProducts,
  storeReviews,
  type ReviewFilter,
  type ReviewSort,
  type StoreProducts,
} from "../store/api";
import { REVIEW_FILTERS, REVIEW_SORTS, SORTS, type Sort, type Tab } from "../store/data";
import { label, outOfTen } from "../store/rules";
import { Box, EmptyLine, MaskedText, ReviewStars } from "./bits";
import { ProductCard } from "./ProductCard";

/** The store's tabs after "Vitrine", each loading its own list (again on pull to refresh). */
export function StoreTabs({
  tab,
  page,
  q,
  onQ,
  searchRef,
  owner,
  refreshKey,
}: {
  tab: Exclude<Tab, "showcase">;
  page: Any;
  q: string;
  onQ: (q: string) => void;
  searchRef: RefObject<TextInput | null>;
  /** The store's owner sees "Ajouter un produit" and "Publier depuis votre page". */
  owner: boolean;
  refreshKey: number;
}) {
  if (tab === "products")
    return (
      <Products
        slug={str(page.slug)}
        name={str(page.name)}
        q={q}
        onQ={onQ}
        searchRef={searchRef}
        owner={owner}
        refreshKey={refreshKey}
      />
    );
  if (tab === "posts")
    return <Posts profileId={str(page.profile_id)} owner={owner} refreshKey={refreshKey} />;
  if (tab === "buyers") return <Buyers slug={str(page.slug)} refreshKey={refreshKey} />;
  if (tab === "disputes") return <Disputes slug={str(page.slug)} refreshKey={refreshKey} />;
  return <Infos page={page} />;
}

/* ---------------------------------------------------------------- Produits */

function Products({
  slug,
  name,
  q,
  onQ,
  searchRef,
  owner,
  refreshKey,
}: {
  slug: string;
  name: string;
  q: string;
  onQ: (q: string) => void;
  searchRef: RefObject<TextInput | null>;
  owner: boolean;
  refreshKey: number;
}) {
  const tStore = useTranslations("store");
  const t = useTranslations("store.products");
  const tClose = useTranslations("common.actions");
  const locale = useLocale();
  const format = useFormatter();
  const theme = useTheme();
  const [sort, setSort] = useState<Sort>("new");
  const [sorting, setSorting] = useState(false);
  const [category, setCategory] = useState<string | null>(null);
  const [data, setData] = useState<StoreProducts | null>(null);
  useEffect(() => {
    const c = new AbortController();
    const timer = setTimeout(
      () =>
        storeProducts(slug, { q, category, sort, group: "month" }, c.signal).then(
          (d) => {
            setData(d);
            recordStoreViews(productIds(d));
          },
          () => undefined,
        ),
      q ? 250 : 0,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [slug, q, category, sort, refreshKey]);
  const d = obj(data);
  const items = list(d.items);
  const groups = list(d.groups);
  const cats = list(d.categories);
  const names = Object.fromEntries(cats.map((c) => [str(c.code), c.name]));
  // owner: the first tile adds a product (drawing store-desktop, owner view)
  const tiles: (Any | "add")[] = [...(owner ? (["add"] as const) : []), ...items];
  const rows: (Any | "add")[][] = [];
  for (let i = 0; i < tiles.length; i += 2) rows.push(tiles.slice(i, i + 2));

  return (
    <View style={{ gap: 12 }} testID="store-products">
      <SearchField
        ref={searchRef}
        testID="store-search"
        value={q}
        onChangeText={onQ}
        placeholder={tStore("searchIn", { name })}
        clearLabel={tClose("close")}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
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

      {data && items.length === 0 && !owner ? (
        <EmptyLine text={t(q ? "noMatch" : "none")} />
      ) : (
        <View style={{ gap: 12 }}>
          {rows.map((row, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 12 }}>
              {row.map((it) =>
                it === "add" ? (
                  <Pressable
                    key="add"
                    testID="store-add-product"
                    accessibilityRole="link"
                    onPress={() => router.push(`${dashboardHref("products")}?product=new` as Href)}
                    style={({ pressed }) => ({
                      flex: 1,
                      minHeight: 220,
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                      padding: 14,
                      borderRadius: theme.radii.lg,
                      borderWidth: 1,
                      borderStyle: "dashed",
                      borderColor: theme.colors.lineHi,
                      backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                    })}
                  >
                    <View
                      style={{
                        width: 46,
                        height: 46,
                        borderRadius: theme.radii.strip,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: theme.colors.panel2,
                      }}
                    >
                      <Icon name="plus" size={20} strokeWidth={2.4} />
                    </View>
                    <Text size={14} weight={700} align="center">
                      {t("add")}
                    </Text>
                    <Text size={12} tone="muted" align="center">
                      {t("addSub")}
                    </Text>
                  </Pressable>
                ) : (
                  <ProductCard key={str(it.id)} names={names} p={it} style={{ flex: 1 }} />
                ),
              )}
              {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
            </View>
          ))}
        </View>
      )}

      {sort === "new" && groups.length > 1 ? (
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

/* ---------------------------------------------------------------- Publications */

function Posts({
  profileId,
  owner,
  refreshKey,
}: {
  profileId: string;
  owner: boolean;
  refreshKey: number;
}) {
  const t = useTranslations("store.posts");
  const format = useFormatter();
  const theme = useTheme();
  const [now] = useState(() => Date.now());
  const [rows, setRows] = useState<Any[] | null>(null);
  useEffect(() => {
    const c = new AbortController();
    storePosts(profileId, c.signal).then(
      (r) => setRows(list(obj(r).items ?? r)),
      () => setRows([]),
    );
    return () => c.abort();
  }, [profileId, refreshKey]);
  return (
    <View style={{ gap: 12 }} testID="store-posts">
      {owner ? (
        <Pressable
          testID="store-write-post"
          accessibilityRole="link"
          onPress={() => router.push("/communities" as Href)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            padding: 14,
            borderRadius: theme.radii.lg,
            borderWidth: 1,
            borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
            backgroundColor: theme.colors.panel,
          })}
        >
          <Icon name="pencil" size={16} tone="muted" />
          <Text size={13.5} tone="muted" style={{ flex: 1 }}>
            {t("write")}
          </Text>
          <Text size={14} weight={700}>
            {t("writeGo")} ›
          </Text>
        </Pressable>
      ) : null}
      {rows && !rows.length ? <EmptyLine text={t("none")} /> : null}
      {(rows ?? []).map((p) => (
        <View key={str(p.id)} style={{ gap: 8 }}>
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push(postHref(str(p.id)) as Href)}
            style={({ pressed }) => ({
              gap: 6,
              padding: 14,
              borderRadius: theme.radii.lg,
              borderWidth: 1,
              borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
              backgroundColor: theme.colors.panel,
            })}
          >
            <Text size={12} tone="muted">
              {str(p.created_at) ? format.relativeTime(new Date(str(p.created_at)), now) : ""}
              {str(obj(p.community).name) ? ` · ${str(obj(p.community).name)}` : ""}
            </Text>
            <Text size={14.5} lineHeight={21} numberOfLines={3}>
              {str(p.title) || str(p.body) || str(p.body_preview)}
            </Text>
            {p.owner_stats ? (
              <Text face="mono" size={11.5} tone="muted">
                {t("stats", {
                  views: num(obj(p.owner_stats).views),
                  reactions: num(obj(p.owner_stats).reactions),
                  comments: num(obj(p.owner_stats).comments),
                })}
              </Text>
            ) : null}
          </Pressable>
          {p.shared_product ? <SharedLine shared={obj(p.shared_product)} /> : null}
        </View>
      ))}
    </View>
  );
}

/** A product shared in a post: big or mini, or "no longer for sale". */
function SharedLine({ shared }: { shared: Any }) {
  const t = useTranslations("common.product");
  if (shared.available !== true || !obj(shared.card).id) return <EmptyLine text={t("gone")} />;
  return <ProductCard p={obj(shared.card)} size={shared.shape === "mini" ? "row" : "post"} />;
}

/* ---------------------------------------------------------------- Acheteurs (reviews) */

function Buyers({ slug, refreshKey }: { slug: string; refreshKey: number }) {
  const t = useTranslations("store.buyers");
  const theme = useTheme();
  const [data, setData] = useState<Any | null>(null);
  const [filter, setFilter] = useState<ReviewFilter>("all");
  const [sort, setSort] = useState<ReviewSort>("newest");
  const [photo, setPhoto] = useState<string | null>(null);
  useEffect(() => {
    const c = new AbortController();
    storeReviews(slug, c.signal, { filter, sort }).then(
      (r) => setData(r as unknown as Any),
      () => setData({}),
    );
    return () => c.abort();
  }, [slug, filter, sort, refreshKey]);
  const summary = obj(data?.summary);
  const counts = obj(summary.counts);
  const pictured = obj(summary.as_pictured);
  const went = obj(summary.how_it_went);
  const ten = outOfTen(num(pictured.yes), num(pictured.answered));
  const items = list(data?.items);
  const tile = {
    flex: 1,
    gap: 2,
    padding: 14,
    borderRadius: theme.radii.lg,
    borderWidth: 1,
    borderColor: theme.colors.line,
    backgroundColor: theme.colors.panel,
  } as const;
  return (
    <View style={{ gap: 14 }} testID="store-buyers">
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={tile}>
          <Text caps tone="muted">
            {t("asPictured")}
          </Text>
          <Text face="display" weight={700} size={24} lineHeight={30}>
            {ten == null ? "—" : t("outOf10", { n: ten })}
          </Text>
          <Text size={12} tone="muted">
            {t("answered", { n: num(pictured.answered) })}
          </Text>
        </View>
        <View style={tile}>
          <Text caps tone="muted">
            {t("howItWent")}
          </Text>
          <Text face="display" weight={700} size={24} lineHeight={30}>
            {t("goodOf", { good: num(went.good), total: num(went.good) + num(went.problem) })}
          </Text>
          <Text size={12} tone="muted">
            {t("howItWentSub")}
          </Text>
        </View>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
        testID="review-filters"
      >
        {REVIEW_FILTERS.map((k) => (
          <Pill
            key={k}
            label={t(`filters.${k}`)}
            count={num(counts[k])}
            on={filter === k}
            onPress={() => setFilter(k)}
          />
        ))}
      </ScrollView>
      <Segmented
        options={REVIEW_SORTS.map((k) => ({ id: k, label: t(`sorts.${k}`) }))}
        value={sort}
        onChange={setSort}
        testID="review-sort"
      />
      {data && !items.length ? <EmptyLine text={t("none")} /> : null}
      {items.map((r) => (
        <View
          key={str(r.id)}
          style={{
            gap: 8,
            padding: 14,
            borderRadius: theme.radii.lg,
            borderWidth: 1,
            borderColor: theme.colors.line,
            backgroundColor: theme.colors.panel,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text size={14} weight={700} numberOfLines={1} style={{ flexShrink: 1 }}>
              @{str(obj(r.author).nickname)}
            </Text>
            <Text size={12.5} tone="muted" numberOfLines={1} style={{ flex: 1 }}>
              {str(obj(r.product).name) ? `· ${str(obj(r.product).name)}` : ""}
            </Text>
            <OutlineChip
              size="sm"
              label={t("verifiedPurchase")}
              tone="green"
              border="okLine"
              caps
            />
          </View>
          {num(r.stars) ? (
            <ReviewStars n={num(r.stars)} label={t("stars", { n: num(r.stars) })} />
          ) : null}
          {r.shape === "review" && typeof r.as_described === "boolean" ? (
            <OutlineChip
              size="sm"
              label={r.as_described ? t("asDescribed.yes") : t("asDescribed.no")}
              tone={r.as_described ? "green" : "warnText"}
              border={r.as_described ? "okLine" : "warnText"}
            />
          ) : null}
          {str(r.text) ? (
            <Text size={14} lineHeight={21}>
              {str(r.text)}
            </Text>
          ) : null}
          {list(r.photos).length ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
            >
              {list(r.photos).map((ph) => (
                // checked by a moderator before it shows
                <Pressable
                  key={str(ph.url)}
                  accessibilityRole="imagebutton"
                  onPress={() => setPhoto(str(ph.url))}
                  style={{
                    width: 80,
                    height: 80,
                    overflow: "hidden",
                    borderRadius: theme.radii.md,
                    borderWidth: 1,
                    borderColor: theme.colors.line,
                  }}
                >
                  <Image
                    source={{ uri: absUrl(str(ph.thumb_url) || str(ph.url), apiOrigin()) }}
                    style={{ width: "100%", height: "100%" }}
                    contentFit="cover"
                  />
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
          <Useful id={str(r.id)} count={num(r.useful_count)} mine={r.viewer_useful === true} />
          {str(r.store_reply) || str(obj(r.store_reply).text) ? (
            <View
              style={{
                borderStartWidth: 2,
                borderStartColor: theme.colors.lineHi,
                paddingStart: 10,
              }}
            >
              <Text size={13} tone="muted">
                <Text size={13} weight={700}>
                  {t("storeReply")}
                </Text>{" "}
                {str(r.store_reply) || str(obj(r.store_reply).text)}
              </Text>
            </View>
          ) : null}
        </View>
      ))}
      <Sheet open={photo !== null} onClose={() => setPhoto(null)}>
        {photo ? (
          <Image
            source={{ uri: absUrl(photo, apiOrigin()) }}
            style={{ width: "100%", aspectRatio: 1, borderRadius: theme.radii.md }}
            contentFit="contain"
          />
        ) : null}
      </Sheet>
    </View>
  );
}

/** "Utile" on a review: one vote per reader, never on tiers or facts. */
function Useful({ id, count, mine }: { id: string; count: number; mine: boolean }) {
  const t = useTranslations("store.buyers");
  const theme = useTheme();
  const [on, setOn] = useState(mine);
  const n = count + (on ? 1 : 0) - (mine ? 1 : 0);
  return (
    <Pressable
      testID="review-useful"
      accessibilityRole="button"
      aria-selected={on}
      hitSlop={{ top: 6, bottom: 6 }}
      onPress={() => {
        const was = on;
        setOn(!was);
        void markUseful(id, !was).catch(() => setOn(was));
      }}
      style={{
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height: 32,
        paddingHorizontal: 12,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: on ? theme.colors.text : theme.colors.line,
      }}
    >
      <Icon name="check" size={12} tone={on ? "text" : "muted"} />
      <Text size={12.5} weight={700} tone={on ? "text" : "muted"}>
        {t("useful", { n })}
      </Text>
    </Pressable>
  );
}

/* ---------------------------------------------------------------- Litiges (public, masked) */

function Disputes({ slug, refreshKey }: { slug: string; refreshKey: number }) {
  const t = useTranslations("store.disputes");
  const tiers = useTranslations("tiers");
  const tState = useTranslations("dispute.band.state");
  const theme = useTheme();
  const [rows, setRows] = useState<Any[] | null>(null);
  useEffect(() => {
    const c = new AbortController();
    storeDisputes(slug, c.signal).then(
      (r) => setRows(list(obj(r).items)),
      () => setRows([]),
    );
    return () => c.abort();
  }, [slug, refreshKey]);
  if (rows && !rows.length) return <EmptyLine text={t("none")} />;
  return (
    <View style={{ gap: 12 }} testID="store-disputes">
      {(rows ?? []).map((d) => {
        const state = str(d.public_state) || str(d.state);
        const stateText = tState.has(state as never)
          ? tState(state as never)
          : tiers.has(`${state}.label` as never)
            ? tiers(`${state}.label` as never)
            : "";
        const id = str(d.case_number) || str(d.id);
        return (
          <Pressable
            key={id}
            accessibilityRole="link"
            onPress={() => router.push(disputeHref(id) as Href)}
            style={({ pressed }) => ({
              gap: 6,
              padding: 14,
              borderRadius: theme.radii.lg,
              borderWidth: 1,
              borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
              backgroundColor: theme.colors.panel,
            })}
          >
            <Text face="mono" size={11} tone="muted">
              {str(d.case_number)}
              {stateText ? ` · ${stateText}` : ""}
            </Text>
            <MaskedText text={d.title} size={15} weight={700} />
            <MaskedText text={d.story ?? d.summary} size={13.5} tone="muted" lines={2} />
          </Pressable>
        );
      })}
    </View>
  );
}

/* ---------------------------------------------------------------- Infos */

function Infos({ page }: { page: Any }) {
  const t = useTranslations("store.infos");
  const locale = useLocale();
  const faq = list(page.faq);
  const returns = obj(page.returns);
  const verification = obj(page.verification);
  const accounts = list(verification.accounts);
  return (
    <View style={{ gap: 12 }} testID="store-infos">
      {str(page.description) ? (
        <Box label={t("about")}>
          <Text size={14} lineHeight={22}>
            {str(page.description)}
          </Text>
        </Box>
      ) : null}
      <Box label={t("verification")}>
        {accounts.map((a) => (
          <Pressable
            key={str(a.url)}
            accessibilityRole="link"
            onPress={() => void Linking.openURL(str(a.url))}
            style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 }}
          >
            <Icon name="check" size={13} tone="green" />
            <Text size={13.5} weight={700}>
              {str(a.handle) || str(a.url)}
            </Text>
          </Pressable>
        ))}
        {verification.kind === "native" ? (
          // the same row height as the account links above
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 }}>
            <Icon name="check" size={13} tone="green" />
            <Text size={13.5} style={{ flex: 1 }}>
              {t("nativeProof")}
            </Text>
          </View>
        ) : null}
      </Box>
      {label(returns.name, locale) || label(returns.text, locale) ? (
        <Box label={t("returns")}>
          <Text size={14} weight={700}>
            {label(returns.name, locale)}
          </Text>
          {label(returns.text, locale) ? (
            <Text size={13.5} tone="muted">
              {label(returns.text, locale)}
            </Text>
          ) : null}
        </Box>
      ) : null}
      {faq.length ? (
        <Box label={t("faq")}>
          {faq.map((f, i) => (
            <FaqRow key={i} q={str(f.q)} a={str(f.a)} first={i === 0} />
          ))}
        </Box>
      ) : null}
    </View>
  );
}

/** One question and its answer, opened by a tap (the website's `<details>`). */
export function FaqRow({
  q,
  a,
  first,
  small,
}: {
  q: string;
  a: string;
  first?: boolean;
  small?: boolean;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ borderTopWidth: first ? 0 : 1, borderTopColor: theme.colors.line2 }}>
      <Pressable
        accessibilityRole="button"
        aria-expanded={open}
        onPress={() => setOpen((o) => !o)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          minHeight: 44,
          paddingVertical: 8,
        }}
      >
        <Text size={small ? 13 : 13.5} weight={700} style={{ flex: 1 }}>
          {q}
        </Text>
        <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
          <Icon name="chevronDown" size={14} tone="muted" />
        </View>
      </Pressable>
      {open ? (
        <Text size={small ? 12.5 : 13.5} tone="muted" style={{ paddingBottom: 10 }}>
          {a}
        </Text>
      ) : null}
    </View>
  );
}
