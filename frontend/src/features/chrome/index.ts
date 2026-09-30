/**
 * Site chrome: header (desktop + phone, menu sheet, account menu), footer, the hero's
 * scroll hint and the phone bottom tab bar. Layout composition:
 *
 *   <body>                        (flex column, from src/app/[locale]/layout.tsx)
 *     <SiteHeader />              renders ScrollProgress + sticky header + hairline + sheet
 *     <main>…<ScrollHint targetId={ANCHORS.verify} /> inside the hero (position: relative)…</main>
 *     <SiteFooter />
 *     <MobileTabBar />            last child: sticky bottom bar on phones
 *   </body>
 *
 * SiteHeader needs the real ThemeProvider and AuthProvider above it.
 *
 * Public surface: what the layout and the landing page import, and nothing else. The nav
 * lists (`data.ts`) and `isNavActive` (`nav.ts`) are internal; route paths and the id of the
 * "Comment on vérifie" section come from `@/lib/routes` (`ROUTES`, `ANCHORS`).
 */
export { SiteHeader, type SiteHeaderProps } from "./components/SiteHeader";
export { SiteFooter, type SiteFooterProps } from "./components/SiteFooter";
export { ScrollHint, type ScrollHintProps } from "./components/ScrollHint";
export { MobileTabBar, type MobileTabBarProps } from "./components/MobileTabBar";
