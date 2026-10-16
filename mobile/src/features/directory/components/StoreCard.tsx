import { router, type Href } from "expo-router";
import { Pressable, View } from "react-native";

import { Icon, tap, Text, TierChip } from "@/components/ui";
import { asTier } from "@/lib/api";
import { useAppLocale, useFormatter, useTranslations } from "@/lib/i18n";
import { useLookupWords } from "@/lib/lookups";
import { useTheme } from "@/theme";

import type { DirectoryCard, StorePageRef } from "../web/api";
import { NATIVE_PLATFORM } from "../web/data";
import { handleOf, hrefOf, nameOf, tagOf } from "../web/rules";
import { KindTag, StoreMark } from "./parts";

/**
 * One store of the directory (the website's StoreCard): its mark, name and tag, where it is, its
 * facts as they are (the evidence state of the claims against it, its confirmed orders, its reviews
 * with a proof of purchase, followers, posts) and the communities it posts in. The whole card opens
 * its page on TrustLinkTN, else its public report in Vérifier. Never a rank, never a label.
 */
export function StoreCard({
  card,
  page,
}: {
  card: DirectoryCard;
  /** Its page on TrustLinkTN: `undefined` while asking, `null` when it has none. */
  page: StorePageRef | null | undefined;
}) {
  const t = useTranslations("directory.card");
  const format = useFormatter();
  const words = useLookupWords();
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const kind = tagOf(card);
  const name = nameOf(card, page);
  const tier = asTier(card.facts.claims_tier);
  const ratings = card.facts.ratings;
  const platform =
    card.platform === NATIVE_PLATFORM
      ? t("bornHere")
      : words.named(
          "platforms",
          card.platform,
          words.ref?.platforms.find((p) => p.code === card.platform)?.name,
        );
  const since = card.verified_since
    ? format.dateTime(new Date(card.verified_since), { month: "long", year: "numeric" })
    : null;
  const facts = [
    {
      key: "orders",
      k: t("ordersK"),
      v: t("orders", { n: card.facts.orders_delivered_confirmed }),
    },
    {
      key: "ratings",
      k: t("ratingsK"),
      v:
        ratings.count > 0 && ratings.average != null
          ? t("ratings", {
              average: format.number(ratings.average, {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              }),
              n: ratings.count,
            })
          : t("noRatings"),
    },
    { key: "followers", k: t("followersK"), v: t("followers", { n: card.followers }) },
    { key: "posts", k: t("postsK"), v: t("posts", { n: card.posts }) },
  ];

  return (
    <Pressable
      testID="directory-store"
      accessibilityRole="link"
      accessibilityLabel={name}
      accessibilityHint={page === null ? t("openReport") : t("open")}
      onPress={() => {
        tap();
        router.push(hrefOf(card, page?.slug) as Href);
      }}
      style={({ pressed }) => ({
        gap: 12,
        padding: 16,
        borderRadius: theme.radii.xl,
        borderWidth: 1,
        borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
        backgroundColor: pressed ? theme.colors.panel2 : theme.colors.panel,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
        <StoreMark seed={card.profile_id} name={name} />
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text
            testID="directory-store-name"
            face="display"
            weight={700}
            size={18}
            lineHeight={22}
            numberOfLines={1}
          >
            {name}
          </Text>
          <Text size={12.5} tone="muted" lineHeight={18}>
            <Text face="mono" size={12} tone="muted" style={{ writingDirection: "ltr" }}>
              {handleOf(card)}
            </Text>
            {` · ${platform}`}
            {since ? ` · ${t("since", { date: since })}` : ""}
          </Text>
        </View>
      </View>

      {kind || card.viewer.is_owner || card.viewer.following ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          {kind ? <KindTag kind={kind} /> : null}
          {card.viewer.is_owner ? (
            <ViewerChip label={t("mine")} />
          ) : card.viewer.following ? (
            <ViewerChip label={t("following")} icon />
          ) : null}
        </View>
      ) : null}

      <View
        style={{
          gap: 10,
          paddingTop: 12,
          borderTopWidth: 1,
          borderTopColor: theme.colors.line2,
        }}
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <View testID="directory-tier" accessibilityLabel={t("claimsK")}>
            <TierChip tier={tier} size="sm" />
          </View>
          <Text size={13} tone="muted" style={{ flexShrink: 1 }}>
            {t("claims", { reviewed: card.facts.claims_reviewed })}
            {card.facts.claims_under_review > 0
              ? ` · ${t("underReview", { n: card.facts.claims_under_review })}`
              : ""}
          </Text>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8 }}>
          {facts.map((f) => (
            <View key={f.key} style={{ width: "50%", paddingEnd: 8, gap: 1 }}>
              <Text size={11.5} tone="faint">
                {f.k}
              </Text>
              <Text size={13} weight={600}>
                {f.v}
              </Text>
            </View>
          ))}
        </View>
      </View>

      {card.communities.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          <Text size={12} tone="muted">
            {t("postsIn")}
          </Text>
          {card.communities.map((c) => (
            <View
              key={c.community.id}
              style={{
                height: 24,
                justifyContent: "center",
                paddingHorizontal: 8,
                borderRadius: theme.radii.lg,
                borderWidth: 1,
                borderColor: theme.colors.line,
              }}
            >
              <Text size={12} numberOfLines={1}>
                {c.community.name}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: 24 }}>
        <Text size={13.5} weight={700}>
          {page === null ? t("openReport") : t("open")}
        </Text>
        <View style={{ transform: [{ scaleX: rtl ? -1 : 1 }] }}>
          <Icon name="chevronRight" size={13} strokeWidth={2.4} />
        </View>
      </View>
    </Pressable>
  );
}

/** "Votre boutique" / "✓ Suivie": what the reader is to this store. */
function ViewerChip({ label, icon = false }: { label: string; icon?: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        height: 28,
        paddingHorizontal: 10,
        borderRadius: theme.radii.lg,
        borderWidth: 1,
        borderColor: theme.colors.line,
      }}
    >
      {icon ? <Icon name="check" size={12} strokeWidth={2.6} tone="muted" /> : null}
      <Text size={12} weight={700} tone="muted">
        {label}
      </Text>
    </View>
  );
}
