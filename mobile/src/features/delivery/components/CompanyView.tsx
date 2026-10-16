import { router, type Href } from "expo-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from "react-native";

import {
  Button,
  Chip,
  EmptyState,
  goBack,
  OutlineChip,
  Screen,
  Skeleton,
  Text,
} from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useLookupWords } from "@/lib/lookups";
import { toSegments } from "@/lib/masked-text";
import { disputeHref, ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { appendDisputes, failureOf, type CompanyFailure } from "../logic";
import {
  listCompanyDisputes,
  lookupCompany,
  type CompanyLookup,
  type DisputeCard,
} from "../web/api";
import { claimCounts, countRows, stateOf, statusOf } from "../web/rules";
import { ClaimsTier, Masked, Section, StatsGrid } from "./parts";

type State =
  { status: "loading" } | { status: CompanyFailure } | { status: "ready"; facts: CompanyLookup };

type Disputes =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; items: DisputeCard[]; next: string | null };

/**
 * One delivery company (website `/delivery?company=<code>`): its name, the evidence state of the
 * claims against it as a delivery company and their counts (`POST /lookup/carrier`), its delivery
 * stats from orders the buyers confirmed (or "not enough data yet"), and its public disputes
 * (masked copies only, the claimant is "Acheteur" or "Boutique"), more on reaching the end.
 * "Signaler cette société" (the screen's main action) opens the claim window on a company.
 * Never an agent: individual delivery agents are not public.
 */
