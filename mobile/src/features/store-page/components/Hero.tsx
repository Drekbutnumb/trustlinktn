import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Linking, Pressable, View, type ViewStyle } from "react-native";
import Svg, { Circle } from "react-native-svg";

import { Icon, Text, type IconName } from "@/components/ui";
import { apiOrigin } from "@/lib/config";
import { useAppLocale, useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import {
  absUrl,
  coverIcons,
  hashtag,
  hashtagSearch,
  initials,
  list,
  num,
  obj,
  str,
  telLink,
  type Any,
} from "../logic";
import { showBusinessPhone } from "../store/api";
import type { Layout } from "../store/data";
import { label } from "../store/rules";
import { Gradient } from "./bits";
import { CoverTools, LogoChange, Words } from "./OwnerTools";

/** The one line under the name (as on the website). */
const TAGLINE_MAX = 160;

/** The cover's line drawings (drawing `.sp-art`): sizes, strength and turn. */
const ART = [
  { size: 150, opacity: 0.55, turn: -8 },
  { size: 200, opacity: 0.9, turn: 0 },
  { size: 130, opacity: 0.5, turn: 7 },
] as const;

/** The layouts' shop fronts (drawing `.sp-journal`, `.sp-catalogue`): cover height, logo, art scale. */
const FRONT: Record<
  Layout,
  { cover: number; logo: number; radius: number; art: number; overlap: number }
> = {
  vitrine: { cover: 170, logo: 88, radius: 24, art: 0.5, overlap: 40 },
  journal: { cover: 150, logo: 92, radius: 46, art: 0.46, overlap: 46 },
  catalogue: { cover: 104, logo: 68, radius: 20, art: 0.3, overlap: 26 },
};

/**
 * The shop front (drawing store-desktop, the hero, adapted to the phone): the cover in the store's
 * tint with what it sells drawn on it, the back and "more" buttons on it, the logo over its foot,
 * the name with the verified tag of its kind, where and since when, the counts, its words, its
 * hashtags (a search on the Marché), its chips, and "Afficher le numéro" (the business number).
 * In "Modifier" its owner changes the cover, the logo and the one line under the name in place.
 */
export function Hero({
  page,
  layout,
  tint,
  isOwner,
  editing = false,
  onSaved = () => undefined,
  onMore,
}: {
  page: Any;
  layout: Layout;
  tint: { hi: keyof ThemeColors; deep: keyof ThemeColors; text: keyof ThemeColors };
  isOwner: boolean;
  /** "Modifier": the cover, the logo and the tagline edited in place. */
  editing?: boolean;
  /** Something of hers changed: read the page again. */
  onSaved?: () => void;
  onMore: () => void;
}) {
  const t = useTranslations("store");
  const format = useFormatter();
  const locale = useLocale();
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const front = FRONT[layout];
  const centred = layout === "journal";
  const name = str(page.name);
  const verification = obj(page.verification);
  const native = verification.kind === "native";
  const accounts = list(verification.accounts);
  const facts = obj(page.facts);
  const counts = obj(page.counts);
  const shop = obj(page.shop);
  const since = str(facts.since) || str(verification.verified_at);
  const cover = str(obj(page.cover).url);
  const logo = str(obj(page.logo).thumb_url) || str(obj(page.logo).url);
  const gov = label(obj(shop.governorate).name, locale);
  const hashtags = (page.hashtags as string[] | undefined) ?? [];
  const plat = (code: string, form: "short" | "name") =>
    t.has(`platforms.${code}.${form}` as never) ? t(`platforms.${code}.${form}` as never) : code;

  const round = (icon: IconName, a11y: string, onPress: () => void, testID?: string) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: theme.radii.tile,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1,
        borderColor: theme.colors.frameLine,
        backgroundColor: pressed ? theme.colors.panel2 : theme.colors.header,
      })}
    >
      <Icon name={icon} size={17} strokeWidth={2.2} />
    </Pressable>
  );

  const metaParts = [
    `@${str(page.slug)}`,
    gov,
    since
      ? t("since", { date: format.dateTime(new Date(since), { month: "long", year: "numeric" }) })
      : "",
  ].filter(Boolean);

  const logoBox: ViewStyle = {
    width: front.logo,
    height: front.logo,
    borderRadius: front.radius,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  };

  return (
    <View>
      {/* the cover */}
      <View
        style={{
          // the cover tools need room under the top bar (the Catalogue's cover is low)
          height: editing ? Math.max(front.cover, 160) : front.cover,
          overflow: "hidden",
          borderRadius: theme.radii.xl + 6,
          borderWidth: 1,
          borderColor: theme.colors.lineHi,
          backgroundColor: theme.colors[tint.deep],
        }}
      >
        {cover ? (
          <Image
            source={{ uri: absUrl(cover, apiOrigin()) }}
            style={{ position: "absolute", top: 0, bottom: 0, start: 0, end: 0 }}
            contentFit="cover"
            accessibilityIgnoresInvertColors
          />
        ) : (
          <>
            <Gradient
              from={theme.colors[tint.hi]}
              to={theme.colors[tint.deep]}
              glow={theme.colors.onPhoto}
            />
            <Dots />
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                end: 12,
                flexDirection: "row",
                alignItems: "center",
                gap: 26 * front.art,
              }}
            >
              {coverIcons(page).map((icon, i) => (
                <View
                  key={i}
                  style={{
                    opacity: ART[i]!.opacity,
                    transform: [{ rotate: `${ART[i]!.turn}deg` }],
                  }}
                >
                  <Icon
                    name={icon}
                    size={Math.round(ART[i]!.size * front.art)}
                    strokeWidth={1}
                    tone="onPhoto"
                  />
                </View>
              ))}
            </View>
          </>
        )}
        <Gradient from="transparent" to="transparent" shade={theme.colors.bg} />
        {/* the phone's top bar, on the cover */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 10 }}>
          {round(rtl ? "arrowRight" : "arrowLeft", t("back"), () =>
            router.canGoBack() ? router.back() : router.replace("/home" as Href),
          )}
          <View style={{ flex: 1 }} />
          {facts.reply_hours != null && !editing ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 7,
                height: 28,
                paddingHorizontal: 11,
                borderRadius: 14,
                backgroundColor: theme.colors.header,
              }}
            >
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: theme.colors.green,
                }}
              />
              <Text size={12} weight={700}>
                {t("repliesIn", { h: Math.max(1, Math.round(num(facts.reply_hours))) })}
              </Text>
            </View>
          ) : null}
          {round("more", t("more"), onMore, "store-more")}
        </View>
        {editing ? <CoverTools hasCover={!!cover} onSaved={onSaved} /> : null}
      </View>

      {/* the logo over the cover's foot, the name, the counts */}
      <View
        style={{
          marginTop: -front.overlap,
          paddingHorizontal: centred ? 0 : 6,
          gap: 10,
          alignItems: centred ? "center" : "stretch",
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            justifyContent: centred ? "center" : "space-between",
            gap: 12,
          }}
        >
          <View
            style={{
              padding: 4,
              borderRadius: front.radius + 5,
              backgroundColor: theme.colors.bg,
              borderWidth: 1,
              borderColor: theme.colors.lineHi,
            }}
          >
            <View style={logoBox}>
              {logo ? (
                <Image
                  source={{ uri: absUrl(logo, apiOrigin()) }}
                  style={{ width: "100%", height: "100%" }}
                  contentFit="cover"
                  accessibilityIgnoresInvertColors
                />
              ) : (
                <>
                  <Gradient
                    from={theme.colors[tint.deep]}
                    to={theme.colors[tint.deep]}
                    shade={theme.colors.bg}
                  />
                  <Text
                    face="display"
                    weight={700}
                    size={Math.round(front.logo * 0.32)}
                    tone="onPhoto"
                  >
                    {initials(name)}
                  </Text>
                </>
              )}
            </View>
            {editing ? <LogoChange onSaved={onSaved} /> : null}
          </View>
          {centred ? null : <Counts counts={counts} />}
        </View>

        <View style={{ gap: 6, alignItems: centred ? "center" : "flex-start" }}>
          <Text
            face="display"
            weight={700}
            size={layout === "catalogue" ? 24 : 28}
            lineHeight={layout === "catalogue" ? 28 : 32}
            align={centred ? "center" : undefined}
            accessibilityRole="header"
          >
            {name}
          </Text>
          <VerifiedTag
            native={native}
            shorts={accounts.map((a) => plat(str(a.platform), "short"))}
          />
          <Text face="mono" size={12} tone="faint" align={centred ? "center" : undefined}>
            {metaParts.join(" · ")}
          </Text>
        </View>

        {centred ? <Counts counts={counts} centred /> : null}

        {editing ? (
          <View style={{ alignSelf: "stretch" }}>
            <Words
              field="tagline"
              value={str(page.tagline)}
              max={TAGLINE_MAX}
              label={t("edit.bioAria")}
              placeholder={t("edit.bioPlaceholder")}
              hint={t("edit.bioHint")}
              counter
              minHeight={64}
              onSaved={onSaved}
            />
          </View>
        ) : str(page.tagline) || str(page.description) ? (
          <Text
            size={15}
            tone="muted"
            lineHeight={23}
            align={centred ? "center" : undefined}
            numberOfLines={4}
          >
            {str(page.tagline) || str(page.description)}
          </Text>
        ) : null}

        {hashtags.length ? (
          <View
            testID="store-hashtags"
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: 6,
              justifyContent: centred ? "center" : "flex-start",
            }}
          >
            {/* neutral chips (a hashtag is a search key on the Marché); only the "#" keeps the
                store's own tint, as the website colours its hashtags */}
            {hashtags.map((h) => (
              <Pressable
                key={h}
                accessibilityRole="link"
                accessibilityLabel={hashtag(h)}
                onPress={() => router.push(hashtagSearch(h) as Href)}
                hitSlop={{ top: 6, bottom: 6 }}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  height: 32,
                  paddingHorizontal: 11,
                  borderRadius: theme.radii.pill,
                  borderWidth: 1,
                  borderColor: theme.colors.line,
                  backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                })}
              >
                <Text face="mono" size={12.5} weight={700} tone={tint.text}>
                  #
                </Text>
                <Text face="mono" size={12.5} weight={700}>
                  {hashtag(h).slice(1)}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 6,
            justifyContent: centred ? "center" : "flex-start",
          }}
        >
          {label(obj(page.type).name, locale) ? (
            <InfoChip icon="storefront" text={label(obj(page.type).name, locale)} />
          ) : null}
          {list(page.categories).map((c) => (
            <InfoChip key={str(c.code)} icon="tag" text={label(c.name, locale)} muted />
          ))}
          {accounts.map((a) => (
            <InfoChip
              key={str(a.url)}
              icon="link"
              text={`${plat(str(a.platform), "name")} ✓`}
              onPress={() => void Linking.openURL(str(a.url))}
            />
          ))}
          {!str(page.business_phone) && !isOwner ? <NumberChip slug={str(page.slug)} /> : null}
        </View>
      </View>
    </View>
  );
}

