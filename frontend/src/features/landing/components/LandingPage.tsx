import { Journey } from "@/features/journey";
import { RoleCards } from "@/features/roles";

import { HeroSection } from "./HeroSection";
import { ScanFlowProvider } from "./ScanFlow";
import { ScanLevelMap } from "./ScanLevelMap";
import { ScanStage } from "./ScanStage";
import { SignedInRedirect } from "./SignedInRedirect";

export function LandingPage() {
  return (
    <ScanFlowProvider>
      <SignedInRedirect />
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
