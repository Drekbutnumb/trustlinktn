import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { useState } from "react";
import { Linking, Pressable, Share, View } from "react-native";

import {
  Button,
  Card,
  Icon,
  Input,
  Segmented,
  Text,
  useToast,
  type IconName,
} from "@/components/ui";
import { refreshDashboardCounts } from "@/features/dashboard";
import type { Tier } from "@/lib/api";
import { apiOrigin } from "@/lib/config";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { disputeHref, storeHref } from "@/lib/routes";
import { tierLook } from "@/lib/tiers";
import { useTheme, type ThemeColors } from "@/theme";

import {
  getReputation,
  getStoreSettings,
  replyToReview,
  reputationReviews,
  type Reputation,
} from "../dashboard/api";
import { REVIEW_FILTERS, REVIEW_SORTS } from "../dashboard/data";
import {
  absoluteUrl,
  disputeCounts,
  MONTH_TONE,
  monthState,
  textOf,
  tierCodeOf,
  tokenOfVar,
  type MonthState,
  type PublicFacts,
} from "../logic";
import { CardHead, go, LinkText, ListCard, LoadState, Pills, Quiet, useLoad } from "./parts";

const TINT = "green" as const;

/**
 * "Ma boutique › Réputation" (drawing dashboard-desktop, tab reputation; website ReputationScreen):
 * what the public sees (the evidence-state tier, never a score), the last six months as facts, the
 * disputes about the store, the reviews and their answers, the trust cards. Nothing here can hide a
 * fact.
 */
export function ReputationTab({ sub }: { sub: string | null }) {
  const rep = useLoad((signal) => getReputation(signal));
  if (rep.data === null) return <LoadState failed={rep.failed} onRetry={() => void rep.reload()} />;
  return (
    <View testID="reputation-tab">
      {sub === "public" ? (
        <PublicView rep={rep.data} />
      ) : sub === "disputes" ? (
        <Disputes rep={rep.data} />
      ) : sub === "reviews" ? (
        <Reviews rep={rep.data} onDone={rep.reload} />
      ) : (
        <Cards rep={rep.data} />
      )}
    </View>
  );
}

/* ---------------------------------------------------------------- Vue publique */

