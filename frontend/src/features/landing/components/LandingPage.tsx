import { Journey } from "@/features/journey";
import { RoleCards } from "@/features/roles";

import { HeroSection } from "./HeroSection";
import { ScanFlowProvider } from "./ScanFlow";
import { ScanLevelMap } from "./ScanLevelMap";
import { ScanStage } from "./ScanStage";

/**
 * The landing page (docs/design/landing-desktop.dc.html), section by section: hero
 * (paste box + scan console), "Comment on vérifie" with the level map inside it, the
 * three role cards. The site chrome (header, footer, tab bar, assistant) comes from the
 * locale layout.
 *
 * A server component: the sections are rendered on the server and handed to the client
 * shell as children. The client part is only what has state:
 * - `ScanFlowProvider`: the mode and the text of the paste box (`ScanModeProvider`) and the
 *   tier of the last scan;
 * - `ScanStage`: the hero column and the console, wired together (the hero's `onScan` becomes
 *   the console's `request`, the console reports its state back so the hero knows when it is
 *   idle / loading; it also reads `?q=<store link>` permalinks);
 * - `ScanLevelMap`: the level map marking the tier of the last scan.
 * `HeroSection`, `Journey` and `RoleCards` stay static around them (their own moving pieces
 * are small client components of `@/components/motion`).
 */
export function LandingPage() {
  return (
    <ScanFlowProvider>
      <HeroSection>
        <ScanStage />
      </HeroSection>
      <Journey>
        <ScanLevelMap />
      </Journey>
      <RoleCards />
    </ScanFlowProvider>
  );
}
