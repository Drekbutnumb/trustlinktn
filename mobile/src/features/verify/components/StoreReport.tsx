import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { Button, Icon, Sheet, Text, TierChip } from "@/components/ui";
import { TIERS, asTier, useMe, type StoreLookup } from "@/lib/api";
import { apiOrigin } from "@/lib/config";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useLookupWords } from "@/lib/lookups";
import { disputeHref, storeHref } from "@/lib/routes";
import { tierLook } from "@/lib/tiers";
import { useTheme } from "@/theme";

import { followStore, storeByProfile } from "../api";
import {
  absoluteUrl,
  briefLines,
  countChips,
  followedOf,
  humanize,
  initialsOf,
  isChangeKind,
  isClaimStatus,
  isTimelineKind,
  monthDate,
  photoSummary,
  ratedCriteria,
  reportCounts,
  reportLink,
  rowOpens,
  shareFacts,
  storeName,
  type BriefLine,
} from "../data";
import {
  BarRow,
  Block,
  Bullet,
  Counts,
  Fact,
  Mark,
  TextAction,
  TileGrid,
  tokenKey,
  VerifiedTag,
} from "./parts";
import { ListingFrom } from "./ListingLink";
import { ReportErrorSheet } from "./ReportErrorSheet";
import { StoreHome } from "./StoreHome";
import { ShareSheet } from "./ShareSheet";

/**
 * A store's report as cards (drawing "3 · the report: the page itself"): the state of the evidence
 * and why, the timeline, the reviewed reports (each public one opens its thread) and their counts by
 * type, status and outcome, identity, the store's answers, photos, orders and ratings — never mixed
 * into one score. Facts only. Its actions ("Déposer une réclamation", "Ajouter une preuve d'achat")
 * sit in the screen's footer. A pasted listing whose public page names its seller (`resolved_from`)
 * says so on top ("Annonce de …"): the report and the share card are then the seller's own page.
 */