export function CompanyView({ code }: { code: string }) {
  const t = useTranslations("delivery");
  const theme = useTheme();
  const [state, setState] = useState<State>({ status: "loading" });
  const [round, setRound] = useState(0);
  const [list, setList] = useState<Disputes>({ status: "loading" });
  const [listRound, setListRound] = useState(0);
  const [more, setMore] = useState<"idle" | "loading" | "error">("idle");
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    lookupCompany(code, controller.signal).then(
      (facts) => setState({ status: "ready", facts }),
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setState({ status: failureOf(error instanceof ApiError ? error.status : 0) });
      },
    );
    return () => controller.abort();
  }, [code, round]);

  useEffect(() => {
    const controller = new AbortController();
    listCompanyDisputes(code, null, controller.signal).then(
      (page) => setList({ status: "ready", items: page.items, next: page.next_cursor }),
      () => {
        if (!controller.signal.aborted) setList({ status: "error" });
      },
    );
    return () => controller.abort();
  }, [code, listRound]);

  const loadMore = async () => {
    if (list.status !== "ready" || !list.next || more === "loading") return;
    setMore("loading");
    try {
      const page = await listCompanyDisputes(code, list.next);
      setList((prev) =>
        prev.status === "ready"
          ? {
              status: "ready",
              items: appendDisputes(prev.items, page.items),
              next: page.next_cursor,
            }
          : prev,
      );
      setMore("idle");
    } catch {
      setMore("error");
    }
  };

  /** Pull to refresh: the facts and the first page of disputes again, kept on screen meanwhile. */
  const refresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([
      lookupCompany(code).then(
        (facts) => setState({ status: "ready", facts }),
        () => undefined,
      ),
      listCompanyDisputes(code, null).then(
        (page) => {
          setList({ status: "ready", items: page.items, next: page.next_cursor });
          setMore("idle");
        },
        () => undefined,
      ),
    ]);
    setRefreshing(false);
  }, [code]);

  const report = (
    <Button
      testID="delivery-company-report"
      label={t("company.report")}
      icon="flag"
      block
      size="lg"
      onPress={() => router.push(`${ROUTES.newClaim}?about=company` as Href)}
    />
  );

  const screen = (body: ReactNode, footer?: ReactNode) => (
    <Screen
      title={state.status === "ready" ? state.facts.display : t("company.eyebrow")}
      back={() => goBack(ROUTES.delivery)}
      backLabel={t("company.back")}
      backTestID="delivery-back"
      scroll={false}
      edges={footer ? ["top"] : ["top", "bottom"]}
      contentStyle={{ paddingBottom: 0, gap: 0 }}
      footer={footer}
      testID="delivery-company"
    >
      {body}
    </Screen>
  );

  if (state.status === "loading") {
    return screen(
      <View style={{ gap: 14 }} accessibilityLabel={t("disputes.loading")}>
        <Skeleton height={110} radius={theme.radii.xl} />
        <Skeleton height={160} radius={theme.radii.xl} />
      </View>,
    );
  }
  if (state.status !== "ready") {
    return screen(
      <EmptyState
        icon="van"
        title={t(`company.${state.status}`)}
        action={
          state.status === "missing" ? (
            <Button
              label={t("company.back")}
              variant="outline"
              size="sm"
              onPress={() => router.replace(ROUTES.delivery as Href)}
            />
          ) : (
            <Button
              label={t("retry")}
              variant="outline"
              size="sm"
              onPress={() => {
                setState({ status: "loading" });
                setRound((n) => n + 1);
              }}
            />
          )
        }
      />,
    );
  }

  const facts = state.facts;
  const claims = facts.claims_as_delivery ?? null;
  const head = (
    <View style={{ gap: 22, paddingBottom: 12 }}>
      <View
        style={{
          gap: 8,
          padding: 16,
          borderRadius: theme.radii.xl,
          borderWidth: 1,
          borderColor: theme.colors.line,
          backgroundColor: theme.colors.panel,
        }}
      >
        {/* the company's name is the screen's title, above */}
        <Text caps size={11} weight={700} tone="redText">
          {t("company.eyebrow")}
        </Text>
        <Text size={13.5} tone="muted" lineHeight={20}>
          {t("company.note")}
        </Text>
      </View>

      {claims ? <ClaimsFacts claims={claims} /> : null}

      <Section label={t("company.statsLabel")} testID="delivery-stats">
        {facts.delivery_stats ? (
          <>
            <StatsGrid stats={facts.delivery_stats} />
            <Text size={12.5} tone="faint" lineHeight={18}>
              {t("stats.source")}
            </Text>
          </>
        ) : (
          <Text size={13} tone="muted">
            {t("stats.fewShort")}
          </Text>
        )}
      </Section>

      <Section label={t("disputes.label")} testID="delivery-disputes-head">
        {list.status === "loading" ? (
          <Skeleton height={96} radius={theme.radii.lg} />
        ) : list.status === "error" ? (
          <View style={{ gap: 10, alignItems: "flex-start" }}>
            <Text size={13.5} tone="muted">
              {t("disputes.error")}
            </Text>
            <Button
              label={t("retry")}
              variant="outline"
              size="sm"
              onPress={() => {
                setList({ status: "loading" });
                setListRound((n) => n + 1);
              }}
            />
          </View>
        ) : list.items.length === 0 ? (
          <Text size={13.5} tone="muted">
            {t("disputes.empty")}
          </Text>
        ) : null}
      </Section>
    </View>
  );

  const footer =
    list.status !== "ready" || list.items.length === 0 ? null : more === "loading" ? (
      <ActivityIndicator
        color={theme.colors.red}
        style={{ paddingVertical: 16 }}
        accessibilityLabel={t("disputes.loading")}
      />
    ) : more === "error" ? (
      <View style={{ gap: 8, alignItems: "flex-start", paddingVertical: 12 }}>
        <Text size={13} tone="muted">
          {t("disputes.error")}
        </Text>
        <Button label={t("retry")} variant="outline" size="sm" onPress={() => void loadMore()} />
      </View>
    ) : null;

  return screen(
    <FlatList<DisputeCard>
      testID="delivery-disputes"
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingBottom: 24, gap: 10 }}
      showsVerticalScrollIndicator={false}
      data={list.status === "ready" ? list.items : []}
      keyExtractor={(d) => d.case_number}
      renderItem={({ item }) => <DisputeRow dispute={item} />}
      ListHeaderComponent={head}
      ListFooterComponent={footer}
      onEndReached={() => {
        if (more !== "error") void loadMore();
      }}
      onEndReachedThreshold={0.5}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void refresh()}
          tintColor={theme.colors.red}
          colors={[theme.colors.red]}
          progressBackgroundColor={theme.colors.panel2}
        />
      }
    />,
    report,
  );
}

