import {
  api,
  createResource,
  devInbox,
  devLoginAs,
  devPersonas,
  unwrap,
  unwrapOptional,
  type components,
  type DevPersona,
} from "@/lib/api";

export const personasResource = createResource<DevPersona[] | null>(() => devPersonas());

export { devInbox as readInbox, devLoginAs as loginAs };

export type LabAttack = components["schemas"]["AttackKindOut"];
export type LabResult = components["schemas"]["AttackOut"];

export const listAttacks = (signal?: AbortSignal) =>
  unwrapOptional(api.GET("/api/v1/dev/attacks", { signal }));

export const runAttack = (kind: string) =>
  unwrap(api.POST("/api/v1/dev/attacks/{kind}", { params: { path: { kind } } }));
