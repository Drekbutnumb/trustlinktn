import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import {
  Icon,
  ListRow,
  OutlineChip,
  Pill,
  ScrollRow,
  Segmented,
  Sheet,
  Skeleton,
  Text,
  tick,
} from "@/components/ui";
import { useGuideAnchor } from "@/features/guide";
import { useMe } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import {
  GUIDE_EDGES,
  GUIDE_STATES,
  NO_FILTER,
  STATE_TONE,
  EDGE_TONE,
  type FeedFilter,
} from "../data";
import { CLAIM_KINDS, FEED_TABS, PLATFORMS } from "../web/data";
import { getNewestDraft } from "../web/feed-api";
import { draftDay } from "../web/litiges-rules";
import type { FeedCard, FeedTab, PlatformFilter } from "../web/types";
import { Flat } from "./parts";

/** The claim window about someone (`/disputes/new?about=`, the website's link). */
export function openClaim(about: "store" | "number" | "company" | "buyer") {
  router.push(`${ROUTES.newClaim}?about=${about}` as Href);
}

/**
 * The public disputes' head (drawing "public disputes"): title and count, the tabs (Pour vous /
 * Récents / En cours / Résolus), the platform chips, then "LIRE UN LITIGE" (the reading guide
 * that filters the feed, in a sheet), the masked note and "Réclamation" (who it is about, in a
 * sheet). Sorted by time only: nothing is ranked or recommended. "Lire un litige" is the guide's
 * "states" part (the three states live behind it on the phone).
 */
