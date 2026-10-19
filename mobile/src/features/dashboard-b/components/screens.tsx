import type { ReactNode } from "react";

import { DashboardFrame, useDashSub, type DashTabId } from "@/features/dashboard";

import { AnalysisTab } from "./AnalysisTab";
import { DeliveryTab } from "./DeliveryTab";
import { InboxTab } from "./InboxTab";
import { MarketTab } from "./MarketTab";
import { PullProvider, usePullHub } from "./parts";
import { ReputationTab } from "./ReputationTab";
import { SettingsTab } from "./SettingsTab";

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

export function InboxScreen() {
  return (
    <Tab tab="inbox" testID="dashboard-inbox">
      {() => <InboxTab />}
    </Tab>
  );
}

export function DeliveryScreen() {
  return (
    <Tab tab="delivery" testID="dashboard-delivery">
      {(sub) => <DeliveryTab sub={sub} />}
    </Tab>
  );
}

export function ReputationScreen() {
  return (
    <Tab tab="reputation" testID="dashboard-reputation">
      {(sub) => <ReputationTab sub={sub} />}
    </Tab>
  );
}

export function AnalysisScreen() {
  return (
    <Tab tab="analysis" testID="dashboard-analysis">
      {(sub) => <AnalysisTab sub={sub} />}
    </Tab>
  );
}

export function MarketScreen() {
  return (
    <Tab tab="market" testID="dashboard-market">
      {(sub) => <MarketTab sub={sub} />}
    </Tab>
  );
}

export function SettingsScreen() {
  return (
    <Tab tab="settings" testID="dashboard-settings">
      {(sub) => <SettingsTab sub={sub} />}
    </Tab>
  );
}
