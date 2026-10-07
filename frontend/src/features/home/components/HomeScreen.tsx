"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { AppPage } from "@/features/shell";
import { Link } from "@/i18n";
import { useMe } from "@/lib/api";
import { useLookupWords } from "@/lib/lookups";
import { ROUTES } from "@/lib/routes";

import type { CardLabels } from "../adapters";
import { followStore, getStoreBrief, getWhy, setNotInterested } from "../api";
import { FEED_TABS } from "../data";
import styles from "../home.module.css";
import type { FeedCard, FeedTab, HomeView } from "../types";
import { AVous } from "./AVous";
import { ForYou, ProposeCommunity, Pulse, Subjects } from "./CommunityExtras";
import { CommunitySide } from "./CommunitySide";
import { CommunityView } from "./CommunityView";
import { DisputesFeed } from "./DisputesFeed";
import type { CardActions } from "./FeedCard";
import { Hub, type StoreBrief } from "./Hub";
import { LitigesSide, type FeedFilter } from "./LitigesSide";
import { Agenda, FirstVisit, StoreNews, WeekStats } from "./SideParts";

const NO_STORES: ReadonlySet<string> = new Set();

/**
 * "Accueil" (docs/design/home-desktop.dc.html, build map 2.3): the Litiges view (the public disputes,
 * what is due, the right column) and the Communautés view (`?feed=community`). "Marché" leads to its own
 * page (`/market`, the same header).
 */
export function HomeScreen() {
  const t = useTranslations("home");
  const kinds = useTranslations("evidenceKinds");
  const types = useTranslations("claimTypes");
  const tiers = useTranslations("tiers");
  const why = useTranslations("home.why");
  const hub = useTranslations("home.hub");
  const { isSignedIn } = useMe();
  const params = useSearchParams();
  const [view, setView] = useState<HomeView>(() =>
    params.get("feed") === "community" ? "communities" : "disputes",
  );
  // signed in, the feed opens on "Pour vous" (drawing) until she picks a tab
  const [picked, setTab] = useState<FeedTab | null>(null);
  const tab: FeedTab = picked ?? (isSignedIn ? "for_you" : "latest");
  const [filter, setFilter] = useState<FeedFilter>({ state: null, status: null });
  const [cards, setCards] = useState<FeedCard[]>([]);
  const [community, setCommunity] = useState<string | null>(null);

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
      follow: isSignedIn ? followStore : null,
      notInterested: isSignedIn ? setNotInterested : null,
      why: async (caseNumber) => {
        const reasons = await getWhy(caseNumber);
        return reasons.map((r) => why(r.code)).join(" · ");
      },
    }),
    [isSignedIn, why],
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
          <div role="tablist" aria-label={t("tabsAria")} className="mt-3 flex flex-wrap gap-0.5">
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
          </div>
          <FirstVisit />
          <Hub brief={brief} />
          <AVous />
          <DisputesFeed
            tab={tab}
            labels={labels}
            actions={actions}
            followedStores={NO_STORES}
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
