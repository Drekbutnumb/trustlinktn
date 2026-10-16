import { router, type Href } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";

import { Button, EmptyState, Icon, Screen, Skeleton, tap, Text } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { deliveryCompanyHref, ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { listCompanies, type Company } from "../web/api";
import { byName, claimCounts } from "../web/rules";
import { ClaimsTier, StatsGrid } from "./parts";

type State = { status: "loading" } | { status: "error" } | { status: "ready"; items: Company[] };

/**
 * "Livraison" (website `/delivery`, api map 3.2): every active delivery company with its published
 * facts (`GET /lookup/carriers`): the evidence state of the claims against it, how many, and its
 * delivery stats from orders the buyers confirmed. In name order: nothing is ranked. A card opens
 * the company. The closing note sends a bad delivery to the claim window, on the company. For
 * everyone, no sign-in; companies only, never a delivery agent.
 */
export function CompanyList() {
  const t = useTranslations("delivery");
  const own = useTranslations("app.delivery");
  const locale = useLocale();
  const theme = useTheme();
  const [state, setState] = useState<State>({ status: "loading" });
  const [round, setRound] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    listCompanies(controller.signal).then(
      (items) => setState({ status: "ready", items }),
      () => {
        if (!controller.signal.aborted) setState({ status: "error" });
      },
    );
    return () => controller.abort();
  }, [round]);

  /** Pull to refresh: the list again, the cards kept on screen meanwhile. */
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      setState({ status: "ready", items: await listCompanies() });
    } catch {
      // keeps what is on screen
    } finally {
      setRefreshing(false);
    }
  }, []);

  const items = state.status === "ready" ? byName(state.items, locale) : [];

  const head = (
    <View
      style={{
        flexDirection: "row",
        gap: 12,
        padding: 14,
        marginBottom: 14,
        borderRadius: theme.radii.strip,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.panel,
      }}
    >
      <View
        style={{ width: 4, borderRadius: theme.radii.pill, backgroundColor: theme.colors.red }}
      />
      <View style={{ flex: 1, gap: 4 }}>
        <Text caps size={11} weight={700} tone="redText">
          {t("eyebrow")}
        </Text>
        <Text face="display" weight={600} size={22} lineHeight={26} accessibilityRole="header">
          {t("title")}
        </Text>
        <Text size={13.5} tone="muted" lineHeight={20}>
          {t("note")}
        </Text>
      </View>
    </View>
  );

  const agents = (
    <View
      style={{
        gap: 10,
        marginTop: 4,
        padding: 16,
        borderRadius: theme.radii.lg,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.panel2,
      }}
    >
      <Text size={14.5} weight={700}>
        {t("agents.title")}
      </Text>
      <Text size={13} tone="muted" lineHeight={19}>
        {t("agents.text")}
      </Text>
      <Button
        testID="delivery-report"
        label={t("agents.report")}
        icon="flag"
        variant="secondary"
        onPress={() => router.push(`${ROUTES.newClaim}?about=company` as Href)}
      />
    </View>
  );

  return (
    <Screen
      title={t("metaTitle")}
      back
      backLabel={own("back")}
      scroll={false}
      edges={["top", "bottom"]}
      contentStyle={{ paddingBottom: 0, gap: 0 }}
      testID="delivery-screen"
    >
      <FlatList<Company>
        testID="delivery-companies"
        accessibilityLabel={t("list.label")}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 32, gap: 12 }}
        showsVerticalScrollIndicator={false}
        data={items}
        keyExtractor={(c) => c.code}
        renderItem={({ item }) => <CompanyCard company={item} />}
        ListHeaderComponent={head}
        ListEmptyComponent={
          state.status === "loading" ? (
            <View style={{ gap: 12 }} accessibilityLabel={t("disputes.loading")}>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} height={190} radius={theme.radii.xl} />
              ))}
            </View>
          ) : state.status === "error" ? (
            <View style={{ gap: 10, alignItems: "flex-start", paddingVertical: 12 }}>
              <Text size={14} tone="muted">
                {t("list.error")}
              </Text>
              <Button
                label={t("retry")}
                variant="outline"
                size="sm"
                onPress={() => {
                  setState({ status: "loading" });
                  setRound((n) => n + 1);
                }}
              />
            </View>
          ) : (
            <EmptyState icon="van" title={t("list.empty")} />
          )
        }
        ListFooterComponent={state.status === "ready" ? agents : null}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={theme.colors.red}
            colors={[theme.colors.red]}
            progressBackgroundColor={theme.colors.panel2}
          />
        }
      />
    </Screen>
  );
}

/** One company: its name, the tier of its claims, how many, its delivery rate and time. */
function CompanyCard({ company }: { company: Company }) {
  const t = useTranslations("delivery");
  const theme = useTheme();
  const counts = claimCounts(company.claims);
  return (
    <Pressable
      testID={`delivery-company-${company.code}`}
      accessibilityRole="link"
      accessibilityLabel={t("list.openAria", { name: company.name })}
      onPress={() => {
        tap();
        router.push(deliveryCompanyHref(company.code) as Href);
      }}
      style={({ pressed }) => ({
        gap: 10,
        padding: 16,
        borderRadius: theme.radii.xl,
        borderWidth: 1,
        borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
        backgroundColor: pressed ? theme.colors.panel2 : theme.colors.panel,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
        <Text face="display" weight={600} size={19} lineHeight={23} style={{ flex: 1 }}>
          {company.name}
        </Text>
        <ClaimsTier claims={company.claims} />
      </View>
      <Text size={13} tone="muted" lineHeight={19}>
        {counts.total === 0
          ? t("claims.none")
          : t("claims.line", { reviewed: counts.reviewed, review: counts.review + counts.final })}
      </Text>
      <StatsGrid stats={company.stats} compact />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 28 }}>
        <Text size={14.5} weight={700}>
          {t("list.open")}
        </Text>
        <Icon name="arrowRight" size={15} strokeWidth={2.4} />
      </View>
    </Pressable>
  );
}
