import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, Pressable, Share, View } from "react-native";

import { Button, Icon, Text, useToast } from "@/components/ui";
import { apiOrigin } from "@/lib/config";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useLookupWords } from "@/lib/lookups";
import { scanReportHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { onApi } from "../logic";
import { trustCard, trustCardQrSrc, type PublicRating, type TrustCard } from "../web/api";
import { NATIVE_PLATFORM } from "../web/data";
import { useOnce } from "../web/hooks/useOnce";
import { linkFailure, storeLinkHref, storeName } from "../web/rules";
import { CardCheck } from "./CardCheck";
import {
  Block,
  Failure,
  Hint,
  K,
  LinkShell,
  Loading,
  Rows,
  StoreHead,
  Ticket,
  TierLine,
  Tiles,
} from "./parts";

/**
 * `/c/<slug>` (api map 3.3; no drawing, docs/HANDOFF.md 3c; the website's TrustCardScreen): a
 * verified store's trust card. Live facts read at every visit (`GET /public/cards/{slug}`, which
 * counts a view): who it is and since when, its business number, its other stores, its name
 * changes, the state of the buyers' reports (a tier, never a score), its photos, orders and
 * latest reviews; "Vérifier que c'est bien eux"; the QR code and the story image. A revoked or
 * lapsed card says it is no longer active. On the phone: the card's link goes out through the
 * share sheet, the images open in the browser to be saved, pull to refresh reads it again.
 */
export function TrustCardScreen({ slug }: { slug: string }) {
  const t = useTranslations("publicLinks.card");
  const common = useTranslations("publicLinks.common");
  const toast = useToast();
  const card = useOnce(slug, trustCard);
  const [gone, setGone] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const { set } = card;

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      set(await trustCard(slug));
    } catch (e) {
      if (linkFailure(e) === "gone") setGone(true);
      else toast.show(common("failed"), "error");
    } finally {
      setRefreshing(false);
    }
  }, [common, set, slug, toast]);

  if (card.status === "loading")
    return (
      <LinkShell eyebrow={t("eyebrow")} title={t("eyebrow")} testID="trust-card">
        <Loading />
      </LinkShell>
    );
  if (card.status === "failed" || gone) {
    const error = card.status === "failed" ? card.error : null;
    const failure = gone ? "gone" : linkFailure(error);
    return (
      <LinkShell
        eyebrow={t("eyebrow")}
        title={failure === "gone" ? t("goneTitle") : t("eyebrow")}
        testID="trust-card"
      >
        <Failure
          failure={failure}
          error={error}
          gone={{ title: t("goneTitle"), text: t("goneText") }}
          onRetry={() => {
            setGone(false);
            card.reload();
          }}
        />
      </LinkShell>
    );
  }
  return (
    <Card
      slug={slug}
      card={card.data}
      onGone={() => setGone(true)}
      onRefresh={() => void refresh()}
      refreshing={refreshing}
    />
  );
}

