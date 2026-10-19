import { router, type Href } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";

import {
  Button,
  EmptyState,
  FadeIn,
  goBack,
  Header,
  Screen,
  SearchField,
  Skeleton,
  useReveal,
  useToast,
} from "@/components/ui";
import { useGuideAnchor } from "@/features/guide";
import { useMe, useReference } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { LoadFailure } from "@/lib/load";
import { segmentsText, toSegments } from "@/lib/masked-text";
import { useStartedOffline } from "@/lib/offline";
import { OfflineBand } from "@/lib/offline/OfflineBand";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  buildItems,
  followedKey,
  isUnread,
  minPhotosOf,
  nextFilter,
  tabCounts,
  unfoldedId,
  type Filter,
  type ListItem,
  type Tab,
} from "../data";
import { useMyDisputes } from "../hooks";
import { markFollowedSeen, markSeen, type FollowedDispute } from "../web/api";

import { ClaimCard, useFoldMotion } from "./ClaimCard";
import { MovedBanner, TabSwitch, Tiles } from "./Header";
import {
  DraftCard,
  EmptyCard,
  FollowedCard,
  GroupHead,
  ListSkeleton,
  MoreButton,
} from "./OtherRows";

const followedTitle = (d: FollowedDispute) => segmentsText(toSegments(d.title));

export function MyDisputesScreen() {
  const t = useTranslations("myDisputes");
  const tErr = useTranslations("errors.codes");
  const tShell = useTranslations("shell.guest");
  const tBack = useTranslations("dispute.screen");
  const { me, loading } = useMe();
  const offline = useStartedOffline();
  const head = {
    title: t("title"),
    back: () => goBack("/(tabs)/profile"),
    backLabel: tBack("back"),
    backTestID: "my-disputes-back",
  };

  if (loading && !offline) {
    return (
      <Screen edges={["top", "bottom"]} testID="my-disputes-screen" {...head}>
        <Skeleton height={180} />
      </Screen>
    );
  }
  if (!me && !offline) {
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
  return <Loaded store={me?.verified_store ?? false} />;
}

function Loaded({ store }: { store: boolean }) {
  const t = useTranslations("myDisputes");
  const anchor = useGuideAnchor("disputes-mine");
  const tApp = useTranslations("app.myDisputes");
  const tBack = useTranslations("dispute.screen");
  const tCommon = useTranslations("common.actions");
  const theme = useTheme();
  const toast = useToast();
  const fold = useFoldMotion();
  const reference = useReference();
  const minPhotos = minPhotosOf(reference.data?.limits);
  const [today] = useState(() => new Date().toISOString().slice(0, 10));

  const [tab, setTab] = useState<Tab>("all");
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [doneOpen, setDoneOpen] = useState(false);
  const [choice, setChoice] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);

  const data = useMyDisputes(tab === "followed");
  const { rows, counts, drafts, followed, details, seenAll, seen, now } = data;

  const failed = data.failure !== null && rows === null;
  const items = useMemo(
    () =>
      failed
        ? []
        : buildItems({
            rows,
            drafts: drafts ?? [],
            followed,
            followedMore: data.followedNext !== null,
            counts,
            tab,
            q,
            filter,
            doneOpen,
            store,
            followedTitle,
          }),
    [failed, rows, drafts, followed, data.followedNext, counts, tab, q, filter, doneOpen, store],
  );
  const unfolded = unfoldedId(choice, items);
  const fresh = useReveal(!items.some((i) => i.kind === "loading"));

  const pickTab = useCallback((next: Tab) => {
    setTab(next);
    setChoice(null);
    setOpenKey(null);
  }, []);
  const pickTile = (picked: Exclude<Filter, "all">) => {
    fold();
    const next = nextFilter(filter, picked);
    setFilter(next);
    setChoice(null);
    if (next !== "all" && (tab === "followed" || next === "drafts")) setTab("all");
  };
  const search = useCallback((next: string) => {
    setQ(next);
    setChoice(null);
  }, []);

  const renderItem = ({ item }: { item: ListItem }) => (
    <FadeIn active={fresh && item.kind !== "loading"}>{renderRow(item)}</FadeIn>
  );
  const renderRow = (item: ListItem) => {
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
        const claim = item.row.claim;
        const id = claim.id;
        return (
          <ClaimCard
            row={item.row}
            open={unfolded === id}
            unread={isUnread(claim.moved, id, seen, seenAll)}
            onToggle={() => {
              fold();
              const opening = unfolded !== id;
              setChoice(opening ? id : "none");
              if (opening) data.markOpened(id, claim.moved, () => markSeen(id));
            }}
            detail={details[id]}
            loadDetail={data.loadDetail}
            onAnswer={data.answer}
            now={now}
          />
        );
      }
      case "draft": {
        const key = `d-${item.draft.id}`;
        return (
          <DraftCard
            draft={item.draft}
            open={openKey === key}
            onToggle={() => {
              fold();
              setOpenKey((k) => (k === key ? null : key));
            }}
            minPhotos={minPhotos}
            today={today}
            onDelete={() => {
              fold();
              data.removeDraft(item.draft.id);
            }}
          />
        );
      }
      case "followed": {
        const d = item.dispute;
        const key = followedKey(d.case_number);
        return (
          <FollowedCard
            dispute={d}
            open={openKey === key}
            unread={isUnread(d.moved, key, seen, seenAll)}
            onToggle={() => {
              fold();
              const opening = openKey !== key;
              setOpenKey(opening ? key : null);
              if (opening) data.markOpened(key, d.moved, () => markFollowedSeen(d.case_number));
            }}
            onUnfollow={async () => {
              fold();
              const ok = await data.unfollow(d.case_number);
              if (!ok) toast.show(tApp("unfollowFailed"), "error");
            }}
          />
        );
      }
      case "more":
        return <MoreButton loading={data.loadingMore} onPress={data.moreFollowed} />;
      case "empty":
        return <EmptyCard which={item.which} query={q} />;
      case "loading":
        return <ListSkeleton />;
    }
  };

  return (
    <Screen
      scroll={false}
      edges={["top", "bottom"]}
      contentStyle={{ paddingHorizontal: 0, paddingBottom: 0, gap: 0 }}
      testID="my-disputes-screen"
      footer={
        <Button
          label={t("file")}
          icon="plus"
          size="lg"
          block
          onPress={() => router.push(ROUTES.newClaim as Href)}
          disabled={data.offlineAt !== null}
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
        extraData={[unfolded, openKey, details, seen, seenAll, now, data.loadingMore, minPhotos]}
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
          <View {...anchor} style={{ gap: 12 }}>
            {data.offlineAt !== null ? <OfflineBand at={data.offlineAt} /> : null}
            <Tiles counts={counts} drafts={drafts} filter={filter} onPick={pickTile} />
            {data.moved > 0 ? <MovedBanner n={data.moved} onSeeAll={data.seeAll} /> : null}
            <TabSwitch
              tab={tab}
              counts={tabCounts(rows, counts, followed)}
              store={store}
              onChange={pickTab}
            />
            <SearchField
              testID="my-search"
              value={q}
              onChangeText={search}
              placeholder={t("search")}
              clearLabel={tCommon("close")}
              autoCapitalize="none"
            />
            {failed ? <LoadFailure error={data.failure} onRetry={data.retry} /> : null}
          </View>
        }
        testID="my-disputes"
      />
    </Screen>
  );
}
