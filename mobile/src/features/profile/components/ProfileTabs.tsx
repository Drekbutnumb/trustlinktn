import { router, type Href } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { Card, Icon, Segmented, Skeleton, Text } from "@/components/ui";
import type { components } from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { postHref, storeHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { communityRow, initials, postRow, reviewRow, tintTokens } from "../phone";
import { profileCommunities, profilePosts, profileReviews } from "../web/api";
import { TABS, type Tab, type Tint } from "../web/data";
import { SharedProductCard } from "./SharedProductCard";

type Row = Record<string, unknown>;
type Shared = components["schemas"]["SharedProductOut"];

/**
 * Publications · Avis · Communautés (public: what she wrote, her reviews of verified purchases),
 * as on the website: a tab bar with the counts, then the list. `reloadKey` reloads it (pull to
 * refresh).
 */
export function ProfileTabs({
  nickname,
  counts,
  tab,
  onTab,
  tint,
  reloadKey,
}: {
  nickname: string;
  counts: { posts?: number; reviews?: number; communities?: number };
  tab: Tab;
  onTab: (tab: Tab) => void;
  tint: Tint;
  reloadKey: number;
}) {
  const t = useTranslations("profile");
  const theme = useTheme();
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    const c = new AbortController();
    const load =
      tab === "posts" ? profilePosts : tab === "reviews" ? profileReviews : profileCommunities;
    load(nickname, c.signal).then(
      (r) => {
        if (!c.signal.aborted) setRows(((r as { items?: Row[] }).items ?? []) as Row[]);
      },
      () => {
        if (!c.signal.aborted) setRows([]);
      },
    );
    return () => c.abort();
  }, [nickname, tab, reloadKey]);

  return (
    <View style={{ gap: 12 }} testID="profile-tabs">
      <View accessibilityLabel={t("tabsAria")}>
        <Segmented
          testID="profile-tab-bar"
          options={TABS.map((k) => ({ id: k, label: t(`tabs.${k}`), count: counts[k] ?? 0 }))}
          value={tab}
          onChange={(k: Tab) => {
            if (k === tab) return;
            setRows(null);
            onTab(k);
          }}
        />
      </View>
      {rows === null ? (
        <View style={{ gap: 10 }}>
          <Skeleton height={96} radius={theme.radii.xl} />
          <Skeleton height={96} radius={theme.radii.xl} />
        </View>
      ) : rows.length === 0 ? (
        <View
          style={{
            padding: 22,
            borderRadius: theme.radii.lg,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: theme.colors.line,
          }}
        >
          <Text size={13.5} tone="muted" align="center">
            {t(`empty.${tab}`)}
          </Text>
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          {tab === "reviews" ? (
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 10,
                paddingHorizontal: 14,
                paddingVertical: 11,
                borderRadius: theme.radii.xl,
                borderWidth: 1,
                borderColor: theme.colors.line,
                backgroundColor: theme.colors.input,
              }}
            >
              <Stamp label={t("reviewsIntroK")} />
              <Text size={13} tone="muted" style={{ flex: 1, minWidth: 180 }}>
                {t("reviewsIntro")}
              </Text>
            </View>
          ) : null}
          {rows.map((r, i) =>
            tab === "posts" ? (
              <PostRow key={String(r.id ?? i)} r={r} tint={tint} />
            ) : tab === "reviews" ? (
              <ReviewRow key={String(r.id ?? i)} r={r} tint={tint} />
            ) : (
              <CommunityRow key={String(r.id ?? i)} r={r} />
            ),
          )}
        </View>
      )}
    </View>
  );
}