function PublicView({ rep }: { rep: Reputation }) {
  const t = useTranslations("dashboard.reputation");
  const tiers = useTranslations("tiers");
  const tApp = useTranslations("app.dashboardB");
  const format = useFormatter();
  const theme = useTheme();
  const settings = useLoad((signal) => getStoreSettings(signal));
  const slug = ((settings.data as { slug?: string | null } | null)?.slug ?? null) || null;
  const code = tierCodeOf(rep.public?.tier) as Tier | null;
  const tierLabel = code ? tiers(`${code}.label` as "resolved.label") : "—";
  const tierColor: keyof ThemeColors = code ? tokenOfVar(`var(${tierLook(code).color})`) : "muted";
  const f = (rep.public?.facts ?? {}) as PublicFacts;
  const disputes = disputeCounts(f);
  const months = rep.months ?? [];
  const [picked, setPicked] = useState<number | null>(null);
  const facts: { icon: IconName; k: string; v: string }[] = [
    { icon: "orders", k: t("facts.finished"), v: String(f.orders?.finished_total ?? 0) },
    {
      icon: "picture",
      k: t("facts.pictured"),
      v: f.as_pictured?.answered
        ? t("facts.outOf", { yes: f.as_pictured.yes, all: f.as_pictured.answered })
        : "—",
    },
    {
      icon: "clock",
      k: t("facts.replies"),
      v: f.reply_hours != null ? t("facts.hours", { h: Math.round(f.reply_hours) }) : "—",
    },
    {
      icon: "truck",
      k: t("facts.delivery"),
      v: f.delivery_days_median != null ? t("facts.days", { n: f.delivery_days_median }) : "—",
    },
    {
      icon: "star",
      k: t("facts.ratings"),
      v: f.ratings?.count
        ? t("facts.ratingsV", { avg: f.ratings.average ?? 0, n: f.ratings.count })
        : "—",
    },
    {
      icon: "claims",
      k: t("facts.disputes"),
      v: t("facts.disputesV", { resolved: disputes.resolved, open: disputes.open }),
    },
  ];
  const pickedMonth = picked != null ? months[picked] : undefined;

  return (
    <View style={{ gap: 14 }} testID="reputation-public">
      <Card>
        <View style={{ gap: 14 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            <Stamp label={code ? tierLabel : ""} color={tierColor} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text caps size={10.5} weight={600} tone={TINT}>
                {t("tierLead")}
              </Text>
              <Text face="display" weight={700} size={24} lineHeight={28}>
                {tierLabel}
              </Text>
            </View>
          </View>
          <Text size={14} tone="muted">
            {t("tierSay", { n: disputes.all, resolved: disputes.resolved, open: disputes.open })}
          </Text>
          {slug ? (
            <LinkText label={t("seePage")} tone="muted" onPress={() => go(storeHref(slug))} />
          ) : null}

          <View style={{ gap: 8 }}>
            <Text caps size={10.5} weight={600} tone="faint">
              {t("months")}
            </Text>
            <View style={{ flexDirection: "row", gap: 3 }}>
              {months.map((m, i) => {
                const state = monthState(m);
                const on = picked === i;
                return (
                  <Pressable
                    key={m.month}
                    accessibilityRole="button"
                    aria-selected={on}
                    accessibilityLabel={`${format.dateTime(new Date(`${m.month}-15`), { month: "long" })} · ${t(
                      "monthTip",
                      {
                        finished: m.orders_finished,
                        opened: m.disputes_opened,
                        resolved: m.disputes_resolved,
                      },
                    )}`}
                    onPress={() => setPicked(on ? null : i)}
                    testID="reputation-month"
                    style={{ flex: 1, minHeight: 44, gap: 5, paddingTop: 4 }}
                  >
                    <View
                      style={{
                        height: on ? 18 : 14,
                        borderRadius: 3,
                        borderTopStartRadius: i === 0 ? 7 : 3,
                        borderBottomStartRadius: i === 0 ? 7 : 3,
                        borderTopEndRadius: i === months.length - 1 ? 7 : 3,
                        borderBottomEndRadius: i === months.length - 1 ? 7 : 3,
                        backgroundColor: theme.colors[MONTH_TONE[state]],
                        borderWidth: on ? 1 : 0,
                        borderColor: theme.colors.text,
                      }}
                    />
                    <Text face="mono" size={10} tone={on ? "text" : "faint"} align="center">
                      {format.dateTime(new Date(`${m.month}-15`), { month: "short" })}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text size={12.5} tone={pickedMonth ? "text" : "faint"}>
              {pickedMonth
                ? t("monthTip", {
                    finished: pickedMonth.orders_finished,
                    opened: pickedMonth.disputes_opened,
                    resolved: pickedMonth.disputes_resolved,
                  })
                : tApp("monthHint")}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}>
              {(["quiet", "open", "clear"] as MonthState[]).map((k) => (
                <View key={k} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <View
                    style={{
                      width: 14,
                      height: 8,
                      borderRadius: theme.radii.bar,
                      backgroundColor: theme.colors[MONTH_TONE[k]],
                    }}
                  />
                  <Text size={12} tone="muted">
                    {t(`legend.${k}`)}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      </Card>

      <Card testID="reputation-facts">
        <CardHead tint={TINT}>{t("factsK")}</CardHead>
        {facts.map((x) => (
          <View
            key={x.k}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              minHeight: 44,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.line2,
            }}
          >
            <Icon name={x.icon} size={15} strokeWidth={2.4} tone="muted" />
            <Text size={14} style={{ flex: 1 }}>
              {x.k}
            </Text>
            <Text size={14} weight={700}>
              {x.v}
            </Text>
          </View>
        ))}
      </Card>

      <Card>
        <CardHead tint={TINT}>{t("counts.k")}</CardHead>
        {(["answer", "resolve", "never"] as const).map((k) => (
          <View
            key={k}
            style={{
              flexDirection: "row",
              alignItems: "flex-start",
              gap: 10,
              paddingVertical: 10,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.line2,
            }}
          >
            <View style={{ paddingTop: 2 }}>
              <Icon
                name={k === "never" ? "close" : "check"}
                size={15}
                strokeWidth={2.6}
                tone={k === "never" ? "muted" : "green"}
              />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text size={14} weight={700}>
                {t(`counts.${k}.k`)}
              </Text>
              <Text size={13} tone="muted">
                {t(`counts.${k}.sub`)}
              </Text>
            </View>
          </View>
        ))}
      </Card>
      <Text size={12.5} tone="muted">
        {t("never")}
      </Text>
    </View>
  );
}

/** The round stamp of the tier, as drawn (tilted, a double ring in the tier's colour). */
function Stamp({ label, color }: { label: string; color: keyof ThemeColors }) {
  const theme = useTheme();
  const c = theme.colors[color];
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: 104,
        height: 104,
        borderRadius: 52,
        borderWidth: 2,
        borderColor: c,
        alignItems: "center",
        justifyContent: "center",
        transform: [{ rotate: "-6deg" }],
      }}
    >
      <View
        style={{
          position: "absolute",
          top: 5,
          bottom: 5,
          start: 5,
          end: 5,
          borderRadius: 47,
          borderWidth: 1,
          borderColor: c,
          opacity: 0.55,
        }}
      />
      <Icon name="check" size={22} strokeWidth={2.6} color={c} />
      <Text
        face="mono"
        weight={700}
        size={8.5}
        align="center"
        style={{
          color: c,
          maxWidth: 76,
          marginTop: 3,
          letterSpacing: 1,
          textTransform: "uppercase",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

/* ---------------------------------------------------------------- Litiges */

function Disputes({ rep }: { rep: Reputation }) {
  const t = useTranslations("dashboard.reputation");
  const format = useFormatter();
  const rows = rep.disputes ?? [];
  if (rows.length === 0) return <Quiet>{t("noDisputes")}</Quiet>;
  return (
    <ListCard testID="reputation-disputes">
      {rows.map((d) => (
        <Pressable
          key={d.claim_id}
          accessibilityRole="link"
          onPress={() => go(disputeHref(d.claim_id))}
          style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 4 }}
        >
          <Text size={14.5} weight={700}>
            {d.case_number ? (
              <Text face="mono" size={13} tone="muted">
                {`${d.case_number}  `}
              </Text>
            ) : null}
            {textOf(d.title)}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Text
              size={12.5}
              weight={d.answered ? 400 : 700}
              tone={d.answered ? "green" : "warnText"}
            >
              {d.answered ? t("answered") : t("toAnswer")}
            </Text>
            {d.deadline && !d.answered ? (
              <Text face="mono" size={12} tone="muted">
                {format.dateTime(new Date(d.deadline), {
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </Text>
            ) : null}
            <View style={{ flex: 1 }} />
            <Icon name="chevronRight" size={16} tone="faint" />
          </View>
        </Pressable>
      ))}
    </ListCard>
  );
}

/* ---------------------------------------------------------------- Avis */

type ReviewFilter = (typeof REVIEW_FILTERS)[number];
type ReviewSort = (typeof REVIEW_SORTS)[number];

function Reviews({ rep, onDone }: { rep: Reputation; onDone: () => Promise<void> }) {
  const t = useTranslations("dashboard.reputation");
  const [filter, setFilter] = useState<ReviewFilter>("all");
  const [sort, setSort] = useState<ReviewSort>("newest");
  const page = useLoad(
    (signal) => reputationReviews({ filter, sort }, signal),
    `${filter}|${sort}|${rep.reviews.length}`,
  );
  const rows = page.data?.items ?? rep.reviews ?? [];
  return (
    <View style={{ gap: 12 }} testID="reputation-reviews">
      <Pills
        options={REVIEW_FILTERS.map((k) => ({
          id: k,
          label: t(`filters.${k}`),
          count: page.data?.counts[k] ?? null,
        }))}
        value={filter}
        onChange={setFilter}
      />
      <View accessibilityLabel={t("sortAria")}>
        <Segmented
          options={REVIEW_SORTS.map((k) => ({ id: k, label: t(`sorts.${k}`) }))}
          value={sort}
          onChange={setSort}
        />
      </View>
      {rows.length === 0 ? (
        <Quiet>{t("noReviews")}</Quiet>
      ) : (
        <ListCard>
          {rows.map((r) => (
            <ReviewRow
              key={r.rating_id}
              r={r}
              onDone={async () => {
                await Promise.all([onDone(), page.reload()]);
              }}
            />
          ))}
        </ListCard>
      )}
    </View>
  );
}

function ReviewRow({
  r,
  onDone,
}: {
  r: Reputation["reviews"][number];
  onDone: () => Promise<void>;
}) {
  const t = useTranslations("dashboard.reputation");
  const tApp = useTranslations("app.dashboardB");
  const theme = useTheme();
  const toast = useToast();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <View style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 8 }} testID="reputation-review">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {r.order_reference ? (
          <Text face="mono" size={12.5} tone="muted">
            {r.order_reference}
          </Text>
        ) : null}
        <View style={{ flex: 1 }} />
        <Text size={12.5} weight={r.replied ? 400 : 700} tone={r.replied ? "green" : "warnText"}>
          {r.replied ? t("replied") : t("toReply")}
        </Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <View
          style={{ flexDirection: "row", gap: 2 }}
          accessibilityLabel={t("starsOf", { n: r.stars })}
        >
          {[1, 2, 3, 4, 5].map((i) => (
            <View key={i} style={{ opacity: i <= r.stars ? 1 : 0.25 }}>
              <Icon name="star" size={13} tone="warnText" fill={i <= r.stars} />
            </View>
          ))}
        </View>
        {r.shape === "review" && typeof r.as_described === "boolean" ? (
          <Text size={12.5} weight={700} tone={r.as_described ? "green" : "warnText"}>
            {r.as_described ? t("asDescribed.yes") : t("asDescribed.no")}
          </Text>
        ) : null}
        {r.useful_count ? (
          <Text size={12.5} tone="muted">
            {t("usefulN", { n: r.useful_count })}
          </Text>
        ) : null}
      </View>
      {r.photos.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {r.photos.map((ph) => {
            // checked by a moderator before it shows (presigned storage URL)
            const uri = absoluteUrl(ph.thumb_url ?? ph.url, apiOrigin());
            return uri ? (
              <Image
                key={ph.url}
                source={{ uri }}
                accessibilityIgnoresInvertColors
                style={{
                  width: 72,
                  height: 72,
                  borderRadius: theme.radii.md,
                  borderWidth: 1,
                  borderColor: theme.colors.line,
                }}
                contentFit="cover"
              />
            ) : null;
          })}
        </View>
      ) : null}
      {r.text ? (
        <Text size={14.5}>« {r.text} »</Text>
      ) : (r as { text_hidden?: boolean }).text_hidden ? (
        <Text size={14} tone="muted" style={{ fontStyle: "italic" }}>
          {t("hiddenText")}
        </Text>
      ) : null}
      {r.replied && r.reply_text ? (
        <View
          style={{ borderStartWidth: 2, borderStartColor: theme.colors.lineHi, paddingStart: 12 }}
        >
          <Text size={14} tone="muted">
            {r.reply_text}
          </Text>
        </View>
      ) : null}
      {!r.replied ? (
        <View style={{ gap: 8 }}>
          <Input
            value={draft}
            onChangeText={setDraft}
            placeholder={t("replyPh")}
            accessibilityLabel={t("replyPh")}
            multiline
          />
          <Button
            label={t("reply")}
            disabled={!draft.trim() || busy}
            loading={busy}
            onPress={async () => {
              if (!draft.trim()) return;
              setBusy(true);
              try {
                await replyToReview(r.rating_id, draft.trim());
                setDraft("");
                void refreshDashboardCounts();
                toast.show(tApp("sent"), "success");
                await onDone();
              } catch {
                toast.show(tApp("actionFailed"), "error");
              } finally {
                setBusy(false);
              }
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

/* ---------------------------------------------------------------- Carte */

function Cards({ rep }: { rep: Reputation }) {
  const t = useTranslations("dashboard.reputation");
  const tApp = useTranslations("app.dashboardB");
  const toast = useToast();
  const cards = (rep.cards ?? []) as { id: string; slug?: string; url?: string; views?: number }[];
  return (
    <View style={{ gap: 12 }} testID="reputation-cards">
      <Text size={14} tone="muted">
        {t("cardsLead")}
      </Text>
      {cards.length === 0 ? (
        <Quiet>{t("noCards")}</Quiet>
      ) : (
        <ListCard>
          {cards.map((c, i) => (
            <View key={c.id ?? i} style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                {c.url ? (
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => void Linking.openURL(c.url!)}
                    hitSlop={8}
                    style={{ flex: 1 }}
                  >
                    <Text
                      face="mono"
                      weight={700}
                      size={13.5}
                      style={{ textDecorationLine: "underline" }}
                      numberOfLines={1}
                    >
                      {c.slug ?? c.url}
                    </Text>
                  </Pressable>
                ) : (
                  <Text face="mono" size={13.5} style={{ flex: 1 }} numberOfLines={1}>
                    {c.slug ?? c.id}
                  </Text>
                )}
                <Text size={12.5} tone="muted">
                  {t("cardViews", { n: c.views ?? 0 })}
                </Text>
              </View>
              {c.url ? (
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Button
                    label={tApp("share")}
                    icon="share"
                    variant="secondary"
                    onPress={() => void Share.share({ message: c.url!, url: c.url! })}
                  />
                  <Button
                    label={tApp("copy")}
                    icon="copy"
                    variant="outline"
                    onPress={async () => {
                      await Clipboard.setStringAsync(c.url!);
                      toast.show(tApp("copied"), "success");
                    }}
                  />
                </View>
              ) : null}
            </View>
          ))}
        </ListCard>
      )}
    </View>
  );
}