/** The claims against the company as a delivery company: tier, counts, by type, by outcome. */
function ClaimsFacts({ claims }: { claims: NonNullable<CompanyLookup["claims_as_delivery"]> }) {
  const t = useTranslations("delivery");
  const theme = useTheme();
  const words = useLookupWords();
  const counts = claimCounts(claims);
  const types = countRows(claims.by_type);
  const outcomes = countRows(claims.by_outcome);
  const cells = [
    ["reviewed", counts.reviewed],
    ["review", counts.review],
    ["final", counts.final],
  ] as const;
  return (
    <Section
      label={t("company.claimsLabel")}
      extra={<ClaimsTier claims={claims} />}
      testID="delivery-claims"
    >
      <View
        style={{
          flexDirection: "row",
          gap: 1,
          borderRadius: theme.radii.md,
          borderWidth: 1,
          borderColor: theme.colors.line2,
          backgroundColor: theme.colors.line2,
          overflow: "hidden",
        }}
      >
        {cells.map(([key, n]) => (
          <View
            key={key}
            style={{
              flex: 1,
              minWidth: 0,
              paddingHorizontal: 10,
              paddingVertical: 9,
              backgroundColor: theme.colors.bg,
            }}
          >
            <Text size={12} tone="muted" lineHeight={16}>
              {t(`claims.${key}`)}
            </Text>
            <Text face="mono" size={15} weight={700}>
              {n}
            </Text>
          </View>
        ))}
      </View>
      {types.length > 0 ? (
        <Rows label={t("claims.byType")} rows={types} word={(c) => words.type(c) ?? c} />
      ) : null}
      {outcomes.length > 0 ? (
        <Rows label={t("claims.byOutcome")} rows={outcomes} word={(c) => words.outcome(c) ?? c} />
      ) : null}
      <Text size={12.5} tone="faint" lineHeight={18}>
        {t("claims.facts")}
      </Text>
    </Section>
  );
}

function Rows({
  label,
  rows,
  word,
}: {
  label: string;
  rows: [string, number][];
  word: (code: string) => string;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text size={12.5} weight={600} tone="muted">
        {label}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {rows.map(([code, n]) => (
          <OutlineChip key={code} tone="text" label={`${word(code)} · ${n}`} />
        ))}
      </View>
    </View>
  );
}

/** One public dispute about the company: its state and status, its masked title, facts. */
function DisputeRow({ dispute }: { dispute: DisputeCard }) {
  const t = useTranslations("delivery.disputes");
  const format = useFormatter();
  const theme = useTheme();
  const words = useLookupWords();
  const state = stateOf(dispute.public_state);
  const status = statusOf(dispute.status);
  const title = toSegments(dispute.title);
  const facts = [
    t(dispute.claimant.kind === "store" ? "by.store" : "by.buyer"),
    dispute.type ? (words.type(dispute.type) ?? dispute.type) : null,
    dispute.outcome ? (words.outcome(dispute.outcome.code) ?? dispute.outcome.code) : null,
  ].filter(Boolean);
  return (
    <Pressable
      testID={`delivery-dispute-${dispute.case_number}`}
      accessibilityRole="link"
      onPress={() => router.push(disputeHref(dispute.case_number) as Href)}
      style={({ pressed }) => ({
        gap: 8,
        paddingHorizontal: 14,
        paddingVertical: 12,
        borderRadius: theme.radii.lg,
        borderWidth: 1,
        borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
        backgroundColor: pressed ? theme.colors.panel2 : theme.colors.panel,
      })}
    >
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        {state ? (
          <Chip
            size="sm"
            variant={state === "verified" ? "strong" : "neutral"}
            label={t(`state.${state}`)}
          />
        ) : null}
        {status ? <Chip size="sm" variant="neutral" label={t(`status.${status}`)} /> : null}
        <Text face="mono" size={11.5} tone="faint">
          {dispute.case_number}
        </Text>
      </View>
      {title.length > 0 ? (
        <Masked segments={title} />
      ) : (
        <Text size={14.5} weight={600} tone="muted">
          {t("withheld")}
        </Text>
      )}
      <Text size={12.5} tone="muted">
        {facts.join(" · ")}
      </Text>
      <Text face="mono" size={11.5} tone="faint">
        {t("moved", {
          date: format.dateTime(new Date(dispute.activity_at), {
            day: "numeric",
            month: "short",
            year: "numeric",
          }),
        })}
      </Text>
    </Pressable>
  );
}