/** Followers, products, posts (the number only: followers are never listed). */
function Counts({ counts, centred }: { counts: Any; centred?: boolean }) {
  const t = useTranslations("store.counts");
  const format = useFormatter();
  return (
    <View style={{ flexDirection: "row", gap: 20, paddingBottom: centred ? 0 : 4 }}>
      {(["followers", "products", "posts"] as const).map((k) => (
        <View key={k} style={{ alignItems: centred ? "center" : "flex-end" }}>
          <Text face="display" weight={700} size={20} lineHeight={24}>
            {format.number(num(counts[k]))}
          </Text>
          <Text size={12} tone="muted">
            {t(k)}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** "Vérifiée" (by its pages elsewhere: a solid tag) or "Vérifiée sur TrustLinkTN" (born here: dashed). */
function VerifiedTag({ native, shorts }: { native: boolean; shorts: string[] }) {
  const t = useTranslations("store");
  const theme = useTheme();
  return (
    <View
      testID="store-verified"
      style={{
        flexDirection: "row",
        alignItems: "center",
        alignSelf: "flex-start",
        gap: 6,
        height: 28,
        paddingStart: 8,
        paddingEnd: 10,
        borderRadius: 14,
        borderWidth: native ? 1.5 : 1,
        borderStyle: native ? "dashed" : "solid",
        borderColor: theme.colors.lineHi,
        backgroundColor: native ? "transparent" : theme.colors.panel2,
      }}
    >
      <Icon
        name={native ? "rings" : "shieldCheck"}
        size={14}
        strokeWidth={2.4}
        tone={native ? "text" : "redText"}
      />
      <Text size={12.5} weight={700}>
        {t(native ? "verifiedNative" : "verified")}
      </Text>
      {!native && shorts.length ? (
        <Text face="mono" size={10.5} weight={700} tone="muted">
          {shorts.join(" · ")}
        </Text>
      ) : null}
    </View>
  );
}

function InfoChip({
  icon,
  text,
  muted,
  onPress,
}: {
  icon: IconName;
  text: string;
  muted?: boolean;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const body = (
    <>
      <Icon name={icon} size={12} strokeWidth={2.1} tone={muted ? "muted" : "text"} />
      <Text size={12.5} weight={700} tone={muted ? "muted" : "text"} numberOfLines={1}>
        {text}
      </Text>
    </>
  );
  const style: ViewStyle = {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    height: 32,
    paddingHorizontal: 9,
    borderRadius: theme.radii.xs,
    borderWidth: 1,
    borderColor: theme.colors.line,
  };
  return onPress ? (
    <Pressable accessibilityRole="link" onPress={onPress} hitSlop={6} style={style}>
      {body}
    </Pressable>
  ) : (
    <View style={style}>{body}</View>
  );
}

/**
 * "Afficher le numéro" among the chips: the store's business number on a tap (logged and
 * rate-limited), then a tap calls it. Never a person's number; nothing shows when it has none.
 */
function NumberChip({ slug }: { slug: string }) {
  const t = useTranslations("store.side.number");
  const theme = useTheme();
  const [phone, setPhone] = useState<string | null | "none">(null);
  const [busy, setBusy] = useState(false);
  if (phone === "none") return null;
  const style: ViewStyle = {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: theme.radii.xs,
    borderWidth: 1,
    borderColor: phone ? theme.colors.lineHi : theme.colors.line,
    opacity: busy ? 0.6 : 1,
  };
  return phone ? (
    <Pressable
      testID="store-business-phone"
      accessibilityRole="link"
      onPress={() => void Linking.openURL(telLink(phone))}
      hitSlop={6}
      style={style}
    >
      <Icon name="phone" size={12} />
      <Text face="mono" size={12.5} weight={700} style={{ writingDirection: "ltr" }}>
        {phone}
      </Text>
    </Pressable>
  ) : (
    <Pressable
      testID="store-show-phone"
      accessibilityRole="button"
      disabled={busy}
      hitSlop={6}
      onPress={() => {
        setBusy(true);
        showBusinessPhone(slug).then(
          (out) => {
            setPhone(out.phone);
            setBusy(false);
          },
          () => {
            setPhone("none");
            setBusy(false);
          },
        );
      }}
      style={style}
    >
      <Icon name="phone" size={12} />
      <Text size={12.5} weight={700}>
        {t("show")}
      </Text>
    </Pressable>
  );
}

/** The dotted grain on the start of the cover (drawing `.sp-dots`), fading towards the middle. */
function Dots() {
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const cols = 14;
  const rows = 12;
  return (
    <Svg
      pointerEvents="none"
      width={cols * 15}
      height={rows * 15}
      style={{ position: "absolute", top: 0, start: 0 }}
    >
      {Array.from({ length: rows }).flatMap((_, r) =>
        Array.from({ length: cols }).map((__, c) => {
          const fade = 1 - (c + r * 0.35) / (cols + 2);
          if (fade <= 0) return null;
          return (
            <Circle
              key={`${r}-${c}`}
              cx={(rtl ? cols - 1 - c : c) * 15 + 7.5}
              cy={r * 15 + 7.5}
              r={1.1}
              fill={theme.colors.onPhoto}
              opacity={0.26 * fade}
            />
          );
        }),
      )}
    </Svg>
  );
}
