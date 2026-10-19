"use client";

import { useSearchParams, type ReadonlyURLSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";

import { TabInk } from "@/components/motion";
import { AppPage, useTicketWindow } from "@/features/shell";
import { Link } from "@/i18n";
import { useMe } from "@/lib/api";
import { useLookupWords } from "@/lib/lookups";
import { disputeHref, ROUTES } from "@/lib/routes";

import type { CardLabels } from "../adapters";
import { getStoreBrief, getWhy, setNotInterested } from "../api";
import { FEED_TABS } from "../data";
import styles from "../home.module.css";
import { DISPUTE_REPORT } from "../litiges-data";
import type { FeedCard, FeedTab, HomeView } from "../types";
import { AVous } from "./AVous";
import { ForYou, ProposeCommunity, Pulse, Subjects } from "./CommunityExtras";
import { CommunitySide } from "./CommunitySide";
import { CommunityView } from "./CommunityView";
import { DisputesFeed } from "./DisputesFeed";
import type { CardActions } from "./FeedCard";
import { FollowedStoresProvider, useFollowedStores } from "./FollowedStores";
import { Hub, type StoreBrief } from "./Hub";
import { LitigesSide, type FeedFilter } from "./LitigesSide";
import { MiniScan } from "./MiniScan";
import { Agenda, StoreNews, WeekStats } from "./SideParts";

export function HomeScreen() {
  return (
    <FollowedStoresProvider>
      <Home />
    </FollowedStoresProvider>
  );
}

function Home() {
  const t = useTranslations("home");
  const kinds = useTranslations("evidenceKinds");
  const types = useTranslations("claimTypes");
  const tiers = useTranslations("tiers");
  const why = useTranslations("home.why");
  const hub = useTranslations("home.hub");
  const card = useTranslations("home.card");
  const { isSignedIn } = useMe();
  const { openTicket } = useTicketWindow();
  const followed = useFollowedStores();
  const hubBox = useRef<HTMLDivElement>(null);
  const params = useSearchParams();
  const urlView = viewOf(params);
  const urlCommunity = params.get("community");
  const [view, setView] = useState<HomeView>(urlView);
  const [picked, setTab] = useState<FeedTab | null>(null);
  const tab: FeedTab = picked ?? (isSignedIn ? "for_you" : "latest");
  const [filter, setFilter] = useState<FeedFilter>({ state: null, status: null });
  const [cards, setCards] = useState<FeedCard[]>([]);
  const [community, setCommunity] = useState<string | null>(urlCommunity);
  const urlKey = `${urlView}|${urlCommunity ?? ""}`;
  const [seenUrl, setSeenUrl] = useState(urlKey);
  if (seenUrl !== urlKey) {
    setSeenUrl(urlKey);
    if (urlView === "communities") {
      setView("communities");
      setCommunity(urlCommunity);
    }
  }

  const lookups = useLookupWords();
  const labels: CardLabels = useMemo(
    () => ({
      kind: (code) => lookups.kind(code) ?? kinds("other"),
      type: (code) => lookups.type(code) ?? types("other"),
    }),
    [kinds, types, lookups],
  );

  const actions: CardActions = useMemo(
    () => ({
      follow: followed.follow,
      notInterested: isSignedIn ? setNotInterested : null,
      why: async (caseNumber) => {
        const reasons = await getWhy(caseNumber);
        return reasons.map((r) => why(r.code)).join(" · ");
      },
      shareTo: isSignedIn
        ? (caseNumber) =>
            `${ROUTES.home}?feed=community&share_dispute=${encodeURIComponent(caseNumber)}`
        : null,
      report: isSignedIn
        ? (c) =>
            openTicket({
              subject: DISPUTE_REPORT.subject,
              targetType: DISPUTE_REPORT.targetType,
              targetUrl: `${window.location.origin}${disputeHref(c.caseNumber)}`,
              targetLabel: card("reportLabel", { case: c.caseNumber }),
            })
        : null,
    }),
    [isSignedIn, why, followed.follow, openTicket, card],
  );

  const brief = useMemo(
    () =>
      async (link: string): Promise<StoreBrief | null> => {
        const out = await getStoreBrief(link);
        if (!out.known || !out.store) return null;
        return {
          name: out.store.name,
          initials: out.store.name.slice(0, 2).toUpperCase(),
          verified: out.store.verified,
          tierLabel: tiers.has(`${out.tier}.label` as never)
            ? tiers(`${out.tier}.label` as never)
            : out.tier,
          fact: hub("brief", { ...out.facts }),
        };
      },
    [tiers, hub],
  );

  return (
    <AppPage
      title={t("title")}
      aside={
        view === "disputes" ? (
          <LitigesSide
            cards={cards}
            filter={filter}
            onFilter={setFilter}
            extra={{ agenda: <Agenda />, news: <StoreNews />, week: <WeekStats /> }}
          />
        ) : (
          <CommunitySide
            onPick={setCommunity}
            extra={{
              forYou: <ForYou onPick={setCommunity} />,
              pulse: isSignedIn ? <Pulse onPick={setCommunity} /> : undefined,
              propose: <ProposeCommunity />,
              subjects: <Subjects community={community} />,
            }}
          />
        )
      }
      titleExtra={
        <span className="flex items-center gap-4">
          <span className="max-[640px]:hidden">
            <ViewSwitch view={view} onView={setView} />
          </span>
          <span className="inline-flex items-center gap-2 text-[13px] text-muted max-[900px]:hidden">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-red" />
            {t("live")}
          </span>
        </span>
      }
    >
      <div className="mb-3 min-[641px]:hidden">
        <ViewSwitch view={view} onView={setView} />
      </div>
      {view === "disputes" ? (
        <>
          <div
            role="tablist"
            aria-label={t("tabsAria")}
            className="relative mt-3 flex flex-wrap gap-0.5"
          >
            {FEED_TABS.filter((k) => isSignedIn || k !== "for_you").map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                className={styles.tab}
                onClick={() => setTab(k)}
              >
                {t(`feed.tabs.${k}`)}
              </button>
            ))}
            <TabInk className="h-[3px] rounded-bar bg-red" inset={14} drop={1} />
          </div>
          <MiniScan hub={hubBox} />
          <div ref={hubBox} data-testid="home-hub">
            <Hub brief={brief} />
          </div>
          <AVous />
          <DisputesFeed
            tab={tab}
            labels={labels}
            actions={actions}
            followedStores={followed.ids}
            filter={filter}
            onCards={setCards}
          />
        </>
      ) : (
        <CommunityView community={community} onCommunity={setCommunity} />
      )}
    </AppPage>
  );
}

function viewOf(params: URLSearchParams | ReadonlyURLSearchParams): HomeView {
  return params.get("feed") === "community" ||
    params.has("compose") ||
    params.has("share_dispute") ||
    params.has("community")
    ? "communities"
    : "disputes";
}

function ViewSwitch({ view, onView }: { view: HomeView; onView: (view: HomeView) => void }) {
  const t = useTranslations("home");
  return (
    <span role="group" aria-label={t("viewsAria")} className={styles.viewSwitch}>
      {(["disputes", "communities"] as const).map((v) => (
        <button key={v} type="button" aria-pressed={view === v} onClick={() => onView(v)}>
          {t(`views.${v}`)}
        </button>
      ))}
      <Link href={ROUTES.market} className={styles.viewLink}>
        {t("views.market")}
      </Link>
    </span>
  );
}
