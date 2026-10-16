/**
 * "Premiers pas", the guide of a new account, on the phone (docs/contracts/guide.md section 3;
 * website: frontend/src/features/guide). `GuideHost` once beside the navigator (src/app/_layout.tsx);
 * `useGuide()` for the entry points (the Profil hub's "Guide de démarrage", "Ma boutique"'s
 * "Visite guidée"); `GuideSettingsRow` in Paramètres › Aide. The parts it lights up carry
 * `useGuideAnchor("<anchor>")` (the `anchor` of each step in data.ts, the website's `data-guide`).
 *
 * The steps, their words, the state machine and the store are the website's (`shared.json`): the
 * state lives on the account (`GET/PUT /me/guide`), so the website and the app stay in step.
 */
export { useGuideAnchor, type GuideAnchorOptions, type GuideAnchorProps } from "./anchors";
export { GuideHost } from "./components/GuideHost";
export { GuideSettingsRow } from "./components/GuideSettingsRow";
export { useGuide, useGuideStep, type UseGuide } from "./hooks";