function PostRow({ r, tint }: { r: Row; tint: Tint }) {
  const t = useTranslations("profile");
  const format = useFormatter();
  const theme = useTheme();
  const [now] = useState(() => Date.now());
  const p = postRow(r);
  const open = () => {
    if (p.id) router.push(postHref(p.id) as Href);
  };
  // the post opens from its head and its text (the shared product opens itself: no button in a button)
  return (
    <Card testID="profile-post" style={{ paddingHorizontal: 16, paddingVertical: 14 }}>
      <Pressable
        accessibilityRole="link"
        onPress={open}
        style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: theme.colors[tintTokens(tint).deep],
            }}
          >
            <Text face="display" weight={700} size={14} tone="onPhoto">
              {initials(p.author, 1)}
            </Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            {p.author ? (
              <Text size={14} weight={700} numberOfLines={1}>
                @{p.author}
              </Text>
            ) : null}
            <Text size={12} tone="muted" numberOfLines={1}>
              {p.at ? format.relativeTime(new Date(p.at), now) : ""}
              {p.community ? (
                <>
                  {" · "}
                  {t.rich("inCommunity", {
                    name: p.community,
                    b: (c) => (
                      <Text size={12} weight={700}>
                        {c}
                      </Text>
                    ),
                  })}
                </>
              ) : null}
            </Text>
          </View>
        </View>
        {p.title ? (
          <Text size={15} weight={700} style={{ marginTop: 10 }}>
            {p.title}
          </Text>
        ) : null}
        {p.body ? (
          <Text size={15} lineHeight={24} numberOfLines={3} style={{ marginTop: p.title ? 2 : 10 }}>
            {p.body}
          </Text>
        ) : null}
      </Pressable>
      {p.shared ? <SharedProductCard shared={p.shared as Shared} /> : null}
      <View style={{ flexDirection: "row", gap: 6, marginTop: 12 }}>
        <Tool>
          <ThumbsUp />
          <Text size={12} weight={700} tone="muted">
            {t("useful", { n: p.useful })}
          </Text>
        </Tool>
        <Tool onPress={open}>
          <Icon name="chat" size={12} tone="muted" strokeWidth={2.2} />
          <Text size={12} weight={700} tone="muted">
            {t("comments", { n: p.comments })}
          </Text>
        </Tool>
      </View>
    </Card>
  );
}

function ReviewRow({ r, tint }: { r: Row; tint: Tint }) {
  const t = useTranslations("profile");
  const theme = useTheme();
  const v = reviewRow(r);
  return (
    <Card testID="profile-review" style={{ paddingHorizontal: 16, paddingVertical: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View
          style={{
            width: 38,
            height: 38,
            borderRadius: theme.radii.tile,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: theme.colors.panel2,
            borderWidth: 1,
            borderColor: theme.colors.lineHi,
          }}
        >
          <Text face="display" weight={700} size={13} tone="avatarText">
            {initials(v.store)}
          </Text>
        </View>
        <Pressable
          disabled={!v.storeSlug}
          accessibilityRole={v.storeSlug ? "link" : undefined}
          onPress={() => router.push(storeHref(v.storeSlug) as Href)}
          hitSlop={8}
          style={{ flex: 1, minWidth: 0, minHeight: 38, justifyContent: "center" }}
        >
          <Text
            size={14}
            weight={700}
            numberOfLines={1}
            style={v.storeSlug ? { textDecorationLine: "underline" } : null}
          >
            {v.store}
          </Text>
        </Pressable>
        <Stamp label={t("verifiedPurchase")} />
      </View>
      {v.stars || v.asPictured != null || v.product ? (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
            marginTop: 10,
          }}
        >
          {v.stars ? (
            <View
              style={{ flexDirection: "row", gap: 2 }}
              accessibilityLabel={t("stars", { n: v.stars })}
            >
              {[1, 2, 3, 4, 5].map((i) => (
                <View key={i} style={{ opacity: i <= v.stars ? 1 : 0.25 }}>
                  <Icon name="star" size={13} fill={i <= v.stars} />
                </View>
              ))}
            </View>
          ) : null}
          {v.asPictured != null ? (
            <SmallChip
              label={t(v.asPictured ? "asPictured" : "notAsPictured")}
              tone={v.asPictured ? "green" : "warnText"}
            />
          ) : null}
          {v.product ? <SmallChip label={v.product} tone="muted" /> : null}
        </View>
      ) : null}
      {v.text ? (
        <Text size={14.5} lineHeight={23} style={{ marginTop: 10 }}>
          {v.text}
        </Text>
      ) : null}
      {v.reply ? (
        <View
          style={{
            marginTop: 12,
            paddingHorizontal: 13,
            paddingVertical: 10,
            borderStartWidth: 3,
            borderStartColor: theme.colors[tintTokens(tint).deep],
            borderTopEndRadius: theme.radii.tile,
            borderBottomEndRadius: theme.radii.tile,
            backgroundColor: theme.colors.input,
          }}
        >
          <Text size={13.5} lineHeight={21}>
            <Text size={13.5} weight={700}>
              {v.store}
            </Text>{" "}
            <Text size={13.5} tone="muted">
              {t("storeReply")}
            </Text>{" "}
            {v.reply}
          </Text>
        </View>
      ) : null}
      {v.useful ? (
        <Text face="mono" size={11.5} tone="faint" style={{ marginTop: 10 }}>
          {t("reviewUseful", { n: v.useful })}
        </Text>
      ) : null}
    </Card>
  );
}

