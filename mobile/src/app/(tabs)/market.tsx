import { MarketScreen } from "@/features/market";

/**
 * The Marché (`/market`, `?q=` runs a search: a hashtag tapped on a product). A tab without a
 * button in the bar (a sibling of Litiges and Communautés in their view switch): the bar stays
 * under it and its title row is a tab's (src/app/(tabs)/_layout.tsx).
 */
export default function MarketRoute() {
  return <MarketScreen />;
}