function Card({
  slug,
  card,
  onGone,
  onRefresh,
  refreshing,
}: {
  slug: string;
  card: TrustCard;
  onGone: () => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const t = useTranslations("publicLinks.card");
  const common = useTranslations("publicLinks.common");
  const format = useFormatter();
  const lookups = useLookupWords();
  const name = storeName(card.store);
  const month = (iso: string) => format.dateTime(new Date(iso), { month: "long", year: "numeric" });
  const day = (iso: string) =>
    format.dateTime(new Date(iso), { day: "numeric", month: "long", year: "numeric" });
  const claims = card.claims_by_buyers;
  const ratings = card.commerce.ratings;
  const native = card.verification_kind === "native";

  return (
    <LinkShell
      eyebrow={t("eyebrow")}
      title={name}
      lead={t("lead")}
      onRefresh={onRefresh}
      refreshing={refreshing}
      footer={
        <Button
          label={common("fullReport")}
          size="lg"
          block
          iconEnd="arrowRight"
          onPress={() => router.push(scanReportHref(card.store.url) as Href)}
          testID="card-full-report"
        />
      }
      testID="trust-card"
    >
      <Ticket
        label={t("sheetK")}
        meta={t("readAt", {
          date: format.dateTime(new Date(card.generated_at), {
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          }),
        })}
        foot={
          <View style={{ gap: 4 }}>
            <Text size={12.5} tone="muted">
              {t("live")}
            </Text>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
              testID="card-views"
            >
              <Icon name="eye" size={13} strokeWidth={2.2} tone="muted" />
              <Text face="mono" size={11.5} tone="muted">
                {t("views", { n: card.views })}
              </Text>
            </View>
          </View>
        }
        testID="card-sheet"
      >
        <StoreHead store={card.store} kind={card.verification_kind} />
        <Rows
          rows={[
            {
              k: t("verifiedK"),
              v: (
                <View style={{ gap: 2 }}>
                  <Text size={14.5}>{t("ownerSince", { date: month(card.verified_since) })}</Text>
                  <Text size={13} tone="muted">
                    {native
                      ? t("howNative")
                      : t("howSocial", {
                          platform: lookups.named("platforms", card.store.platform),
                        })}
                  </Text>
                  {card.verified_until ? (
                    <Text size={13} tone="muted">
                      {t("validUntil", { date: day(card.verified_until) })}
                    </Text>
                  ) : null}
                </View>
              ),
            },
            {
              k: t("pageK"),
              v:
                card.store.platform === NATIVE_PLATFORM ? (
                  <LinkText
                    label={name}
                    onPress={() => router.push(storeLinkHref(card.store) as Href)}
                    testID="card-page"
                  />
                ) : (
                  <LinkText
                    label={card.store.url.replace(/^https?:\/\//, "")}
                    external
                    onPress={() => void Linking.openURL(card.store.url).catch(() => undefined)}
                    testID="card-page"
                  />
                ),
            },
            {
              k: t("phoneK"),
              v: card.business_phone ? (
                <View style={{ gap: 2 }}>
                  <Text
                    face="mono"
                    size={14.5}
                    selectable
                    style={{ writingDirection: "ltr", alignSelf: "flex-start" }}
                    testID="card-phone"
                  >
                    {card.business_phone}
                  </Text>
                  <Text size={13} tone="muted">
                    {t("phoneNote")}
                  </Text>
                </View>
              ) : (
                <Text size={14.5} tone="muted">
                  {t("phoneNone")}
                </Text>
              ),
            },
            {
              k: t("otherK"),
              v:
                card.other_stores.length > 0 ? (
                  <View style={{ gap: 4 }} testID="card-other-stores">
                    {card.other_stores.map((s) => (
                      <View
                        key={s.url}
                        style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap" }}
                      >
                        <LinkText
                          label={storeName(s)}
                          onPress={() => router.push(storeLinkHref(s) as Href)}
                        />
                        <Text size={12.5} tone="muted">
                          {` · ${lookups.named("platforms", s.platform)}`}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : (
                  <Text size={14.5} tone="muted">
                    {t("otherNone")}
                  </Text>
                ),
            },
            { k: t("namesK"), v: t("names", { n: card.name_changes }) },
          ]}
        />
      </Ticket>

      <Block k={t("claimsK")} testID="card-claims">
        <TierLine tier={claims.tier} />
        <Tiles
          tiles={[
            { v: claims.reviewed_total, l: t("reviewed") },
            { v: claims.under_review + claims.under_final_review, l: t("under") },
          ]}
        />
      </Block>

      <Block k={t("photosK")} testID="card-photos">
        <Tiles
          tiles={[
            { v: card.photos.photos_indexed, l: t("photosIndexed") },
            { v: card.photos.also_on_other_stores, l: t("photosElsewhere") },
            { v: card.photos.originals_registered, l: t("photosOriginals") },
          ]}
        />
      </Block>

      <Block k={t("ordersK")} testID="card-orders">
        <Tiles
          tiles={[
            { v: card.commerce.orders_delivered_confirmed, l: t("ordersConfirmed") },
            { v: card.commerce.distinct_buyers, l: t("buyers") },
            { v: ratings.count, l: t("ratings") },
            {
              v:
                ratings.average === null
                  ? "—"
                  : t("average", {
                      avg: format.number(ratings.average, { maximumFractionDigits: 1 }),
                    }),
              l: t("averageK"),
            },
          ]}
        />
        <Recent ratings={card.recent_ratings} />
      </Block>

      <CardCheck slug={slug} onGone={onGone} />

      <ShareCard slug={slug} name={name} url={card.url} storyUrl={card.story_url} />
    </LinkShell>
  );
}

/** An underlined text link (a store, its page), with a 44 px tap area. */
function LinkText({
  label,
  onPress,
  external,
  testID,
}: {
  label: string;
  onPress: () => void;
  external?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="link"
      onPress={onPress}
      hitSlop={{ top: 12, bottom: 12, left: 4, right: 4 }}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        alignSelf: "flex-start",
        opacity: pressed ? 0.6 : 1,
      })}
      testID={testID}
    >
      <Text face="mono" size={13} style={{ textDecorationLine: "underline", flexShrink: 1 }}>
        {label}
      </Text>
      {external ? <Icon name="link" size={12} tone="muted" /> : null}
    </Pressable>
  );
}

/** The latest three reviews (never who wrote them): month, stars, words, the store's answer. */
function Recent({ ratings }: { ratings: PublicRating[] }) {
  const t = useTranslations("publicLinks.card");
  return (
    <View style={{ gap: 10, marginTop: 4 }}>
      <K>{t("recentK")}</K>
      {ratings.length === 0 ? (
        <Hint>{t("recentNone")}</Hint>
      ) : (
        <View style={{ gap: 8 }} testID="card-ratings">
          {ratings.map((r) => (
            <Rating key={r.id} r={r} />
          ))}
        </View>
      )}
    </View>
  );
}

function Rating({ r }: { r: PublicRating }) {
  const t = useTranslations("publicLinks.card");
  const format = useFormatter();
  const theme = useTheme();
  const proofKey = `proof.${r.proof_type}`;
  return (
    <View
      style={{
        borderWidth: 1,
        borderColor: theme.colors.line,
        borderRadius: theme.radii.md,
        paddingHorizontal: 14,
        paddingVertical: 12,
        gap: 6,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <View
          style={{ flexDirection: "row", gap: 1 }}
          accessible
          accessibilityRole="image"
          accessibilityLabel={t("stars", { n: r.stars })}
        >
          {[1, 2, 3, 4, 5].map((i) => (
            <Icon
              key={i}
              name="star"
              size={14}
              strokeWidth={1.4}
              fill={i <= r.stars}
              tone={i <= r.stars ? "text" : "lineHi"}
            />
          ))}
        </View>
        <Text face="mono" size={12} tone="muted">
          {format.dateTime(new Date(`${r.month}-15T12:00:00Z`), { month: "long", year: "numeric" })}
        </Text>
        {t.has(proofKey as never) ? (
          <Text size={12} tone="muted">
            {t(proofKey as never)}
          </Text>
        ) : null}
      </View>
      {r.comment_hidden ? (
        <Text size={13} tone="muted" style={{ fontStyle: "italic" }}>
          {t("commentHidden")}
        </Text>
      ) : r.comment ? (
        <Text size={14} lineHeight={21}>
          {r.comment}
        </Text>
      ) : null}
      {r.store_reply && !r.store_reply_hidden ? (
        <View
          style={{
            borderStartWidth: 2,
            borderStartColor: theme.colors.lineHi,
            paddingStart: 12,
            marginTop: 2,
          }}
        >
          <Text size={13} lineHeight={19} tone="textSoft">
            <Text size={13} weight={700} tone="textSoft">
              {`${t("reply")}  `}
            </Text>
            {r.store_reply}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/**
 * The QR code (bio, parcels) and the story image: they open in the phone's browser, where a long
 * press saves them; the card's link goes out through the share sheet.
 */
function ShareCard({
  slug,
  name,
  url,
  storyUrl,
}: {
  slug: string;
  name: string;
  url: string;
  storyUrl: string;
}) {
  const t = useTranslations("publicLinks.card");
  const tApp = useTranslations("app.publicLinks");
  const theme = useTheme();
  const origin = apiOrigin();
  const qr = onApi(trustCardQrSrc(slug), origin);
  const story = onApi(storyUrl, origin);
  const open = (target: string) => void Linking.openURL(target).catch(() => undefined);
  return (
    <Block k={t("shareK")} testID="card-share">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
        <Pressable
          accessibilityRole="imagebutton"
          accessibilityLabel={t("qrAlt", { name })}
          onPress={() => open(qr)}
        >
          <Image
            source={{ uri: qr }}
            style={{
              width: 112,
              height: 112,
              borderRadius: theme.radii.md,
              borderWidth: 1,
              borderColor: theme.colors.line,
            }}
            contentFit="contain"
            accessibilityIgnoresInvertColors
            testID="card-qr"
          />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Hint>{tApp("imageHint")}</Hint>
        </View>
      </View>
      <Button
        label={t("qr")}
        icon="image"
        variant="outline"
        size="lg"
        block
        onPress={() => open(qr)}
        testID="card-qr-download"
      />
      <Button
        label={t("story")}
        icon="picture"
        variant="outline"
        size="lg"
        block
        onPress={() => open(story)}
        testID="card-story"
      />
      <Button
        label={t("shareK")}
        icon="share"
        variant="secondary"
        size="lg"
        block
        onPress={() => void Share.share({ message: url, url }).catch(() => undefined)}
        testID="card-share-link"
      />
    </Block>
  );
}
