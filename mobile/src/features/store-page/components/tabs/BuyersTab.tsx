import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { OutlineChip, Pill, Segmented, Sheet, Text, Icon } from "@/components/ui";
import { apiOrigin } from "@/lib/config";
import { useTranslations } from "@/lib/i18n";
import { profileHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { absUrl, list, num, obj, picturedShown, str, type Any } from "../../logic";
import { markUseful, storeReviews, type ReviewFilter, type ReviewSort } from "../../store/api";
import { REVIEW_FILTERS, REVIEW_SORTS } from "../../store/data";
import { usePages, type ListPage } from "../../store/hooks";
import { EmptyLine, ReviewStars } from "../bits";
import { More } from "./parts";

type ReviewsPage = ListPage<Any> & { summary?: Any };

/**
 * "Acheteurs": reviews of verified purchases only, with "comme sur la photo" and how it went on
 * top, the filters and sorts of the drawing, a page at a time ("Voir plus"). A reviewer's nickname
 * opens her public profile (people are reached by their nickname only, never listed elsewhere).
 */
export function BuyersTab({ slug, refreshKey }: { slug: string; refreshKey: number }) {
  const t = useTranslations("store.buyers");
  const theme = useTheme();
  const [filter, setFilter] = useState<ReviewFilter>("all");
  const [sort, setSort] = useState<ReviewSort>("newest");
  const [photo, setPhoto] = useState<string | null>(null);
  const pages = usePages<Any, ReviewsPage>(
    (cursor, signal) =>
      storeReviews(slug, signal, {
        filter,
        sort,
        cursor: cursor ?? undefined,
      }) as unknown as Promise<ReviewsPage>,
    JSON.stringify([slug, filter, sort, refreshKey]),
  );
  const data = pages.first;
  const summary = obj(data?.summary);
  const counts = obj(summary.counts);
  const pictured = obj(summary.as_pictured);
  const went = obj(summary.how_it_went);
  // fewer answers than the setting (`min_answers`): the two counts ("1 sur 2"), never a score
  const { ten, raw } = picturedShown(pictured);
  const items = pages.items;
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
            {raw ? t("rawOf", raw) : ten == null ? "—" : t("outOf10", { n: ten })}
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
      <View accessibilityLabel={t("sortAria")}>
        <Segmented
          options={REVIEW_SORTS.map((k) => ({ id: k, label: t(`sorts.${k}`) }))}
          value={sort}
          onChange={setSort}
          testID="review-sort"
        />
      </View>
      {(data || pages.failed) && !items.length ? <EmptyLine text={t("none")} /> : null}
      {items.map((r) => {
        const nickname = str(obj(r.author).nickname);
        return (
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
              {nickname ? (
                <Pressable
                  testID="review-author"
                  accessibilityRole="link"
                  onPress={() => router.push(profileHref(nickname) as Href)}
                  hitSlop={{ top: 12, bottom: 12, left: 4, right: 4 }}
                  style={{ flexShrink: 1 }}
                >
                  <Text size={14} weight={700} numberOfLines={1}>
                    @{nickname}
                  </Text>
                </Pressable>
              ) : (
                <Text size={14} weight={700}>
                  —
                </Text>
              )}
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
        );
      })}
      <More pagination={pages.pagination} testID="store-reviews-more" />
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
        borderRadius: theme.radii.lg,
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
