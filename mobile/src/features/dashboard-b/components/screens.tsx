import type { ReactNode } from "react";

import { DashboardFrame, useDashSub, type DashTabId } from "@/features/dashboard";

import { AnalysisTab } from "./AnalysisTab";
import { DeliveryTab } from "./DeliveryTab";
import { InboxTab } from "./InboxTab";
import { MarketTab } from "./MarketTab";
import { PullProvider, usePullHub } from "./parts";
import { ReputationTab } from "./ReputationTab";
import { SettingsTab } from "./SettingsTab";

/**
 * The six "Ma boutique" tabs of this feature, each in the shared frame (dashboard-a's
 * DashboardFrame: the gate `has_verified_store`, the tabs, the job line and the sections kept in
 * the address as `?sub=`). Pulling the tab down reads every part of it again.
 */
function Tab({
  tab,
  testID,
  children,
}: {
  tab: DashTabId;
  testID: string;
  children: (sub: string | null) => ReactNode;
}) {
  const { sub, setSub } = useDashSub(tab);
  const pull = usePullHub();
  return (
    <DashboardFrame tab={tab} sub={sub} onSub={setSub} onRefresh={pull.onRefresh} testID={testID}>
      <PullProvider register={pull.register}>{children(sub)}</PullProvider>
    </DashboardFrame>
  );
}

/** "Ma boutique › Messages" (`/dashboard/inbox`). */
export function InboxScreen() {
  return (
    <Tab tab="inbox" testID="dashboard-inbox">
      {() => <InboxTab />}
    </Tab>
  );
}

/** "Ma boutique › Livraison" (`/dashboard/delivery?sub=carriers|zones|transit|returns|cash`). */
export function DeliveryScreen() {
  return (
    <Tab tab="delivery" testID="dashboard-delivery">
      {(sub) => <DeliveryTab sub={sub} />}
    </Tab>
  );
}

/** "Ma boutique › Réputation" (`/dashboard/reputation?sub=public|disputes|reviews|card`). */
export function ReputationScreen() {
  return (
    <Tab tab="reputation" testID="dashboard-reputation">
      {(sub) => <ReputationTab sub={sub} />}
    </Tab>
  );
}

/** "Ma boutique › Analyse" (`/dashboard/analysis?sub=answers|reach`). */
export function AnalysisScreen() {
  return (
    <Tab tab="analysis" testID="dashboard-analysis">
      {(sub) => <AnalysisTab sub={sub} />}
    </Tab>
  );
}

/** "Ma boutique › Marché" (`/dashboard/market?sub=price|demand|watch|tags`). */
export function MarketScreen() {
  return (
    <Tab tab="market" testID="dashboard-market">
      {(sub) => <MarketTab sub={sub} />}
    </Tab>
  );
}

/** "Ma boutique › Réglages" (`/dashboard/settings?sub=shop|rules|alerts|replies`). */
export function SettingsScreen() {
  return (
    <Tab tab="settings" testID="dashboard-settings">
      {(sub) => <SettingsTab sub={sub} />}
    </Tab>
  );
}
