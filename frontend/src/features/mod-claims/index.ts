/**
 * Moderation › Réclamations: the review queues and one claim case. The section's layout renders
 * `ClaimsScreen` (frame + list, it stays mounted), its pages render the right side: `NoCase` on
 * /moderation/claims, `CaseView` on /moderation/claims/<id>.
 */
export { CaseView } from "./components/CaseView";
export { ClaimsScreen } from "./components/ClaimsScreen";
export { NoCase } from "./components/NoCase";
