/**
 * Assistant feature (api map 11.1): the website's assistant panel as a chat screen of its own
 * (`/assistant`), feature-detected (`GET /ai/help/topics` 404 = nothing is offered).
 *
 * Doors for other screens (they show nothing while the module is off or not probed yet):
 * - `<AssistantRow />` in a menu card (the Profil hub's account menu);
 * - `<AssistantButton />` in a title row (`<Screen titleEnd={<AssistantButton />} />`): the shell's
 *   `TitleActions` puts it on Accueil, Vérifier and Communautés, for guests too (the website's
 *   bubble is on every page), so the assistant learns the real screen it was opened from;
 * - or `assistantHref(pathname)` + `useAssistantOffered()` for a door of one's own.
 */
export { AssistantScreen } from "./components/AssistantScreen";
export { AssistantButton, AssistantRow } from "./components/AssistantEntry";
export { assistantHref, ASSISTANT_ROUTE } from "./data";
export { useAssistantOffered } from "./hooks";
