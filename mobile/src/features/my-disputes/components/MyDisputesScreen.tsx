import { router, type Href } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";

import {
  Button,
  EmptyState,
  goBack,
  Header,
  Screen,
  SearchField,
  Skeleton,
  useToast,
} from "@/components/ui";
import { useMe } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { segmentsText, toSegments } from "@/lib/masked-text";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { buildItems, tabCounts, unfoldedId, type Filter, type ListItem, type Tab } from "../data";
import { useMyDisputes, useTypeWord } from "../hooks";
import type { FollowedDispute } from "../web/api";

import { ClaimCard, useFoldMotion } from "./ClaimCard";
import { MovedBanner, TabSwitch, Tiles } from "./Header";
import { DraftCard, EmptyBox, FollowedCard, GroupHead, ListSkeleton } from "./OtherRows";

const followedTitle = (d: FollowedDispute) => segmentsText(toSegments(d.title));

/**
 * "Mes litiges" on the phone (the website's MyDisputesScreen, drawing disputes-desktop): the four
 * numbers, what moved since the last visit, the tabs with their counts and the search, then my
 * disputes grouped (À vous, En cours, Terminés) and my drafts, or "Suivis". One list with pull to
 * refresh; a row unfolds in place; "Déposer une réclamation" stays at the bottom.
 * A private claim stays private here too: only its parties see it.
 */
export function MyDisputesScreen() {
  const t = useTranslations("myDisputes");
  const tErr = useTranslations("errors.codes");
  const tShell = useTranslations("shell.guest");
  const tBack = useTranslations("dispute.screen");
  const { me, loading } = useMe();
  const head = {
    title: t("title"),
    back: () => goBack("/(tabs)/profile"),
    backLabel: tBack("back"),
    backTestID: "my-disputes-back",
  };

  if (loading) {
    return (
      <Screen edges={["top", "bottom"]} testID="my-disputes-screen" {...head}>
        <Skeleton height={180} />
      </Screen>
    );
  }
  if (!me) {
    return (
      <Screen edges={["top", "bottom"]} testID="my-disputes-screen" {...head}>
        <EmptyState
          icon="padlock"
          title={tErr("unauthorized")}
          action={
            <Button
              label={tShell("signIn")}
              onPress={() =>
                router.push(`${ROUTES.signIn}?next=${encodeURIComponent(ROUTES.disputes)}` as Href)
              }
            />
          }
        />
      </Screen>
    );
  }
  return <Loaded />;
}

function Loaded() {
  const t = useTranslations("myDisputes");
  const tApp = useTranslations("app.myDisputes");
  const tBack = useTranslations("dispute.screen");
  const tCommon = useTranslations("common.actions");
  const theme = useTheme();
  const toast = useToast();
  const fold = useFoldMotion();
  const typeWord = useTypeWord();

  const [tab, setTab] = useState<Tab>("all");
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [doneOpen, setDoneOpen] = useState(false);
  // the row the reader unfolded; null = not chosen yet (the first one that waits for me), "none" = all folded
  const [choice, setChoice] = useState<string | null>(null);

  const data = useMyDisputes(tab === "followed");
  const { rows, counts, drafts, followed, details, seenAll, now } = data;

  const items = useMemo(
    () =>
      buildItems({ rows, drafts: drafts ?? [], followed, tab, q, filter, doneOpen, followedTitle }),
    [rows, drafts, followed, tab, q, filter, doneOpen],
  );
  const unfolded = unfoldedId(choice, items);
  const moved = seenAll ? 0 : (counts?.moved_since_visit ?? 0);

  const pickTab = useCallback((next: Tab) => {
    setTab(next);
    setChoice(null);
  }, []);
  const pickFilter = useCallback(
    (next: Filter) => {
      fold();
      setFilter(next);
      setChoice(null);
      if (next !== "all") setTab((prev) => (prev === "followed" ? "all" : prev));
    },
    [fold],
  );
  const search = useCallback((next: string) => {
    setQ(next);
    setChoice(null);
  }, []);

  const renderItem = ({ item }: { item: ListItem }) => {
    switch (item.kind) {
      case "head":
        return (
          <GroupHead
            group={item.group}
            n={item.n}
            foldable={item.foldable}
            open={item.open}
            onToggle={() => {
              fold();
              setDoneOpen((v) => !v);
            }}
          />
        );
      case "claim": {
        const id = item.row.claim.id;
        return (
          <ClaimCard
            row={item.row}
            open={unfolded === id}
            onToggle={() => {
              fold();
              setChoice(unfolded === id ? "none" : id);
            }}
            detail={details[id]}
            loadDetail={data.loadDetail}
            now={now}
            seenAll={seenAll}
            typeWord={typeWord}
          />
        );
      }
      case "draft":
        return (
          <DraftCard
            draft={item.draft}
            onDelete={() => {
              fold();
              data.removeDraft(item.draft.id);
            }}
          />
        );
      case "followed":
        return (
          <FollowedCard
            dispute={item.dispute}
            seenAll={seenAll}
            onUnfollow={async () => {
              fold();
              const ok = await data.unfollow(item.dispute.case_number);
              if (!ok) toast.show(tApp("unfollowFailed"), "error");
            }}
          />
        );
      case "empty":
        return <EmptyBox reason={item.reason} />;
      case "loading":
        return <ListSkeleton />;
    }
  };

  return (
    <Screen
      scroll={false}
      edges={["top", "bottom"]}
      contentStyle={{ paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, gap: 0 }}
      testID="my-disputes-screen"
      footer={
        <Button
          label={t("file")}
          icon="plus"
          size="lg"
          block
          onPress={() => router.push(ROUTES.newClaim as Href)}
          testID="my-disputes-file"
        />
      }
    >
      <Header
        back
        backLabel={tBack("back")}
        backTestID="my-disputes-back"
        fallback="/(tabs)/profile"
        title={t("title")}
        style={{ paddingHorizontal: 16, paddingBottom: 4 }}
      />
      <FlatList
        data={items}
        keyExtractor={(i) => i.key}
        renderItem={renderItem}
        extraData={[unfolded, details, seenAll, now]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 28 }}
        refreshControl={
          <RefreshControl
            refreshing={data.refreshing}
            onRefresh={data.refresh}
            tintColor={theme.colors.red}
            colors={[theme.colors.red]}
            progressBackgroundColor={theme.colors.panel2}
          />
        }
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            <Tiles counts={counts} drafts={drafts} filter={filter} onPick={pickFilter} />
            {moved > 0 ? <MovedBanner n={moved} onSeeAll={data.seeAll} /> : null}
            <TabSwitch tab={tab} counts={tabCounts(rows, counts)} onChange={pickTab} />
            <SearchField
              testID="my-search"
              value={q}
              onChangeText={search}
              placeholder={t("search")}
              clearLabel={tCommon("close")}
              autoCapitalize="none"
            />
          </View>
        }
        testID="my-disputes"
      />
    </Screen>
  );
}
