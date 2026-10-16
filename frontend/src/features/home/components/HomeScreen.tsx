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

/**
 * "Accueil" (docs/design/home-desktop.dc.html, build map 2.3): the Litiges view (the public disputes,
 * what is due, the right column) and the Communautés view (`?feed=community`). "Marché" leads to its own
 * page (`/market`, the same header). The stores the reader follows are one list for the whole page.
 */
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
  // `?feed=community` (and the composer's openers `?compose=`, `?share_dispute=`) open the
  // Communautés view; `&community=<slug>` opens one community (a search result, a proposal)
  const urlView = viewOf(params);
  const urlCommunity = params.get("community");
  const [view, setView] = useState<HomeView>(urlView);
  // signed in, the feed opens on "Pour vous" (drawing) until she picks a tab
  const [picked, setTab] = useState<FeedTab | null>(null);
  const tab: FeedTab = picked ?? (isSignedIn ? "for_you" : "latest");
  const [filter, setFilter] = useState<FeedFilter>({ state: null, status: null });
  const [cards, setCards] = useState<FeedCard[]>([]);
  const [community, setCommunity] = useState<string | null>(urlCommunity);
  // A link to this same page with other words (a hub result) follows the URL without a reload.
  const urlKey = `${urlView}|${urlCommunity ?? ""}`;
  const [seenUrl, setSeenUrl] = useState(urlKey);
  if (seenUrl !== urlKey) {
    setSeenUrl(urlKey);
    if (urlView === "communities") {
      setView("communities");
      setCommunity(urlCommunity);
    }
  }

  // the database's names in the page's locale (src/lib/lookups), else "other"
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
      // "Dans une communauté": the composer opens with this dispute (the communities view reads it)
      shareTo: isSignedIn
        ? (caseNumber) =>
            `${ROUTES.home}?feed=community&share_dispute=${encodeURIComponent(caseNumber)}`
        : null,
      // "Signaler": a public dispute is named by its public page (no claim id is ever public)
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

  // The hub's one-line answer for a known store (a number never answers in place).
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
      {/* Phones: the switch gets its own row (the title row holds the language and theme controls). */}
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
          {/* the scan box follows the feed once the big one is out of sight */}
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

/** Which view the URL opens. */
function viewOf(params: URLSearchParams | ReadonlyURLSearchParams): HomeView {
  return params.get("feed") === "community" ||
    params.has("compose") ||
    params.has("share_dispute") ||
    params.has("community")
    ? "communities"
    : "disputes";
}

/** Litiges / Communautés / Marché (the Marché is its own page). */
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
