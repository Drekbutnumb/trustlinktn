/**
 * The demo box's calls, all through `@/lib/api` (backend `app/api/v1/dev.py`, dev only).
 *
 * `personasResource` is the probe: fetched once per session and shared; `null` (404) means the
 * demo tools are off and the box renders nothing.
 */
import { createResource, devInbox, devLoginAs, devPersonas, type DevPersona } from "@/lib/api";

export const personasResource = createResource<DevPersona[] | null>(() => devPersonas());

export { devInbox as readInbox, devLoginAs as loginAs };
