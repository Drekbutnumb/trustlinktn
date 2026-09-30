/**
 * Landing page feature: the composition of the approved drawing
 * (docs/design/landing-desktop.dc.html + landing-mobile.dc.html) from the hero, console,
 * journey, levels and roles features. `src/app/[locale]/page.tsx` renders `<LandingPage />`.
 *
 * `LandingPage` and `HeroSection` are server components; the scan flow (`ScanFlowProvider`,
 * `ScanStage`, `ScanLevelMap`) is the only client part and stays internal.
 */
export { LandingPage } from "./components/LandingPage";
export { HeroSection, type HeroSectionProps } from "./components/HeroSection";
