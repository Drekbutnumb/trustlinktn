/**
 * "Ma boutique" on the phone (website: frontend/src/features/dashboard, shell/dashboard, orders'
 * store board, catalogue; drawing dashboard-desktop).
 *
 * The frame every tab uses (the other tabs too):
 *   <DashboardFrame tab="delivery" sub={sub} onSub={setSub} onRefresh={reload} footer={…}>
 *     <MyTabContent />   // mounted only for a signed-in verified store
 *   </DashboardFrame>
 * `useDashSub(tab)` keeps a tab's section in the address (`?sub=`); `refreshDashboardCounts()` asks
 * the tab numbers again after an action.
 */
export { DashboardFrame, type DashboardFrameProps } from "./frame/DashboardFrame";
export { refreshDashboardCounts } from "./frame/head";
export { useDashSub } from "./hooks";
/** "Créer ce produit" (Marché › La demande): the product window on a draft with the search's words. */
export { newProductHref } from "./logic";
export type { DashTabId } from "./shell/dashboard/data";

export { TodayScreen } from "./components/TodayScreen";
export { StoreOrdersScreen } from "./components/orders/StoreOrdersScreen";
export { CatalogueScreen } from "./components/products/CatalogueScreen";
export { ReleasesScreen, StockScreen } from "./components/StockScreen";
