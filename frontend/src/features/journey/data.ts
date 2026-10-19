import type { ComponentType } from "react";

import { AiDemo } from "./components/demos/AiDemo";
import { EvidenceDemo } from "./components/demos/EvidenceDemo";
import { PublicDemo } from "./components/demos/PublicDemo";
import { ReplyDemo } from "./components/demos/ReplyDemo";
import { ReviewDemo } from "./components/demos/ReviewDemo";

export type JourneyStepId = "evidence" | "ai" | "review" | "reply" | "public";

export interface JourneyStep {
  id: JourneyStepId;
  accent?: boolean;
  Demo: ComponentType;
}

export const JOURNEY_STEPS: readonly JourneyStep[] = [
  { id: "evidence", Demo: EvidenceDemo },
  { id: "ai", accent: true, Demo: AiDemo },
  { id: "review", Demo: ReviewDemo },
  { id: "reply", Demo: ReplyDemo },
  { id: "public", Demo: PublicDemo },
];
