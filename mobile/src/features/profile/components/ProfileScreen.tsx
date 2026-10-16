import * as Clipboard from "expo-clipboard";
import { router, type Href } from "expo-router";
import { useCallback, useEffect, useId, useState } from "react";
import { Platform, Pressable, Share, View } from "react-native";
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";

import {
  Button,
  EmptyState,
  Icon,
  Screen,
  Segmented,
  Skeleton,
  Text,
  useToast,
  type IconName,
} from "@/components/ui";
import { ApiError, useMe } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { webOrigin } from "@/lib/config";
import { useAppLocale, useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { orderHref, ROUTES, storeHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  badgeKey,
  governorateName,
  profileLink,
  shortHandle,
  sinceDate,
  tintTextToken,
  tintTokens,
  viewOf,
} from "../phone";
import {
  myProfile,
  myRecord,
  publicProfile,
  recordViews,
  type MyProfile,
  type PublicProfile,
  type Record_,
  type RecordView,
} from "../web/api";
import { EYES, TABS, type Eye, type Tab, type Tint } from "../web/data";
import { showsRecord, tintOf } from "../web/rules";
import { EditSheet } from "./EditSheet";
import { OwnerSide, StoreOrderSide } from "./ProfileSide";
import { ProfileTabs } from "./ProfileTabs";
import { RecordCard } from "./RecordCard";

type StoreOrder = { id: string; reference: string; status: string };
type Full = PublicProfile & {
  record?: Record_ | null;
  order?: StoreOrder | null;
  watermark?: string | null;
};

/**
 * A member's profile (docs/design/profile-desktop.dc.html; the website's ProfileScreen), reached by
 * its nickname only (people are never listed). Its owner sees her record and can borrow the
 * public's eyes or a store's; a visitor sees the public profile; a store sees the record only
 * inside a confirmed order with her (`?order=<id>`), watermarked and logged. A store's nickname
 * leads to its page. Pull to refresh reloads everything.
 */
export function ProfileScreen({ nickname, orderId }: { nickname: string; orderId: string | null }) {
  const t = useTranslations("profile");
  const theme = useTheme();
  const { me } = useMe();
  const auth = useAuth();
  const ready = !auth.isRestoring;
  const signedIn = auth.isSignedIn;
  const isMe = !!me?.nickname && me.nickname.toLowerCase() === nickname.toLowerCase();
  const [pub, setPub] = useState<Full | null>(null);
  const [mine, setMine] = useState<MyProfile | null>(null);
  const [record, setRecord] = useState<Record_ | null>(null);
  const [views, setViews] = useState<RecordView[]>([]);
  const [missing, setMissing] = useState(false);
  const [eye, setEye] = useState<Eye>("me");
  const [tab, setTab] = useState<Tab>(TABS[0]);
  const [reloadKey, setReloadKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const loadPublic = useCallback(
    (signal?: AbortSignal) =>
      publicProfile(nickname, orderId, signal).then(
        (p) => {
          if (signal?.aborted) return;
          if ("kind" in p && p.kind === "store") {
            if (p.slug) router.replace(storeHref(p.slug) as Href);
            else setMissing(true);
          } else {
            setPub(p as Full);
            setMissing(false);
          }
        },
        (e: unknown) => {
          if (!signal?.aborted && e instanceof ApiError) setMissing(true);
        },
      ),
    [nickname, orderId],
  );

  const loadMine = useCallback(async (signal?: AbortSignal) => {
    await Promise.all([
      myProfile(signal).then(
        (m) => !signal?.aborted && setMine(m),
        () => undefined,
      ),
      myRecord(signal).then(
        (r) => !signal?.aborted && setRecord(r),
        () => undefined,
      ),
      recordViews(signal).then(
        (v) => !signal?.aborted && setViews(v.items),
        () => undefined,
      ),
    ]);
  }, []);

  // Read once the session is back: a store's view inside an order needs its token.
  useEffect(() => {
    if (!ready) return;
    const c = new AbortController();
    void loadPublic(c.signal);
    return () => c.abort();
  }, [ready, signedIn, loadPublic]);

  useEffect(() => {
    if (!isMe) return;
    const c = new AbortController();
    void loadMine(c.signal);
    return () => c.abort();
  }, [isMe, loadMine]);

  const refresh = async () => {
    setRefreshing(true);
    setReloadKey((k) => k + 1);
    await Promise.all([loadPublic(), isMe ? loadMine() : null]);
    setRefreshing(false);
  };

  if (missing)
    return (
      <Screen
        edges={["top", "bottom"]}
        testID="profile-missing"
        onRefresh={() => void refresh()}
        refreshing={refreshing}
      >
        <TopBar title={t("title")} />
        <EmptyState icon="user" title={t("missing")} />
      </Screen>
    );
  if (!pub)
    return (
      <Screen edges={["top", "bottom"]}>
        <TopBar title={`@${nickname}`} />
        <Skeleton height={104} radius={theme.radii.xl} />
        <Skeleton height={22} width="60%" />
        <Skeleton height={14} width="80%" />
        <Skeleton height={180} radius={theme.radii.xl} />
      </Screen>
    );

  const view: Eye = viewOf(isMe, eye, !!pub.record);
  const rec = isMe ? record : (pub.record ?? null);
  return (
    <Profile
      p={pub}
      isMe={isMe}
      eye={view}
      onEye={setEye}
      mine={mine}
      onSaved={setMine}
      record={rec}
      views={views}
      storeOrder={pub.order ?? null}
      watermark={pub.watermark ?? null}
      tab={tab}
      onTab={setTab}
      reloadKey={reloadKey}
      refreshing={refreshing}
      onRefresh={() => void refresh()}
    />
  );
}

function Profile({
  p,
  isMe,
  eye,
  onEye,
  mine,
  onSaved,
  record,
  views,
  storeOrder,
  watermark,
  tab,
  onTab,
  reloadKey,
  refreshing,
  onRefresh,
}: {
  p: Full;
  isMe: boolean;
  eye: Eye;
  onEye: (e: Eye) => void;
  mine: MyProfile | null;
  onSaved: (m: MyProfile) => void;
  record: Record_ | null;
  views: RecordView[];
  storeOrder: StoreOrder | null;
  watermark: string | null;
  tab: Tab;
  onTab: (t: Tab) => void;
  reloadKey: number;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const t = useTranslations("profile");
  const tSide = useTranslations("profile.side");
  const format = useFormatter();
  const locale = useLocale();
  const theme = useTheme();
  const toast = useToast();
  const [edit, setEdit] = useState(false);
  const [editKey, setEditKey] = useState(0);
  const source = isMe && mine ? mine : p;
  const tint = tintOf((source as { tint_code?: string | null }).tint_code);
  const stx = tintTextToken(tint, theme.mode);
  const nick = shortHandle(p.nickname);
  const since = sinceDate(p.member_since);
  const gov = governorateName(
    (p.shown as { governorate?: { name?: Record<string, string> | string } | null } | null)
      ?.governorate,
    locale,
  );
  const shownRecord = showsRecord(eye, isMe, !!record) ? record : null;
  const counts = p.counts as { posts?: number; reviews?: number; communities?: number };
  const inOrder = !!shownRecord && !isMe && !!storeOrder;
  const bio = (source as { bio?: string | null }).bio;

  const share = async () => {
    const url = profileLink(webOrigin(), p.nickname);
    if (Platform.OS !== "web") {
      try {
        await Share.share({ message: url, url });
        return;
      } catch {
        // falls back to copying the link
      }
    }
    await Clipboard.setStringAsync(url);
    toast.show(t("copied"), "success");
  };

  const footer = isMe ? (
    <Button
      testID="profile-edit"
      label={t("edit")}
      icon="pencil"
      variant="secondary"
      size="lg"
      block
      onPress={() => {
        onEye("me");
        setEditKey((k) => k + 1);
        setEdit(true);
      }}
    />
  ) : inOrder && storeOrder ? (
    <View style={{ flexDirection: "row", gap: 10 }}>
      <Button
        testID="see-order"
        label={tSide("seeOrder")}
        size="lg"
        style={{ flex: 1 }}
        onPress={() => router.push(`${orderHref(storeOrder.id)}?as=store` as Href)}
      />
      <Button
        testID="report-buyer"
        label={tSide("reportWithProof")}
        variant="outline"
        size="lg"
        style={{ flex: 1 }}
        onPress={() => router.push(`${ROUTES.newClaim}?about=buyer` as Href)}
      />
    </View>
  ) : undefined;

  return (
    <Screen
      edges={["top", "bottom"]}
      onRefresh={onRefresh}
      refreshing={refreshing}
      footer={footer}
      testID="profile"
    >
      <TopBar title={nick} onShare={() => void share()} />

      {isMe ? (
        <View accessibilityLabel={t("eyesAria")}>
          <Segmented
            testID="eye-switch"
            options={EYES.map((e) => ({ id: e.key, label: t(`eyes.${e.key}`) }))}
            value={eye}
            onChange={(e: Eye) => onEye(e)}
          />
        </View>
      ) : (
        <Text face="mono" size={12.5} tone="muted">
          trustlinktn.tn/
          <Text face="mono" size={12.5} weight={700}>
            {nick}
          </Text>
        </Text>
      )}

      <View>
        <Band
          tint={tint}
          label={t(`eyeBadge.${badgeKey(isMe, eye, !!shownRecord)}`, {
            ref: storeOrder?.reference ?? "",
          })}
          icon={EYES.find((e) => e.key === eye)?.icon ?? "user"}
        />
        <View style={{ paddingHorizontal: 14, marginTop: -44, gap: 10 }}>
          <Avatar tint={tint} letter={p.nickname.slice(0, 1).toUpperCase()} />
          <View style={{ gap: 4 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <Text
                face="display"
                weight={700}
                size={28}
                lineHeight={33}
                accessibilityRole="header"
              >
                {nick}
              </Text>
              <Pill icon="check" tone="green" label={t("phoneConfirmed")} />
            </View>
            <Text face="mono" size={12} tone="muted">
              {[
                t("kindBuyer"),
                since
                  ? t("since", { date: format.dateTime(since, { month: "long", year: "numeric" }) })
                  : null,
                gov || null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {TABS.map((k) => (
              <Pressable
                key={k}
                accessibilityRole="button"
                accessibilityState={{ selected: tab === k }}
                onPress={() => onTab(k)}
                style={({ pressed }) => ({
                  flex: 1,
                  minHeight: 56,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: theme.radii.tile,
                  borderWidth: 1,
                  borderColor: tab === k ? theme.colors.lineHi : theme.colors.line,
                  backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                })}
              >
                <Text face="display" weight={700} size={21} lineHeight={25}>
                  {String(counts[k] ?? 0)}
                </Text>
                <Text size={11.5} tone="muted">
                  {t(`counts.${k}`)}
                </Text>
              </Pressable>
            ))}
          </View>
          {bio ? (
            <Text size={14.5} lineHeight={23}>
              {bio}
            </Text>
          ) : isMe ? (
            <Text size={13.5} tone="muted">
              {t("noBio")}
            </Text>
          ) : null}
          {(p.confirmed as { email?: boolean } | null)?.email ? (
            <Pill icon="check" label={t("emailConfirmed")} />
          ) : null}
        </View>
        {isMe && eye !== "me" ? (
          <View
            testID="eye-note"
            style={{
              marginTop: 16,
              paddingHorizontal: 14,
              paddingVertical: 8,
              gap: 2,
              borderWidth: 1.5,
              borderStyle: "dashed",
              borderColor: theme.colors[tintTokens(tint).deep],
              borderRadius: theme.radii.strip,
            }}
          >
            <Text size={13}>{t(`eyeNote.${eye}`)}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => onEye("me")}
              hitSlop={6}
              style={{ minHeight: 40, justifyContent: "center", alignSelf: "flex-start" }}
            >
              <Text size={13} weight={700} style={{ textDecorationLine: "underline" }}>
                {t("backToMe")}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {shownRecord ? (
        <RecordCard
          record={shownRecord}
          eye={eye}
          isMe={isMe}
          tint={tint}
          watermark={eye === "store" ? (watermark ?? t("watermarkSample")) : null}
        />
      ) : (
        <PublicStrip p={p} />
      )}

      {inOrder && storeOrder ? <StoreOrderSide reference={storeOrder.reference} /> : null}
      {isMe ? <OwnerSide eye={eye} mine={mine} onSaved={onSaved} views={views} stx={stx} /> : null}

      <ProfileTabs
        nickname={p.nickname}
        counts={counts}
        tab={tab}
        onTab={onTab}
        tint={tint}
        reloadKey={reloadKey}
      />

      {isMe ? (
        <EditSheet
          key={editKey}
          open={edit}
          onClose={() => setEdit(false)}
          mine={mine}
          onSaved={onSaved}
        />
      ) : null}
    </Screen>
  );
}

/** The screen's own bar: back, the nickname, share. */
function TopBar({ title, onShare }: { title: string; onShare?: () => void }) {
  const t = useTranslations("profile");
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const square = {
    width: 44,
    height: 44,
    borderRadius: theme.radii.tile,
    borderWidth: 1,
    borderColor: theme.colors.line,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("back")}
        onPress={() =>
          router.canGoBack() ? router.back() : router.replace("/(tabs)/profile" as Href)
        }
        style={({ pressed }) => [square, pressed ? { backgroundColor: theme.colors.panel2 } : null]}
      >
        <Icon name={rtl ? "arrowRight" : "arrowLeft"} size={17} />
      </Pressable>
      <Text face="display" weight={700} size={19} numberOfLines={1} style={{ flex: 1 }}>
        {title}
      </Text>
      {onShare ? (
        <Pressable
          testID="profile-share"
          accessibilityRole="button"
          accessibilityLabel={t("share")}
          onPress={onShare}
          style={({ pressed }) => [
            square,
            pressed ? { backgroundColor: theme.colors.panel2 } : null,
          ]}
        >
          <Icon name="share" size={17} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** The band in her colour (light to deep), a soft light on top, and whose eyes read the page. */
function Band({ tint, label, icon }: { tint: Tint; label: string; icon: IconName }) {
  const theme = useTheme();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const { hi, deep } = tintTokens(tint);
  return (
    <View
      style={{
        height: 104,
        borderRadius: theme.radii.xl,
        borderWidth: 1,
        borderColor: theme.colors.lineHi,
        overflow: "hidden",
      }}
    >
      <Svg width="100%" height="100%" style={{ position: "absolute" }}>
        <Defs>
          <LinearGradient id={`pf-band-${uid}`} x1="0" y1="0.2" x2="1" y2="0.8">
            <Stop offset="0" stopColor={theme.colors[hi]} />
            <Stop offset="1" stopColor={theme.colors[deep]} />
          </LinearGradient>
          <RadialGradient id={`pf-glow-${uid}`} cx="0.22" cy="0" rx="0.6" ry="1.2" fx="0.22" fy="0">
            <Stop offset="0" stopColor={theme.colors.onPhoto} stopOpacity={0.34} />
            <Stop offset="0.7" stopColor={theme.colors.onPhoto} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#pf-band-${uid})`} />
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#pf-glow-${uid})`} />
      </Svg>
      <View
        style={{
          position: "absolute",
          top: 10,
          end: 10,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          height: 28,
          paddingHorizontal: 11,
          borderRadius: 14,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            start: 0,
            end: 0,
            backgroundColor: theme.colors.bg,
            opacity: 0.6,
          }}
        />
        <Icon name={icon} size={13} />
        <Text size={12} weight={700} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </View>
  );
}

/** The round avatar over the band: her initial on her colour, ringed by the page. */
function Avatar({ tint, letter }: { tint: Tint; letter: string }) {
  const theme = useTheme();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const { deep } = tintTokens(tint);
  const size = 88;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size + 12,
        height: size + 12,
        borderRadius: (size + 12) / 2,
        borderWidth: 1,
        borderColor: theme.colors.lineHi,
        backgroundColor: theme.colors.bg,
        padding: 5,
      }}
    >
      <View
        style={{
          flex: 1,
          borderRadius: size / 2,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: theme.colors.bg,
        }}
      >
        <Svg width="100%" height="100%" style={{ position: "absolute" }}>
          <Defs>
            <LinearGradient id={`pf-av-${uid}`} x1="0.2" y1="0" x2="0.8" y2="1">
              <Stop offset="0" stopColor={theme.colors[deep]} />
              <Stop offset="1" stopColor={theme.colors[deep]} stopOpacity={0.55} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill={`url(#pf-av-${uid})`} />
        </Svg>
        <Text face="display" weight={700} size={36} lineHeight={42} tone="onPhoto">
          {letter}
        </Text>
      </View>
    </View>
  );
}

/** A round outlined fact ("Numéro confirmé", "E-mail confirmé"). */
function Pill({
  icon,
  label,
  tone = "text",
}: {
  icon: IconName;
  label: string;
  tone?: "green" | "text" | "muted";
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        alignSelf: "flex-start",
        gap: 6,
        height: 28,
        paddingHorizontal: 10,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: theme.colors.line,
      }}
    >
      <Icon name={icon} size={13} tone={tone} strokeWidth={3} />
      <Text size={12} weight={700}>
        {label}
      </Text>
    </View>
  );
}

/** What the public sees instead of the record: the confirmed number, her reviews, "utile", maybe her finished orders. */
function PublicStrip({ p }: { p: PublicProfile }) {
  const t = useTranslations("profile");
  const theme = useTheme();
  const shown = p.shown as { finished_orders?: number | null } | null;
  const counts = p.counts as { reviews?: number };
  const items: { key: string; icon: IconName; text: string; ok?: boolean }[] = [
    { key: "phone", icon: "check", text: t("strip.phone"), ok: true },
    { key: "reviews", icon: "star", text: t("strip.reviews", { n: counts.reviews ?? 0 }) },
    {
      key: "useful",
      icon: "deal",
      text: t("strip.useful", { n: (p as { useful_received?: number }).useful_received ?? 0 }),
    },
  ];
  if (shown?.finished_orders != null)
    items.push({
      key: "finished",
      icon: "orders",
      text: t("strip.finished", { n: shown.finished_orders }),
    });
  return (
    <View
      testID="public-strip"
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 8,
        padding: 12,
        borderRadius: theme.radii.lg,
        borderWidth: 1,
        borderColor: theme.colors.lineHi,
        backgroundColor: theme.colors.panel,
      }}
    >
      {items.map((i) => (
        <Pill key={i.key} icon={i.icon} label={i.text} tone={i.ok ? "green" : "muted"} />
      ))}
    </View>
  );
}
