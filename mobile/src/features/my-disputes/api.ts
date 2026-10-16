/**
 * "Mes litiges" calls: the website's (web/api.ts, synced: claims, numbers, drafts, Suivis with its
 * pages, seen marks, "Ne plus suivre", Accepter / Refuser) plus what waits for me, read for the
 * deadlines of the rows (the website calls it inline).
 */
import { api, unwrap, type components } from "@/lib/api";

export * from "./web/api";

export type Todo = components["schemas"]["TodoOut"];

/** What waits for me (`GET /me/todo`): the website reads it for the deadlines of the rows. */
export async function getTodo(signal?: AbortSignal): Promise<Todo[]> {
  return (await unwrap(api.GET("/api/v1/me/todo", { signal }))).items ?? [];
}
