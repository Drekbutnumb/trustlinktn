/**
 * Moderation › IA (`/moderation/ai`): what the AI proposed and on which evidence, its internal
 * models (versions, playground, examples), the router, the watcher's alerts and the Derja
 * glossary. The AI informs; the moderator decides.
 *
 * Links into it (the address holds the state): `?part=predictions&target_type=claim&target_id=<id>`
 * (everything the AI said about a claim), `?part=watcher&id=<alert id>`, `?part=models&id=<name>`,
 * `?part=glossary&q=<word>`.
 */
export { AiScreen } from "./components/AiScreen";