function CommunityRow({ r }: { r: Row }) {
  const t = useTranslations("profile");
  const theme = useTheme();
  const c = communityRow(r);
  return (
    <Card testID="profile-community" style={{ paddingHorizontal: 14, paddingVertical: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: theme.radii.lg,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: theme.colors.panel2,
          }}
        >
          <Icon name="users" size={21} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text face="display" weight={700} size={16.5} numberOfLines={1}>
            {c.name}
          </Text>
          <Text size={12.5} tone="muted" numberOfLines={1}>
            {c.posts != null ? t("communityPosts", { n: c.posts }) : c.description}
          </Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text face="mono" weight={700} size={13}>
            {String(c.members)}
          </Text>
          <Text size={11.5} tone="muted">
            {t("members")}
          </Text>
        </View>
      </View>
    </Card>
  );
}

/** "ACHAT VÉRIFIÉ": the mono stamp of the website, in green. */
function Stamp({ label }: { label: string }) {
  const theme = useTheme();
  return (
    <View
      style={{
        height: 22,
        paddingHorizontal: 8,
        justifyContent: "center",
        borderRadius: theme.radii.xs,
        borderWidth: 1.5,
        borderColor: theme.colors.green,
      }}
    >
      <Text
        face="mono"
        weight={700}
        size={9.5}
        tone="green"
        style={{ letterSpacing: 0.9, textTransform: "uppercase" }}
      >
        {label}
      </Text>
    </View>
  );
}

function SmallChip({ label, tone }: { label: string; tone: "green" | "warnText" | "muted" }) {
  const theme = useTheme();
  return (
    <View
      style={{
        height: 24,
        paddingHorizontal: 10,
        justifyContent: "center",
        borderRadius: 12,
        borderWidth: 1,
        borderColor: theme.colors.line,
      }}
    >
      <Text size={12} weight={700} tone={tone} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function Tool({ children, onPress }: { children: ReactNode; onPress?: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      disabled={!onPress}
      accessibilityRole={onPress ? "link" : undefined}
      onPress={onPress}
      hitSlop={7}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        height: 30,
        paddingHorizontal: 9,
        borderRadius: theme.radii.pill,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: pressed ? theme.colors.panel2 : "transparent",
      })}
    >
      {children}
    </Pressable>
  );
}

/** The website's "utile" thumb (lucide ThumbsUp), drawn here: the icon table has no thumb. */
function ThumbsUp() {
  const theme = useTheme();
  return (
    <Svg
      width={12}
      height={12}
      viewBox="0 0 24 24"
      fill="none"
      stroke={theme.colors.muted}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Path d="M7 10v12" />
      <Path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
    </Svg>
  );
}
