/**
 * Assistant feature (api map 11.1): the round button bottom-right + its chat panel.
 * Mount `<AssistantBubble />` once in the locale layout; it probes the AI module once
 * per session (`GET /ai/help/topics`) and shows nothing when the module is off (404),
 * before or after the first message.
 *
 * Phones (below `md`) have no round button (the phone drawing has none and it would cover
 * the page's actions): give `<AssistantMenuEntry />` to the header's menu sheet instead
 * (`<SiteHeader menuExtra={<AssistantMenuEntry />} />`); it opens the same panel.
 */
export { AssistantBubble, type AssistantBubbleProps } from "./components/AssistantBubble";
export { AssistantMenuEntry, type AssistantMenuEntryProps } from "./components/AssistantMenuEntry";
