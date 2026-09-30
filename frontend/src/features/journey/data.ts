import type { ComponentType } from "react";

import { AiDemo } from "./components/demos/AiDemo";
import { EvidenceDemo } from "./components/demos/EvidenceDemo";
import { PublicDemo } from "./components/demos/PublicDemo";
import { ReplyDemo } from "./components/demos/ReplyDemo";
import { ReviewDemo } from "./components/demos/ReviewDemo";

/**
 * Ids of the steps: each one has its copy in messages/*.json under
 * journey.steps.<id>.{title,text}. Adding a step = add the id here, the item
 * below, its strings in the three catalogs and a demo component (or reuse one).
 */
export type JourneyStepId = "evidence" | "ai" | "review" | "reply" | "public";

export interface JourneyStep {
  /** Message key suffix and `data-step` of the card. */
  id: JourneyStepId;
  /** Red-lined card with the gradient border (the drawing marks the AI step). */
  accent?: boolean;
  /** The mini demo drawn in the frame at the top of the card (decorative). */
  Demo: ComponentType;
}

/**
 * The five steps of "De la preuve au résultat public", in order. The cards,
 * their reveal delays and the stops of the travelling dot all follow this
 * array's length.
 */
export const JOURNEY_STEPS: readonly JourneyStep[] = [
  { id: "evidence", Demo: EvidenceDemo },
  { id: "ai", accent: true, Demo: AiDemo },
  { id: "review", Demo: ReviewDemo },
  { id: "reply", Demo: ReplyDemo },
  { id: "public", Demo: PublicDemo },
];
