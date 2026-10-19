import { createResource, devInbox, devLoginAs, devPersonas, type DevPersona } from "@/lib/api";

export const personasResource = createResource<DevPersona[] | null>(() => devPersonas());

export { devInbox as readInbox, devLoginAs as loginAs };