export function FeedHeader({
  tab,
  onTab,
  platform,
  onPlatform,
  loading,
  count,
  cards,
  filter,
  onFilter,
  revealStates,
}: {
  tab: FeedTab;
  onTab: (tab: FeedTab) => void;
  platform: PlatformFilter;
  onPlatform: (p: PlatformFilter) => void;
  loading: boolean;
  count: number;
  cards: readonly FeedCard[];
  filter: FeedFilter;
  onFilter: (f: FeedFilter) => void;
  /** Brings the head into view (the guide shows "Lire un litige"). */
  revealStates?: () => void;
}) {
  const t = useTranslations("home");
  const guide = useTranslations("home.side.guide");
  const theme = useTheme();
  const { isSignedIn, me } = useMe();
  const [guideOpen, setGuideOpen] = useState(false);
  const [claimOpen, setClaimOpen] = useState(false);
  const store = me?.verified_store ?? false;
  const active = (filter.state ? 1 : 0) + (filter.status ? 1 : 0);
  const statesAnchor = useGuideAnchor("states", { reveal: revealStates });

  return (
    <View style={{ gap: 10, paddingTop: 4 }} testID="feed-head">
      <View
        style={{
          flexDirection: "row",
          alignItems: "baseline",
          gap: 10,
          paddingBottom: 8,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.line2,
        }}
      >
        <Text
          face="display"
          weight={700}
          size={18}
          style={{ flexShrink: 1 }}
          accessibilityRole="header"
        >
          {t(`feed.titles.${tab}`)}
        </Text>
        {/* while the feed loads, a quiet bar in place of the count (the cards' skeletons follow) */}
        {loading ? (
          <View accessibilityLabel={t("feed.loading")} style={{ alignSelf: "center" }}>
            <Skeleton width={64} height={10} />
          </View>
        ) : (
          <Text face="mono" size={12} tone="faint">
            {t("feed.count", { n: count })}
          </Text>
        )}
      </View>

      <View accessibilityLabel={t("tabsAria")}>
        <Segmented
          testID="feed-tabs"
          options={FEED_TABS.filter((k) => isSignedIn || k !== "for_you").map((k) => ({
            id: k,
            label: t(`feed.tabs.${k}`),
          }))}
          value={tab}
          onChange={(k) => {
            tick();
            onTab(k);
          }}
        />
      </View>

      <ScrollRow accessibilityLabel={t("feed.platformsAria")} padY={5}>
        {PLATFORMS.map((p) => (
          <Pill
            size="sm"
            key={p}
            testID={`feed-platform-${p}`}
            label={t(`feed.platforms.${p}`)}
            on={platform === p}
            onPress={() => onPlatform(p)}
          />
        ))}
      </ScrollRow>

      {/* one line: the reading guide, "Réclamation", the masked note (it scrolls when narrow) */}
      <ScrollRow>
        <Pressable
          {...statesAnchor}
          testID="guide-open"
          accessibilityRole="button"
          onPress={() => setGuideOpen(true)}
          style={({ pressed }) => ({
            minHeight: 44,
            paddingHorizontal: 11,
            borderRadius: theme.radii.md,
            borderWidth: 1,
            borderColor: active ? theme.colors.text : theme.colors.lineHi,
            flexDirection: "row",
            alignItems: "center",
            gap: 7,
            backgroundColor: pressed ? theme.colors.panel2 : "transparent",
          })}
        >
          <Icon name="sliders" size={15} strokeWidth={2.2} />
          <Text caps size={10.5} weight={600} tone="text">
            {guide("title")}
          </Text>
          {active ? (
            <Text face="mono" size={11} weight={700} tone="redText">
              {active}
            </Text>
          ) : null}
        </Pressable>
        <Pressable
          testID="claim-open"
          accessibilityRole="button"
          onPress={() => setClaimOpen(true)}
          style={({ pressed }) => ({
            minHeight: 44,
            paddingStart: 6,
            paddingEnd: 12,
            borderRadius: theme.radii.lg,
            borderWidth: 1,
            borderColor: theme.colors.lineHi,
            flexDirection: "row",
            alignItems: "center",
            gap: 7,
            backgroundColor: pressed ? theme.colors.panel2 : "transparent",
          })}
        >
          <View
            style={{
              width: 26,
              height: 26,
              borderRadius: 13,
              borderWidth: 1.5,
              borderColor: theme.colors.redText,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="plus" size={13} tone="redText" strokeWidth={2.6} />
          </View>
          <Text size={13} weight={700}>
            {store ? t("claim.buttonStore") : t("claim.button")}
          </Text>
        </Pressable>
        <View accessibilityHint={t("feed.maskedTitle")}>
          <OutlineChip icon="eyeOff" label={t("feed.masked")} />
        </View>
      </ScrollRow>

      {active ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          {filter.state ? (
            <OutlineChip
              icon={STATE_TONE[filter.state].icon}
              label={guide(`states.${filter.state}`)}
              tone="text"
              border="lineHi"
            />
          ) : null}
          {filter.status ? (
            <OutlineChip
              label={guide(`edges.${filter.status as (typeof GUIDE_EDGES)[number]}`)}
              tone="text"
              border="lineHi"
            />
          ) : null}
          <Flat label={guide("clear")} onPress={() => onFilter(NO_FILTER)} />
        </View>
      ) : null}

      <ReadingGuide
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        cards={cards}
        filter={filter}
        onFilter={onFilter}
      />
      <ClaimSheet open={claimOpen} onClose={() => setClaimOpen(false)} store={store} />
    </View>
  );
}

/** "LIRE UN LITIGE": the three states and the four edges, with their counts; a tap filters the feed. */
function ReadingGuide({
  open,
  onClose,
  cards,
  filter,
  onFilter,
}: {
  open: boolean;
  onClose: () => void;
  cards: readonly FeedCard[];
  filter: FeedFilter;
  onFilter: (f: FeedFilter) => void;
}) {
  const t = useTranslations("home.side.guide");
  const card = useTranslations("home.card");
  const theme = useTheme();
  const on = filter.state !== null || filter.status !== null;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("title")}
      testID="guide-sheet"
      footer={
        on ? (
          <Flat
            label={t("clear")}
            strong
            onPress={() => {
              onFilter(NO_FILTER);
              onClose();
            }}
          />
        ) : undefined
      }
    >
      <View style={{ gap: 4 }}>
        {GUIDE_STATES.map((s) => {
          const look = STATE_TONE[s];
          const picked = filter.state === s;
          return (
            <Pressable
              key={s}
              accessibilityRole="button"
              aria-selected={picked}
              onPress={() => {
                tick();
                onFilter({ ...filter, state: picked ? null : s });
              }}
              style={({ pressed }) => ({
                padding: 10,
                gap: 5,
                borderRadius: theme.radii.tile,
                borderWidth: 1,
                borderColor: picked ? theme.colors.lineHi : "transparent",
                backgroundColor: picked || pressed ? theme.colors.panel2 : "transparent",
              })}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <OutlineChip
                  icon={look.icon}
                  label={t(`states.${s}`)}
                  tone={s === "unverified" ? "muted" : "text"}
                  border={look.border}
                  dashed={look.dashed}
                />
                <View style={{ flex: 1 }} />
                <Text face="mono" size={12.5} weight={600}>
                  {cards.filter((c) => c.state === s).length}
                </Text>
              </View>
              <Text size={12.5} tone="muted">
                {card(`stateTitle.${s}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {GUIDE_EDGES.map((e) => {
          const picked = filter.status === e;
          return (
            <Pressable
              key={e}
              accessibilityRole="button"
              aria-selected={picked}
              onPress={() => {
                tick();
                onFilter({ ...filter, status: picked ? null : e });
              }}
              style={({ pressed }) => ({
                minHeight: 44,
                paddingStart: 9,
                paddingEnd: 12,
                borderRadius: theme.radii.sm,
                borderWidth: 1,
                borderColor: picked ? theme.colors.lineHi : theme.colors.line,
                backgroundColor: picked || pressed ? theme.colors.panel2 : "transparent",
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
              })}
            >
              <View
                style={{
                  width: 3,
                  height: 15,
                  borderRadius: theme.radii.bar,
                  backgroundColor: theme.colors[EDGE_TONE[e]],
                }}
              />
              <Text size={12.5} weight={700} tone={picked ? "text" : "muted"}>
                {t(`edges.${e}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text size={12} tone="faint" lineHeight={18}>
        {t("note")}
      </Text>
    </Sheet>
  );
}

/**
 * "Réclamation": who the claim is about, each to the claim window (drawing `claimKinds`), and her
 * newest draft to take up again (drawing `claimHasDraft`, `GET /me/claim-drafts`).
 */
function ClaimSheet({
  open,
  onClose,
  store,
}: {
  open: boolean;
  onClose: () => void;
  store: boolean;
}) {
  const t = useTranslations("home.claim");
  const format = useFormatter();
  const theme = useTheme();
  const { isSignedIn } = useMe();
  const kinds = CLAIM_KINDS.filter((k) => !k.storeOnly || store);
  // asked each time the sheet opens (a draft saved meanwhile shows); null: no draft
  const [draft, setDraft] = useState<{
    id: string;
    savedAt: string;
    when: ReturnType<typeof draftDay>;
  } | null>(null);
  useEffect(() => {
    if (!open || !isSignedIn) return;
    const controller = new AbortController();
    getNewestDraft(controller.signal).then(
      (d) => setDraft(d ? { ...d, when: draftDay(d.savedAt, new Date()) } : null),
      () => undefined,
    );
    return () => controller.abort();
  }, [open, isSignedIn]);
  const shownDraft = isSignedIn ? draft : null;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("menuAria")}
      testID="claim-sheet"
      footer={
        <Text size={12} tone="muted" lineHeight={18} style={{ paddingBottom: 6 }}>
          {t("foot")}
        </Text>
      }
    >
      <Text caps tone="faint" size={10.5}>
        {t("about")}
      </Text>
      <View style={{ marginHorizontal: -16 }}>
        {kinds.map((k) => (
          <ListRow
            key={k.key}
            testID={`claim-kind-${k.key}`}
            icon={k.icon}
            title={t(`kinds.${k.key}.label`)}
            subtitle={t(`kinds.${k.key}.sub`)}
            onPress={() => {
              onClose();
              router.push(k.href as Href);
            }}
          />
        ))}
      </View>
      {shownDraft ? (
        <Pressable
          testID="claim-draft"
          accessibilityRole="link"
          onPress={() => {
            onClose();
            router.push(`${ROUTES.newClaim}?draft=${encodeURIComponent(shownDraft.id)}` as Href);
          }}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            minHeight: 48,
            marginHorizontal: -16,
            paddingHorizontal: 16,
            borderTopWidth: 1,
            borderTopColor: theme.colors.line2,
            backgroundColor: pressed ? theme.colors.panel2 : "transparent",
          })}
        >
          <View
            style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: theme.colors.amber }}
          />
          <Text size={13.5} weight={600} style={{ flex: 1 }}>
            {shownDraft.when === "date"
              ? t("draftOn", {
                  date: format.dateTime(new Date(shownDraft.savedAt), {
                    day: "numeric",
                    month: "short",
                  }),
                })
              : t("draft", { when: shownDraft.when })}
          </Text>
          <Icon name="chevronRight" size={15} tone="faint" />
        </Pressable>
      ) : null}
    </Sheet>
  );
}