export function StoreReport({
  result,
  input,
  follows = null,
}: {
  result: StoreLookup;
  input: string;
  /** Whether her checks say she follows it (`followsStore`), when the report has no `viewer`
   * (read before the session came back); `null` = unknown. */
  follows?: boolean | null;
}) {
  const t = useTranslations("verify.report");
  const tiers = useTranslations("tiers");
  const statuses = useTranslations("verify.statuses");
  const lookups = useLookupWords();
  const format = useFormatter();
  const theme = useTheme();
  const { isSignedIn } = useMe();
  const [why, setWhy] = useState(false);
  // her own tap wins; until then the report's own state (`viewer.following`: "Suivie" when she
  // already follows it), then what her checks say
  const [tapped, setTapped] = useState<boolean | null>(null);
  const followed = followedOf(tapped, result, follows);
  const [sharing, setSharing] = useState(false);
  const [ticket, setTicket] = useState(false);
  const store = result.store;
  const tier = asTier(result.claims_by_buyers.tier);
  const { reviewed, under, answered, settled } = reportCounts(result);
  const name = storeName(result);
  const initials = initialsOf(name);
  // a pasted listing: the seller's own page is what is shared (and rated, and reported)
  const resolved = result.resolved_from ?? null;
  const link = reportLink(result, input);
  const month = (iso: string) => format.dateTime(new Date(iso), { month: "long", year: "numeric" });

  const brief = (line: BriefLine): string => {
    switch (line.key) {
      case "owner":
        return t("brief.owner", { since: line.since ? month(line.since) : "—" });
      case "none":
      case "notOwner":
        return t(`brief.${line.key}`);
      default:
        return t(`brief.${line.key}`, line.values);
    }
  };

  const facts = shareFacts(result)
    .map((f) => t(`shareFacts.${f.key}`, f.values))
    .join(" · ");

  const statusName = (code: string) => (isClaimStatus(code) ? statuses(code) : humanize(code));
  const counts = countChips(result.claims_by_buyers).map((c) => ({
    key: c.key,
    text: t("countLine", {
      n: c.n,
      label:
        c.group === "type"
          ? c.code === "unclassified"
            ? t("untyped")
            : (lookups.type(c.code) ?? c.code)
          : c.group === "status"
            ? statusName(c.code)
            : (lookups.outcome(c.code) ?? humanize(c.code)),
    }),
  }));

  const follow = async () => {
    if (!store?.profile_id) return;
    const next = !followed;
    setTapped(next);
    await followStore(store.profile_id, next).catch(() => setTapped(!next));
  };

  return (
    <View style={{ gap: 14 }} testID="store-report">
      {resolved ? <ListingFrom from={resolved} seller={name} /> : null}
      {/* header */}
      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <Mark text={initials} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text face="display" weight={700} size={22} accessibilityRole="header">
              {name}
            </Text>
            {store?.owner_verified ? (
              <VerifiedTag label={t("ownerVerified")} testID="report-owner-verified" />
            ) : null}
            <Text face="mono" size={12.5} tone="muted">
              {result.display}
              {store?.first_seen ? ` · ${t("seen", { date: month(store.first_seen) })}` : ""}
            </Text>
            {store?.owner_verified && store.profile_id ? (
              <StoreHome profileId={store.profile_id} />
            ) : null}
          </View>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {isSignedIn && store?.owner_verified && store.profile_id ? (
            <Button
              testID="report-follow"
              size="md"
              variant="outline"
              icon={followed ? "check" : "plus"}
              label={followed ? t("followed") : t("follow")}
              aria-selected={followed}
              onPress={() => void follow()}
            />
          ) : null}
          <Button
            testID="report-share"
            size="md"
            variant="outline"
            icon="share"
            label={t("share")}
            onPress={() => setSharing(true)}
          />
          {isSignedIn ? (
            <Button
              testID="report-error"
              size="md"
              variant="subtle"
              icon="flag"
              label={t("reportError")}
              onPress={() => setTicket(true)}
            />
          ) : null}
        </View>
      </View>

      {/* a · the state of the evidence, and why */}
      <Block k={t("briefK")} sub={t("briefSub")} testID="report-brief">
        <View style={{ gap: 6 }}>
          {briefLines(result).map((line) => (
            <Bullet key={line.key}>{brief(line)}</Bullet>
          ))}
        </View>
        <View style={{ height: 1, backgroundColor: theme.colors.line2 }} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <Text weight={700} size={14}>
            {t("youDecide")}
          </Text>
          <View testID="report-tier">
            <TierChip tier={tier} />
          </View>
        </View>
        <Text size={13.5} tone="textSoft">
          {t(`tierText.${tier}`)}
        </Text>
        <TextAction
          testID="report-why"
          label={why ? t("whyClose") : t("why")}
          expanded={why}
          onPress={() => setWhy((w) => !w)}
        />
        {why ? (
          <View
            style={{
              gap: 8,
              borderWidth: 1,
              borderColor: theme.colors.line,
              borderRadius: theme.radii.md,
              padding: 12,
            }}
          >
            <Text caps tone="faint" weight={600}>
              {t("ruleK")}
            </Text>
            <Text size={13.5} lineHeight={20}>
              {t(`rule.${tier}`)}
            </Text>
            <View
              style={{ flexDirection: "row", gap: 4, marginTop: 4 }}
              accessibilityElementsHidden
            >
              {TIERS.map((code) => (
                <View
                  key={code}
                  style={{
                    flex: 1,
                    height: 6,
                    borderRadius: theme.radii.bar,
                    backgroundColor: theme.colors[tokenKey(tierLook(code).color)],
                    opacity: code === tier ? 1 : 0.25,
                  }}
                />
              ))}
            </View>
          </View>
        ) : null}
        {result.since_last_check && result.since_last_check.changes.length > 0 ? (
          <Text size={13.5} tone="textSoft">
            <Text size={13.5} weight={700}>
              {t("since", {
                date: format.dateTime(new Date(result.since_last_check.checked_at), {
                  day: "numeric",
                  month: "short",
                }),
              })}
            </Text>{" "}
            {result.since_last_check.changes
              .map((c) => (isChangeKind(c.kind) ? t(`change.${c.kind}`, { n: c.n }) : null))
              .filter(Boolean)
              .join(" · ")}
          </Text>
        ) : null}
      </Block>

      {/* b · timeline */}
      {result.timeline && result.timeline.length > 0 ? (
        <Block k={t("timelineK")}>
          <View style={{ gap: 10 }}>
            {result.timeline.map((e, i) =>
              isTimelineKind(e.kind) ? (
                <View key={i} style={{ flexDirection: "row", gap: 12 }}>
                  <Text face="mono" size={12} tone="muted" style={{ width: 104 }}>
                    {month(e.at)}
                  </Text>
                  <Text size={13.5} style={{ flex: 1 }}>
                    {t(`timeline.${e.kind}`, { ...e.values })}
                  </Text>
                </View>
              ) : null,
            )}
          </View>
        </Block>
      ) : null}

      {/* c · the reports */}
      <Block k={t("reportsK")} sub="Chkoun 9al chnowa ?" testID="report-reports">
        <TileGrid
          tiles={[
            { v: String(reviewed), l: t("tiles.reviewed", { n: reviewed }) },
            { v: String(under), l: t("tiles.under") },
            { v: reviewed > 0 ? `${answered}/${reviewed}` : "—", l: t("tiles.answers") },
            { v: String(settled), l: t("tiles.settled") },
          ]}
        />
        {result.reports && result.reports.length > 0 ? (
          <View style={{ gap: 8 }}>
            {result.reports.map((r, i) => {
              const opens = rowOpens(r);
              return (
                <Pressable
                  key={i}
                  disabled={!opens}
                  accessibilityRole={opens ? "link" : undefined}
                  onPress={() => opens && router.push(disputeHref(r.case_number!) as Href)}
                  testID="report-row"
                  style={({ pressed }) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    minHeight: 56,
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    borderWidth: 1,
                    borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
                    borderRadius: theme.radii.md,
                    opacity: opens ? 1 : 0.7,
                  })}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text weight={700} size={14}>
                      {r.type ? (lookups.type(r.type) ?? r.type) : t("untyped")}
                    </Text>
                    <Text size={12.5} tone="muted">
                      {`${t(`rowState.${r.state}`)} · ${format.dateTime(monthDate(r.month), {
                        month: "short",
                        year: "numeric",
                      })}`}
                    </Text>
                  </View>
                  <Text
                    size={12.5}
                    weight={700}
                    tone={opens ? "text" : "muted"}
                    style={{ maxWidth: 120 }}
                  >
                    {opens ? `${t("open")} ›` : t("locked")}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : reviewed === 0 && under === 0 ? (
          <Text size={13.5} tone="muted" lineHeight={20}>
            {t("noReports")}
          </Text>
        ) : null}
        <Counts items={counts} label={t("countsAria")} testID="report-counts" />
        <Text size={12.5} tone="muted" lineHeight={19}>
          {t("reportsNote")}
        </Text>
      </Block>

      {/* d · identity, then the store's answers */}
      {store ? (
        <>
          <Block k={t("identityK")} sub="Esm el boutique tbaddel ?">
            <View>
              <Fact k={t("identity.handle")} v={store.current_handle ?? result.display} mono />
              <Fact
                k={t("identity.previous")}
                v={
                  store.previous_handles.length > 0
                    ? store.previous_handles.map((h) => `@${h}`).join(", ")
                    : t("identity.none")
                }
              />
              <Fact
                k={t("identity.phone")}
                v={store.business_phone ? t("identity.phoneConfirmed") : "—"}
              />
              <Fact
                k={t("identity.owner")}
                v={
                  store.owner_verified
                    ? t("identity.ownerSince", {
                        since: store.verified_since ? month(store.verified_since) : "—",
                      })
                    : t("identity.ownerNot")
                }
              />
            </View>
          </Block>
          <Block k={t("answersK")} sub="Jewbet wala la ?" testID="report-answers">
            <View style={{ gap: 10 }}>
              <BarRow
                k={t("identity.answered")}
                v={reviewed > 0 ? `${answered}/${reviewed}` : "—"}
                part={answered}
                whole={reviewed}
                color={answered > 0 ? "green" : "faint"}
              />
              <BarRow
                k={t("identity.settled")}
                v={reviewed > 0 ? String(settled) : "—"}
                part={settled}
                whole={reviewed}
                color="green"
              />
            </View>
            <Text size={12} tone="faint" lineHeight={18}>
              {t("answersNote")}
            </Text>
          </Block>
        </>
      ) : null}

      {/* e · photos */}
      {result.photos ? <Photos photos={result.photos} /> : null}

      {/* f · orders and ratings */}
      {result.commerce ? (
        <Commerce commerce={result.commerce} profileId={store?.profile_id} />
      ) : null}

      <Text size={13} tone="muted">
        {t("footer")}
      </Text>

      <ShareSheet
        open={sharing}
        onClose={() => setSharing(false)}
        input={link}
        initials={initials}
        name={name}
        level={tiers(`${tier}.label`)}
        facts={facts}
      />
      {ticket ? <ReportErrorSheet open onClose={() => setTicket(false)} link={input} /> : null}
    </View>
  );
}

/** Orders and ratings (drawing block f): confirmed orders, buyers, ratings by criterion, "Voir les avis". */
function Commerce({
  commerce,
  profileId,
}: {
  commerce: NonNullable<StoreLookup["commerce"]>;
  profileId: string | null | undefined;
}) {
  const t = useTranslations("verify.report");
  const criteria = useTranslations("verify.criteria");
  const format = useFormatter();
  const [slug, setSlug] = useState<string | null>(null);
  const rated = ratedCriteria(commerce.ratings.averages);

  // Its page shows the reviews: only a store with a page (verified, open) has a short name.
  useEffect(() => {
    if (!profileId || commerce.ratings.count === 0) return;
    const c = new AbortController();
    storeByProfile(profileId, c.signal).then(
      (out) => {
        if (!c.signal.aborted) setSlug(out.slug);
      },
      () => undefined,
    );
    return () => c.abort();
  }, [profileId, commerce.ratings.count]);

  return (
    <Block
      k={t("ordersK")}
      sub="Chkoun chra w wsel ?"
      testID="report-orders"
      end={
        slug ? (
          <TextAction
            testID="see-reviews"
            label={`${t("seeReviews")} ›`}
            onPress={() => router.push(storeHref(slug) as Href)}
          />
        ) : null
      }
    >
      <TileGrid
        columns={3}
        tiles={[
          { v: String(commerce.orders_delivered_confirmed), l: t("orders.confirmed") },
          { v: String(commerce.distinct_buyers), l: t("orders.buyers") },
          { v: String(commerce.ratings.count), l: t("orders.ratings") },
        ]}
      />
      {rated.length > 0 ? (
        <View style={{ gap: 8 }} testID="report-criteria">
          {rated.map((c) => (
            <BarRow
              key={c.code}
              k={criteria(c.code)}
              v={format.number(c.value, { maximumFractionDigits: 1 })}
              part={c.value}
              whole={5}
              color="text"
            />
          ))}
        </View>
      ) : null}
      <Text size={12.5} tone="muted" lineHeight={19}>
        {t("ordersNote")}
      </Text>
    </Block>
  );
}

/** Photos: the summary line, indexed / also elsewhere / originals; each example opens side by side. */
function Photos({ photos }: { photos: NonNullable<StoreLookup["photos"]> }) {
  const t = useTranslations("verify.report.photos");
  const theme = useTheme();
  const [open, setOpen] = useState<number | null>(null);
  const example = open !== null ? photos.examples[open] : null;
  const origin = apiOrigin();
  const summary = photoSummary(photos);
  return (
    <Block
      k={t("k")}
      sub="Taswira mte3hom wala mta3 ghirhom ?"
      testID="report-photos"
      end={
        <Text size={11.5} tone="faint">
          {t(`note.${summary.note}`)}
        </Text>
      }
    >
      <View style={{ gap: 2 }} testID="photos-line">
        <Text size={15} weight={700}>
          {t(`line.${summary.line}`, summary.values)}
        </Text>
        <Text size={12.5} tone="muted" lineHeight={18}>
          {t(`sub.${summary.sub}`)}
        </Text>
      </View>
      <TileGrid
        columns={3}
        tiles={[
          { v: String(photos.photos_indexed), l: t("indexed") },
          { v: String(photos.also_on_other_stores), l: t("elsewhere") },
          { v: String(photos.originals_registered), l: t("originals") },
        ]}
      />
      {photos.examples.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {photos.examples.map((ex, i) => (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityLabel={t("compare")}
              onPress={() => setOpen(i)}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                padding: 6,
                borderWidth: 1,
                borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
                borderRadius: theme.radii.tile,
                backgroundColor: theme.colors.panel2,
              })}
            >
              <Thumb uri={absoluteUrl(ex.photo_url, origin)} />
              <Icon name="arrowRight" size={13} tone="muted" strokeWidth={2.4} />
              <Thumb uri={absoluteUrl(ex.other_photo_url, origin)} />
            </Pressable>
          ))}
        </View>
      ) : null}
      <Sheet open={example !== null} onClose={() => setOpen(null)} title={t("compareTitle")}>
        {example ? (
          <>
            <View style={{ flexDirection: "row", gap: 10 }}>
              {[example.photo_url, example.other_photo_url].map((src, i) => (
                <View key={i} style={{ flex: 1, gap: 6 }}>
                  {src ? (
                    <Image
                      source={{ uri: absoluteUrl(src, origin)! }}
                      contentFit="contain"
                      accessibilityIgnoresInvertColors
                      style={{
                        width: "100%",
                        aspectRatio: 1,
                        borderRadius: theme.radii.md,
                        borderWidth: 1,
                        borderColor: theme.colors.line,
                        backgroundColor: theme.colors.panel2,
                      }}
                    />
                  ) : null}
                  <Text size={12.5} tone="muted">
                    {i === 0
                      ? t("thisStore")
                      : (example.other_store?.handle ?? example.other_store?.url ?? "")}
                  </Text>
                </View>
              ))}
            </View>
            <Text size={12.5} tone="muted">
              {t.has(`match.${example.match}`) ? t(`match.${example.match}`) : ""}
            </Text>
            <Text size={12} tone="faint" lineHeight={18} testID="photos-not-copy">
              {t("notCopy")}
            </Text>
          </>
        ) : null}
      </Sheet>
    </Block>
  );
}

function Thumb({ uri }: { uri: string | null }) {
  const theme = useTheme();
  if (!uri) return null;
  return (
    <Image
      source={{ uri }}
      contentFit="cover"
      style={{
        width: 64,
        height: 64,
        borderRadius: theme.radii.sm,
        backgroundColor: theme.colors.panel,
      }}
    />
  );
}
